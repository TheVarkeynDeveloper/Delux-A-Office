"""Authenticated, invite-only synchronized watch-party rooms."""
from __future__ import annotations

import ipaddress
import json
import os
import re
import secrets
import string
from datetime import timedelta
from typing import Literal
from urllib.parse import parse_qs, urlsplit, urlunsplit
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db, _check_origin

router = APIRouter(prefix="/api/v1/watch-party", tags=["watch-party"])
ROOM_CAPACITY_MIN = 2
ROOM_CAPACITY_MAX = 12
ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtube-nocookie.com", "youtube-nocookie.com"}
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
ROOM_CODE_RE = re.compile(r"^[A-Z0-9]{6}$")
VIDEO_EXTENSIONS = {".mp4", ".webm"}


def _public_host(hostname: str) -> bool:
    host = (hostname or "").strip(".").lower()
    if not host or host in {"localhost", "localhost.localdomain"} or host.endswith((".localhost", ".local", ".internal", ".test")):
        return False
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return True
    return address.is_global


def normalize_media_source(url: str) -> dict:
    """Allow only YouTube HTTPS embeds and direct HTTPS MP4/WebM sources."""
    if not isinstance(url, str) or not url.strip() or len(url) > 2048:
        raise ValueError("Geçerli bir medya bağlantısı gir.")
    parsed = urlsplit(url.strip())
    if parsed.scheme.lower() != "https" or parsed.username or parsed.password or not parsed.hostname:
        raise ValueError("Yalnızca güvenli HTTPS bağlantıları desteklenir.")
    host = parsed.hostname.lower().rstrip(".")
    if not _public_host(host):
        raise ValueError("Yerel veya özel ağ adresleri medya kaynağı olamaz.")
    if host in YOUTUBE_HOSTS:
        video_id = ""
        if host == "youtu.be":
            video_id = parsed.path.strip("/").split("/")[0]
        else:
            query = parse_qs(parsed.query)
            video_id = (query.get("v") or [""])[0]
            if not video_id:
                segments = [part for part in parsed.path.split("/") if part]
                if len(segments) >= 2 and segments[0] in {"embed", "shorts", "live"}:
                    video_id = segments[1]
        if not VIDEO_ID_RE.fullmatch(video_id or ""):
            raise ValueError("YouTube video bağlantısı tanınamadı.")
        return {
            "kind": "youtube",
            "video_id": video_id,
            "url": f"https://www.youtube-nocookie.com/embed/{video_id}",
            "quality_note": "YouTube kaynağının ve cihazının desteklediği kalite",
        }
    if parsed.path.lower().endswith((".mp4", ".webm")):
        safe_url = urlunsplit(("https", parsed.netloc, parsed.path, parsed.query, ""))
        return {
            "kind": "direct",
            "url": safe_url,
            "quality_note": "Kaynak dosyanın desteklediği kalite",
        }
    raise ValueError("Senkron oynatma için YouTube veya doğrudan HTTPS MP4/WebM bağlantısı kullan.")



def choose_room_host(active_member_ids: list[str], current_owner_id: str) -> tuple[str, bool]:
    """Keep an active owner or promote the first active member."""
    if current_owner_id in active_member_ids:
        return current_owner_id, False
    if active_member_ids:
        return active_member_ids[0], True
    return "", True


def evaluate_proposal_votes(electorate: set[str], votes: dict[str, str]) -> str:
    """Resolve against the electorate captured when the proposal was created."""
    if any(votes.get(member) == "reject" for member in electorate):
        return "rejected"
    if all(votes.get(member) == "approve" for member in electorate):
        return "approved"
    return "pending"


def room_needs_reconciliation(stale_member_count: int, active_member_ids: list[str], owner_user_id: str) -> bool:
    """Only lock the room row when stale seats or a missing host need reconciliation."""
    return stale_member_count > 0 or str(owner_user_id) not in {str(member_id) for member_id in active_member_ids}


class WatchPartyCreateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    capacity: int = Field(default=8, ge=ROOM_CAPACITY_MIN, le=ROOM_CAPACITY_MAX)
    visibility: Literal["public", "private"] = "private"


class WatchPartyJoinBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(pattern=ROOM_CODE_RE.pattern, min_length=6, max_length=6)


class RoomCodeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(pattern=ROOM_CODE_RE.pattern, min_length=6, max_length=6)


class ProposalBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: str = Field(min_length=2, max_length=160)
    url: str = Field(min_length=8, max_length=2048)
    rights_confirmed: bool = False
    action: Literal["host_start", "suggest"] = "suggest"


class ProposalVoteBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    vote: Literal["approve", "reject"]


class PlaybackBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    position: float = Field(ge=0, le=43200)
    playing: bool


class WatchPartyChatBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=350)


def _livekit_config():
    url = os.getenv("LIVEKIT_URL", "").strip()
    key = os.getenv("LIVEKIT_API_KEY", "").strip()
    secret = os.getenv("LIVEKIT_API_SECRET", "").strip()
    if not (url.startswith("wss://") and key and secret):
        raise HTTPException(status_code=503, detail="Sinema ses odası henüz yapılandırılmadı.")
    return url, key, secret


def _new_room_code() -> str:
    return "".join(secrets.choice(ROOM_CODE_ALPHABET) for _ in range(6))


def _alias() -> str:
    suffix = "".join(secrets.choice(string.digits) for _ in range(3))
    return f"Anonim {suffix}"


def _decode_json(value):
    if isinstance(value, str):
        try:
            return json.loads(value)
        except (TypeError, ValueError):
            return {}
    return value or {}


def _issue_token(url: str, key: str, secret: str, identity: str, alias: str, room_name: str) -> str:
    from livekit import api
    return (
        api.AccessToken(key, secret)
        .with_identity(identity)
        .with_name(alias)
        .with_grants(api.VideoGrants(
            room_join=True,
            room=room_name,
            can_publish=True,
            can_subscribe=True,
            can_publish_data=True,
        ))
        .with_ttl(timedelta(hours=2))
        .to_jwt()
    )


async def init_watch_party() -> None:
    db = _db()
    async with db.acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.watch_party_rooms (
                id uuid PRIMARY KEY,
                room_code varchar(6) UNIQUE NOT NULL,
                room_name varchar(80) UNIQUE NOT NULL,
                owner_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                capacity smallint NOT NULL CHECK (capacity BETWEEN 2 AND 12),
                visibility varchar(8) NOT NULL DEFAULT 'private' CHECK (visibility IN ('public','private')),
                playback_source jsonb,
                playback_position double precision NOT NULL DEFAULT 0,
                is_playing boolean NOT NULL DEFAULT false,
                playback_updated_at timestamptz NOT NULL DEFAULT now(),
                created_at timestamptz NOT NULL DEFAULT now(),
                closed_at timestamptz
            )
        """)
        await conn.execute("""
            ALTER TABLE public.watch_party_rooms
            ADD COLUMN IF NOT EXISTS visibility varchar(8) NOT NULL DEFAULT 'private'
            CHECK (visibility IN ('public','private'))
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.watch_party_members (
                room_id uuid NOT NULL REFERENCES public.watch_party_rooms(id) ON DELETE CASCADE,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                identity varchar(100) NOT NULL UNIQUE,
                alias varchar(32) NOT NULL,
                joined_at timestamptz NOT NULL DEFAULT now(),
                last_seen timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY(room_id, user_id)
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS watch_party_members_seen_idx ON public.watch_party_members(room_id,last_seen)")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.watch_party_proposals (
                id uuid PRIMARY KEY,
                room_id uuid NOT NULL REFERENCES public.watch_party_rooms(id) ON DELETE CASCADE,
                proposer_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                title varchar(160) NOT NULL,
                source jsonb NOT NULL,
                electorate uuid[] NOT NULL DEFAULT '{}',
                status varchar(16) NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending','approved','rejected','expired','cancelled')),
                created_at timestamptz NOT NULL DEFAULT now(),
                expires_at timestamptz NOT NULL DEFAULT now() + interval '90 seconds',
                resolved_at timestamptz
            )
        """)
        await conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS watch_party_one_pending_proposal_idx ON public.watch_party_proposals(room_id) WHERE status='pending'")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.watch_party_votes (
                proposal_id uuid NOT NULL REFERENCES public.watch_party_proposals(id) ON DELETE CASCADE,
                voter_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                vote varchar(8) NOT NULL CHECK (vote IN ('approve','reject')),
                created_at timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY(proposal_id,voter_user_id)
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.watch_party_events (
                id bigserial PRIMARY KEY,
                room_id uuid NOT NULL REFERENCES public.watch_party_rooms(id) ON DELETE CASCADE,
                actor_user_id uuid REFERENCES delux_auth.users(id) ON DELETE SET NULL,
                event_type varchar(24) NOT NULL,
                payload jsonb NOT NULL DEFAULT '{}'::jsonb,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS watch_party_events_room_idx ON public.watch_party_events(room_id,id)")


async def _emit(conn, room_id: UUID, actor_user_id: UUID | None, event_type: str, payload: dict):
    await conn.execute(
        "INSERT INTO public.watch_party_events(room_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4::jsonb)",
        room_id, actor_user_id, event_type, json.dumps(payload, ensure_ascii=False),
    )


async def _require_member(conn, room_id: UUID, user_id: UUID):
    row = await conn.fetchrow("""
        SELECT m.identity,m.alias,r.id AS room_id,r.room_name,r.room_code,r.owner_user_id,r.capacity,
               r.playback_source,r.playback_position,r.is_playing,r.playback_updated_at
        FROM public.watch_party_rooms r
        JOIN public.watch_party_members m ON m.room_id=r.id
        WHERE r.id=$1 AND r.closed_at IS NULL AND m.user_id=$2
          AND m.last_seen > now() - interval '60 seconds'
    """, room_id, user_id)
    if not row:
        raise HTTPException(status_code=403, detail="Bu sinema odasına katılımın bulunmuyor.")
    return row


async def _room_by_code(conn, code: str, lock: bool = False):
    suffix = " FOR UPDATE" if lock else ""
    row = await conn.fetchrow(
        "SELECT * FROM public.watch_party_rooms WHERE room_code=$1 AND closed_at IS NULL" + suffix,
        code,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Sinema odası bulunamadı veya kapatıldı.")
    return row


async def _create_livekit_room(url: str, key: str, secret: str, room_name: str, capacity: int):
    from livekit import api
    client = api.LiveKitAPI(url=url, api_key=key, api_secret=secret)
    try:
        await client.room.create_room(api.CreateRoomRequest(
            name=room_name,
            max_participants=capacity,
            empty_timeout=120,
        ))
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Canlı sinema odası oluşturulamadı.") from exc
    finally:
        await client.aclose()


@router.post("/rooms")
async def create_room(body: WatchPartyCreateBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    url, key, secret = _livekit_config()
    from livekit import api
    room_id = uuid4()
    room_name = "delux-watch-" + secrets.token_hex(12)
    await _create_livekit_room(url, key, secret, room_name, body.capacity)
    code = _new_room_code()
    db = _db()
    identity = "watch_" + secrets.token_urlsafe(18)
    alias = _alias()
    try:
        await db.execute("""
            INSERT INTO public.watch_party_rooms(id,room_code,room_name,owner_user_id,capacity,visibility)
            VALUES($1,$2,$3,$4,$5,$6)
        """, room_id, code, room_name, user["id"], body.capacity, body.visibility)
        await db.execute("""
            INSERT INTO public.watch_party_members(room_id,user_id,identity,alias)
            VALUES($1,$2,$3,$4)
        """, room_id, user["id"], identity, alias)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Sinema odası kaydedilemedi. Tekrar deneyebilirsin.") from exc
    try:
        token = _issue_token(url, key, secret, identity, alias, room_name)
    except Exception as exc:
        await db.execute("UPDATE public.watch_party_rooms SET closed_at=now() WHERE id=$1", room_id)
        raise HTTPException(status_code=500, detail="Sinema bağlantısı üretilemedi.") from exc
    return {
        "room_id": str(room_id), "code": code, "capacity": body.capacity, "visibility": body.visibility,
        "identity": identity, "alias": alias, "url": url, "token": token,
        "is_host": True,
    }


@router.post("/rooms/join")
async def join_room(body: WatchPartyJoinBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    url, key, secret = _livekit_config()
    db = _db()
    identity = "watch_" + secrets.token_urlsafe(18)
    alias = _alias()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, body.code, lock=True)
            await conn.execute(
                "DELETE FROM public.watch_party_members WHERE room_id=$1 AND last_seen < now() - interval '60 seconds'",
                room["id"],
            )
            existing = await conn.fetchrow(
                "SELECT identity,alias FROM public.watch_party_members WHERE room_id=$1 AND user_id=$2",
                room["id"], user["id"],
            )
            count = await conn.fetchval(
                "SELECT count(*) FROM public.watch_party_members WHERE room_id=$1",
                room["id"],
            )
            if not existing and count >= room["capacity"]:
                raise HTTPException(status_code=409, detail="Sinema odası dolu.")
            if existing:
                identity, alias = existing["identity"], existing["alias"]
                await conn.execute(
                    "UPDATE public.watch_party_members SET last_seen=now() WHERE room_id=$1 AND user_id=$2",
                    room["id"], user["id"],
                )
            else:
                await conn.execute("""
                    INSERT INTO public.watch_party_members(room_id,user_id,identity,alias)
                    VALUES($1,$2,$3,$4)
                """, room["id"], user["id"], identity, alias)
                await _emit(conn, room["id"], user["id"], "member_joined", {"alias": alias})
    token = _issue_token(url, key, secret, identity, alias, room["room_name"])
    return {
        "room_id": str(room["id"]), "code": room["room_code"], "capacity": room["capacity"], "visibility": room["visibility"],
        "identity": identity, "alias": alias, "url": url, "token": token,
        "is_host": str(room["owner_user_id"]) == str(user["id"]),
    }


@router.post("/rooms/leave")
async def leave_room(body: RoomCodeBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, body.code, lock=True)
            await _require_member(conn, room["id"], user["id"])
            await conn.execute(
                "DELETE FROM public.watch_party_members WHERE room_id=$1 AND user_id=$2",
                room["id"], user["id"],
            )
            # A pending proposal depended on this room's current membership set.
            # Cancel it so a departed member cannot block or silently authorize a choice.
            pending = await conn.fetchrow("""
                SELECT id::text AS id FROM public.watch_party_proposals
                WHERE room_id=$1 AND status='pending'
                ORDER BY created_at DESC LIMIT 1
            """, room["id"])
            if pending:
                await conn.execute(
                    "UPDATE public.watch_party_proposals SET status='cancelled',resolved_at=now() WHERE id=$1",
                    UUID(pending["id"]),
                )
                await _emit(conn, room["id"], user["id"], "proposal_cancelled", {"reason": "member_left"})
            remaining = await conn.fetchrow(
                "SELECT user_id,alias FROM public.watch_party_members WHERE room_id=$1 ORDER BY joined_at LIMIT 1",
                room["id"],
            )
            if not remaining:
                await conn.execute("UPDATE public.watch_party_rooms SET closed_at=now(),is_playing=false WHERE id=$1", room["id"])
            else:
                if str(room["owner_user_id"]) == str(user["id"]):
                    await conn.execute(
                        "UPDATE public.watch_party_rooms SET owner_user_id=$2 WHERE id=$1",
                        room["id"], remaining["user_id"],
                    )
                    await _emit(conn, room["id"], user["id"], "host_changed", {"alias": remaining["alias"]})
                await _emit(conn, room["id"], user["id"], "member_left", {"user_id": str(user["id"])})
    return {"left": True}


@router.post("/rooms/close")
async def close_room(body: RoomCodeBody, request: Request, user=Depends(current_user)):
    """Close a room permanently; only its current owner may do this."""
    _check_origin(request)
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, body.code, lock=True)
            if str(room["owner_user_id"]) != str(user["id"]):
                raise HTTPException(status_code=403, detail="Odayı yalnızca mevcut yönetici kapatabilir.")
            await conn.execute("""
                UPDATE public.watch_party_rooms
                SET closed_at=now(),is_playing=false,playback_position=0
                WHERE id=$1 AND closed_at IS NULL
            """, room["id"])
            await conn.execute("""
                UPDATE public.watch_party_proposals
                SET status='cancelled',resolved_at=now()
                WHERE room_id=$1 AND status='pending'
            """, room["id"])
            await conn.execute("DELETE FROM public.watch_party_members WHERE room_id=$1", room["id"])
            await _emit(conn, room["id"], user["id"], "room_closed", {"reason": "host_closed"})
    voice_room_closed = False
    try:
        url, key, secret = _livekit_config()
        from livekit import api
        client = api.LiveKitAPI(url=url, api_key=key, api_secret=secret)
        try:
            await client.room.delete_room(api.DeleteRoomRequest(room=room["room_name"]))
            voice_room_closed = True
        finally:
            await client.aclose()
    except Exception:
        # The database room is already closed; LiveKit's empty-room timeout is
        # the fallback if its administrative API is temporarily unavailable.
        voice_room_closed = False
    return {"closed": True, "voice_room_closed": voice_room_closed}


@router.post("/rooms/heartbeat")
async def heartbeat(body: RoomCodeBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    result = await _db().execute("""
        UPDATE public.watch_party_members m SET last_seen=now()
        FROM public.watch_party_rooms r
        WHERE r.id=m.room_id AND r.room_code=$1 AND r.closed_at IS NULL AND m.user_id=$2
    """, body.code, user["id"])
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Sinema oturumu bulunamadı.")
    return {"ok": True}


@router.get("/rooms/{code}/state")
async def room_state(
    code: str,
    after: int = Query(0, ge=0, le=9_000_000_000_000),
    user=Depends(current_user),
):
    if not ROOM_CODE_RE.fullmatch(code):
        raise HTTPException(status_code=422, detail="Oda kodu geçersiz.")
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            # Normal polling is read-only and must not queue behind every other
            # viewer. Acquire a row lock only when stale seats or a missing host
            # actually require cleanup or host handoff.
            room = await _room_by_code(conn, code)
            await _require_member(conn, room["id"], user["id"])
            stale_count = await conn.fetchval("""
                SELECT count(*) FROM public.watch_party_members
                WHERE room_id=$1 AND last_seen <= now() - interval '60 seconds'
            """, room["id"])
            active_rows = await conn.fetch("""
                SELECT user_id::text AS user_id,alias
                FROM public.watch_party_members
                WHERE room_id=$1 AND last_seen > now() - interval '60 seconds'
                ORDER BY joined_at
            """, room["id"])
            active_ids = [row["user_id"] for row in active_rows]
            if room_needs_reconciliation(stale_count or 0, active_ids, str(room["owner_user_id"])):
                room = await _room_by_code(conn, code, lock=True)
                await _require_member(conn, room["id"], user["id"])
                stale_members = await conn.fetch("""
                    DELETE FROM public.watch_party_members
                    WHERE room_id=$1 AND last_seen <= now() - interval '60 seconds'
                    RETURNING user_id::text AS user_id
                """, room["id"])
                if stale_members:
                    pending = await conn.fetchrow("""
                        SELECT id FROM public.watch_party_proposals
                        WHERE room_id=$1 AND status='pending'
                        ORDER BY created_at DESC LIMIT 1
                    """, room["id"])
                    if pending:
                        await conn.execute(
                            "UPDATE public.watch_party_proposals SET status='cancelled',resolved_at=now() WHERE id=$1",
                            pending["id"],
                        )
                        await _emit(conn, room["id"], user["id"], "proposal_cancelled", {"reason": "member_timeout"})
                active_rows = await conn.fetch("""
                    SELECT user_id::text AS user_id,alias
                    FROM public.watch_party_members
                    WHERE room_id=$1 AND last_seen > now() - interval '60 seconds'
                    ORDER BY joined_at
                """, room["id"])
            active_ids = [row["user_id"] for row in active_rows]
            current_owner = str(room["owner_user_id"])
            next_owner, changed = choose_room_host(active_ids, current_owner)
            if not next_owner:
                await conn.execute(
                    "UPDATE public.watch_party_rooms SET closed_at=now(),is_playing=false WHERE id=$1",
                    room["id"],
                )
                await conn.execute(
                    "UPDATE public.watch_party_proposals SET status='cancelled',resolved_at=now() WHERE room_id=$1 AND status='pending'",
                    room["id"],
                )
                raise HTTPException(status_code=410, detail="Sinema odası kapandı.")
            if changed:
                await conn.execute(
                    "UPDATE public.watch_party_rooms SET owner_user_id=$2 WHERE id=$1",
                    room["id"], UUID(next_owner),
                )
                new_owner_row = next(row for row in active_rows if row["user_id"] == next_owner)
                await _emit(conn, room["id"], user["id"], "host_changed", {"alias": new_owner_row["alias"]})
                room = await _room_by_code(conn, code)
            await conn.execute("""
                UPDATE public.watch_party_proposals SET status='expired',resolved_at=now()
                WHERE room_id=$1 AND status='pending' AND expires_at <= now()
            """, room["id"])
            proposal_row = await conn.fetchrow("""
                SELECT id::text AS id,proposer_user_id::text AS proposer_user_id,title,source,
                       electorate,status,created_at,expires_at
                FROM public.watch_party_proposals
                WHERE room_id=$1 AND status='pending'
                ORDER BY created_at DESC LIMIT 1
            """, room["id"])
            proposal = None
            if proposal_row:
                votes_rows = await conn.fetch(
                    "SELECT voter_user_id::text AS voter_user_id,vote FROM public.watch_party_votes WHERE proposal_id=$1",
                    UUID(proposal_row["id"]),
                )
                votes = {row["voter_user_id"]: row["vote"] for row in votes_rows}
                electorate = [str(member_id) for member_id in proposal_row["electorate"]]
                proposal = {
                    "id": proposal_row["id"], "title": proposal_row["title"],
                    "source": _decode_json(proposal_row["source"]),
                    "proposer_user_id": proposal_row["proposer_user_id"],
                    "status": proposal_row["status"], "votes": votes,
                    "approved": sum(1 for value in votes.values() if value == "approve"),
                    "required": len(electorate),
                    "my_vote": votes.get(str(user["id"])),
                    "can_vote": str(user["id"]) in electorate,
                    "expires_at": proposal_row["expires_at"].isoformat(),
                }
            event_rows = await conn.fetch("""
                SELECT id,event_type,payload,created_at
                FROM public.watch_party_events
                WHERE room_id=$1 AND id>$2
                ORDER BY id LIMIT 100
            """, room["id"], after)
            events = [{
                "id": row["id"], "type": row["event_type"],
                "payload": _decode_json(row["payload"]),
                "created_at": row["created_at"].isoformat(),
            } for row in event_rows]
            source = _decode_json(room["playback_source"])
            playback = {
                "source": source or None,
                "position": room["playback_position"],
                "playing": room["is_playing"],
                "updated_at": room["playback_updated_at"].isoformat(),
                "is_host": str(room["owner_user_id"]) == str(user["id"]),
            }
            return {
                "room": {"code": code, "capacity": room["capacity"], "visibility": room["visibility"], "owner_user_id": str(room["owner_user_id"])},
                "members": [{"user_id": item["user_id"], "alias": item["alias"]} for item in active_rows],
                "proposal": proposal,
                "playback": playback,
                "events": events,
                "last_event_id": events[-1]["id"] if events else after,
            }


@router.post("/rooms/{code}/proposals")
async def create_proposal(code: str, body: ProposalBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    if not ROOM_CODE_RE.fullmatch(code):
        raise HTTPException(status_code=422, detail="Oda kodu geçersiz.")
    if not body.rights_confirmed:
        raise HTTPException(status_code=400, detail="Bu içeriği paylaşma/izleme iznine sahip olduğunu onaylamalısın.")
    try:
        source = normalize_media_source(body.url)
        source["title"] = body.title.strip()
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, code, lock=True)
            await _require_member(conn, room["id"], user["id"])
            if body.action == "host_start":
                if str(room["owner_user_id"]) != str(user["id"]):
                    raise HTTPException(status_code=403, detail="Videoyu doğrudan yalnızca oda yöneticisi başlatabilir. Odaya öner seçeneğini kullan.")
                await conn.execute("""
                    UPDATE public.watch_party_proposals
                    SET status='cancelled',resolved_at=now()
                    WHERE room_id=$1 AND status='pending'
                """, room["id"])
                await conn.execute("""
                    UPDATE public.watch_party_rooms
                    SET playback_source=$2::jsonb,playback_position=0,is_playing=false,playback_updated_at=now()
                    WHERE id=$1
                """, room["id"], json.dumps(source, ensure_ascii=False))
                await _emit(conn, room["id"], user["id"], "media_selected", {"title": body.title.strip(), "source": source})
                return {"proposal_id": None, "status": "started", "source": source}
            await conn.execute("""
                UPDATE public.watch_party_proposals SET status='expired',resolved_at=now()
                WHERE room_id=$1 AND status='pending' AND expires_at <= now()
            """, room["id"])
            pending = await conn.fetchval(
                "SELECT 1 FROM public.watch_party_proposals WHERE room_id=$1 AND status='pending'",
                room["id"],
            )
            if pending:
                raise HTTPException(status_code=409, detail="Önce odadaki mevcut film seçme isteği sonuçlanmalı.")
            active = await conn.fetch(
                "SELECT user_id FROM public.watch_party_members WHERE room_id=$1 AND last_seen > now() - interval '60 seconds'",
                room["id"],
            )
            electorate = [row["user_id"] for row in active if str(row["user_id"]) != str(user["id"])]
            proposal_id = uuid4()
            status = "pending" if electorate else "approved"
            await conn.execute("""
                INSERT INTO public.watch_party_proposals(
                    id,room_id,proposer_user_id,title,source,electorate,status,
                    expires_at,resolved_at
                ) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,now()+interval '90 seconds',
                         CASE WHEN $7='approved' THEN now() ELSE NULL END)
            """, proposal_id, room["id"], user["id"], body.title.strip(),
                json.dumps(source, ensure_ascii=False), electorate, status)
            if status == "approved":
                await conn.execute("""
                    UPDATE public.watch_party_rooms
                    SET playback_source=$2::jsonb,playback_position=0,is_playing=false,playback_updated_at=now()
                    WHERE id=$1
                """, room["id"], json.dumps(source, ensure_ascii=False))
                await _emit(conn, room["id"], user["id"], "media_selected", {"title": body.title.strip(), "source": source})
            else:
                await _emit(conn, room["id"], user["id"], "proposal_requested", {
                    "proposal_id": str(proposal_id), "title": body.title.strip(),
                    "requester_alias": "Anonim", "required": len(electorate),
                })
    return {"proposal_id": str(proposal_id), "status": status, "source": source}


@router.post("/rooms/{code}/proposals/{proposal_id}/vote")
async def vote_proposal(
    code: str, proposal_id: UUID, body: ProposalVoteBody, request: Request,
    user=Depends(current_user),
):
    _check_origin(request)
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, code, lock=True)
            await _require_member(conn, room["id"], user["id"])
            proposal = await conn.fetchrow("""
                SELECT * FROM public.watch_party_proposals
                WHERE id=$1 AND room_id=$2 AND status='pending' AND expires_at>now()
                FOR UPDATE
            """, proposal_id, room["id"])
            if not proposal:
                raise HTTPException(status_code=404, detail="Film seçme isteği artık aktif değil.")
            electorate = {str(member_id) for member_id in proposal["electorate"]}
            if str(user["id"]) not in electorate:
                raise HTTPException(status_code=403, detail="Bu film seçme isteğinde oy kullanma hakkın yok.")
            active = await conn.fetchval("""
                SELECT 1 FROM public.watch_party_members
                WHERE room_id=$1 AND user_id=$2 AND last_seen > now() - interval '60 seconds'
            """, room["id"], user["id"])
            if not active:
                raise HTTPException(status_code=403, detail="Oda üyeliğin artık aktif değil.")
            existing_vote = await conn.fetchval(
                "SELECT 1 FROM public.watch_party_votes WHERE proposal_id=$1 AND voter_user_id=$2",
                proposal_id, user["id"],
            )
            if existing_vote:
                raise HTTPException(status_code=409, detail="Bu istek için zaten oy kullandın.")
            await conn.execute(
                "INSERT INTO public.watch_party_votes(proposal_id,voter_user_id,vote) VALUES($1,$2,$3)",
                proposal_id, user["id"], body.vote,
            )
            vote_rows = await conn.fetch(
                "SELECT voter_user_id::text AS voter_user_id,vote FROM public.watch_party_votes WHERE proposal_id=$1",
                proposal_id,
            )
            votes = {row["voter_user_id"]: row["vote"] for row in vote_rows}
            outcome = evaluate_proposal_votes(electorate, votes)
            if outcome != "pending":
                await conn.execute(
                    "UPDATE public.watch_party_proposals SET status=$2,resolved_at=now() WHERE id=$1",
                    proposal_id, outcome,
                )
                if outcome == "approved":
                    await conn.execute("""
                        UPDATE public.watch_party_rooms
                        SET playback_source=$2::jsonb,playback_position=0,is_playing=false,playback_updated_at=now()
                        WHERE id=$1
                    """, room["id"], json.dumps(_decode_json(proposal["source"]), ensure_ascii=False))
                    await _emit(conn, room["id"], user["id"], "proposal_approved", {
                        "proposal_id": str(proposal_id), "title": proposal["title"],
                    })
                else:
                    await _emit(conn, room["id"], user["id"], "proposal_rejected", {
                        "proposal_id": str(proposal_id), "title": proposal["title"],
                    })
            else:
                await _emit(conn, room["id"], user["id"], "proposal_vote", {
                    "proposal_id": str(proposal_id), "vote": body.vote,
                })
    return {"vote": body.vote, "status": outcome}


@router.post("/rooms/{code}/playback")
async def update_playback(code: str, body: PlaybackBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            room = await _room_by_code(conn, code, lock=True)
            await _require_member(conn, room["id"], user["id"])
            if str(room["owner_user_id"]) != str(user["id"]):
                raise HTTPException(status_code=403, detail="Oynatma kontrolü yalnızca oda sahibinde.")
            source = _decode_json(room["playback_source"])
            if not source:
                raise HTTPException(status_code=409, detail="Önce odanın onayladığı bir film seçilmeli.")
            await conn.execute("""
                UPDATE public.watch_party_rooms SET playback_position=$2,is_playing=$3,playback_updated_at=now()
                WHERE id=$1
            """, room["id"], body.position, body.playing)
            await _emit(conn, room["id"], user["id"], "playback", {
                "position": body.position, "playing": body.playing,
            })
    return {"ok": True}


@router.post("/rooms/{code}/chat")
async def send_chat(code: str, body: WatchPartyChatBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    message = " ".join(body.message.split())
    if not message:
        raise HTTPException(status_code=422, detail="Mesaj boş olamaz.")
    db = _db()
    async with db.acquire() as conn:
        room = await _room_by_code(conn, code)
        member = await _require_member(conn, room["id"], user["id"])
        await _emit(conn, room["id"], user["id"], "chat", {
            "alias": member["alias"], "message": message,
        })
    return {"sent": True}


@router.get("/catalog")
async def source_catalog(user=Depends(current_user)):
    return {
        "synchronized": [
            {"id": "youtube", "name": "YouTube", "url": "https://www.youtube.com/", "note": "YouTube gömme oynatıcısına izin veren videolar."},
            {"id": "archive", "name": "Internet Archive", "url": "https://archive.org/details/movies", "note": "Kamu malı veya yeniden dağıtım izni olan dosyaları seç."},
        ],
        "official_platforms": [
            {"id": "tubi", "name": "Tubi", "url": "https://tubitv.com/", "note": "Ülke ve lisans koşulları değişebilir."},
            {"id": "pluto", "name": "Pluto TV", "url": "https://pluto.tv/", "note": "Resmî yayın kataloğu; gömme ve ülke erişimi değişebilir."},
            {"id": "plex", "name": "Plex", "url": "https://www.plex.tv/watch-free/", "note": "Ücretsiz reklam destekli içerikler; ülke erişimi değişebilir."},
            {"id": "arte", "name": "ARTE", "url": "https://www.arte.tv/", "note": "Ücretsiz kültür, film ve belgesel kataloğu."},
            {"id": "netflix", "name": "Netflix", "url": "https://www.netflix.com/", "note": "Resmî yayın sitesi; abonelik ve üçüncü taraf oynatma kısıtları geçerlidir."},
            {"id": "disney", "name": "Disney+", "url": "https://www.disneyplus.com/", "note": "Resmî yayın sitesi; abonelik ve üçüncü taraf oynatma kısıtları geçerlidir."},
            {"id": "exxen", "name": "Exxen", "url": "https://www.exxen.com/", "note": "Resmî yayın sitesi; abonelik ve üçüncü taraf oynatma kısıtları geçerlidir."},
            {"id": "prime", "name": "Prime Video", "url": "https://www.primevideo.com/", "note": "Resmî yayın sitesi; abonelik ve üçüncü taraf oynatma kısıtları geçerlidir."},
        ],
    }
