"""Public, cached health monitor for the bundled proxy catalogue.

Only a bounded protocol handshake is attempted against a fixed destination.
The API does not relay visitor traffic and never publishes proxy IPs or ports.
"""
from __future__ import annotations

import asyncio
import aiohttp
import csv
import ipaddress
import json
import logging
import ssl
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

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

# Read-only Delux directory feed. The browser fetches from the same trusted API
# origin instead of downloading a large cross-origin JSON file from a CDN.
DIRECTORY_SNAPSHOT_URLS = (
    "https://raw.githubusercontent.com/TheVarkeynDeveloper/Delux-A-Office/proxy-data/data/proxy_snapshot.json",
    "https://cdn.jsdelivr.net/gh/TheVarkeynDeveloper/Delux-A-Office@proxy-data/data/proxy_snapshot.json",
)
DIRECTORY_CACHE_TTL_SECONDS = 90
MAX_DIRECTORY_BYTES = 8 * 1024 * 1024
DIRECTORY_SNAPSHOT_PATH = Path(__file__).with_name("proxy_snapshot.json")
_DIRECTORY_CACHE: dict = {"stored_at": 0.0, "payload": None, "stale": True, "refresh_attempted": False}
_DIRECTORY_LOCK = asyncio.Lock()
_DIRECTORY_LOGGER = logging.getLogger(__name__)


def _public_directory_payload(payload: dict) -> dict:
    """Return validated public-feed entries, rejecting non-public and malformed endpoints."""
    raw_results = payload.get("results")
    if not isinstance(raw_results, list):
        raise ValueError("Katalog sonuç listesi geçersiz.")

    results = []
    for raw in raw_results[:10000]:
        if not isinstance(raw, dict):
            continue
        protocols = []
        for item in raw.get("protocols") or []:
            if not isinstance(item, dict):
                continue
            protocol = str(item.get("protocol") or "").lower()
            if protocol not in {"http", "https", "socks4", "socks5"}:
                continue
            protocols.append({
                "protocol": protocol,
                "status": "source_test_reported" if item.get("status") == "source_test_reported" else "listed",
                "latency_ms": item.get("latency_ms") if isinstance(item.get("latency_ms"), (int, float)) else None,
                "source_count": item.get("source_count") if isinstance(item.get("source_count"), int) else 0,
                "uptime_24h": item.get("uptime_24h") if isinstance(item.get("uptime_24h"), (int, float)) else None,
                "checked_at": item.get("checked_at") if isinstance(item.get("checked_at"), str) else None,
            })
        endpoint = None
        raw_endpoint = raw.get("endpoint")
        if isinstance(raw_endpoint, str) and "@" not in raw_endpoint and "/" not in raw_endpoint:
            try:
                host, port_text = raw_endpoint.rsplit(":", 1)
                host = host.strip().strip("[]")
                address = ipaddress.ip_address(host)
                port = int(port_text)
                if address.is_global and 1 <= port <= 65535:
                    endpoint = f"[{address.compressed}]:{port}" if address.version == 6 else f"{address.compressed}:{port}"
            except (ValueError, TypeError):
                endpoint = None
        results.append({
            "id": str(raw.get("id") or "")[:32],
            "endpoint": endpoint,
            "country": str(raw.get("country") or "Bilinmiyor")[:80],
            "city": str(raw.get("city") or "Bilinmiyor")[:80],
            "anonymity": str(raw.get("anonymity") or "Bilinmiyor")[:32],
            "protocols": protocols,
            "status": str(raw.get("status") or "listed"),
            "latency_ms": raw.get("latency_ms") if isinstance(raw.get("latency_ms"), (int, float)) else None,
            "source_count": raw.get("source_count") if isinstance(raw.get("source_count"), int) else 0,
            "sources": [str(source)[:40] for source in (raw.get("sources") or []) if isinstance(source, str)][:12],
            "upstream_source_count": raw.get("upstream_source_count") if isinstance(raw.get("upstream_source_count"), int) else 0,
            "uptime_24h": raw.get("uptime_24h") if isinstance(raw.get("uptime_24h"), (int, float)) else None,
            "checked_at": raw.get("checked_at") if isinstance(raw.get("checked_at"), str) else None,
        })

    reported = sum(1 for row in results if row["status"] == "source_test_reported")
    return {
        "schema_version": payload.get("schema_version", 1),
        "generated_at": payload.get("generated_at"),
        "refresh_interval_minutes": payload.get("refresh_interval_minutes", 5),
        "fingerprint": payload.get("fingerprint"),
        "count": len(results),
        "test_reported_count": reported,
        "listed_only_count": len(results) - reported,
        "truncated": bool(payload.get("truncated", False)),
        "protocol_summary": payload.get("protocol_summary") if isinstance(payload.get("protocol_summary"), dict) else {},
        "sources": [
            {
                "key": str(source.get("key") or "")[:40],
                "name": str(source.get("name") or source.get("key") or "Bilinmeyen kaynak")[:80],
                "license": str(source.get("license") or "Lisans bilgisi belirtilmemiş")[:120],
                "status": "ok" if source.get("status") == "ok" else "error",
                "fetched_count": source.get("fetched_count") if isinstance(source.get("fetched_count"), int) else 0,
                "accepted_count": source.get("accepted_count") if isinstance(source.get("accepted_count"), int) else 0,
                "published_at": source.get("published_at") if isinstance(source.get("published_at"), str) else None,
            }
            for source in (payload.get("sources") or []) if isinstance(source, dict)
        ][:20],
        "results": results,
        "note": (
            "Delux Proxy Network: kayıtlar tek bir kontrol panelinde birleştirilir. "
            "Durum ve gecikme değerleri yayımlanmış kaynak ölçümleridir; anlık bağlantı garantisi değildir."
        ),
    }


def _load_bundled_directory_snapshot() -> dict | None:
    """Load the checked-in anonymized snapshot when upstream Git access is unavailable."""
    try:
        raw_payload = json.loads(DIRECTORY_SNAPSHOT_PATH.read_text(encoding="utf-8"))
        clean_payload = _public_directory_payload(raw_payload)
        if not clean_payload["results"]:
            return None
        _DIRECTORY_CACHE["payload"] = clean_payload
        _DIRECTORY_CACHE["stored_at"] = time.monotonic()
        _DIRECTORY_CACHE["stale"] = True
        _DIRECTORY_CACHE["refresh_attempted"] = False
        return clean_payload
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, ValueError) as exc:
        _DIRECTORY_LOGGER.warning("Bundled proxy snapshot could not be loaded: %s", exc)
        return None


def _directory_delivery_metadata(*, cached: bool) -> dict:
    payload = _DIRECTORY_CACHE.get("payload") or {}
    generated_at = payload.get("generated_at")
    age_seconds = None
    if isinstance(generated_at, str):
        try:
            generated = datetime.fromisoformat(generated_at.replace("Z", "+00:00"))
            if generated.tzinfo is None:
                generated = generated.replace(tzinfo=timezone.utc)
            age_seconds = max(0, int((datetime.now(timezone.utc) - generated.astimezone(timezone.utc)).total_seconds()))
        except ValueError:
            age_seconds = None
    return {
        "cached": cached,
        "stale": bool(_DIRECTORY_CACHE.get("stale", True)),
        "age_seconds": age_seconds,
    }


_DIRECTORY_REFRESH_TASK: asyncio.Task | None = None


async def _refresh_directory_snapshot() -> None:
    """Refresh the cache in the background; never block the catalogue response."""
    try:
        async with _DIRECTORY_LOCK:
            # Another task may have refreshed while this one waited for the lock.
            if not _DIRECTORY_CACHE.get("stale", True):
                age = time.monotonic() - float(_DIRECTORY_CACHE.get("stored_at") or 0)
                if age < DIRECTORY_CACHE_TTL_SECONDS:
                    return

            timeout = aiohttp.ClientTimeout(total=15, connect=5, sock_read=8)
            last_upstream_error: Exception | None = None
            body = None
            async with aiohttp.ClientSession(
                timeout=timeout,
                trust_env=False,
                headers={"Accept": "application/json", "User-Agent": "Delux-Network-Catalogue/1.0"},
            ) as session:
                for upstream_url in DIRECTORY_SNAPSHOT_URLS:
                    try:
                        async with session.get(upstream_url) as response:
                            if response.status != 200:
                                raise RuntimeError(f"Upstream HTTP {response.status}")
                            if response.content_length and response.content_length > MAX_DIRECTORY_BYTES:
                                raise RuntimeError("Upstream snapshot exceeds the size limit")
                            chunks = []
                            total_bytes = 0
                            async for chunk in response.content.iter_chunked(128 * 1024):
                                total_bytes += len(chunk)
                                if total_bytes > MAX_DIRECTORY_BYTES:
                                    raise RuntimeError("Upstream snapshot exceeds the size limit")
                                chunks.append(chunk)
                            body = b"".join(chunks)
                            break
                    except (aiohttp.ClientError, asyncio.TimeoutError, RuntimeError) as upstream_error:
                        last_upstream_error = upstream_error

            if body is None:
                raise RuntimeError("All upstream snapshot sources failed") from last_upstream_error

            raw_payload = json.loads(body.decode("utf-8"))
            clean_payload = _public_directory_payload(raw_payload)
            if not clean_payload["results"]:
                raise ValueError("Upstream snapshot contains no records")

            _DIRECTORY_CACHE["payload"] = clean_payload
            _DIRECTORY_CACHE["stored_at"] = time.monotonic()
            _DIRECTORY_CACHE["stale"] = False
            _DIRECTORY_LOGGER.info(
                "Proxy directory refreshed from upstream: %s records",
                clean_payload["count"],
            )
    except (aiohttp.ClientError, asyncio.TimeoutError, UnicodeDecodeError, json.JSONDecodeError, ValueError, RuntimeError) as exc:
        _DIRECTORY_LOGGER.warning(
            "Upstream proxy snapshot refresh failed; keeping bundled/cache data: %s",
            exc,
            exc_info=True,
        )
        if _DIRECTORY_CACHE.get("payload"):
            _DIRECTORY_CACHE["stored_at"] = time.monotonic()
            _DIRECTORY_CACHE["stale"] = True


async def _get_directory_snapshot() -> dict:
    global _DIRECTORY_REFRESH_TASK

    cached = _DIRECTORY_CACHE.get("payload")
    if not cached:
        cached = _load_bundled_directory_snapshot()

    if cached:
        age = time.monotonic() - float(_DIRECTORY_CACHE.get("stored_at") or 0)
        refresh_due = (
            not bool(_DIRECTORY_CACHE.get("refresh_attempted", False))
            or age >= DIRECTORY_CACHE_TTL_SECONDS
        )
        if age >= DIRECTORY_CACHE_TTL_SECONDS:
            _DIRECTORY_CACHE["stale"] = True
        if refresh_due and (
            _DIRECTORY_REFRESH_TASK is None or _DIRECTORY_REFRESH_TASK.done()
        ):
            _DIRECTORY_CACHE["refresh_attempted"] = True
            _DIRECTORY_REFRESH_TASK = asyncio.create_task(_refresh_directory_snapshot())
        return {
            **cached,
            "delivery": _directory_delivery_metadata(cached=True),
        }

    if _DIRECTORY_REFRESH_TASK is None or _DIRECTORY_REFRESH_TASK.done():
        _DIRECTORY_REFRESH_TASK = asyncio.create_task(_refresh_directory_snapshot())
    raise HTTPException(
        status_code=503,
        detail="Delux Network kataloğu ilk veri eşitlemesini bekliyor. Biraz sonra tekrar deneyin.",
    )

@router.get("/directory")
async def public_proxy_directory():
    """Serve anonymized directory metadata through the Delux API."""
    return await _get_directory_snapshot()

