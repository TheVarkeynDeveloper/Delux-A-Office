"""Public, cached health monitor for the bundled proxy catalogue.

Only a bounded protocol handshake is attempted against a fixed destination.
The API does not relay visitor traffic and never publishes proxy IPs or ports.
"""
from __future__ import annotations

import asyncio
import csv
import ipaddress
import json
import ssl
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Query

router = APIRouter(prefix="/api/v1/proxy-pool", tags=["proxy-pool"])
CATALOG_PATH = Path(__file__).with_name("proxy_catalog.csv")
CHECK_TIMEOUT_SECONDS = 2.5
MAX_CONCURRENT_CHECKS = 18
CACHE_TTL_SECONDS = 35
FORCE_REFRESH_COOLDOWN_SECONDS = 20
TEST_DESTINATION = "1.1.1.1"
TEST_PORT = 443

_SCAN_LOCK = asyncio.Lock()
_SCAN_CACHE: dict = {"checked_at": None, "checked_monotonic": 0.0, "results": []}
_LAST_SCAN_STARTED = 0.0


def _load_catalog() -> list[dict]:
    entries = []
    seen = set()
    with CATALOG_PATH.open("r", encoding="utf-8", newline="") as source:
        for row in csv.reader(source):
            if len(row) != 7:
                continue
            ip, port_text, country, city, _reported_latency, protocols_text, _anonymity = row
            try:
                address = ipaddress.ip_address(ip.strip())
                port = int(port_text)
            except ValueError:
                continue
            if not address.is_global or not 1 <= port <= 65535:
                continue
            key = (str(address), port)
            if key in seen:
                continue
            protocols = [p for p in protocols_text.split("+") if p in {"http", "https", "socks4"}]
            if not protocols:
                continue
            seen.add(key)
            entries.append({
                "ip": str(address),
                "port": port,
                "country": country.strip(),
                "city": city.strip(),
                "protocols": protocols,
            })
    return entries


PROXIES = _load_catalog()


async def _read_http_status(reader: asyncio.StreamReader) -> tuple[str, int | None]:
    try:
        line = await asyncio.wait_for(reader.readline(), timeout=CHECK_TIMEOUT_SECONDS)
    except (asyncio.TimeoutError, OSError):
        return "no_response", None
    if not line or len(line) > 1024:
        return "invalid_response", None
    try:
        parts = line.decode("latin-1", errors="replace").strip().split()
        if len(parts) < 2 or not parts[0].startswith("HTTP/"):
            return "invalid_response", None
        status_code = int(parts[1])
    except (ValueError, IndexError):
        return "invalid_response", None
    if status_code == 200:
        return "online", status_code
    if status_code == 407:
        return "auth_required", status_code
    return "proxy_rejected", status_code


async def _probe_http(proxy: dict, *, tls: bool) -> dict:
    writer = None
    started = time.monotonic()
    try:
        tls_context = None
        if tls:
            # The imported catalogue supplies IPs, not certificate hostnames.
            # TLS transport is measured, but certificate identity cannot be
            # validated from this data and is explicitly reported as unverified.
            tls_context = ssl.create_default_context()
            tls_context.check_hostname = False
            tls_context.verify_mode = ssl.CERT_NONE
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(
                proxy["ip"],
                proxy["port"],
                ssl=tls_context,
                server_hostname=proxy["ip"] if tls else None,
            ),
            timeout=CHECK_TIMEOUT_SECONDS,
        )
        request = (
            f"CONNECT {TEST_DESTINATION}:{TEST_PORT} HTTP/1.1\r\n"
            f"Host: {TEST_DESTINATION}:{TEST_PORT}\r\n"
            "Proxy-Connection: close\r\n"
            "User-Agent: Delux-Proxy-Health/1.0\r\n\r\n"
        )
        writer.write(request.encode("ascii"))
        await asyncio.wait_for(writer.drain(), timeout=CHECK_TIMEOUT_SECONDS)
        status, code = await _read_http_status(reader)
        elapsed = round((time.monotonic() - started) * 1000)
        return {
            "protocol": "https" if tls else "http",
            "status": status,
            "latency_ms": elapsed if status == "online" else None,
            "response_code": code,
            "identity_verified": False if tls else None,
        }
    except asyncio.TimeoutError:
        status = "timeout"
    except ssl.SSLError:
        status = "tls_failed"
    except (OSError, ValueError):
        status = "unreachable"
    finally:
        if writer is not None:
            writer.close()
            try:
                await asyncio.wait_for(writer.wait_closed(), timeout=0.5)
            except (OSError, asyncio.TimeoutError):
                pass
    return {
        "protocol": "https" if tls else "http",
        "status": status,
        "latency_ms": None,
        "response_code": None,
        "identity_verified": False if tls else None,
    }


async def _probe_socks4(proxy: dict) -> dict:
    writer = None
    started = time.monotonic()
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(proxy["ip"], proxy["port"]),
            timeout=CHECK_TIMEOUT_SECONDS,
        )
        # SOCKS4 CONNECT to one fixed, non-user-controlled TCP destination.
        destination = ipaddress.IPv4Address(TEST_DESTINATION).packed
        request = b"\x04\x01" + TEST_PORT.to_bytes(2, "big") + destination + b"\x00"
        writer.write(request)
        await asyncio.wait_for(writer.drain(), timeout=CHECK_TIMEOUT_SECONDS)
        reply = await asyncio.wait_for(reader.readexactly(8), timeout=CHECK_TIMEOUT_SECONDS)
        elapsed = round((time.monotonic() - started) * 1000)
        if reply[1] == 0x5A:
            return {
                "protocol": "socks4",
                "status": "online",
                "latency_ms": elapsed,
                "response_code": 90,
                "identity_verified": None,
            }
        return {
            "protocol": "socks4",
            "status": "proxy_rejected",
            "latency_ms": None,
            "response_code": int(reply[1]),
            "identity_verified": None,
        }
    except asyncio.TimeoutError:
        status = "timeout"
    except (OSError, asyncio.IncompleteReadError, ValueError):
        status = "unreachable"
    finally:
        if writer is not None:
            writer.close()
            try:
                await asyncio.wait_for(writer.wait_closed(), timeout=0.5)
            except (OSError, asyncio.TimeoutError):
                pass
    return {
        "protocol": "socks4",
        "status": status,
        "latency_ms": None,
        "response_code": None,
        "identity_verified": None,
    }


async def _probe_protocol(proxy: dict, protocol: str, semaphore: asyncio.Semaphore) -> dict:
    async with semaphore:
        if protocol == "http":
            return await _probe_http(proxy, tls=False)
        if protocol == "https":
            return await _probe_http(proxy, tls=True)
        if protocol == "socks4":
            return await _probe_socks4(proxy)
    return {
        "protocol": protocol,
        "status": "unsupported",
        "latency_ms": None,
        "response_code": None,
        "identity_verified": None,
    }


async def _scan_catalog() -> list[dict]:
    semaphore = asyncio.Semaphore(MAX_CONCURRENT_CHECKS)
    tasks = []
    for proxy_index, proxy in enumerate(PROXIES, start=1):
        for protocol in proxy["protocols"]:
            tasks.append((proxy_index, protocol, _probe_protocol(proxy, protocol, semaphore)))
    probe_results = await asyncio.gather(*(task[2] for task in tasks), return_exceptions=True)

    grouped: dict[int, list[dict]] = {}
    for (proxy_index, protocol, _), result in zip(tasks, probe_results):
        if isinstance(result, Exception):
            result = {
                "protocol": protocol,
                "status": "check_error",
                "latency_ms": None,
                "response_code": None,
                "identity_verified": None,
            }
        grouped.setdefault(proxy_index, []).append(result)

    checked_at = datetime.now(timezone.utc).isoformat()
    public_results = []
    for index, proxy in enumerate(PROXIES, start=1):
        checks = grouped.get(index, [])
        online = [item for item in checks if item["status"] == "online"]
        latencies = [item["latency_ms"] for item in online if item["latency_ms"] is not None]
        public_results.append({
            "id": f"node-{index:03d}",
            "country": proxy["country"],
            "city": proxy["city"],
            "protocol_checks": checks,
            "status": "online" if online else "offline",
            "latency_ms": min(latencies) if latencies else None,
            "checked_at": checked_at,
        })
    return public_results


async def _get_snapshot(force_refresh: bool) -> dict:
    global _LAST_SCAN_STARTED
    now = time.monotonic()
    has_cache = bool(_SCAN_CACHE["checked_at"])
    cache_age = now - float(_SCAN_CACHE["checked_monotonic"] or 0.0)
    refresh_limited = False

    if has_cache and not force_refresh and cache_age < CACHE_TTL_SECONDS:
        return _format_snapshot(refresh_limited=False)

    async with _SCAN_LOCK:
        now = time.monotonic()
        has_cache = bool(_SCAN_CACHE["checked_at"])
        cache_age = now - float(_SCAN_CACHE["checked_monotonic"] or 0.0)
        if has_cache and not force_refresh and cache_age < CACHE_TTL_SECONDS:
            return _format_snapshot(refresh_limited=False)
        if has_cache and now - _LAST_SCAN_STARTED < FORCE_REFRESH_COOLDOWN_SECONDS:
            refresh_limited = True
            return _format_snapshot(refresh_limited=refresh_limited)
        _LAST_SCAN_STARTED = now
        results = await _scan_catalog()
        _SCAN_CACHE["results"] = results
        _SCAN_CACHE["checked_at"] = datetime.now(timezone.utc).isoformat()
        _SCAN_CACHE["checked_monotonic"] = time.monotonic()
        return _format_snapshot(refresh_limited=refresh_limited)


def _format_snapshot(*, refresh_limited: bool) -> dict:
    results = _SCAN_CACHE["results"]
    online_count = sum(1 for item in results if item["status"] == "online")
    offline_count = len(results) - online_count
    all_latencies = [item["latency_ms"] for item in results if item["latency_ms"] is not None]
    protocol_summary: dict[str, dict] = {}
    for proxy in results:
        for check in proxy["protocol_checks"]:
            protocol = check["protocol"]
            bucket = protocol_summary.setdefault(protocol, {"total": 0, "online": 0, "latencies": []})
            bucket["total"] += 1
            if check["status"] == "online":
                bucket["online"] += 1
                if check["latency_ms"] is not None:
                    bucket["latencies"].append(check["latency_ms"])
    for bucket in protocol_summary.values():
        latencies = bucket.pop("latencies")
        bucket["offline"] = bucket["total"] - bucket["online"]
        bucket["average_latency_ms"] = round(sum(latencies) / len(latencies)) if latencies else None
    return {
        "title": "BEDAVA PROXY HAVUZU",
        "count": len(PROXIES),
        "online_count": online_count,
        "offline_count": offline_count,
        "average_latency_ms": round(sum(all_latencies) / len(all_latencies)) if all_latencies else None,
        "protocol_summary": protocol_summary,
        "checked_at": _SCAN_CACHE["checked_at"],
        "refresh_limited": refresh_limited,
        "refresh_after_seconds": FORCE_REFRESH_COOLDOWN_SECONDS,
        "results": [
            {
                "id": item["id"],
                "country": item["country"],
                "city": item["city"],
                "protocols": [
                    {
                        "protocol": check["protocol"],
                        "status": check["status"],
                        "latency_ms": check["latency_ms"],
                    }
                    for check in item["protocol_checks"]
                ],
                "status": item["status"],
                "latency_ms": item["latency_ms"],
                "checked_at": item["checked_at"],
            }
            for item in results
        ],
        "note": (
            "Listelenen her kayıt Delux sunucusundan tek tek kontrol edilir. "
            "Ekran anonim node ID, şehir, ülke, protokol, durum ve gerçek ölçüm gecikmesini gösterir. "
            "IP ve port bilgileri herkese açık yanıtta yer almaz; ziyaretçi trafiği proxylerden geçirilmez."
        ),
    }


@router.get("")
async def public_proxy_pool(refresh: bool = Query(default=False)):
    """Public read-only health view; endpoint addresses are deliberately not returned."""
    return await _get_snapshot(force_refresh=refresh)
