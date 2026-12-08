"""Admin-only health monitor for explicitly allowlisted proxy infrastructure.

The checker performs one HTTPS GET to Delux's fixed echo endpoint through each
registered proxy. It never accepts arbitrary destination URLs and never scans
unregistered proxy hosts.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import os
import random
import socket
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit

import aiohttp
from aiohttp_socks import ProxyConnector
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from backend.auth import current_user

router = APIRouter()
ECHO_URL = "https://deluxhacktools-api.onrender.com/api/v1/proxy-monitor/echo"
MAX_BATCH = 50
MAX_CONCURRENCY = 10
USER_COOLDOWN_SECONDS = 30
GLOBAL_SEMAPHORE = asyncio.Semaphore(10)
USER_RUNS: dict[str, deque[float]] = defaultdict(deque)
USER_RUNS_LOCK = asyncio.Lock()


class ProxyCheckRequest(BaseModel):
    proxies: list[str] = Field(min_length=1, max_length=MAX_BATCH)
    concurrency: int = Field(default=5, ge=1, le=MAX_CONCURRENCY)
    timeout_seconds: float = Field(default=6, ge=2, le=10)
    authorization_confirmed: bool = False


def _parse_proxy(raw: str) -> dict:
    value = raw.strip()
    if not value or len(value) > 512:
        raise ValueError("Boş veya çok uzun kayıt.")
    username = password = None
    if "://" in value:
        parsed = urlsplit(value)
        protocol = parsed.scheme.lower()
        if protocol not in {"http", "https", "socks4", "socks5"}:
            raise ValueError("Desteklenmeyen protokol.")
        if not parsed.hostname or parsed.port is None:
            raise ValueError("IP ve port eksik.")
        if parsed.path not in {"", "/"} or parsed.query or parsed.fragment:
            raise ValueError("Proxy girdisinde hedef yol veya parametre bulunamaz.")
        host = parsed.hostname
        username = parsed.username
        password = parsed.password
        if bool(username) != bool(password):
            raise ValueError("Kimlik doğrulama için kullanıcı adı ve parola birlikte gerekli.")
    else:
        parts = value.split(":")
        if len(parts) not in {2, 4}:
            raise ValueError("IP:PORT veya IP:PORT:USER:PASS bekleniyor.")
        host = parts[0]
        try:
            port = int(parts[1])
        except ValueError as exc:
            raise ValueError("Port sayısal olmalı.") from exc
        if len(parts) == 4:
            username, password = parts[2], parts[3]
            if not username or not password:
                raise ValueError("Kullanıcı adı veya parola boş.")
        protocol = "http"
        if not 1 <= port <= 65535:
            raise ValueError("Port 1–65535 aralığında olmalı.")
        try:
            address = ipaddress.ip_address(host)
        except ValueError as exc:
            raise ValueError("Yalnızca IP adresleri kabul edilir.") from exc
        if not address.is_global:
            raise ValueError("Yerel/özel IP adresleri kabul edilmez.")
        return {
            "protocol": protocol,
            "host": str(address),
            "port": port,
            "username": username,
            "password": password,
            "key": (protocol, str(address), port),
        }

    try:
        address = ipaddress.ip_address(host)
        port = parsed.port
    except ValueError as exc:
        raise ValueError("Geçerli bir genel IP adresi gerekli.") from exc
    if not address.is_global:
        raise ValueError("Yerel/özel IP adresleri kabul edilmez.")
    return {
        "protocol": protocol,
        "host": str(address),
        "port": port,
        "username": username,
        "password": password,
        "key": (protocol, str(address), port),
    }


def _allowlist() -> set[tuple[str, str, int]]:
    raw = os.getenv("DELUX_OWNED_PROXY_ALLOWLIST", "[]").strip()
    try:
        values = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=503, detail="Proxy izin listesi JSON biçiminde değil.") from exc
    if not isinstance(values, list) or len(values) > 500:
        raise HTTPException(status_code=503, detail="Proxy izin listesi en fazla 500 kayıt içerebilir.")
    allowed: set[tuple[str, str, int]] = set()
    for item in values:
        try:
            allowed.add(_parse_proxy(str(item))["key"])
        except (ValueError, TypeError):
            continue
    return allowed


async def _rate_limit(user_id: str) -> None:
    now = time.monotonic()
    async with USER_RUNS_LOCK:
        bucket = USER_RUNS[user_id]
        while bucket and now - bucket[0] > 300:
            bucket.popleft()
        if bucket and now - bucket[-1] < USER_COOLDOWN_SECONDS:
            raise HTTPException(status_code=429, detail="Yeni kontrol için 30 saniye bekle.")
        if len(bucket) >= 5:
            raise HTTPException(status_code=429, detail="Beş dakikada en fazla 5 kontrol başlatabilirsin.")
        bucket.append(now)


def _proxy_url(item: dict) -> str:
    protocol = "http" if item["protocol"] == "https" else item["protocol"]
    auth = ""
    if item.get("username") is not None:
        auth = quote(item["username"], safe="") + ":" + quote(item["password"], safe="") + "@"
    return f"{protocol}://{auth}{item['host']}:{item['port']}"


async def _check_one(item: dict, timeout_seconds: float) -> dict:
    checked_at = datetime.now(timezone.utc).isoformat()
    started = time.perf_counter()
    try:
        connector = ProxyConnector.from_url(_proxy_url(item), rdns=True)
        timeout = aiohttp.ClientTimeout(total=timeout_seconds, connect=timeout_seconds, sock_read=timeout_seconds)
        async with GLOBAL_SEMAPHORE:
            async with aiohttp.ClientSession(
                connector=connector,
                timeout=timeout,
                trust_env=False,
                headers={"User-Agent": "Delux-Owned-Proxy-Monitor/1.0", "Accept": "application/json"},
            ) as session:
                async with session.get(ECHO_URL, allow_redirects=False) as response:
                    latency = round((time.perf_counter() - started) * 1000, 1)
                    if response.status != 200:
                        return {
                            "proxy": f"{item['host']}:{item['port']}",
                            "type": item["protocol"].upper(),
                            "status": "error",
                            "latency_ms": latency,
                            "detail": f"Test sunucusu HTTP {response.status} döndürdü.",
                            "checked_at": checked_at,
                            "test_site": "Delux Proxy Echo",
                            "anonymity": "Kontrol edilmedi",
                        }
                    payload = await response.json(content_type=None)
                    if not payload.get("ok"):
                        raise ValueError("Test yanıtı doğrulanamadı.")
                    return {
                        "proxy": f"{item['host']}:{item['port']}",
                        "type": item["protocol"].upper(),
                        "status": "working",
                        "latency_ms": latency,
                        "detail": "Sabit test adresine HTTPS isteği başarılı.",
                        "checked_at": checked_at,
                        "test_site": "Delux Proxy Echo",
                        "anonymity": "Kontrol edilmedi",
                    }
    except asyncio.TimeoutError:
        status, detail = "error", "Bağlantı zaman aşımına uğradı."
    except (aiohttp.ClientError, OSError, ValueError, RuntimeError):
        status, detail = "dead", "Proxy bağlantısı kurulamadı veya test isteği tamamlanamadı."
    except Exception:
        status, detail = "error", "Beklenmeyen kontrol hatası."
    return {
        "proxy": f"{item['host']}:{item['port']}",
        "type": item["protocol"].upper(),
        "status": status,
        "latency_ms": round((time.perf_counter() - started) * 1000, 1),
        "detail": detail,
        "checked_at": checked_at,
        "test_site": "Delux Proxy Echo",
        "anonymity": "Kontrol edilmedi",
    }


@router.get("/api/v1/proxy-monitor/echo")
async def proxy_monitor_echo(request: Request):
    """Fixed, read-only endpoint used only by the monitor's proxy requests."""
    return {"ok": True, "observed_at": datetime.now(timezone.utc).isoformat()}


@router.post("/api/v1/proxy-monitor/test")
async def test_owned_proxies(payload: ProxyCheckRequest, user=Depends(current_user)):
    """Test up to 50 explicitly allowlisted proxy servers with a fixed target."""
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Bu kontrol yalnızca yönetici/developer hesabına açık.")
    if not payload.authorization_confirmed:
        raise HTTPException(status_code=400, detail="Proxylerin sana ait veya test iznine sahip olduğunu onaylamalısın.")

    allowed = _allowlist()
    if not allowed:
        raise HTTPException(
            status_code=503,
            detail="Henüz DELUX_OWNED_PROXY_ALLOWLIST ayarlanmamış. Yalnızca izin verilen proxy adresleri test edilebilir.",
        )

    unique: dict[tuple[str, str, int], dict] = {}
    invalid = []
    for index, raw in enumerate(payload.proxies):
        try:
            item = _parse_proxy(raw)
            if item["key"] not in allowed:
                invalid.append({
                    "proxy": f"Satır {index + 1}",
                    "type": "—",
                    "status": "error",
                    "latency_ms": None,
                    "detail": "Bu uç nokta yönetici izin listesinde yok.",
                    "checked_at": datetime.now(timezone.utc).isoformat(),
                    "test_site": "—",
                    "anonymity": "—",
                })
                continue
            unique.setdefault(item["key"], item)
        except ValueError as exc:
            invalid.append({
                "proxy": f"Satır {index + 1}",
                "type": "—",
                "status": "error",
                "latency_ms": None,
                "detail": str(exc),
                "checked_at": datetime.now(timezone.utc).isoformat(),
                "test_site": "—",
                "anonymity": "—",
            })

    if not unique and not invalid:
        raise HTTPException(status_code=400, detail="Test edilecek proxy kaydı bulunamadı.")

    await _rate_limit(str(user["id"]))
    items = list(unique.values())
    random.SystemRandom().shuffle(items)

    async def stream():
        total = len(items) + len(invalid)
        yield json.dumps({"type": "start", "total": total}, ensure_ascii=False) + "\n"
        completed = 0
        for result in invalid:
            completed += 1
            yield json.dumps({"type": "item", "data": result, "done": completed, "total": total}, ensure_ascii=False) + "\n"

        semaphore = asyncio.Semaphore(payload.concurrency)

        async def run(item: dict):
            async with semaphore:
                return await _check_one(item, payload.timeout_seconds)

        tasks = [asyncio.create_task(run(item)) for item in items]
        try:
            for task in asyncio.as_completed(tasks):
                result = await task
                completed += 1
                yield json.dumps({"type": "item", "data": result, "done": completed, "total": total}, ensure_ascii=False) + "\n"
            yield json.dumps({"type": "complete", "total": total}, ensure_ascii=False) + "\n"
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
