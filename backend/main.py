"""Delux Hack Tools read-only inspection API.

The inspection endpoint performs one bounded HTTP GET request per redirect hop.
It never submits forms, authenticates, crawls pages, scans ports, or downloads
response bodies. It is intended only for URLs the caller owns or is authorized
to assess. Public-address DNS pinning blocks private-network/metadata targets.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import socket
import ssl
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from urllib.parse import quote, urljoin, urlsplit, urlunsplit

import aiohttp
from fastapi import FastAPI, HTTPException, Request, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from backend.auth import router as auth_router, init_auth, close_auth, current_user, database_ready
from backend.support import router as support_router, init_support
from backend.database_files import router as database_files_router, init_database_files
from backend.username_search import router as username_search_router
from backend.python_analyzer import router as python_analyzer_router
from backend.anonymous_chat import router as anonymous_chat_router, init_anonymous_chat
from backend.anonymous_voice import router as anonymous_voice_router, init_anonymous_voice
from backend.watch_party import router as watch_party_router, init_watch_party
from backend.watch_party_discovery import router as watch_party_discovery_router, init_watch_party_discovery
from backend.game_lab import router as game_lab_router, init_game_lab
from backend.telegram_control import router as telegram_control_router, init_telegram
from backend.vpn_control import router as vpn_control_router
from backend.proxy_control import router as proxy_control_router
from backend.ai_assistant import router as ai_assistant_router
from backend.logo_lab import router as logo_lab_router
from backend.insta_trace import router as insta_trace_router, init_insta_trace, start_insta_trace_worker, stop_insta_trace_worker
from backend.texture_studio import router as texture_studio_router, init_texture_studio

APP_VERSION = "1.0.0"
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "https://deluxhacktools.onrender.com").rstrip("/")
ALLOWED_PORTS = {80, 443}
MAX_REDIRECTS = 3
RATE_LIMIT = 8
RATE_WINDOW_SECONDS = 60
CLIENT_REQUESTS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = asyncio.Lock()
LAST_RATE_PRUNE = 0.0

GLOBAL_API_RATE_LIMIT = 180
GLOBAL_API_RATE_WINDOW_SECONDS = 60
MAX_API_BODY_BYTES = 6 * 1024 * 1024
MAX_TEXTURE_PROJECT_BODY_BYTES = 16 * 1024 * 1024
MAX_TEXTURE_ASSET_BODY_BYTES = 16 * 1024 * 1024
GLOBAL_API_REQUESTS: dict[str, deque[float]] = defaultdict(deque)
GLOBAL_API_RATE_LOCK = asyncio.Lock()
LAST_GLOBAL_API_PRUNE = 0.0

NETWORK_LOOKUP_CACHE: dict[str, tuple[float, dict]] = {}
NETWORK_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
NETWORK_RATE_LOCK = asyncio.Lock()
NETWORK_CACHE_TTL = 600
MAX_SPEED_DOWNLOAD_BYTES = 4 * 1024 * 1024
MAX_SPEED_UPLOAD_BYTES = 4 * 1024 * 1024
SPEED_CHUNK_BYTES = 64 * 1024
REVERSE_LOCATION_CACHE: dict[str, tuple[float, dict]] = {}
REVERSE_LOCATION_LOCK = asyncio.Lock()
REVERSE_LAST_REQUEST = 0.0
REVERSE_CACHE_TTL = 24 * 60 * 60

app = FastAPI(
    title="Delux Hack Tools API",
    version=APP_VERSION,
    description="Delux platform API with persistent account authentication and read-only web security inspection.",
    docs_url=None,
    redoc_url=None,
)
app.include_router(auth_router)
app.include_router(support_router)
app.include_router(database_files_router)
app.include_router(username_search_router)
app.include_router(python_analyzer_router)
app.include_router(anonymous_chat_router)
app.include_router(anonymous_voice_router)
app.include_router(watch_party_router)
app.include_router(watch_party_discovery_router)
app.include_router(game_lab_router)
app.include_router(telegram_control_router)
app.include_router(vpn_control_router)
app.include_router(proxy_control_router)
app.include_router(ai_assistant_router)
app.include_router(logo_lab_router)
app.include_router(insta_trace_router)
app.include_router(texture_studio_router)


@app.on_event("startup")
async def startup_auth_database():
    await init_auth()
    await init_support()
    await init_database_files()
    await init_anonymous_chat()
    await init_anonymous_voice()
    await init_watch_party()
    await init_watch_party_discovery()
    await init_game_lab()
    await init_telegram()
    await init_insta_trace()
    await init_texture_studio()
    start_insta_trace_worker()


@app.on_event("shutdown")
async def shutdown_auth_database():
    await stop_insta_trace_worker()
    await close_auth()


app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)



async def _consume_global_api_slot(client_key: str) -> bool:
    """Bound API request rates per observed client IP within this process."""
    global LAST_GLOBAL_API_PRUNE
    now = time.monotonic()
    async with GLOBAL_API_RATE_LOCK:
        if now - LAST_GLOBAL_API_PRUNE > 300:
            for old_key, old_requests in list(GLOBAL_API_REQUESTS.items()):
                while old_requests and now - old_requests[0] > GLOBAL_API_RATE_WINDOW_SECONDS:
                    old_requests.popleft()
                if not old_requests:
                    GLOBAL_API_REQUESTS.pop(old_key, None)
            LAST_GLOBAL_API_PRUNE = now

        bucket = GLOBAL_API_REQUESTS[client_key]
        while bucket and now - bucket[0] > GLOBAL_API_RATE_WINDOW_SECONDS:
            bucket.popleft()
        if len(bucket) >= GLOBAL_API_RATE_LIMIT:
            return False
        bucket.append(now)

        if len(GLOBAL_API_REQUESTS) > 8192:
            cutoff = now - GLOBAL_API_RATE_WINDOW_SECONDS
            for old_key, old_requests in list(GLOBAL_API_REQUESTS.items()):
                while old_requests and old_requests[0] < cutoff:
                    old_requests.popleft()
                if not old_requests:
                    GLOBAL_API_REQUESTS.pop(old_key, None)
    return True


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = None
    if request.url.path.startswith("/api/"):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                body_limit = (
                    MAX_TEXTURE_PROJECT_BODY_BYTES
                    if request.method == "POST" and request.url.path == "/api/v1/texture-studio/projects"
                    else MAX_TEXTURE_ASSET_BODY_BYTES
                    if request.method == "POST" and request.url.path == "/api/v1/texture-studio/assets"
                    else MAX_API_BODY_BYTES
                )
                if int(content_length) > body_limit:
                    response = JSONResponse(
                        {"detail": "İstek gövdesi boyut sınırını aşıyor."},
                        status_code=413,
                    )
            except ValueError:
                response = JSONResponse(
                    {"detail": "İstek boyutu başlığı geçersiz."},
                    status_code=400,
                )

        client_key = request.client.host if request.client and request.client.host else None
        if response is None and client_key:
            if not await _consume_global_api_slot(client_key):
                response = JSONResponse(
                    {"detail": "API istek sınırına ulaşıldı. Bir dakika sonra tekrar dene."},
                    status_code=429,
                    headers={"Retry-After": str(GLOBAL_API_RATE_WINDOW_SECONDS)},
                )

    if response is None:
        response = await call_next(request)

    response.headers["Accept-CH"] = "Sec-CH-UA-Model, Sec-CH-UA-Platform, Sec-CH-UA-Mobile"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(self), geolocation=()"
    response.headers["Strict-Transport-Security"] = "max-age=31536000"
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, max-age=0"
        response.headers["Pragma"] = "no-cache"
    return response


class InspectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(min_length=8, max_length=2048)
    authorized: bool


class SiteAuditRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(min_length=8, max_length=2048)
    authorized: bool


MAX_AUDIT_HTML_BYTES = 512 * 1024


def _site_audit_display_url(value: str) -> str:
    parsed = urlsplit(value)
    # Query strings and fragments are omitted so tokens in URLs never enter the report.
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path or "/", "", ""))


def detect_site_signals(headers: dict[str, str], html_text: str) -> dict:
    values = {str(key).lower(): str(value).lower() for key, value in headers.items()}
    body = (html_text or "").lower()
    cookies = values.get("set-cookie", "")
    cloudflare_evidence = []
    if "cloudflare" in values.get("server", ""):
        cloudflare_evidence.append("Server başlığında Cloudflare")
    for key in ("cf-ray", "cf-cache-status", "cf-mitigated"):
        if values.get(key):
            cloudflare_evidence.append(key)
    if any(marker in cookies for marker in ("__cf_bm", "cf_clearance", "_cfuvid")):
        cloudflare_evidence.append("Cloudflare cookie işareti")
    if "cdn-cgi/challenge-platform" in body or "challenges.cloudflare.com" in body:
        cloudflare_evidence.append("Cloudflare challenge kaynak işareti")

    waf_name = None
    waf_evidence = []
    if cloudflare_evidence:
        waf_name = "Cloudflare"
        waf_evidence = cloudflare_evidence
    elif values.get("x-sucuri-id") or values.get("x-sucuri-cache"):
        waf_name = "Sucuri"
        waf_evidence = ["Sucuri yanıt başlığı"]
    elif values.get("x-iinfo") or "incap_ses" in cookies or "visid_incap" in cookies:
        waf_name = "Imperva"
        waf_evidence = ["Imperva yanıt/cookie işareti"]
    elif "akamai" in values.get("server", "") or "akamai" in values.get("x-cache", ""):
        waf_name = "Akamai (CDN/WAF işareti)"
        waf_evidence = ["Akamai sunucu/önbellek başlığı"]
    elif values.get("x-cdn") or values.get("x-cache"):
        waf_name = "CDN/proxy işareti"
        waf_evidence = ["CDN/önbellek yanıt başlığı"]

    captcha_providers = []
    if any(marker in body for marker in (
        "challenges.cloudflare.com/turnstile", "cf-turnstile", "data-sitekey"
    )):
        if "Cloudflare Turnstile" not in captcha_providers and (
            "challenges.cloudflare.com/turnstile" in body or "cf-turnstile" in body
        ):
            captcha_providers.append("Cloudflare Turnstile")
    if any(marker in body for marker in (
        "google.com/recaptcha", "g-recaptcha", "grecaptcha"
    )):
        captcha_providers.append("Google reCAPTCHA")
    if any(marker in body for marker in (
        "hcaptcha.com/1/api.js", "h-captcha", "hcaptcha"
    )):
        captcha_providers.append("hCaptcha")
    if not captcha_providers and "captcha" in body:
        captcha_providers.append("Genel CAPTCHA metni/işareti")

    return {
        "cloudflare": {
            "detected": bool(cloudflare_evidence),
            "confidence": "Yüksek" if any(item in cloudflare_evidence for item in ("cf-ray", "Server başlığında Cloudflare")) else ("Orta" if cloudflare_evidence else "Tespit edilemedi"),
            "evidence": cloudflare_evidence,
        },
        "waf": {
            "detected": bool(waf_name),
            "name": waf_name or "Yanıtta belirgin WAF/CDN imzası bulunamadı",
            "evidence": waf_evidence,
        },
        "captcha": {
            "detected": bool(captcha_providers),
            "providers": captcha_providers,
            "scope": "Yalnızca istenen HTML yanıtında görünen istemci tarafı işaretleri.",
        },
    }


def build_site_audit_checks(
    final_url: str,
    headers: dict[str, str],
    cookie_headers: list[str],
    tls_info: dict | None,
) -> list[dict]:
    values = {str(key).lower(): str(value) for key, value in headers.items()}
    checks = []

    def add(name: str, status: str, severity: str, detail: str, recommendation: str):
        checks.append({
            "name": name,
            "status": status,
            "severity": severity,
            "detail": detail,
            "recommendation": recommendation,
        })

    https = urlsplit(final_url).scheme == "https"
    add(
        "HTTPS bağlantısı",
        "pass" if https else "warning",
        "high" if not https else "info",
        "Hedef HTTPS üzerinden yanıt verdi." if https else "Hedef HTTP üzerinden yanıt verdi; trafik şifrelenmiyor.",
        "Giriş ve hassas veri taşıyan tüm sayfalarda HTTPS kullan ve HTTP'yi HTTPS'e yönlendir.",
    )

    hsts = values.get("strict-transport-security")
    if https:
        add(
            "Strict-Transport-Security",
            "pass" if hsts else "warning",
            "info" if hsts else "medium",
            "HSTS başlığı bulundu." if hsts else "HTTPS yanıtında HSTS başlığı bulunamadı.",
            "Uygun bir max-age değeriyle HSTS ekle; alt alan adlarını dahil etmeden önce yapılandırmayı doğrula.",
        )
    else:
        add("Strict-Transport-Security", "not_applicable", "info", "Hedef HTTPS kullanmadığı için HSTS değerlendirilemedi.", "Önce HTTPS'i etkinleştir.")

    csp = values.get("content-security-policy", "")
    if not csp:
        add("Content-Security-Policy", "warning", "medium", "CSP başlığı bulunamadı.", "Uygulamanın kaynaklarına uygun bir Content-Security-Policy tanımla.")
    elif "'unsafe-eval'" in csp.lower() or "'unsafe-inline'" in csp.lower():
        add("Content-Security-Policy", "warning", "low", "CSP mevcut ancak unsafe-inline/unsafe-eval gibi gevşek yönergeler içeriyor.", "Mümkünse nonce/hash tabanlı yönergelere geç ve gevşek kaynak izinlerini azalt.")
    else:
        add("Content-Security-Policy", "pass", "info", "CSP başlığı bulundu.", "Kaynak izinlerini uygulama ihtiyaçlarına göre düzenli olarak gözden geçir.")

    for header, label, recommendation in (
        ("x-content-type-options", "X-Content-Type-Options", "nosniff değerini ayarla."),
        ("referrer-policy", "Referrer-Policy", "Uygun bir Referrer-Policy değeri belirle."),
        ("permissions-policy", "Permissions-Policy", "Kullanılmayan tarayıcı özelliklerini sınırla."),
    ):
        present = bool(values.get(header))
        add(label, "pass" if present else "warning", "info" if present else "low",
            f"{label} başlığı bulundu." if present else f"{label} başlığı bulunamadı.", recommendation)

    x_frame = values.get("x-frame-options")
    csp_frames = "frame-ancestors" in csp.lower()
    if x_frame or csp_frames:
        add("Çerçeveleme koruması", "pass", "info", "X-Frame-Options veya CSP frame-ancestors yönergesi bulundu.", "İzin verilen üst çerçeveleri yalnızca ihtiyaç duyulan kaynaklarla sınırla.")
    else:
        add("Çerçeveleme koruması", "warning", "low", "X-Frame-Options ve CSP frame-ancestors işareti bulunamadı.", "Clickjacking riskini azaltmak için CSP frame-ancestors veya X-Frame-Options yapılandır.")

    allow_origin = values.get("access-control-allow-origin", "").strip()
    allow_credentials = values.get("access-control-allow-credentials", "").strip().lower()
    if allow_origin == "*":
        add("CORS kapsamı", "warning", "medium", "Yanıt Access-Control-Allow-Origin: * döndürüyor. Bu tek başına güvenlik açığı olduğunu kanıtlamaz.", "Hassas yanıtları yalnızca gerekli origin'lere aç; herkese açık kaynaklarda wildcard kullanımını bilinçli değerlendir.")
    elif allow_origin:
        add("CORS kapsamı", "info", "info", f"Yanıtta CORS origin değeri görüldü: {allow_origin[:180]}.", "İzin verilen origin listesinin beklenen alan adlarıyla sınırlı olduğunu doğrula.")
    else:
        add("CORS kapsamı", "pass", "info", "Bu GET yanıtında Access-Control-Allow-Origin başlığı bulunamadı.", "CORS davranışı Origin başlığıyla yapılan ayrı tarayıcı testi olmadan bütünüyle doğrulanamaz.")
    if allow_origin == "*" and allow_credentials == "true":
        add("CORS credentials kombinasyonu", "info", "info", "Wildcard origin ve credentials=true birlikte gönderiliyor; modern tarayıcılar bu kombinasyonu credential'lı yanıtlar için kabul etmez.", "CORS politikasını uygulamanın gerçek ihtiyaçlarına göre kontrol et.")

    server = values.get("server") or values.get("x-powered-by")
    if server:
        add("Sunucu teknolojisi açıklaması", "warning", "low", f"Yanıt teknolojiyi belirten bir başlık içeriyor: {server[:160]}.", "Gereksiz ürün/sürüm ayrıntılarını yanıt başlıklarından kaldır.")
    else:
        add("Sunucu teknolojisi açıklaması", "pass", "info", "İncelenen yanıtta belirgin Server/X-Powered-By değeri yok.", "Diğer hata sayfalarının ve alt alan adlarının da aynı davranışı kullandığını ayrıca kontrol et.")

    if tls_info:
        version = str(tls_info.get("version") or "")
        outdated = version in {"TLSv1", "TLSv1.0", "TLSv1.1", "SSLv3", "SSLv2"}
        add("TLS protokolü", "warning" if outdated else "pass", "high" if outdated else "info",
            f"Bağlantıda {version or 'bilinmeyen TLS sürümü'} görüşüldü.",
            "TLS 1.2 veya TLS 1.3 kullan; eski protokolleri devre dışı bırak.")
    elif https:
        add("TLS protokolü", "info", "info", "TLS ayrıntısı bağlantı yanıtından alınamadı.", "Sertifika ve protokol ayrıntılarını ayrı bir TLS testinde doğrula.")

    if cookie_headers:
        cookie_issues = []
        for index, cookie in enumerate(cookie_headers, 1):
            lower = cookie.lower()
            missing = []
            if https and "secure" not in lower:
                missing.append("Secure")
            if "httponly" not in lower:
                missing.append("HttpOnly")
            if "samesite=" not in lower:
                missing.append("SameSite")
            if missing:
                cookie_issues.append(f"Çerez {index}: {', '.join(missing)} eksik")
        add("Cookie güvenlik bayrakları", "warning" if cookie_issues else "pass", "low" if cookie_issues else "info",
            "; ".join(cookie_issues) if cookie_issues else "Yanıttaki tüm Set-Cookie değerlerinde temel güvenlik bayrakları görüldü.",
            "Oturum çerezlerinde Secure, HttpOnly ve uygun SameSite değerlerini kullan. Her çerez için gereklilik farklı olabilir.")
    else:
        add("Cookie güvenlik bayrakları", "info", "info", "İncelenen yanıtta Set-Cookie başlığı yok.", "Oturum açılmış sayfalar incelenmediği için kimlik doğrulama çerezleri hakkında sonuç çıkarılamaz.")

    return checks


async def _site_audit_event_stream(initial_url: str):
    def event(payload: dict) -> str:
        return json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"

    try:
        parsed = urlsplit(initial_url)
        host = parsed.hostname
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        yield event({"type": "progress", "percent": 1, "stage": "Adres biçimi ve izin kapsamı doğrulandı."})

        yield event({"type": "progress", "percent": 7, "stage": "DNS A/AAAA kayıtları çözümleniyor."})
        dns_resolver = PublicOnlyResolver()
        dns_records = await dns_resolver.resolve(host, port)
        dns_addresses = []
        for record in dns_records:
            address = record.get("host")
            family = "IPv6" if record.get("family") == socket.AF_INET6 else "IPv4"
            item = {"address": address, "type": family}
            if item not in dns_addresses:
                dns_addresses.append(item)
        yield event({"type": "progress", "percent": 19, "stage": "DNS çözümlemesi tamamlandı; özel ağ hedefi reddedildi."})

        yield event({"type": "progress", "percent": 22, "stage": "Sınırlı HTTP GET isteği gönderiliyor."})
        current_url = initial_url
        redirect_chain = []
        final_status = None
        response_headers = {}
        cookie_headers = []
        tls_info = None
        html_text = ""
        html_truncated = False
        response_content_type = ""
        timeout = aiohttp.ClientTimeout(total=12, connect=5, sock_read=6)
        connector = aiohttp.TCPConnector(
            resolver=PublicOnlyResolver(),
            use_dns_cache=False,
            ssl=ssl.create_default_context(),
            limit=1,
        )
        async with aiohttp.ClientSession(
            connector=connector,
            timeout=timeout,
            trust_env=False,
            cookie_jar=aiohttp.DummyCookieJar(),
            headers={"User-Agent": "Delux-Site-Security-Auditor/1.0", "Accept": "text/html,application/xhtml+xml,*/*;q=0.5"},
        ) as session:
            while True:
                current_url = validate_public_url(current_url)
                async with session.get(current_url, allow_redirects=False) as response:
                    final_status = response.status
                    location = response.headers.get("Location")
                    if final_status in {301, 302, 303, 307, 308} and location:
                        if len(redirect_chain) >= MAX_REDIRECTS:
                            raise ValueError("Yönlendirme sınırı aşıldı.")
                        redirect_chain.append({
                            "status": final_status,
                            "url": _site_audit_display_url(current_url),
                        })
                        current_url = urljoin(current_url, location)
                        continue

                    response_headers = {key.lower(): value[:1000] for key, value in response.headers.items()}
                    cookie_headers = [value[:2000] for value in response.headers.getall("Set-Cookie", [])[:20]]
                    tls_info = safe_tls_info(response)
                    response_content_type = response.headers.get("Content-Type", "")[:180]
                    if "text/html" in response_content_type.lower() or "application/xhtml+xml" in response_content_type.lower():
                        collected = bytearray()
                        async for chunk in response.content.iter_chunked(16 * 1024):
                            remaining = MAX_AUDIT_HTML_BYTES - len(collected)
                            if remaining <= 0:
                                html_truncated = True
                                break
                            collected.extend(chunk[:remaining])
                            if len(chunk) > remaining or len(collected) >= MAX_AUDIT_HTML_BYTES:
                                html_truncated = True
                                break
                        charset = response.charset or "utf-8"
                        html_text = bytes(collected).decode(charset, errors="replace")
                    break

        yield event({"type": "progress", "percent": 44, "stage": "HTTP yanıtı ve yönlendirme zinciri alındı."})
        yield event({"type": "progress", "percent": 58, "stage": "TLS oturum bilgisi ve sertifika yanıtı incelendi."})

        headers_for_checks = dict(response_headers)
        if cookie_headers:
            headers_for_checks["set-cookie"] = "; ".join(cookie_headers)
        checks = build_site_audit_checks(current_url, headers_for_checks, cookie_headers, tls_info)
        yield event({"type": "progress", "percent": 75, "stage": "Güvenlik başlıkları, CORS ve cookie ayarları değerlendirildi."})

        signals = detect_site_signals(headers_for_checks, html_text)
        yield event({"type": "progress", "percent": 88, "stage": "Cloudflare/WAF ve görünen CAPTCHA işaretleri kontrol edildi."})

        findings = [item for item in checks if item["status"] == "warning"]
        high_count = sum(1 for item in findings if item["severity"] == "high")
        medium_count = sum(1 for item in findings if item["severity"] == "medium")
        if high_count:
            risk_level = "HIGH"
        elif medium_count:
            risk_level = "MEDIUM"
        elif findings:
            risk_level = "LOW"
        else:
            risk_level = "NO_OBVIOUS_CONFIG_ISSUES"
        score = evaluate_headers(headers_for_checks)[1]
        result = {
            "target": _site_audit_display_url(initial_url),
            "final_url": _site_audit_display_url(current_url),
            "status_code": final_status,
            "redirects": redirect_chain,
            "redirect_count": len(redirect_chain),
            "dns": dns_addresses,
            "content_type": response_content_type,
            "html_inspected_bytes": len(html_text.encode("utf-8", errors="ignore")),
            "html_truncated": html_truncated,
            "tls": tls_info,
            "header_score": score,
            "checks": checks,
            "findings": findings,
            "finding_counts": {
                "high": high_count,
                "medium": medium_count,
                "low": sum(1 for item in findings if item["severity"] == "low"),
            },
            "risk_level": risk_level,
            "signals": signals,
            "headers": {
                key: value for key, value in response_headers.items()
                if key not in {"set-cookie", "www-authenticate"}
            },
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "scope": {
                "method": "GET only",
                "redirect_limit": MAX_REDIRECTS,
                "html_limit_bytes": MAX_AUDIT_HTML_BYTES,
                "authenticated_pages": False,
                "forms_submitted": False,
                "ports_scanned": False,
                "payloads_sent": False,
                "note": "Bu rapor dışarıdan görülen sınırlı yapılandırma işaretlerini gösterir; uygulama açıklarını sömüren veya kodu test eden tam kapsamlı pentest değildir.",
            },
        }
        yield event({"type": "progress", "percent": 100, "stage": "Rapor oluşturuldu; tarama tamamlandı."})
        yield event({"type": "result", "data": result})
    except HTTPException as exc:
        yield event({"type": "error", "message": exc.detail})
    except asyncio.TimeoutError:
        yield event({"type": "error", "message": "Hedef yanıt vermedi veya zaman aşımına uğradı."})
    except (aiohttp.ClientError, OSError, ssl.SSLError, ValueError) as exc:
        message = str(exc)
        if "Özel veya yerel" in message or "Genel erişime" in message:
            message = "Özel veya yerel ağ adreslerine erişim güvenlik nedeniyle engellendi."
        elif "yönlendirme" in message.lower():
            message = "Yönlendirme sınırı aşıldı."
        else:
            message = "Hedefe güvenli HTTP/TLS bağlantısı kurulamadı."
        yield event({"type": "error", "message": message})


@app.post("/api/v1/site-audit")
async def site_security_audit(request: Request, payload: SiteAuditRequest, user=Depends(current_user)):
    if payload.authorized is not True:
        raise HTTPException(status_code=403, detail="Yalnızca açıkça izin verilen hedefler kontrol edilebilir.")
    current_url = validate_public_url(payload.url)
    await _enforce_network_limit(request, "site-audit", limit=3, window=60)
    return StreamingResponse(
        _site_audit_event_stream(current_url),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no", "Pragma": "no-cache"},
    )


class PublicOnlyResolver(aiohttp.abc.AbstractResolver):
    """Resolve hostnames once and return only globally routable addresses."""

    async def resolve(self, host: str, port: int = 0, family: int = socket.AF_UNSPEC):
        loop = asyncio.get_running_loop()
        try:
            records = await loop.getaddrinfo(
                host, port, family=family, type=socket.SOCK_STREAM
            )
        except socket.gaierror as exc:
            raise OSError("Host adı çözümlenemedi.") from exc

        results = []
        seen = set()
        for fam, socktype, proto, _canonname, sockaddr in records:
            address = sockaddr[0].split("%", 1)[0]
            try:
                parsed = ipaddress.ip_address(address)
            except ValueError:
                continue
            if not parsed.is_global:
                raise OSError("Özel veya yerel ağ adreslerine erişim engellendi.")
            marker = (str(parsed), fam)
            if marker in seen:
                continue
            seen.add(marker)
            results.append({
                "hostname": host,
                "host": str(parsed),
                "port": port,
                "family": fam,
                "proto": proto,
                "flags": 0,
            })
        if not results:
            raise OSError("Genel erişime açık IP adresi bulunamadı.")
        return results

    async def close(self):
        return None


def validate_public_url(raw_url: str) -> str:
    try:
        parsed = urlsplit(raw_url.strip())
        scheme = parsed.scheme.lower()
        host = parsed.hostname
        port = parsed.port if parsed.port is not None else (443 if scheme == "https" else 80)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Geçersiz URL biçimi.") from exc

    if scheme not in {"http", "https"} or not host:
        raise HTTPException(status_code=400, detail="Yalnızca http:// veya https:// adresleri kabul edilir.")
    if parsed.username or parsed.password:
        raise HTTPException(status_code=400, detail="URL içinde kullanıcı bilgisi kullanılamaz.")
    if port not in ALLOWED_PORTS or (scheme == "http" and port != 80) or (scheme == "https" and port != 443):
        raise HTTPException(status_code=400, detail="Yalnızca standart HTTP/HTTPS portları kabul edilir.")

    host = host.rstrip(".").lower()
    if host in {"localhost", "metadata.google.internal"} or host.endswith((".localhost", ".local", ".internal", ".home", ".lan", ".test", ".onion")):
        raise HTTPException(status_code=400, detail="Yerel veya özel alan adları kabul edilmez.")
    try:
        ip_value = ipaddress.ip_address(host)
    except ValueError:
        try:
            host = host.encode("idna").decode("ascii")
        except UnicodeError as exc:
            raise HTTPException(status_code=400, detail="Alan adı biçimi geçersiz.") from exc
        if "." not in host or len(host) > 253:
            raise HTTPException(status_code=400, detail="Geçerli bir genel alan adı gir.")
    else:
        if not ip_value.is_global:
            raise HTTPException(status_code=400, detail="Özel veya yerel IP adreslerine erişim engellendi.")

    return urlunsplit((scheme, host if ":" not in host else "[" + host + "]", parsed.path or "/", parsed.query, ""))


async def enforce_rate_limit(request: Request) -> None:
    global LAST_RATE_PRUNE
    client = request.client.host if request.client else "unknown"
    now = time.monotonic()
    async with RATE_LOCK:
        if now - LAST_RATE_PRUNE > 600:
            for key, requests in list(CLIENT_REQUESTS.items()):
                while requests and now - requests[0] > RATE_WINDOW_SECONDS:
                    requests.popleft()
                if not requests:
                    CLIENT_REQUESTS.pop(key, None)
            LAST_RATE_PRUNE = now
        bucket = CLIENT_REQUESTS[client]
        while bucket and now - bucket[0] > RATE_WINDOW_SECONDS:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT:
            raise HTTPException(status_code=429, detail="İstek sınırına ulaşıldı. Bir dakika sonra tekrar dene.")
        bucket.append(now)


def evaluate_headers(headers: dict[str, str]) -> tuple[list[dict], int, list[str]]:
    values = {key.lower(): value for key, value in headers.items()}
    definitions = [
        ("Strict-Transport-Security", "https üzerinde tarayıcıya HTTPS kullanmasını söyler.", "Yüksek"),
        ("Content-Security-Policy", "İçerik kaynaklarını sınırlandırmaya yardımcı olur.", "Yüksek"),
        ("X-Content-Type-Options", "MIME türü tahminini kapatır.", "Orta"),
        ("X-Frame-Options", "Sayfanın çerçeve içinde açılmasını sınırlar.", "Orta"),
        ("Referrer-Policy", "Referrer bilgisinin paylaşımını sınırlar.", "Orta"),
        ("Permissions-Policy", "Tarayıcı özelliklerine erişimi sınırlar.", "Orta"),
    ]
    checks = []
    for name, explanation, importance in definitions:
        present = bool(values.get(name.lower()))
        checks.append({
            "name": name,
            "present": present,
            "importance": importance,
            "detail": explanation if present else "Yanıtta bu başlık bulunamadı; uygulama ihtiyacı ayrıca değerlendirilmelidir.",
        })
    score = round(sum(100 / len(checks) for item in checks if item["present"]))
    set_cookie = values.get("set-cookie", "")
    cookie_flags = []
    if set_cookie:
        for flag in ("Secure", "HttpOnly", "SameSite"):
            if flag.lower() in set_cookie.lower():
                cookie_flags.append(flag)
    return checks, min(score, 100), cookie_flags


def safe_tls_info(response: aiohttp.ClientResponse) -> dict | None:
    connection = response.connection
    transport = connection.transport if connection else None
    ssl_object = transport.get_extra_info("ssl_object") if transport else None
    if not ssl_object:
        return None
    try:
        cipher = ssl_object.cipher()
        cert = ssl_object.getpeercert() or {}
        return {
            "version": ssl_object.version(),
            "cipher": cipher[0] if cipher else "Bilinmiyor",
            "expires": cert.get("notAfter"),
        }
    except (ValueError, OSError):
        return {"version": ssl_object.version(), "cipher": "Bilinmiyor", "expires": None}


@app.get("/health")
async def health():
    if not await database_ready():
        raise HTTPException(status_code=503, detail="Hesap veritabanı hazır değil.")
    return {"status": "ok", "service": "delux-hack-tools-api", "version": APP_VERSION}


@app.get("/api/v1/status")
async def status():
    db_ready = await database_ready()
    return {
        "platform": "DELUX HACK TOOLS",
        "api": "online" if db_ready else "degraded",
        "inspection": "read-only GET",
        "authentication": True,
        "database": db_ready,
        "two_factor": "disabled",
        "captcha": "disabled",
        "message": "Kalıcı hesap doğrulaması ve istek sınırı etkin." if db_ready else "Hesap veritabanı bağlantısı yok.",
    }



def _public_client_ip(request: Request) -> str | None:
    """Read the public client address from the hosting proxy headers."""
    candidates = []
    # Render/Uvicorn provides the connecting client on request.client.
    if request.client and request.client.host:
        candidates.append(request.client.host)
    for header in ("cf-connecting-ip", "true-client-ip", "x-real-ip"):
        value = request.headers.get(header)
        if value:
            candidates.append(value.strip())
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        candidates.extend(part.strip() for part in forwarded.split(","))

    for candidate in candidates:
        try:
            parsed = ipaddress.ip_address(candidate.strip("[]"))
        except ValueError:
            continue
        if parsed.is_global:
            return str(parsed)
    return None


async def _enforce_network_limit(request: Request, bucket: str, limit: int, window: int = 60) -> None:
    client_ip = _public_client_ip(request) or (request.client.host if request.client else "unknown")
    key = f"{bucket}:{client_ip}"
    now = time.monotonic()
    async with NETWORK_RATE_LOCK:
        requests = NETWORK_RATE_BUCKETS[key]
        while requests and now - requests[0] > window:
            requests.popleft()
        if len(requests) >= limit:
            raise HTTPException(status_code=429, detail="Bu araç için kısa süreli istek sınırına ulaşıldı. Biraz sonra tekrar dene.")
        requests.append(now)
        if len(NETWORK_RATE_BUCKETS) > 4096:
            for old_key, old_requests in list(NETWORK_RATE_BUCKETS.items()):
                while old_requests and now - old_requests[0] > window:
                    old_requests.popleft()
                if not old_requests:
                    NETWORK_RATE_BUCKETS.pop(old_key, None)


def _normalize_geo(ip: str, ipwho: dict | None, geojs: dict | None) -> dict:
    ipwho = ipwho or {}
    geojs = geojs or {}
    connection = ipwho.get("connection") if isinstance(ipwho.get("connection"), dict) else {}
    timezone_data = ipwho.get("timezone") if isinstance(ipwho.get("timezone"), dict) else {}
    flag = ipwho.get("flag") if isinstance(ipwho.get("flag"), dict) else {}
    currency = ipwho.get("currency") if isinstance(ipwho.get("currency"), dict) else {}
    security = ipwho.get("security") if isinstance(ipwho.get("security"), dict) else {}

    organization = geojs.get("organization_name")
    asn = geojs.get("asn")
    return {
        "ip": ipwho.get("ip") or geojs.get("ip") or ip,
        "type": ipwho.get("type") or ("IPv6" if ":" in ip else "IPv4"),
        "continent": ipwho.get("continent") or geojs.get("continent"),
        "continent_code": ipwho.get("continent_code") or geojs.get("continent_code"),
        "country": ipwho.get("country") or geojs.get("country"),
        "country_code": ipwho.get("country_code") or geojs.get("country_code"),
        "region": ipwho.get("region") or geojs.get("region"),
        "region_code": ipwho.get("region_code") or geojs.get("region_code"),
        "city": ipwho.get("city") or geojs.get("city"),
        "postal": ipwho.get("postal") or geojs.get("postal"),
        "capital": ipwho.get("capital"),
        "calling_code": ipwho.get("calling_code"),
        "borders": ipwho.get("borders"),
        "latitude": ipwho.get("latitude") if ipwho.get("latitude") is not None else geojs.get("latitude"),
        "longitude": ipwho.get("longitude") if ipwho.get("longitude") is not None else geojs.get("longitude"),
        "accuracy": geojs.get("accuracy"),
        "is_eu": ipwho.get("is_eu"),
        "flag": flag or None,
        "connection": {
            "isp": connection.get("isp"),
            "org": connection.get("org") or organization,
            "asn": connection.get("asn") or asn,
            "domain": connection.get("domain"),
        },
        "timezone": timezone_data or ({"id": geojs.get("timezone")} if geojs.get("timezone") else None),
        "currency": currency or None,
        "security": security or None,
        "sources": (["IPWho.is"] if ipwho else []) + (["GeoJS"] if geojs else []),
        "location_accuracy_km": geojs.get("accuracy"),
    }


async def _fetch_json(session: aiohttp.ClientSession, url: str) -> dict | None:
    try:
        async with session.get(url, allow_redirects=False) as response:
            if response.status != 200:
                return None
            payload = await response.json(content_type=None)
            return payload if isinstance(payload, dict) else None
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
        return None


@app.get("/api/v1/network/ip")
async def network_ip_info(request: Request):
    ip = _public_client_ip(request)
    if not ip:
        raise HTTPException(status_code=503, detail="Ziyaretçinin genel IP adresi hosting proxy başlıklarından alınamadı.")
    cached = NETWORK_LOOKUP_CACHE.get(ip)
    now = time.monotonic()
    if cached and now - cached[0] < NETWORK_CACHE_TTL:
        return {**cached[1], "cached": True}

    await _enforce_network_limit(request, "ip-lookup", limit=20)
    timeout = aiohttp.ClientTimeout(total=8, connect=4, sock_read=5)
    encoded_ip = quote(ip, safe=":")
    async with aiohttp.ClientSession(
        timeout=timeout,
        trust_env=False,
        headers={"Accept": "application/json", "User-Agent": "Delux-Hack-Tools-NetworkInfo/1.0"},
    ) as session:
        ipwho_task = _fetch_json(session, f"https://ipwho.is/{encoded_ip}")
        geojs_task = _fetch_json(session, f"https://get.geojs.io/v1/ip/geo/{encoded_ip}.json")
        ipwho, geojs = await asyncio.gather(ipwho_task, geojs_task)

    if ipwho and ipwho.get("success") is not True:
        ipwho = None
    if not ipwho and not geojs:
        raise HTTPException(status_code=502, detail="IP bilgi servislerine ulaşılamadı. Biraz sonra tekrar dene.")

    data = _normalize_geo(ip, ipwho, geojs)
    data["cached"] = False
    data["lookup_time"] = datetime.now(timezone.utc).isoformat()
    NETWORK_LOOKUP_CACHE[ip] = (now, data)
    if len(NETWORK_LOOKUP_CACHE) > 2048:
        cutoff = now - NETWORK_CACHE_TTL
        for key, (saved_at, _value) in list(NETWORK_LOOKUP_CACHE.items()):
            if saved_at < cutoff:
                NETWORK_LOOKUP_CACHE.pop(key, None)
    return data



def normalize_reverse_location(payload: dict) -> dict:
    """Expose area-level place names only; never return street or house details."""
    address = payload.get("address") if isinstance(payload.get("address"), dict) else {}
    city = address.get("city") or address.get("town") or address.get("village") or address.get("municipality")
    district = (
        address.get("city_district")
        or address.get("district")
        or address.get("borough")
        or address.get("suburb")
        or address.get("county")
    )
    region = address.get("state") or address.get("province") or address.get("region")
    return {
        "city": city,
        "district": district,
        "region": region,
        "country": address.get("country"),
        "country_code": address.get("country_code"),
        "place_type": payload.get("type") or payload.get("category"),
        "source": "OpenStreetMap / Nominatim",
        "attribution": "© OpenStreetMap contributors",
        "location_precision": "GPS koordinatına en yakın harita kaydı; sokak/kapı adresi değil",
    }


@app.get("/api/v1/network/reverse-location")
async def network_reverse_location(
    request: Request,
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    global REVERSE_LAST_REQUEST
    await _enforce_network_limit(request, "reverse-location", limit=3, window=60)
    cache_key = f"{round(lat, 3):.3f}:{round(lon, 3):.3f}"
    now = time.monotonic()
    cached = REVERSE_LOCATION_CACHE.get(cache_key)
    if cached and now - cached[0] < REVERSE_CACHE_TTL:
        return {**cached[1], "cached": True}

    # OSM's public Nominatim service permits at most one request/second per application.
    async with REVERSE_LOCATION_LOCK:
        wait_for = 1.05 - (time.monotonic() - REVERSE_LAST_REQUEST)
        if wait_for > 0:
            await asyncio.sleep(wait_for)
        timeout = aiohttp.ClientTimeout(total=8, connect=4, sock_read=5)
        params = {
            "format": "jsonv2",
            "lat": str(lat),
            "lon": str(lon),
            "zoom": "12",
            "addressdetails": "1",
        }
        try:
            async with aiohttp.ClientSession(
                timeout=timeout,
                trust_env=False,
                headers={
                    "Accept": "application/json",
                    "User-Agent": "DeluxHackTools/1.0 (https://deluxhacktools.onrender.com)",
                    "Referer": "https://deluxhacktools.onrender.com/",
                },
            ) as session:
                async with session.get(
                    "https://nominatim.openstreetmap.org/reverse",
                    params=params,
                    allow_redirects=False,
                ) as response:
                    REVERSE_LAST_REQUEST = time.monotonic()
                    if response.status == 429:
                        raise HTTPException(status_code=503, detail="Konum adı servisi kısa süreli yoğun. Biraz sonra tekrar dene.")
                    if response.status != 200:
                        raise HTTPException(status_code=502, detail="Konum adı servisine ulaşılamadı.")
                    result = await response.json(content_type=None)
        except HTTPException:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError) as exc:
            raise HTTPException(status_code=502, detail="GPS konumu için yer bilgisi çözümlenemedi.") from exc

    if not isinstance(result, dict) or not isinstance(result.get("address"), dict):
        raise HTTPException(status_code=404, detail="Bu koordinat için harita yer bilgisi bulunamadı.")
    normalized = normalize_reverse_location(result)
    normalized["cached"] = False
    REVERSE_LOCATION_CACHE[cache_key] = (time.monotonic(), normalized)
    if len(REVERSE_LOCATION_CACHE) > 4096:
        cutoff = time.monotonic() - REVERSE_CACHE_TTL
        for key, (saved_at, _value) in list(REVERSE_LOCATION_CACHE.items()):
            if saved_at < cutoff:
                REVERSE_LOCATION_CACHE.pop(key, None)
    return normalized


@app.get("/api/v1/network/ping")
async def network_ping(request: Request):
    await _enforce_network_limit(request, "speed-test", limit=8)
    return {"ok": True, "time": datetime.now(timezone.utc).isoformat()}


@app.get("/api/v1/network/speed/download")
async def network_speed_download(
    request: Request,
    size: int = Query(default=4 * 1024 * 1024, ge=64 * 1024, le=MAX_SPEED_DOWNLOAD_BYTES),
):
    await _enforce_network_limit(request, "speed-test", limit=24)

    async def stream_random_bytes():
        remaining = size
        while remaining > 0:
            amount = min(SPEED_CHUNK_BYTES, remaining)
            yield os.urandom(amount)
            remaining -= amount

    return StreamingResponse(
        stream_random_bytes(),
        media_type="application/octet-stream",
        headers={
            "Content-Length": str(size),
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "X-Content-Type-Options": "nosniff",
            "X-Delux-Speedtest-Bytes": str(size),
        },
    )


@app.post("/api/v1/network/speed/upload")
async def network_speed_upload(request: Request):
    await _enforce_network_limit(request, "speed-test", limit=24)
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > MAX_SPEED_UPLOAD_BYTES:
                raise HTTPException(status_code=413, detail="Hız testi yükleme boyutu sınırı aşıldı.")
        except ValueError:
            raise HTTPException(status_code=400, detail="İçerik uzunluğu geçersiz.") from None

    received = 0
    async for chunk in request.stream():
        received += len(chunk)
        if received > MAX_SPEED_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Hız testi yükleme boyutu sınırı aşıldı.")
    if received < 64 * 1024:
        raise HTTPException(status_code=400, detail="Hız testi verisi eksik.")
    return {
        "ok": True,
        "received_bytes": received,
        "received_at": datetime.now(timezone.utc).isoformat(),
    }


@app.post("/api/v1/inspect")
async def inspect(request: Request, payload: InspectRequest, user=Depends(current_user)):
    if payload.authorized is not True:
        raise HTTPException(status_code=403, detail="Yalnızca açıkça izin verilen hedefler kontrol edilebilir.")
    await enforce_rate_limit(request)

    current_url = validate_public_url(payload.url)
    redirects = 0
    selected_headers: dict[str, str] = {}
    status_code = None
    tls_info = None
    resolver = PublicOnlyResolver()
    timeout = aiohttp.ClientTimeout(total=10, connect=4, sock_read=4)
    connector = aiohttp.TCPConnector(
        resolver=resolver,
        use_dns_cache=False,
        ssl=ssl.create_default_context(),
        limit=2,
    )
    headers_to_keep = {
        "strict-transport-security", "content-security-policy",
        "x-content-type-options", "x-frame-options", "referrer-policy",
        "permissions-policy", "server", "x-powered-by", "set-cookie",
        "location", "content-type",
    }

    try:
        async with aiohttp.ClientSession(
            connector=connector,
            timeout=timeout,
            trust_env=False,
            cookie_jar=aiohttp.DummyCookieJar(),
            headers={"User-Agent": "DeluxHackTools-ReadOnly/1.0"},
        ) as session:
            while True:
                current_url = validate_public_url(current_url)
                async with session.get(current_url, allow_redirects=False) as response:
                    status_code = response.status
                    selected_headers = {
                        key: value[:1000]
                        for key, value in response.headers.items()
                        if key.lower() in headers_to_keep and key.lower() != "set-cookie"
                    }
                    cookie_values = response.headers.getall("Set-Cookie", [])
                    if cookie_values:
                        selected_headers["set-cookie"] = "; ".join(cookie_values)[:1000]
                    tls_info = safe_tls_info(response)

                    location = response.headers.get("Location")
                    if status_code in {301, 302, 303, 307, 308} and location:
                        if redirects >= MAX_REDIRECTS:
                            raise HTTPException(status_code=400, detail="Yönlendirme sınırı aşıldı.")
                        current_url = urljoin(current_url, location)
                        redirects += 1
                        continue
                    break
    except HTTPException:
        raise
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="Hedef zaman aşımına uğradı.") from exc
    except (aiohttp.ClientError, OSError, ssl.SSLError, ValueError) as exc:
        message = str(exc)
        if "Özel veya yerel" in message or "Genel erişime" in message:
            raise HTTPException(status_code=400, detail="Özel veya yerel ağ adreslerine erişim engellendi.") from exc
        raise HTTPException(status_code=502, detail="Hedefe güvenli bağlantı kurulamadı.") from exc

    checks, score, cookie_flags = evaluate_headers(selected_headers)
    # Cookie values can contain session identifiers; expose flags only.
    selected_headers.pop("set-cookie", None)
    return {
        "status_code": status_code,
        "final_url": current_url,
        "redirects": redirects,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "header_score": score,
        "checks": checks,
        "headers": selected_headers,
        "tls": tls_info,
        "cookie_flags": cookie_flags,
    }
