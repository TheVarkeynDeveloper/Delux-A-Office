import asyncio
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request

from backend import auth
from pydantic import ValidationError

from backend.auth import LoginBody, RoleChangeBody
from backend.main import InspectRequest, SiteAuditRequest, build_site_audit_checks, detect_site_signals, evaluate_headers, validate_public_url


class PublicUrlValidationTests(unittest.TestCase):
    def test_normalizes_safe_public_url(self):
        self.assertEqual(
            validate_public_url(" HTTPS://example.com/path?q=1#section "),
            "https://example.com/path?q=1",
        )

    def test_accepts_standard_http_and_https_ports(self):
        self.assertEqual(validate_public_url("http://example.com"), "http://example.com/")
        self.assertEqual(validate_public_url("https://example.com:443"), "https://example.com/")

    def test_rejects_local_private_and_metadata_targets(self):
        blocked = (
            "http://localhost",
            "http://127.0.0.1",
            "http://10.0.0.8",
            "http://172.16.0.5",
            "http://192.168.1.1",
            "http://169.254.169.254/latest/meta-data",
            "https://router.local",
            "https://printer.lan",
        )
        for url in blocked:
            with self.subTest(url=url), self.assertRaises(HTTPException):
                validate_public_url(url)

    def test_rejects_unsafe_schemes_ports_and_credentials(self):
        blocked = (
            "file:///etc/passwd",
            "ftp://example.com",
            "https://example.com:8443",
            "http://example.com:443",
            "http://example.com:0",
            "https://user:password@example.com",
        )
        for url in blocked:
            with self.subTest(url=url), self.assertRaises(HTTPException):
                validate_public_url(url)


class ApiContractTests(unittest.TestCase):
    def test_inspection_requires_explicit_authorization(self):
        with self.assertRaises(ValidationError):
            InspectRequest.model_validate({"url": "https://example.com"})
        with self.assertRaises(ValidationError):
            InspectRequest.model_validate({
                "url": "https://example.com",
                "authorized": True,
                "extra": "not-allowed",
            })

    def test_login_role_is_limited_to_supported_roles(self):
        with self.assertRaises(ValidationError):
            LoginBody(username="tester", password="a-long-password", access_type="owner")
        body = LoginBody(username="tester", password="a-long-password", access_type="developer")
        self.assertEqual(body.access_type, "developer")

    def test_header_score_and_cookie_flags(self):
        self.assertEqual(evaluate_headers({})[1], 0)
        headers = {
            "Strict-Transport-Security": "max-age=31536000",
            "Content-Security-Policy": "default-src 'self'",
            "X-Content-Type-Options": "nosniff",
            "Set-Cookie": "session=x; Secure; HttpOnly; SameSite=Lax",
        }
        checks, score, flags = evaluate_headers(headers)
        self.assertEqual(score, 50)
        self.assertEqual(len(checks), 6)
        self.assertEqual(flags, ["Secure", "HttpOnly", "SameSite"])


class AuthRateLimitTests(unittest.TestCase):
    def test_role_change_accepts_only_supported_roles(self):
        body = RoleChangeBody(role="vip")
        self.assertEqual(body.role, "vip")
        with self.assertRaises(ValidationError):
            RoleChangeBody(role="owner")

    def test_admin_routes_reject_non_admin_accounts(self):
        auth._require_admin({"role": "admin"})
        with self.assertRaises(HTTPException) as caught:
            auth._require_admin({"role": "member"})
        self.assertEqual(caught.exception.status_code, 403)

    def test_session_cookie_is_http_only_and_cross_site_compatible(self):
        from fastapi import Response
        response = Response()
        auth._set_cookie(response, auth.SESSION_COOKIE, "test-token", 60)
        header = response.headers["set-cookie"].lower()
        self.assertIn("httponly", header)
        self.assertIn("samesite=none", header)
        if auth.COOKIE_SECURE:
            self.assertIn("secure", header)
    class FakeDatabase:
        def __init__(self):
            self.query = ""
            self.args = ()

        async def fetchrow(self, query, *args):
            self.query = query
            self.args = args
            return {"attempts": 12}

    def _request(self):
        return Request({
            "type": "http",
            "http_version": "1.1",
            "method": "POST",
            "scheme": "https",
            "path": "/api/v1/auth/login",
            "raw_path": b"/api/v1/auth/login",
            "query_string": b"",
            "headers": [],
            "client": ("203.0.113.10", 12345),
            "server": ("example.com", 443),
        })

    def test_registration_counts_successful_and_failed_attempts(self):
        db = self.FakeDatabase()
        with patch.object(auth, "_db", return_value=db):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(auth._rate_limit(self._request(), "tester", "register"))
        self.assertEqual(caught.exception.status_code, 429)
        self.assertIn("($3 = 'register' OR success = false)", db.query)
        self.assertEqual(db.args[2], "register")


    def test_database_readiness_reports_success_and_failure(self):
        class HealthyDatabase:
            async def fetchval(self, query):
                return 1

        class BrokenDatabase:
            async def fetchval(self, query):
                raise RuntimeError("database unavailable")

        with patch.object(auth, "_db", return_value=HealthyDatabase()):
            self.assertTrue(asyncio.run(auth.database_ready()))
        with patch.object(auth, "_db", return_value=BrokenDatabase()):
            self.assertFalse(asyncio.run(auth.database_ready()))

    def test_login_rate_limit_counts_only_failed_attempts(self):
        db = self.FakeDatabase()
        with patch.object(auth, "_db", return_value=db):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(auth._rate_limit(self._request(), "tester", "login"))
        self.assertEqual(caught.exception.status_code, 429)
        self.assertIn("success = false", db.query)
        self.assertEqual(db.args[2], "login")




class NetworkDiagnosticsTests(unittest.TestCase):
    def _request(self, headers):
        return Request({
            "type": "http",
            "http_version": "1.1",
            "method": "GET",
            "scheme": "https",
            "path": "/api/v1/network/ip",
            "raw_path": b"/api/v1/network/ip",
            "query_string": b"",
            "headers": [(key.lower().encode(), value.encode()) for key, value in headers.items()],
            "client": ("10.0.0.9", 12345),
            "server": ("api.example.com", 443),
        })

    def test_uses_forwarded_public_client_ip(self):
        from backend.main import _public_client_ip
        request = self._request({"x-forwarded-for": "8.8.8.8, 10.0.0.2"})
        self.assertEqual(_public_client_ip(request), "8.8.8.8")

    def test_ignores_private_or_invalid_forwarded_ip(self):
        from backend.main import _public_client_ip
        request = self._request({"x-forwarded-for": "192.168.1.4", "cf-connecting-ip": "1.1.1.1"})
        self.assertEqual(_public_client_ip(request), "1.1.1.1")

    def test_prefers_connection_ip_over_forwarded_header(self):
        from backend.main import _public_client_ip
        request = self._request({"x-forwarded-for": "8.8.8.8"})
        request.scope["client"] = ("1.1.1.1", 12345)
        self.assertEqual(_public_client_ip(request), "1.1.1.1")

    def test_normalizes_ipwho_and_geojs_results(self):
        from backend.main import _normalize_geo
        data = _normalize_geo("8.8.8.8", {
            "success": True, "ip": "8.8.8.8", "type": "IPv4",
            "country": "United States", "city": "Mountain View",
            "connection": {"isp": "Google", "asn": 15169},
            "timezone": {"id": "America/Los_Angeles"},
        }, {
            "accuracy": 20, "organization_name": "Google LLC",
            "latitude": "37.4", "longitude": "-122.0",
        })
        self.assertEqual(data["ip"], "8.8.8.8")
        self.assertEqual(data["connection"]["asn"], 15169)
        self.assertEqual(data["latitude"], "37.4")
        self.assertEqual(data["sources"], ["IPWho.is", "GeoJS"])



class ReverseLocationNormalizationTests(unittest.TestCase):
    def test_returns_area_names_without_street_level_data(self):
        from backend.main import normalize_reverse_location
        result = normalize_reverse_location({
            "type": "administrative",
            "address": {
                "road": "Hidden Street",
                "house_number": "17",
                "suburb": "Central Quarter",
                "city": "Example City",
                "state": "Example Region",
                "country": "Example Country",
                "country_code": "xx",
            },
        })
        self.assertEqual(result["city"], "Example City")
        self.assertEqual(result["district"], "Central Quarter")
        self.assertNotIn("road", result)
        self.assertNotIn("house_number", result)


class SupportValidationTests(unittest.TestCase):
    def test_subject_and_message_limits(self):
        from backend.support import clean_subject, clean_message
        self.assertEqual(clean_subject("  Login   issue "), "Login issue")
        self.assertEqual(clean_message("  I cannot enter my account.  "), "I cannot enter my account.")
        with self.assertRaises(HTTPException):
            clean_subject("hey")
        with self.assertRaises(HTTPException):
            clean_message("short")

    def test_only_supported_raster_image_signatures_are_accepted(self):
        from backend.support import detect_image_type
        self.assertEqual(detect_image_type(b"\xff\xd8\xffsample")[0], "image/jpeg")
        self.assertEqual(detect_image_type(b"\x89PNG\r\n\x1a\nsample")[0], "image/png")
        self.assertEqual(detect_image_type(b"RIFF0000WEBPsample")[0], "image/webp")
        with self.assertRaises(HTTPException):
            detect_image_type(b"<svg xmlns='http://www.w3.org/2000/svg'></svg>")

    def test_support_operator_roles(self):
        from backend.support import is_support_operator
        self.assertTrue(is_support_operator({"role": "admin"}))
        self.assertTrue(is_support_operator({"role": "developer"}))
        self.assertFalse(is_support_operator({"role": "member"}))
        self.assertFalse(is_support_operator({"role": "vip"}))

    def test_ticket_patch_rejects_invalid_status_and_extra_fields(self):
        from backend.support import TicketUpdateBody
        self.assertEqual(TicketUpdateBody(status="in_progress").status, "in_progress")
        with self.assertRaises(ValidationError):
            TicketUpdateBody(status="secret")
        with self.assertRaises(ValidationError):
            TicketUpdateBody(status="open", owner_id="someone")

if __name__ == "__main__":
    unittest.main()


class SiteAuditSafetyTests(unittest.TestCase):
    def test_site_audit_requires_explicit_authorization_and_rejects_extra_fields(self):
        with self.assertRaises(ValidationError):
            SiteAuditRequest(url="https://example.com")
        with self.assertRaises(ValidationError):
            SiteAuditRequest(url="https://example.com", authorized=True, crawl=True)
        self.assertTrue(SiteAuditRequest(url="https://example.com", authorized=True).authorized)

    def test_cloudflare_and_captcha_signals_are_detected_from_visible_response(self):
        result = detect_site_signals(
            {
                "Server": "cloudflare",
                "CF-Ray": "abc123",
                "Set-Cookie": "__cf_bm=test",
            },
            '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js"></script>'
            '<div class="cf-turnstile"></div>'
            '<script src="https://www.google.com/recaptcha/api.js"></script>'
        )
        self.assertTrue(result["cloudflare"]["detected"])
        self.assertEqual(result["waf"]["name"], "Cloudflare")
        self.assertIn("Cloudflare Turnstile", result["captcha"]["providers"])
        self.assertIn("Google reCAPTCHA", result["captcha"]["providers"])

    def test_audit_headers_generate_configuration_findings_without_claiming_exploits(self):
        checks = build_site_audit_checks(
            "https://example.com/",
            {"access-control-allow-origin": "*", "server": "ExampleServer/1.2"},
            ["session=abc"],
            {"version": "TLSv1.3", "cipher": "TLS_AES_128_GCM_SHA256"},
        )
        by_name = {item["name"]: item for item in checks}
        self.assertEqual(by_name["HTTPS bağlantısı"]["status"], "pass")
        self.assertEqual(by_name["CORS kapsamı"]["status"], "warning")
        self.assertEqual(by_name["TLS protokolü"]["status"], "pass")
        self.assertEqual(by_name["Content-Security-Policy"]["status"], "warning")


class GlobalApiRateLimitTests(unittest.TestCase):
    def test_global_api_rate_limit_blocks_after_configured_request_count(self):
        from backend import main as api_main

        async def exercise():
            previous_limit = api_main.GLOBAL_API_RATE_LIMIT
            api_main.GLOBAL_API_RATE_LIMIT = 2
            api_main.GLOBAL_API_REQUESTS.clear()
            api_main.LAST_GLOBAL_API_PRUNE = 0.0
            try:
                self.assertTrue(await api_main._consume_global_api_slot("198.51.100.10"))
                self.assertTrue(await api_main._consume_global_api_slot("198.51.100.10"))
                self.assertFalse(await api_main._consume_global_api_slot("198.51.100.10"))
                self.assertTrue(await api_main._consume_global_api_slot("198.51.100.11"))
            finally:
                api_main.GLOBAL_API_RATE_LIMIT = previous_limit
                api_main.GLOBAL_API_REQUESTS.clear()
                api_main.LAST_GLOBAL_API_PRUNE = 0.0

        asyncio.run(exercise())
