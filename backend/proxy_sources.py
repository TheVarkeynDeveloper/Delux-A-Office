"""Authorized proxy inventory feed connector.

Only administrator-configured HTTPS feeds are fetched. Client-supplied URLs are
never requested, redirects are disabled, private destinations are rejected,
and the returned data is an inventory only (no proxy traffic is sent through
the listed endpoints).
"""
from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import json
import os
import random
import re
import socket
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from urllib.parse import urlsplit

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Query

from backend.auth import current_user

router = APIRouter()
MAX_FEED_BYTES = 1_500_000
CACHE_TTL_SECONDS = 60
USER_COOLDOWN_SECONDS = 20
FETCH_TIMEOUT = aiohttp.ClientTimeout(total=8, connect=3, sock_read=4)
_ALLOWED_SCHEMES = {"https"}
_PROXY_LINE = re.compile(
    r"^(?:(?P<scheme>https?|socks4|socks5)://)?"
    r"(?P<host>(?:\d{1,3}\.){3}\d{1,3}):(?P<port>\d{1,5})$",
    re.IGNORECASE,
)
_CACHE: dict[str, object] = {"expires": 0.0, "items": [], "sources": [], "fetched_at": None}
_USER_CALLS: dict[str, deque[float]] = defaultdict(deque)
_RATE_LOCK = asyncio.Lock()
_FETCH_SEMAPHORE = asyncio.Semaphore(4)


class PublicOnlyResolver(aiohttp.abc.AbstractResolver):
    """Resolve feed hosts once and refuse private, loopback, and link-local IPs."""

    async def resolve(self, host: str, port: int = 0, family: int = socket.AF_INET):
        loop = asyncio.get_running_loop()
        records = await loop.getaddrinfo(host, port, family=family, type=socket.SOCK_STREAM)
        resolved = []
        for af, socktype, proto, _canonname, sockaddr in records:
            address = ipaddress.ip_address(sockaddr[0])
            if not address.is_global:
                raise OSError("Feed host resolved to a non-public address.")
            resolved.append({
                "hostname": host,
                "host": str(address),
                "port": sockaddr[1],
                "family": af,
                "proto": proto,
                "flags": 0,
            })
        if not resolved:
            raise OSError("Feed host did not resolve to a public address.")
        return resolved

    async def close(self) -> None:
        return None


def _load_sources() -> list[dict[str, str]]:
    raw = os.getenv("PROXY_FEED_SOURCES_JSON", "").strip()
    if not raw:
        return []
    try:
        value = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=503, detail="Proxy kaynak yapılandırması geçersiz JSON.") from exc
    if not isinstance(value, list) or len(value) > 12:
        raise HTTPException(status_code=503, detail="Proxy kaynakları en fazla 12 HTTPS feed içerebilir.")
    sources: list[dict[str, str]] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "Yetkili kaynak")).strip()[:60]
        url = str(item.get("url", "")).strip()
        parsed = urlsplit(url)
        try:
            parsed_port = parsed.port
        except ValueError as exc:
            raise HTTPException(status_code=503, detail=f"{name}: Kaynak portu geçersiz.") from exc
        if (
            parsed.scheme.lower() not in _ALLOWED_SCHEMES
            or not parsed.hostname
            or parsed.username
            or parsed.password
            or (parsed_port not in (None, 443))
            or parsed.fragment
        ):
            raise HTTPException(status_code=503, detail=f"{name}: Yalnızca HTTPS/443 feed adresleri kabul edilir.")
        try:
            literal = ipaddress.ip_address(parsed.hostname)
        except ValueError:
            literal = None
        if literal is not None and not literal.is_global:
            raise HTTPException(status_code=503, detail=f"{name}: Özel veya yerel IP adresi kullanılamaz.")
        sources.append({"name": name or "Yetkili kaynak", "url": url})
    return sources


def _parse_proxy_lines(text: str, source_name: str) -> list[dict]:
    output: list[dict] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        # Accept one endpoint per line; ignore credentials and non-endpoint rows.
        candidate = line.split(",", 1)[0].strip()
        match = _PROXY_LINE.fullmatch(candidate)
        if not match:
            continue
        host = match.group("host")
        parts = host.split(".")
        if any(int(part) > 255 for part in parts):
            continue
        address = ipaddress.ip_address(host)
        port = int(match.group("port"))
        if not address.is_global or not 1 <= port <= 65535:
            continue
        protocol = (match.group("scheme") or "http").lower()
        output.append({
            "ip": host,
            "port": port,
            "type": protocol.upper(),
            "address": f"{host}:{port}",
            "source": source_name,
            "country": None,
        })
    return output


async def _fetch_one(session: aiohttp.ClientSession, source: dict[str, str]) -> tuple[list[dict], dict]:
    async with _FETCH_SEMAPHORE:
        try:
            async with session.get(source["url"], allow_redirects=False) as response:
                if response.status != 200:
                    return [], {"name": source["name"], "status": "error", "count": 0, "detail": f"HTTP {response.status}"}
                if response.content_type not in {"text/plain", "text/csv", "application/octet-stream"}:
                    return [], {"name": source["name"], "status": "skipped", "count": 0, "detail": "Düz metin feed bekleniyor."}
                body = await response.content.read(MAX_FEED_BYTES + 1)
                if len(body) > MAX_FEED_BYTES:
                    return [], {"name": source["name"], "status": "skipped", "count": 0, "detail": "Feed boyut sınırını aştı."}
                text = body.decode(response.charset or "utf-8", errors="replace")
                items = _parse_proxy_lines(text, source["name"])
                return items, {"name": source["name"], "status": "ok", "count": len(items), "detail": ""}
        except asyncio.TimeoutError:
            return [], {"name": source["name"], "status": "timeout", "count": 0, "detail": "Kaynak zaman aşımına uğradı."}
        except (aiohttp.ClientError, OSError, UnicodeError, ValueError):
            return [], {"name": source["name"], "status": "error", "count": 0, "detail": "Kaynak bağlantısı kurulamadı."}


async def _rate_limit(user_id: str) -> None:
    now = time.monotonic()
    async with _RATE_LOCK:
        bucket = _USER_CALLS[user_id]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if bucket and now - bucket[-1] < USER_COOLDOWN_SECONDS:
            raise HTTPException(status_code=429, detail="Yeni liste için 20 saniye beklemelisin.")
        if len(bucket) >= 3:
            raise HTTPException(status_code=429, detail="Bir dakikada en fazla 3 liste isteği gönderebilirsin.")
        bucket.append(now)


@router.get("/api/v1/proxy-feed")
async def get_proxy_feed(limit: int = Query(default=500, ge=1, le=500), user=Depends(current_user)):
    """Return up to 500 unique entries from administrator-configured authorized feeds."""
    user_id = hashlib.sha256(str(user["id"]).encode("utf-8")).hexdigest()
    await _rate_limit(user_id)

    sources = _load_sources()
    if not sources:
        return {
            "configured": False,
            "total": 0,
            "items": [],
            "sources": [],
            "cached": False,
            "detail": "Henüz yönetici tarafından yetkili proxy feed kaynağı tanımlanmadı.",
        }

    now = time.monotonic()
    cache_hit = now < float(_CACHE["expires"])
    if not cache_hit:
        connector = aiohttp.TCPConnector(
            resolver=PublicOnlyResolver(),
            use_dns_cache=False,
            limit=4,
            ssl=True,
        )
        async with aiohttp.ClientSession(
            connector=connector,
            timeout=FETCH_TIMEOUT,
            trust_env=False,
            headers={"User-Agent": "Delux-Authorized-Feed/1.0", "Accept": "text/plain"},
        ) as session:
            results = await asyncio.gather(*(_fetch_one(session, source) for source in sources))
        unique: dict[str, dict] = {}
        source_status = []
        for items, status in results:
            source_status.append(status)
            for item in items:
                unique.setdefault(item["address"], item)
        pool = list(unique.values())
        random.SystemRandom().shuffle(pool)
        _CACHE.update({
            "expires": time.monotonic() + CACHE_TTL_SECONDS,
            "items": pool,
            "sources": source_status,
            "fetched_at": datetime.now(timezone.utc).isoformat(),
        })

    pool = list(_CACHE["items"])
    # Mix the cached order per user/request so different accounts are not served
    # the exact same first page. No proxy connection is performed.
    seed = hashlib.sha256((user_id + str(time.time_ns())).encode("utf-8")).digest()
    random.Random(seed).shuffle(pool)
    items = pool[:limit]
    return {
        "configured": True,
        "total": len(items),
        "available": len(pool),
        "items": items,
        "sources": _CACHE["sources"],
        "cached": cache_hit,
        "fetched_at": _CACHE["fetched_at"],
        "detail": "Feed envanteri alındı. Proxy uç noktalarına bağlantı veya anonimlik testi yapılmadı.",
    }
