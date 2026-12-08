#!/usr/bin/env python3
"""Build a source-attributed directory snapshot from publicly published proxy feeds.

This collector only reads published datasets. It does not connect to proxy
endpoints or route user traffic. Upstream test data is not a live availability guarantee.
"""
from __future__ import annotations

import argparse
import hashlib
import ipaddress
import json
import statistics
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

MAX_SOURCE_BYTES = 12 * 1024 * 1024
MAX_PUBLIC_ROWS = 10000
USER_AGENT = "Delux-Proxy-Monitor/1.0 (+https://deluxhacktools.onrender.com)"

SOURCES: tuple[dict[str, str], ...] = (
    {
        "key": "litportnet",
        "name": "LITPORT DATA",
        "license": "CC0-1.0 (proxy dataset)",
        "repository": "https://github.com/litportnet/free-proxy-list",
        "feed": "https://raw.githubusercontent.com/litportnet/free-proxy-list/live/proxies/all.json",
        "format": "litport",
    },
    {
        "key": "dahono",
        "name": "DAHONO DATA",
        "license": "MIT (proxy list data; publisher declaration)",
        "repository": "https://github.com/Dahono-com/free-proxy-list",
        "feed": "https://raw.githubusercontent.com/Dahono-com/free-proxy-list/main/proxies/proxies.json",
        "format": "dahono",
    },
    {
        "key": "monosans",
        "name": "MONOSANS DATA",
        "license": "MIT (repository; GeoLite fields excluded)",
        "repository": "https://github.com/monosans/proxy-list",
        "feed": "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies.json",
        "format": "monosans",
    },
    {
        "key": "fusion",
        "name": "FUSION PROXIES",
        "license": "MIT (repository declaration)",
        "repository": "https://github.com/FusionProxies/free-proxy-list",
        "feed": "https://raw.githubusercontent.com/FusionProxies/free-proxy-list/main/proxies/proxies.json",
        "format": "fusion",
    },
)

PROTOCOLS = {"http", "https", "socks4", "socks5"}


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def parse_time(value: Any) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc).replace(microsecond=0).isoformat()


def parse_ip_port(value: Any) -> tuple[str, int] | None:
    """Accept public IP:port values only; reject credentials, URLs and hostnames."""
    if not isinstance(value, str):
        return None
    raw = value.strip()
    if not raw or "@" in raw or "/" in raw or "?" in raw or "#" in raw:
        return None
    if "://" in raw:
        raw = raw.split("://", 1)[1]
    try:
        host, port_text = raw.rsplit(":", 1)
        host = host.strip().strip("[]")
        address = ipaddress.ip_address(host)
        port = int(port_text)
    except (ValueError, TypeError):
        return None
    if not address.is_global or not 1 <= port <= 65535:
        return None
    return address.compressed, port


def _latency(value: Any, *, seconds: bool = False) -> int | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if seconds:
        number *= 1000
    if number < 0 or number > 60000:
        return None
    return round(number)


def _add_record(
    records: dict[tuple[str, int], dict[str, Any]],
    source_key: str,
    raw_endpoint: Any,
    protocol: Any,
    *,
    country: Any = "",
    city: Any = "",
    anonymity: Any = "",
    latency_ms: Any = None,
    timeout_seconds: Any = None,
    last_checked: Any = None,
    uptime_24h: Any = None,
    source_state: str = "listed",
    upstream_source_count: Any = None,
) -> bool:
    protocol_key = str(protocol or "").strip().lower()
    if protocol_key not in PROTOCOLS:
        return False
    endpoint = parse_ip_port(raw_endpoint)
    if endpoint is None:
        return False

    ip, port = endpoint
    entry = records.setdefault(
        (ip, port),
        {
            "ip": ip,
            "port": port,
            "country": "",
            "city": "",
            "anonymity": "",
            "sources": set(),
            "upstream_source_count": 0,
            "test_report_sources": set(),
            "protocols": {},
            "source_latencies": [],
            "checked_at_values": [],
            "uptime_values": [],
        },
    )
    entry["sources"].add(source_key)
    if source_state == "tested":
        entry["test_report_sources"].add(source_key)
    try:
        entry["upstream_source_count"] = max(
            int(entry["upstream_source_count"]), int(upstream_source_count or 0)
        )
    except (TypeError, ValueError):
        pass

    country_text = str(country or "").strip()[:80]
    city_text = str(city or "").strip()[:80]
    anonymity_text = str(anonymity or "").strip().lower()[:32]
    if country_text and not entry["country"]:
        entry["country"] = country_text.upper() if len(country_text) == 2 else country_text
    if city_text and not entry["city"]:
        entry["city"] = city_text
    if anonymity_text and not entry["anonymity"]:
        entry["anonymity"] = anonymity_text

    latency = _latency(latency_ms)
    if latency is None and timeout_seconds is not None:
        latency = _latency(timeout_seconds, seconds=True)
    if latency is not None:
        entry["source_latencies"].append(latency)

    checked = parse_time(last_checked)
    if checked:
        entry["checked_at_values"].append(checked)

    try:
        uptime = float(uptime_24h)
        if 0 <= uptime <= 100:
            entry["uptime_values"].append(uptime)
    except (TypeError, ValueError):
        pass

    bucket = entry["protocols"].setdefault(
        protocol_key,
        {"sources": set(), "test_report_sources": set(), "latencies": [], "checked_at": [], "uptime": []},
    )
    bucket["sources"].add(source_key)
    if source_state == "tested":
        bucket["test_report_sources"].add(source_key)
    if latency is not None:
        bucket["latencies"].append(latency)
    if checked:
        bucket["checked_at"].append(checked)
    if uptime_24h is not None:
        try:
            value = float(uptime_24h)
            if 0 <= value <= 100:
                bucket["uptime"].append(value)
        except (TypeError, ValueError):
            pass
    return True


def fetch_json(source: dict[str, str]) -> tuple[Any, str | None, str | None]:
    request = urllib.request.Request(
        source["feed"],
        headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=25) as response:
        raw = response.read(MAX_SOURCE_BYTES + 1)
        if len(raw) > MAX_SOURCE_BYTES:
            raise ValueError("Kaynak veri boyutu sınırı aşıldı.")
        payload = json.loads(raw.decode("utf-8-sig"))
        modified = response.headers.get("Last-Modified")
        etag = response.headers.get("ETag")
        return payload, modified, etag


def collect_source(
    source: dict[str, str],
    records: dict[tuple[str, int], dict[str, Any]],
) -> dict[str, Any]:
    payload, modified, etag = fetch_json(source)
    before = len(records)
    fetched = 0
    accepted = 0

    if source["format"] == "litport":
        if not isinstance(payload, list):
            raise ValueError("Litport JSON formatı beklenen liste değil.")
        for row in payload:
            if not isinstance(row, dict):
                continue
            fetched += 1
            accepted += _add_record(
                records, source["key"],
                f'{row.get("ip", "")}:{row.get("port", "")}',
                row.get("protocol"), country=row.get("country"),
                city=row.get("city"), anonymity=row.get("anonymity"),
                latency_ms=row.get("latency_ms"),
                last_checked=row.get("last_checked"),
                uptime_24h=row.get("uptime_24h"),
                source_state=(
                    "tested"
                    if _latency(row.get("latency_ms")) is not None
                    and parse_time(row.get("last_checked")) is not None
                    else "listed"
                ),
            )

    elif source["format"] == "dahono":
        if not isinstance(payload, list):
            raise ValueError("Dahono JSON formatı beklenen liste değil.")
        for row in payload:
            if not isinstance(row, dict):
                continue
            fetched += 1
            protocols = row.get("protocols") or []
            if isinstance(protocols, str):
                protocols = [protocols]
            for protocol in protocols:
                accepted += _add_record(
                    records, source["key"], row.get("proxy"), protocol,
                    country=row.get("country"), anonymity=row.get("anonymity"),
                    latency_ms=row.get("latency_ms"),
                    uptime_24h=row.get("uptime_24h"),
                    last_checked=row.get("last_checked") or row.get("checked_at"),
                    source_state=(
                        "tested"
                        if _latency(row.get("latency_ms")) is not None
                        else "listed"
                    ),
                )

    elif source["format"] == "monosans":
        if not isinstance(payload, list):
            raise ValueError("Monosans JSON formatı beklenen liste değil.")
        for row in payload:
            if not isinstance(row, dict):
                continue
            fetched += 1
            # Credentials and GeoLite-derived location fields are deliberately ignored.
            if row.get("username") or row.get("password"):
                continue
            accepted += _add_record(
                records, source["key"],
                f'{row.get("host", "")}:{row.get("port", "")}',
                row.get("protocol"), timeout_seconds=row.get("timeout"),
                source_state=(
                    "tested"
                    if _latency(row.get("timeout"), seconds=True) is not None
                    else "listed"
                ),
            )

    elif source["format"] == "fusion":
        if not isinstance(payload, list):
            raise ValueError("Fusion JSON formatı beklenen liste değil.")
        for row in payload:
            if not isinstance(row, dict):
                continue
            fetched += 1
            if row.get("status") not in {"collected", "tested", "verified"}:
                continue
            accepted += _add_record(
                records, source["key"],
                f'{row.get("ip", "")}:{row.get("port", "")}',
                row.get("protocol"),
                country=row.get("country"),
                source_state=(
                    "tested"
                    if str(row.get("status", "")).lower() in {"tested", "verified"}
                    else "listed"
                ),
                upstream_source_count=row.get("source_count") or len(row.get("sources") or []),
            )
    else:
        raise ValueError("Desteklenmeyen kaynak biçimi.")

    if fetched == 0 or accepted == 0:
        raise ValueError("Kaynakta kullanılabilir kayıt bulunamadı.")

    return {
        "key": source["key"],
        "name": source["name"],
        "license": source["license"],
        "repository": source["repository"],
        "status": "ok",
        "fetched_count": fetched,
        "accepted_count": accepted,
        "unique_added": len(records) - before,
        "published_at": modified,
        "etag": etag,
        "error": None,
    }


def build_public_snapshot(
    records: dict[tuple[str, int], dict[str, Any]],
    source_reports: list[dict[str, Any]],
) -> dict[str, Any]:
    rows: list[dict[str, Any]] = []
    for entry in records.values():
        protocol_rows = []
        for protocol, bucket in entry["protocols"].items():
            latency_values = bucket["latencies"]
            checked_values = bucket["checked_at"]
            uptime_values = bucket["uptime"]
            protocol_rows.append(
                {
                    "protocol": protocol,
                    "status": "source_test_reported" if bucket["test_report_sources"] else "listed",
                    "latency_ms": round(statistics.median(latency_values)) if latency_values else None,
                    "source_count": len(bucket["sources"]),
                    "uptime_24h": round(statistics.mean(uptime_values), 1) if uptime_values else None,
                    "checked_at": max(checked_values) if checked_values else None,
                }
            )
        protocol_rows.sort(key=lambda item: (item["latency_ms"] is None, item["latency_ms"] or 0, item["protocol"]))
        all_latencies = entry["source_latencies"]
        all_checked = entry["checked_at_values"]
        uptime_values = entry["uptime_values"]
        rows.append(
            {
                "country": entry["country"] or "Bilinmiyor",
                "city": entry["city"] or "Bilinmiyor",
                "anonymity": entry["anonymity"] or "Bilinmiyor",
                "id": "DLX-" + hashlib.sha256(
                    f'{entry["ip"]}:{entry["port"]}'.encode("utf-8")
                ).hexdigest()[:10].upper(),
                "endpoint": (f'[{entry["ip"]}]:{entry["port"]}' if ":" in entry["ip"] else f'{entry["ip"]}:{entry["port"]}'),
                "protocols": protocol_rows,
                "status": "source_test_reported" if entry["test_report_sources"] else "listed",
                "latency_ms": round(statistics.median(all_latencies)) if all_latencies else None,
                "source_count": len(entry["sources"]),
                "upstream_source_count": entry["upstream_source_count"],
                "sources": sorted(entry["sources"]),
                "uptime_24h": round(statistics.mean(uptime_values), 1) if uptime_values else None,
                "checked_at": max(all_checked) if all_checked else None,
            }
        )

    rows.sort(
        key=lambda row: (
            row["status"] != "source_test_reported",
            -row["source_count"],
            row["latency_ms"] is None,
            row["latency_ms"] or 0,
            row["country"],
            row["city"],
        )
    )
    rows = rows[:MAX_PUBLIC_ROWS]

    protocol_summary: dict[str, dict[str, Any]] = {}
    for row in rows:
        for protocol in row["protocols"]:
            bucket = protocol_summary.setdefault(
                protocol["protocol"],
                {"total": 0, "test_reported": 0, "listed_only": 0, "latencies": []},
            )
            bucket["total"] += 1
            if protocol["status"] == "source_test_reported":
                bucket["test_reported"] += 1
            else:
                bucket["listed_only"] += 1
            if protocol["latency_ms"] is not None:
                bucket["latencies"].append(protocol["latency_ms"])

    for bucket in protocol_summary.values():
        latencies = bucket.pop("latencies")
        bucket["average_latency_ms"] = round(statistics.mean(latencies)) if latencies else None

    latencies = [row["latency_ms"] for row in rows if row["latency_ms"] is not None]
    fingerprint_input = {
        "sources": [
            {
                "key": source["key"],
                "status": source["status"],
                "fetched_count": source["fetched_count"],
                "accepted_count": source["accepted_count"],
                "published_at": source["published_at"],
                "etag": source["etag"],
            }
            for source in source_reports
        ],
        "results": rows,
    }
    fingerprint = hashlib.sha256(
        json.dumps(fingerprint_input, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    public_sources = [
        {
            "key": source["key"],
            "name": source["name"],
            "license": source["license"],
            "status": source["status"],
            "fetched_count": source["fetched_count"],
            "accepted_count": source["accepted_count"],
            "published_at": source["published_at"],
        }
        for source in source_reports
    ]

    return {
        "schema_version": 1,
        "generated_at": utc_now(),
        "refresh_interval_minutes": 5,
        "fingerprint": fingerprint,
        "count": len(rows),
        "test_reported_count": sum(1 for row in rows if row["status"] == "source_test_reported"),
        "listed_only_count": sum(1 for row in rows if row["status"] != "source_test_reported"),
        "truncated": len(records) > MAX_PUBLIC_ROWS,
        "average_latency_ms": round(statistics.mean(latencies)) if latencies else None,
        "protocol_summary": protocol_summary,
        "sources": public_sources,
        "results": rows,
        "note": (
            "Kayıtlar herkese açık üçüncü taraf proxy listelerinden derlenir. Kaynak ölçümü bulunması anlık erişilebilirlik garantisi değildir. "
            "Listeye eklenmiş olmak proxy sahibinin kullanım izni verdiği anlamına gelmez; kullanmadan önce kaynağın şartlarını kontrol edin."
        ),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", required=True, help="Public proxy directory JSON snapshot output path")
    args = parser.parse_args()

    records: dict[tuple[str, int], dict[str, Any]] = {}
    reports: list[dict[str, Any]] = []
    failures: list[str] = []

    for source in SOURCES:
        try:
            report = collect_source(source, records)
            reports.append(report)
            print(
                f'[OK] {source["name"]}: {report["fetched_count"]} kayıt okundu, '
                f'{report["accepted_count"]} kaynak eşleşmesi işlendi.',
                flush=True,
            )
        except Exception as exc:
            failures.append(source["key"])
            print(f'[HATA] {source["name"]}: {type(exc).__name__}: {exc}', flush=True)

    # Publish a useful partial catalogue when at least two independent feeds are healthy.
    # If fewer than two sources work, retain the previous public snapshot.
    if len(reports) < 2:
        print("Yeterli sayıda kaynak yanıt vermedi; mevcut yayın korunacak.", file=sys.stderr)
        return 2
    if failures:
        print(f"[UYARI] {len(failures)} kaynak atlandı; çalışan kaynaklardan gelen kayıtlar yayınlanacak.", flush=True)
    if not records:
        print("Hiç kayıt toplanamadı; mevcut yayın korunacak.", file=sys.stderr)
        return 3

    snapshot = build_public_snapshot(records, reports)
    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(
        f'[TAMAM] {snapshot["count"]} proxy kaydı, '
        f'{len(snapshot["sources"])} kaynak, '
        f'{len(snapshot["protocol_summary"])} protokol. Kaynak ölçümleri ayrı etiketlendi.',
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
