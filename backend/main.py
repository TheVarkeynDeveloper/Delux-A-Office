"""Delux Hack Tools read-only inspection API.

The inspection endpoint performs one bounded HTTP GET request per redirect hop.
It never submits forms, authenticates, crawls pages, scans ports, or downloads
response bodies. It is intended only for URLs the caller owns or is authorized
to assess. Public-address DNS pinning blocks private-network/metadata targets.
"""
from __future__ import annotations

import asyncio
import ipaddress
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
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from backend.auth import router as auth_router, init_auth, close_auth, current_user, database_ready
from backend.support import router as support_router, init_support

APP_VERSION = "1.0.0"
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "https://deluxhacktools.onrender.com").rstrip("/")
ALLOWED_PORTS = {80, 443}
MAX_REDIRECTS = 3
RATE_LIMIT = 8
RATE_WINDOW_SECONDS = 60
CLIENT_REQUESTS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = asyncio.Lock()
LAST_RATE_PRUNE = 0.0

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


@app.on_event("startup")
async def startup_auth_database():
    await init_auth()
    await init_support()


@app.on_event("shutdown")
async def shutdown_auth_database():
    await close_auth()


app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_ORIGIN],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["Content-Type"],
)



@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["Strict-Transport-Security"] = "max-age=31536000"
    response.headers["X-Permitted-Cross-Domain-Policies"] = "none"
    return response


class InspectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    url: str = Field(min_length=8, max_length=2048)
    authorized: bool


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
    await _enforce_network_limit(request, "speed-test", limit=24)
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
