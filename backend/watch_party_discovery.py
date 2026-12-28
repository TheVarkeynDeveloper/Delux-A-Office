"""Public-room discovery, room visibility and title-based YouTube search."""
from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict

from backend.auth import current_user, _db, _check_origin
from backend.watch_party import _emit, _require_member, _room_by_code, ROOM_CODE_RE

router = APIRouter(prefix="/api/v1/watch-party", tags=["watch-party-discovery"])

_SEARCH_REQUESTS: dict[str, deque[float]] = defaultdict(deque)
_SEARCH_CACHE: dict[str, tuple[float, list[dict]]] = {}
SEARCH_CACHE_SECONDS = 90
SEARCH_WINDOW_SECONDS = 60
SEARCH_MAX_REQUESTS = 8


class RoomVisibilityBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    visibility: Literal["public", "private"]


def normalize_search_entries(entries, limit: int = 8) -> list[dict]:
    """Return safe, display-ready YouTube search metadata; never media bytes."""
    results = []
    for entry in entries or []:
        if not isinstance(entry, dict):
            continue
        video_id = str(entry.get("id") or "").strip()
        if not (video_id.isascii() and len(video_id) == 11 and all(ch.isalnum() or ch in "_-" for ch in video_id)):
            continue
        title = " ".join(str(entry.get("title") or "").split())[:180]
        if not title:
            continue
        thumbnail = ""
        thumbnails = entry.get("thumbnails") or []
        if isinstance(thumbnails, list):
            for item in reversed(thumbnails):
                if not isinstance(item, dict):
                    continue
                candidate = str(item.get("url") or "")
                if candidate.startswith(("https://i.ytimg.com/", "https://yt3.ggpht.com/")):
                    thumbnail = candidate[:1000]
                    break
        if not thumbnail:
            thumbnail = f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
        duration = entry.get("duration")
        try:
            duration = max(0, min(int(float(duration)), 43200)) if duration is not None else None
        except (TypeError, ValueError, OverflowError):
            duration = None
        results.append({
            "video_id": video_id,
            "title": title,
            "channel": " ".join(str(entry.get("channel") or entry.get("uploader") or "YouTube").split())[:90],
            "duration": duration,
            "thumbnail": thumbnail,
            "url": f"https://www.youtube.com/watch?v={video_id}",
        })
        if len(results) >= limit:
            break
    return results


async def init_watch_party_discovery() -> None:
    """Add visibility to existing rooms without changing old rooms to public."""
    db = _db()
    async with db.acquire() as conn:
        await conn.execute("""
            ALTER TABLE public.watch_party_rooms
            ADD COLUMN IF NOT EXISTS visibility varchar(8) NOT NULL DEFAULT 'private'
        """)
        await conn.execute("""
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM pg_constraint
                    WHERE conname = 'watch_party_rooms_visibility_check'
                ) THEN
                    ALTER TABLE public.watch_party_rooms
                    ADD CONSTRAINT watch_party_rooms_visibility_check
                    CHECK (visibility IN ('public', 'private'));
                END IF;
            END $$;
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS watch_party_public_rooms_idx
            ON public.watch_party_rooms(visibility, created_at DESC)
            WHERE closed_at IS NULL
        """)


@router.get("/rooms")
async def list_public_rooms(user=Depends(current_user)):
    """List active, non-full public rooms only. Private rooms are never disclosed."""
    db = _db()
    async with db.acquire() as conn:
        rows = await conn.fetch("""
            SELECT
                r.room_code AS code,
                r.capacity,
                r.visibility,
                r.created_at,
                count(m.user_id)::int AS member_count,
                COALESCE(
                    max(m.alias) FILTER (WHERE m.user_id = r.owner_user_id),
                    'Anonim yönetici'
                ) AS host_alias,
                (r.playback_source IS NOT NULL) AS has_video,
                r.playback_source->>'title' AS video_title
            FROM public.watch_party_rooms r
            LEFT JOIN public.watch_party_members m
              ON m.room_id = r.id
             AND m.last_seen > now() - interval '60 seconds'
            WHERE r.closed_at IS NULL
              AND r.visibility = 'public'
            GROUP BY r.id, r.room_code, r.capacity, r.visibility, r.created_at, r.owner_user_id, r.playback_source
            HAVING count(m.user_id) > 0 AND count(m.user_id) < r.capacity
            ORDER BY r.created_at DESC
            LIMIT 60
        """)
    return {
        "rooms": [{
            "code": row["code"],
            "capacity": row["capacity"],
            "visibility": row["visibility"],
            "member_count": row["member_count"],
            "host_alias": row["host_alias"],
            "has_video": row["has_video"],
            "video_title": row["video_title"],
            "created_at": row["created_at"].isoformat(),
        } for row in rows]
    }


@router.patch("/rooms/{code}/visibility")
async def update_room_visibility(
    code: str,
    body: RoomVisibilityBody,
    request: Request,
    user=Depends(current_user),
):
    _check_origin(request)
    if not ROOM_CODE_RE.fullmatch(code):
        raise HTTPException(status_code=422, detail="Oda kodu geçersiz.")
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, code, lock=True)
            await _require_member(conn, room["id"], user["id"])
            if str(room["owner_user_id"]) != str(user["id"]):
                raise HTTPException(status_code=403, detail="Oda görünürlüğünü yalnızca oda sahibi değiştirebilir.")
            await conn.execute(
                "UPDATE public.watch_party_rooms SET visibility=$2 WHERE id=$1",
                room["id"], body.visibility,
            )
            await _emit(conn, room["id"], user["id"], "visibility_changed", {"visibility": body.visibility})
    return {"code": code, "visibility": body.visibility}


def _consume_search_slot(user_id: str) -> None:
    now = time.monotonic()
    bucket = _SEARCH_REQUESTS[user_id]
    while bucket and now - bucket[0] > SEARCH_WINDOW_SECONDS:
        bucket.popleft()
    if len(bucket) >= SEARCH_MAX_REQUESTS:
        raise HTTPException(status_code=429, detail="Video arama sınırına ulaştın. Bir dakika sonra tekrar dene.")
    bucket.append(now)
    if len(_SEARCH_REQUESTS) > 4096:
        for key, requests in list(_SEARCH_REQUESTS.items()):
            while requests and now - requests[0] > SEARCH_WINDOW_SECONDS:
                requests.popleft()
            if not requests:
                _SEARCH_REQUESTS.pop(key, None)


def _search_youtube(query: str, limit: int) -> list[dict]:
    # Search only: yt-dlp is explicitly configured not to download or write media.
    from yt_dlp import YoutubeDL
    options = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": "in_playlist",
        "noplaylist": True,
        "playlistend": limit,
        "cachedir": False,
        "socket_timeout": 8,
        "extractor_retries": 1,
    }
    with YoutubeDL(options) as client:
        payload = client.extract_info(f"ytsearch{limit}:{query}", download=False)
    return normalize_search_entries((payload or {}).get("entries") or [], limit)


@router.get("/videos/search")
async def search_videos(
    q: str = Query(..., min_length=2, max_length=120),
    limit: int = Query(8, ge=4, le=12),
    user=Depends(current_user),
):
    query = " ".join(q.split())
    if len(query) < 2:
        raise HTTPException(status_code=422, detail="En az iki karakterlik bir video adı gir.")
    cache_key = f"{query.casefold()}:{limit}"
    cached = _SEARCH_CACHE.get(cache_key)
    now = time.monotonic()
    if cached and now - cached[0] < SEARCH_CACHE_SECONDS:
        return {"query": query, "results": cached[1], "cached": True}

    _consume_search_slot(str(user["id"]))
    try:
        results = await asyncio.wait_for(asyncio.to_thread(_search_youtube, query, limit), timeout=16)
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="Video araması zaman aşımına uğradı. Tekrar deneyebilirsin.") from exc
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="Video arama bileşeni henüz yüklenmedi.") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail="YouTube arama servisine şu anda ulaşılamıyor.") from exc

    _SEARCH_CACHE[cache_key] = (time.monotonic(), results)
    if len(_SEARCH_CACHE) > 250:
        cutoff = time.monotonic() - SEARCH_CACHE_SECONDS
        for key, (saved_at, _items) in list(_SEARCH_CACHE.items()):
            if saved_at < cutoff:
                _SEARCH_CACHE.pop(key, None)
    return {"query": query, "results": results, "cached": False}
