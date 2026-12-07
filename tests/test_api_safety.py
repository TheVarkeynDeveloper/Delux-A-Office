import asyncio
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from starlette.requests import Request

from backend import auth
from pydantic import ValidationError

from backend.auth import LoginBody, RoleChangeBody
from backend.main import InspectRequest, evaluate_headers, validate_public_url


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


if __name__ == "__main__":
    unittest.main()
