"""Authenticated catalog and bounded availability checks for user-provided proxies.

The check opens one TCP connection to one endpoint from the bundled uploaded
catalog. It does not relay user traffic or claim that a proxy handshake works.
"""
from __future__ import annotations

import asyncio
import csv
import ipaddress
import time
from collections import defaultdict, deque
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

from backend.auth import current_user

router = APIRouter(prefix="/api/v1/proxy-pool", tags=["proxy-pool"])
CATALOG_PATH = Path(__file__).with_name("proxy_catalog.csv")
RATE_LIMIT_PER_MINUTE = 12
RATE_WINDOW_SECONDS = 60
USER_CHECKS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = asyncio.Lock()
CHECK_TIMEOUT_SECONDS = 3.0


def _load_catalog() -> list[dict]:
    entries = []
    seen = set()
    with CATALOG_PATH.open("r", encoding="utf-8", newline="") as source:
        for row in csv.reader(source):
            if len(row) != 7:
                continue
            ip, port_text, country, city, latency_text, protocols_text, anonymity = row
            try:
                address = ipaddress.ip_address(ip.strip())
                port = int(port_text)
                latency = int(latency_text) if latency_text else None
            except ValueError:
                continue
            if not address.is_global or not 1 <= port <= 65535:
                continue
            key = (str(address), port)
            if key in seen:
                continue
            seen.add(key)
            protocols = [p for p in protocols_text.split("+") if p in {"http", "https", "socks4"}]
            if not protocols:
                continue
            entries.append({
                "id": f"{str(address).replace('.', '-')}_{port}",
                "ip": str(address),
                "port": port,
                "country": country.strip(),
                "city": city.strip(),
                "reported_latency_ms": latency,
                "protocols": protocols,
                "anonymity": anonymity.strip()[:24],
                "status": "untested",
            })
    return entries


PROXIES = _load_catalog()
PROXY_BY_ID = {entry["id"]: entry for entry in PROXIES}


async def _take_check_slot(user_id: str) -> bool:
    now = time.monotonic()
    async with RATE_LOCK:
        bucket = USER_CHECKS[user_id]
        while bucket and now - bucket[0] > RATE_WINDOW_SECONDS:
            bucket.popleft()
        if len(bucket) >= RATE_LIMIT_PER_MINUTE:
            return False
        bucket.append(now)
    return True


@router.get("")
async def list_proxy_pool(user=Depends(current_user)):
    return {
        "count": len(PROXIES),
        "proxies": PROXIES,
        "note": "Liste kullanıcı dosyalarından aktarıldı. Kaynak hızları geçmiş listedeki değerlerdir; anlık değildir.",
    }


@router.get("/{proxy_id}/check")
async def check_proxy_endpoint(proxy_id: str, user=Depends(current_user)):
    proxy = PROXY_BY_ID.get(proxy_id)
    if not proxy:
        raise HTTPException(status_code=404, detail="Proxy kaydı bulunamadı.")
    user_id = str(user.get("id") or "")
    if not user_id:
        raise HTTPException(status_code=401, detail="Oturum doğrulanamadı.")
    if not await _take_check_slot(user_id):
        raise HTTPException(
            status_code=429,
            detail="Kontrol sınırına ulaştın. Bir dakika sonra tekrar dene.",
            headers={"Retry-After": str(RATE_WINDOW_SECONDS)},
        )

    started = time.monotonic()
    writer = None
    try:
        _, writer = await asyncio.wait_for(
            asyncio.open_connection(proxy["ip"], proxy["port"]),
            timeout=CHECK_TIMEOUT_SECONDS,
        )
        elapsed_ms = round((time.monotonic() - started) * 1000)
        return {
            "id": proxy_id,
            "status": "port_open",
            "reachable": True,
            "latency_ms": elapsed_ms,
            "protocol_verified": False,
            "message": "TCP portu yanıt verdi. Proxy protokolü ve trafik aktarımı ayrıca doğrulanmadı.",
        }
    except (OSError, asyncio.TimeoutError):
        return {
            "id": proxy_id,
            "status": "unreachable",
            "reachable": False,
            "latency_ms": None,
            "protocol_verified": False,
            "message": "TCP bağlantısı kurulamadı veya zaman aşımına uğradı.",
        }
    finally:
        if writer is not None:
            writer.close()
            try:
                await asyncio.wait_for(writer.wait_closed(), timeout=0.8)
            except (OSError, asyncio.TimeoutError):
                pass
