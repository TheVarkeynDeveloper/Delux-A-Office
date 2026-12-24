"""INSTA TRACE: privacy-limited public archive metadata index.

This module queries historical archive indexes for one exact Instagram profile
URL. It stores capture metadata and archive replay links only. It does not
visit Instagram, log in, scrape profile content, enumerate followers/following,
or infer missing history.
"""
from __future__ import annotations

import asyncio
import csv
import io
import json
import re
import time
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, unquote, urlparse, urlsplit, urlunsplit
from uuid import UUID, uuid4

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import _check_origin, _db, current_user

router = APIRouter(prefix="/api/v1/insta-trace", tags=["insta-trace"])

ALLOWED_DAYS = {90, 180, 365}
MAX_RECORDS_PER_SOURCE = 250
MAX_TOTAL_RECORDS = 1000
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
MAX_COMMONCRAWL_INDEXES = 32
MAX_JOB_ATTEMPTS = 3
WORKER_POLL_SECONDS = 1.5
STALE_JOB_MINUTES = 10
HTTP_TIMEOUT = aiohttp.ClientTimeout(total=20, connect=5, sock_read=10)
USER_AGENT = "Delux-InstaTrace-ArchiveIndexer/1.0 (+https://deluxhacktools.onrender.com)"
USERNAME_RE = re.compile(r"^[A-Za-z0-9._]{1,30}$")

SOURCES = [
    {
        "id": "wayback",
        "name": "Internet Archive Wayback Machine",
        "website": "https://web.archive.org/",
        "kind": "CDX capture index",
    },
    {
        "id": "arquivo",
        "name": "Arquivo.pt",
        "website": "https://arquivo.pt/",
        "kind": "Memento / version history",
    },
    {
        "id": "commoncrawl",
        "name": "Common Crawl",
        "website": "https://index.commoncrawl.org/",
        "kind": "CDXJ capture indexes",
    },
]


class ScanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    target: str = Field(min_length=1, max_length=220)
    days: int
    authorized: bool


def normalize_target(value: str) -> tuple[str, str]:
    """Return (username, canonical profile URL); only one profile path is allowed."""
    raw = (value or "").strip()
    if raw.startswith("@"):
        raw = raw[1:]
    if "://" not in raw and "/" not in raw:
        if not USERNAME_RE.fullmatch(raw):
            raise ValueError("Instagram kullanıcı adı biçimi geçersiz.")
        username = raw
    else:
        try:
            parsed = urlsplit(raw)
            host = (parsed.hostname or "").lower()
            port = parsed.port
        except ValueError:
            raise ValueError("Profil URL'si geçerli biçimde değil.") from None
        if any(ord(char) < 32 for char in raw) or "\\" in raw:
            raise ValueError("Profil URL'si geçerli biçimde değil.")
        if parsed.scheme.lower() not in {"http", "https"}:
            raise ValueError("Yalnızca Instagram profil bağlantısı kullanılabilir.")
        if host not in {"instagram.com", "www.instagram.com"}:
            raise ValueError("Bağlantı instagram.com alan adına ait olmalı.")
        if parsed.username is not None or parsed.password is not None or port is not None:
            raise ValueError("Profil bağlantısında ek adres bilgisi kullanılamaz.")
        path = parsed.path.strip("/")
        parts = [part for part in path.split("/") if part]
        if len(parts) != 1 or not USERNAME_RE.fullmatch(parts[0]):
            raise ValueError("Yalnızca tek bir Instagram profil adresi girilebilir.")
        if parsed.query or parsed.fragment:
            raise ValueError("Profil bağlantısında sorgu veya parça parametresi kullanılamaz.")
        username = parts[0]
    return username, f"https://www.instagram.com/{username}/"


async def init_insta_trace() -> None:
    async with _db().acquire() as conn:
        await conn.execute("CREATE SCHEMA IF NOT EXISTS delux_trace")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_trace.jobs (
                id uuid PRIMARY KEY,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                target_username varchar(30) NOT NULL,
                target_url text NOT NULL,
                period_days integer NOT NULL CHECK (period_days IN (90,180,365)),
                status varchar(16) NOT NULL,
                records_count integer NOT NULL DEFAULT 0,
                created_at timestamptz NOT NULL DEFAULT now(),
                finished_at timestamptz
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_trace.records (
                id bigserial PRIMARY KEY,
                job_id uuid NOT NULL REFERENCES delux_trace.jobs(id) ON DELETE CASCADE,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                source_id varchar(24) NOT NULL,
                captured_at timestamptz NOT NULL,
                original_url text NOT NULL,
                archive_url text NOT NULL,
                mime_type varchar(160),
                status_code integer,
                digest varchar(100),
                content_length bigint,
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE (job_id, source_id, captured_at, original_url)
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_trace.source_logs (
                id bigserial PRIMARY KEY,
                job_id uuid NOT NULL REFERENCES delux_trace.jobs(id) ON DELETE CASCADE,
                source_id varchar(24) NOT NULL,
                status varchar(16) NOT NULL,
                records_found integer NOT NULL DEFAULT 0,
                elapsed_ms integer NOT NULL DEFAULT 0,
                message varchar(500) NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS insta_trace_jobs_user_idx
            ON delux_trace.jobs(user_id, created_at DESC)
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS insta_trace_records_job_idx
            ON delux_trace.records(job_id, captured_at DESC)
        """)
        await conn.execute("""
            ALTER TABLE delux_trace.jobs
            ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0
        """)
        await conn.execute("""
            ALTER TABLE delux_trace.jobs
            ADD COLUMN IF NOT EXISTS started_at timestamptz
        """)
        await conn.execute("""
            ALTER TABLE delux_trace.jobs
            ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()
        """)
        await conn.execute("""
            ALTER TABLE delux_trace.jobs
            ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz
        """)
        await conn.execute("""
            ALTER TABLE delux_trace.jobs
            ADD COLUMN IF NOT EXISTS last_error varchar(500)
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS insta_trace_queue_idx
            ON delux_trace.jobs(status, next_attempt_at, created_at)
        """)
        await conn.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS insta_trace_source_logs_unique_idx
            ON delux_trace.source_logs(job_id, source_id)
        """)
        await conn.execute("""
            UPDATE delux_trace.jobs
            SET status='queued', updated_at=now()
            WHERE status='running' AND started_at IS NULL
        """)
        await conn.execute("""
            UPDATE delux_trace.jobs
            SET status='failed', finished_at=now(), started_at=NULL, updated_at=now(),
                last_error='Yeniden deneme sınırı aşıldı; yeni tarama başlatılmalı.'
            WHERE status IN ('queued','running')
              AND attempts >= 3
              AND (status='queued' OR COALESCE(started_at, created_at) < now() - interval '10 minutes')
        """)


def _parse_timestamp(value: str | None) -> datetime | None:
    raw = str(value or "")
    if not re.fullmatch(r"\d{14}", raw):
        return None
    try:
        parsed = datetime.strptime(raw, "%Y%m%d%H%M%S")
        return parsed.replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return None


def _clean_archive_url(value: str | None, allowed_hosts: set[str]) -> str | None:
    """Accept only HTTPS archive links on an exact provider allow-list."""
    if not value or len(value) > 3000:
        return None
    try:
        parsed = urlsplit(value)
        host = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        return None
    if (
        parsed.scheme.lower() != "https"
        or host not in allowed_hosts
        or parsed.username is not None
        or parsed.password is not None
        or port not in (None, 443)
        or not parsed.path.startswith("/")
        or "\\" in value
        or any(ord(char) < 32 for char in value)
    ):
        return None
    return urlunsplit(("https", host, parsed.path, parsed.query, ""))


def _clean_capture_url(value: str | None, target_url: str) -> str | None:
    """Keep only this Instagram profile and its own URL subtree; remove query data."""
    if not value or len(value) > 3000:
        return None
    try:
        parsed = urlsplit(value)
        host = (parsed.hostname or "").lower()
        port = parsed.port
        target = urlsplit(target_url)
        target_parts = [part for part in unquote(target.path).split("/") if part]
        capture_path = unquote(parsed.path)
    except ValueError:
        return None
    if (
        parsed.scheme.lower() not in {"http", "https"}
        or host not in {"instagram.com", "www.instagram.com"}
        or parsed.username is not None
        or parsed.password is not None
        or port not in (None, 80, 443)
        or not target_parts
        or "\\" in value
        or any(ord(char) < 32 for char in value)
    ):
        return None
    target_username = target_parts[0].casefold()
    decoded_parts = [part for part in capture_path.split("/") if part]
    if any(part in {".", ".."} for part in decoded_parts):
        return None
    path = capture_path.rstrip("/")
    profile_root = "/" + target_username
    if path.casefold() != profile_root and not path.casefold().startswith(profile_root + "/"):
        return None
    # Queries can contain tracking identifiers or other user-supplied values.
    canonical_host = "www.instagram.com"
    return urlunsplit(("https", canonical_host, parsed.path or "/", "", ""))


async def _read_text(response: aiohttp.ClientResponse) -> str:
    raw = await response.content.read(MAX_RESPONSE_BYTES + 1)
    if len(raw) > MAX_RESPONSE_BYTES:
        raise ValueError("Arşiv kaynağının yanıtı boyut sınırını aştı.")
    return raw.decode(response.charset or "utf-8", errors="replace")


async def _get_text(session: aiohttp.ClientSession, url: str, params=None) -> tuple[int, str]:
    """Make a bounded GET with one retry for temporary upstream throttling/errors."""
    for attempt in range(2):
        async with session.get(url, params=params, allow_redirects=False) as response:
            if response.status == 200:
                return response.status, await _read_text(response)
            retryable = response.status == 429 or response.status in {500, 502, 503, 504}
            if retryable and attempt == 0:
                retry_after = response.headers.get("Retry-After", "")
                try:
                    delay = max(0.25, min(float(retry_after), 2.0))
                except (TypeError, ValueError):
                    delay = 0.5
            else:
                raise RuntimeError(f"Arşiv kaynağı HTTP {response.status}.")
        await asyncio.sleep(delay)
    raise RuntimeError("Arşiv kaynağı tekrar denemeden sonra da yanıt vermedi.")


def _within_range(captured_at: datetime | None, since: datetime, until: datetime) -> bool:
    return bool(captured_at and since <= captured_at <= until)


def _record(
    source_id: str,
    captured_at: datetime | None,
    original_url: str | None,
    archive_url: str | None,
    mime_type=None,
    status_code=None,
    digest=None,
    content_length=None,
    *,
    since: datetime,
    until: datetime,
    target_url: str,
):
    if not captured_at or not _within_range(captured_at, since, until):
        return None
    clean_original = _clean_capture_url(original_url, target_url)
    archive_hosts = {
        "wayback": {"web.archive.org"},
        "arquivo": {"arquivo.pt"},
        "commoncrawl": {"index.commoncrawl.org"},
    }
    allowed_hosts = archive_hosts.get(source_id, set())
    clean_archive = _clean_archive_url(archive_url, allowed_hosts)
    if not clean_original or not clean_archive:
        return None
    return {
        "source_id": source_id,
        "captured_at": captured_at,
        "original_url": clean_original,
        "archive_url": clean_archive,
        "mime_type": str(mime_type or "")[:160] or None,
        "status_code": int(status_code) if str(status_code or "").isdigit() else None,
        "digest": str(digest or "")[:100] or None,
        "content_length": int(content_length) if str(content_length or "").isdigit() else None,
    }


async def _wayback(
    session, target_url, since, until
) -> tuple[list[dict], str]:
    params = [
        ("url", target_url),
        ("matchType", "prefix"),
        ("output", "json"),
        ("fl", "timestamp,original,mimetype,statuscode,digest,length"),
        ("filter", "statuscode:200"),
        ("filter", "mimetype:text/html"),
        ("from", since.strftime("%Y%m%d")),
        ("to", until.strftime("%Y%m%d")),
        ("collapse", "digest"),
        ("limit", str(MAX_RECORDS_PER_SOURCE)),
        ("gzip", "false"),
    ]
    _, body = await _get_text(session, "https://web.archive.org/cdx/search/cdx", params)
    payload = json.loads(body)
    if not isinstance(payload, list) or not payload:
        return [], "Kaynak yanıt verdi; kayıt bulunamadı."
    records = []
    for row in payload[1:]:
        if not isinstance(row, list) or len(row) < 6:
            continue
        captured = _parse_timestamp(row[0])
        original = _clean_capture_url(row[1], target_url)
        if not original:
            continue
        archive = f"https://web.archive.org/web/{row[0]}/{original}"
        item = _record(
            "wayback", captured, original, archive, row[2], row[3], row[4], row[5],
            since=since, until=until, target_url=target_url,
        )
        if item:
            records.append(item)
    return records, "Wayback CDX indeks sorgusu tamamlandı."


async def _arquivo(
    session, target_url, since, until
) -> tuple[list[dict], str]:
    params = {
        "versionHistory": target_url,
        "from": since.strftime("%Y%m%d"),
        "to": until.strftime("%Y%m%d"),
        "maxItems": str(MAX_RECORDS_PER_SOURCE),
        "offset": "0",
    }
    _, body = await _get_text(session, "https://arquivo.pt/textsearch", params)
    payload = json.loads(body)
    rows = payload.get("response_items", []) if isinstance(payload, dict) else []
    records = []
    for row in rows[:MAX_RECORDS_PER_SOURCE]:
        if not isinstance(row, dict):
            continue
        stamp = str(row.get("tstamp") or "")
        original = row.get("originalURL") or target_url
        archive = _clean_archive_url(row.get("linkToArchive"), {"arquivo.pt"})
        item = _record(
            "arquivo", _parse_timestamp(stamp), original, archive,
            row.get("mimeType"), row.get("statusCode"), row.get("digest"),
            row.get("contentLength"), since=since, until=until, target_url=target_url,
        )
        if item:
            records.append(item)
    return records, "Arquivo.pt versionHistory sorgusu tamamlandı."


def _commoncrawl_date(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def select_commoncrawl_collections(
    collections: list[dict], since: datetime, until: datetime, limit: int = MAX_COMMONCRAWL_INDEXES
) -> list[dict]:
    """Choose indexes whose published crawl window intersects the requested period."""
    selected = []
    for collection in collections:
        start = _commoncrawl_date(collection.get("from"))
        end = _commoncrawl_date(collection.get("to"))
        collection_id = str(collection.get("id") or "")
        api = str(collection.get("cdx-api") or "")
        try:
            parsed = urlsplit(api)
        except ValueError:
            continue
        safe_api = _clean_archive_url(api, {"index.commoncrawl.org"})
        if (
            not start or not end
            or not collection_id or not re.fullmatch(r"[A-Za-z0-9-]{1,80}", collection_id)
            or not safe_api
            or parsed.path != f"/{collection_id}-index"
            or parsed.query
        ):
            continue
        if start <= until and end >= since:
            selected.append(collection)
    selected.sort(key=lambda item: str(item.get("to") or ""), reverse=True)
    return selected[:limit]


async def _query_commoncrawl_collection(
    session, collection, target_url, since, until
) -> tuple[list[dict], bool]:
    collection_id = str(collection["id"])
    api = str(collection["cdx-api"])
    params = [
        ("url", target_url),
        ("matchType", "prefix"),
        ("output", "json"),
        ("filter", "status:200"),
        ("filter", "mime:text/html"),
        ("from", since.strftime("%Y%m%d")),
        ("to", until.strftime("%Y%m%d")),
        ("limit", "50"),
    ]
    _, lines = await _get_text(session, api, params)
    results = []
    archive_index_url = (
        "https://index.commoncrawl.org/"
        + quote(collection_id, safe="-")
        + "-index?url="
        + quote(target_url, safe="")
        + "&output=json"
    )
    for line in lines.splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        captured = _parse_timestamp(str(row.get("timestamp") or ""))
        item = _record(
            "commoncrawl", captured, row.get("url") or target_url,
            archive_index_url, row.get("mime"), row.get("status"),
            row.get("digest"), row.get("length"),
            since=since, until=until, target_url=target_url,
        )
        if item:
            results.append(item)
    return results, True


async def _commoncrawl(
    session, target_url, since, until
) -> tuple[list[dict], str]:
    _, body = await _get_text(session, "https://index.commoncrawl.org/collinfo.json")
    collections = json.loads(body)
    if not isinstance(collections, list):
        raise ValueError("Common Crawl indeks listesi beklenen biçimde değil.")
    selected = select_commoncrawl_collections(collections, since, until)
    if not selected:
        return [], "Common Crawl yayınlanmış indekslerinde bu tarih aralığını kapsayan tarama yok."

    semaphore = asyncio.Semaphore(4)

    async def run_one(collection):
        async with semaphore:
            try:
                return await _query_commoncrawl_collection(
                    session, collection, target_url, since, until
                )
            except Exception:
                return [], False

    outcomes = await asyncio.gather(*(run_one(item) for item in selected))
    successful = sum(1 for _records, ok in outcomes if ok)
    records = [record for batch, _ok in outcomes for record in batch]
    if successful == 0:
        raise RuntimeError("Common Crawl indekslerine erişilemedi.")
    records.sort(key=lambda item: item["captured_at"], reverse=True)
    return records[:MAX_RECORDS_PER_SOURCE], (
        f"{successful}/{len(selected)} tarihçe ile eşleşen Common Crawl indeksi sorgulandı."
    )


async def _run_source(source_id, session, target_url, since, until):
    started = time.monotonic()
    try:
        if source_id == "wayback":
            records, message = await _wayback(session, target_url, since, until)
        elif source_id == "arquivo":
            records, message = await _arquivo(session, target_url, since, until)
        else:
            records, message = await _commoncrawl(session, target_url, since, until)
        status = "ok" if records else "empty"
        if not records:
            message = "Kaynak erişilebildi; seçilen tarih aralığında eşleşen kayıt yok."
    except asyncio.TimeoutError:
        records, status, message = [], "error", "Kaynak zaman aşımına uğradı."
    except (aiohttp.ClientError, RuntimeError, ValueError, json.JSONDecodeError):
        records, status, message = [], "error", "Kaynak sorgusu tamamlanamadı; daha sonra tekrar denenebilir."
    except Exception:
        records, status, message = [], "error", "Beklenmeyen kaynak hatası; ayrıntı güvenlik için gizlendi."
    elapsed = int((time.monotonic() - started) * 1000)
    return source_id, records, {
        "source_id": source_id,
        "status": status,
        "records_found": len(records),
        "elapsed_ms": elapsed,
        "message": message,
    }


_WORKER_TASK: asyncio.Task | None = None
_WORKER_STOP = asyncio.Event()


async def _claim_next_job():
    """Claim one queued or abandoned job atomically across API instances."""
    async with _db().acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                """
                SELECT id,user_id,target_username,target_url,period_days,attempts
                FROM delux_trace.jobs
                WHERE attempts < $1
                  AND (
                    (status='queued' AND (next_attempt_at IS NULL OR next_attempt_at <= now()))
                    OR
                    (status='running' AND COALESCE(started_at, created_at) < now() - make_interval(mins => $2))
                  )
                ORDER BY created_at ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
                """,
                MAX_JOB_ATTEMPTS, STALE_JOB_MINUTES,
            )
            if not row:
                return None
            await conn.execute(
                """
                UPDATE delux_trace.jobs
                SET status='running', started_at=now(), updated_at=now(),
                    attempts=attempts+1, next_attempt_at=NULL, last_error=NULL
                WHERE id=$1
                """,
                row["id"],
            )
            return dict(row)


async def _persist_source_result(job_id, user_id, records, log) -> bool:
    """Persist each source independently so the UI can show progress as it arrives."""
    async with _db().acquire() as conn:
        async with conn.transaction():
            job = await conn.fetchrow(
                "SELECT id FROM delux_trace.jobs WHERE id=$1 AND user_id=$2 FOR UPDATE",
                job_id, user_id,
            )
            if not job:
                return False
            for record in records:
                await conn.execute(
                    """
                    INSERT INTO delux_trace.records
                      (job_id,user_id,source_id,captured_at,original_url,archive_url,
                       mime_type,status_code,digest,content_length)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                    ON CONFLICT (job_id,source_id,captured_at,original_url) DO NOTHING
                    """,
                    job_id, user_id, record["source_id"], record["captured_at"],
                    record["original_url"], record["archive_url"], record["mime_type"],
                    record["status_code"], record["digest"], record["content_length"],
                )
            await conn.execute(
                "DELETE FROM delux_trace.source_logs WHERE job_id=$1 AND source_id=$2",
                job_id, log["source_id"],
            )
            await conn.execute(
                """
                INSERT INTO delux_trace.source_logs
                  (job_id,source_id,status,records_found,elapsed_ms,message)
                VALUES ($1,$2,$3,$4,$5,$6)
                """,
                job_id, log["source_id"], log["status"], log["records_found"],
                log["elapsed_ms"], log["message"],
            )
            await conn.execute(
                """
                UPDATE delux_trace.jobs
                SET records_count=(
                    SELECT count(*) FROM delux_trace.records WHERE job_id=$1
                ), updated_at=now()
                WHERE id=$1
                """,
                job_id,
            )
            return True


async def _finish_job(job_id, user_id, source_logs) -> None:
    failures = sum(1 for item in source_logs if item["status"] == "error")
    successes = len(source_logs) - failures
    status = "complete" if failures == 0 else ("partial" if successes else "failed")
    await _db().execute(
        """
        UPDATE delux_trace.jobs
        SET status=$3, finished_at=now(), started_at=NULL, updated_at=now(),
            last_error=CASE WHEN $3='failed' THEN 'Tüm arşiv kaynakları başarısız oldu.' ELSE NULL END
        WHERE id=$1 AND user_id=$2 AND status='running'
        """,
        job_id, user_id, status,
    )


async def _process_job(job) -> None:
    job_id = job["id"]
    user_id = job["user_id"]
    target_url = job["target_url"]
    until = datetime.now(timezone.utc)
    since = until - timedelta(days=job["period_days"])
    connector = aiohttp.TCPConnector(limit=8, ttl_dns_cache=300)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json, text/plain;q=0.9"}
    tasks = []
    source_logs = []
    try:
        async with aiohttp.ClientSession(
            connector=connector, timeout=HTTP_TIMEOUT, headers=headers, trust_env=False
        ) as session:
            tasks = [
                asyncio.create_task(_run_source(source_id, session, target_url, since, until))
                for source_id in ("wayback", "arquivo", "commoncrawl")
            ]
            for completed in asyncio.as_completed(tasks):
                source_id, records, log = await completed
                source_logs.append(log)
                still_exists = await _persist_source_result(job_id, user_id, records, log)
                if not still_exists:
                    for task in tasks:
                        if not task.done():
                            task.cancel()
                    break
        await _finish_job(job_id, user_id, source_logs)
    except asyncio.CancelledError:
        for task in tasks:
            if not task.done():
                task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        await _db().execute(
            """
            UPDATE delux_trace.jobs
            SET status=CASE WHEN attempts < $3 THEN 'queued' ELSE 'failed' END,
                started_at=NULL,
                next_attempt_at=CASE WHEN attempts < $3 THEN now() ELSE NULL END,
                finished_at=CASE WHEN attempts < $3 THEN NULL ELSE now() END,
                updated_at=now(),
                last_error='Worker yeniden başlatıldığı için iş kesildi; tekrar kuyruğa alındı.'
            WHERE id=$1 AND user_id=$2 AND status='running'
            """,
            job_id, user_id, MAX_JOB_ATTEMPTS,
        )
        raise
    except Exception as exc:
        # Keep user-facing diagnostics non-sensitive; store only a bounded exception class.
        error_label = type(exc).__name__[:80]
        await _db().execute(
            """
            UPDATE delux_trace.jobs
            SET status=CASE WHEN attempts < $3 THEN 'queued' ELSE 'failed' END,
                started_at=NULL,
                next_attempt_at=CASE WHEN attempts < $3
                    THEN now() + make_interval(secs => LEAST(120, 15 * attempts))
                    ELSE NULL END,
                finished_at=CASE WHEN attempts < $3 THEN NULL ELSE now() END,
                updated_at=now(), last_error=$4
            WHERE id=$1 AND user_id=$2 AND status='running'
            """,
            job_id, user_id, MAX_JOB_ATTEMPTS, f"İşleme hatası: {error_label}",
        )


async def _worker_loop() -> None:
    while not _WORKER_STOP.is_set():
        try:
            job = await _claim_next_job()
            if job:
                await _process_job(job)
                continue
        except asyncio.CancelledError:
            raise
        except Exception:
            # A transient database fault must not terminate the worker permanently.
            pass
        try:
            await asyncio.wait_for(_WORKER_STOP.wait(), timeout=WORKER_POLL_SECONDS)
        except asyncio.TimeoutError:
            continue


def start_insta_trace_worker() -> None:
    global _WORKER_TASK
    if _WORKER_TASK is None or _WORKER_TASK.done():
        _WORKER_STOP.clear()
        _WORKER_TASK = asyncio.create_task(_worker_loop(), name="insta-trace-worker")


async def stop_insta_trace_worker() -> None:
    global _WORKER_TASK
    _WORKER_STOP.set()
    if _WORKER_TASK is not None:
        try:
            await asyncio.wait_for(_WORKER_TASK, timeout=8)
        except asyncio.TimeoutError:
            _WORKER_TASK.cancel()
            try:
                await _WORKER_TASK
            except asyncio.CancelledError:
                pass
        finally:
            _WORKER_TASK = None


@router.get("/sources")
async def list_sources(user=Depends(current_user)):
    return {"sources": SOURCES, "scope": "public_archive_metadata_only"}


@router.get("/jobs")
async def list_jobs(user=Depends(current_user)):
    rows = await _db().fetch(
        """
        SELECT j.id, j.target_username, j.target_url, j.period_days, j.status,
               j.records_count, j.created_at, j.finished_at, j.attempts, j.last_error
        FROM delux_trace.jobs j
        WHERE j.user_id=$1
        ORDER BY j.created_at DESC
        LIMIT 40
        """,
        user["id"],
    )
    return {
        "jobs": [
            {
                "id": str(row["id"]),
                "target_username": row["target_username"],
                "target_url": row["target_url"],
                "period_days": row["period_days"],
                "status": row["status"],
                "records_count": row["records_count"],
                "attempts": row["attempts"],
                "last_error": row["last_error"],
                "created_at": row["created_at"].isoformat(),
                "finished_at": row["finished_at"].isoformat() if row["finished_at"] else None,
            }
            for row in rows
        ]
    }


@router.post("/scans", status_code=202)
async def create_scan(request: Request, payload: ScanRequest, user=Depends(current_user)):
    _check_origin(request)
    if payload.authorized is not True:
        raise HTTPException(status_code=403, detail="Hesap sahibi veya açık izinli kullanım onayı gerekli.")
    if payload.days not in ALLOWED_DAYS:
        raise HTTPException(status_code=422, detail="Tarih aralığı 90, 180 veya 365 gün olmalı.")
    try:
        username, target_url = normalize_target(payload.target)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None

    job_id = uuid4()
    async with _db().acquire() as conn:
        async with conn.transaction():
            # Serialize quota checks for the same account to prevent parallel-request bypass.
            await conn.execute(
                "SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))",
                str(user["id"]),
            )
            recent = await conn.fetchval(
                """
                SELECT count(*) FROM delux_trace.jobs
                WHERE user_id=$1 AND created_at > now() - interval '24 hours'
                """,
                user["id"],
            )
            if int(recent or 0) >= 10:
                raise HTTPException(status_code=429, detail="24 saat içinde en fazla 10 arşiv sorgusu açılabilir.")
            await conn.execute(
                """
                INSERT INTO delux_trace.jobs
                  (id,user_id,target_username,target_url,period_days,status)
                VALUES ($1,$2,$3,$4,$5,'queued')
                """,
                job_id, user["id"], username, target_url, payload.days,
            )

    return {
        "job": {
            "id": str(job_id),
            "target_username": username,
            "target_url": target_url,
            "period_days": payload.days,
            "status": "queued",
            "records_count": 0,
            "attempts": 0,
        },
        "records": [],
        "source_logs": [],
        "notice": "Tarama kuyruğa alındı. Kaynaklar sırayla sorgulanacak; sonuçlar geldikçe kaydedilir.",
    }


@router.get("/jobs/{job_id}")
async def get_job(job_id: str, user=Depends(current_user)):
    try:
        parsed_id = UUID(job_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Arşiv işi kimliği geçersiz.") from None
    job = await _db().fetchrow(
        """
        SELECT id,target_username,target_url,period_days,status,records_count,created_at,
               finished_at,attempts,last_error
        FROM delux_trace.jobs WHERE id=$1 AND user_id=$2
        """,
        parsed_id, user["id"],
    )
    if not job:
        raise HTTPException(status_code=404, detail="Arşiv işi bulunamadı.")
    records = await _db().fetch(
        """
        SELECT source_id,captured_at,original_url,archive_url,mime_type,status_code,digest,content_length
        FROM delux_trace.records WHERE job_id=$1 AND user_id=$2
        ORDER BY captured_at DESC LIMIT 1000
        """,
        parsed_id, user["id"],
    )
    logs = await _db().fetch(
        """
        SELECT source_id,status,records_found,elapsed_ms,message,created_at
        FROM delux_trace.source_logs WHERE job_id=$1
        ORDER BY id ASC
        """,
        parsed_id,
    )
    return {
        "job": {
            "id": str(job["id"]),
            "target_username": job["target_username"],
            "target_url": job["target_url"],
            "period_days": job["period_days"],
            "status": job["status"],
            "records_count": job["records_count"],
            "attempts": job["attempts"],
            "last_error": job["last_error"],
            "created_at": job["created_at"].isoformat(),
            "finished_at": job["finished_at"].isoformat() if job["finished_at"] else None,
        },
        "records": [
            {
                "source_id": row["source_id"],
                "captured_at": row["captured_at"].isoformat(),
                "original_url": row["original_url"],
                "archive_url": row["archive_url"],
                "mime_type": row["mime_type"],
                "status_code": row["status_code"],
                "digest": row["digest"],
                "content_length": row["content_length"],
            }
            for row in records
        ],
        "source_logs": [
            {
                "source_id": row["source_id"],
                "status": row["status"],
                "records_found": row["records_found"],
                "elapsed_ms": row["elapsed_ms"],
                "message": row["message"],
                "created_at": row["created_at"].isoformat(),
            }
            for row in logs
        ],
    }


@router.get("/jobs/{job_id}/export.json")
async def export_json(job_id: str, user=Depends(current_user)):
    data = await get_job(job_id, user)
    body = json.dumps(data, ensure_ascii=False, indent=2, default=str)
    return Response(
        content=body,
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="insta-trace-{data["job"]["target_username"]}.json"',
            "Cache-Control": "no-store",
        },
    )


@router.get("/jobs/{job_id}/export.csv")
async def export_csv(job_id: str, user=Depends(current_user)):
    data = await get_job(job_id, user)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "source", "captured_at_utc", "original_url", "archive_url",
        "mime_type", "status_code", "digest", "content_length",
    ])
    for row in data["records"]:
        cells = [
            row.get("source_id"), row.get("captured_at"), row.get("original_url"),
            row.get("archive_url"), row.get("mime_type"), row.get("status_code"),
            row.get("digest"), row.get("content_length"),
        ]
        writer.writerow([
            ("'" + value if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")) else value)
            for value in cells
        ])
    filename = f'insta-trace-{data["job"]["target_username"]}.csv'
    return Response(
        content=output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )


@router.delete("/jobs/{job_id}")
async def delete_job(job_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    try:
        parsed_id = UUID(job_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Arşiv işi kimliği geçersiz.") from None
    result = await _db().execute(
        "DELETE FROM delux_trace.jobs WHERE id=$1 AND user_id=$2",
        parsed_id, user["id"],
    )
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Arşiv işi bulunamadı.")
    return {"ok": True}
