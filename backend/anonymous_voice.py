"""Authenticated anonymous voice rooms backed by LiveKit WebRTC."""
from __future__ import annotations

import os
import re
import secrets
import string
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db, _check_origin

router = APIRouter(prefix="/api/v1/anonymous-voice", tags=["anonymous-voice"])
ROOM_CAPACITIES = {2, 3, 4}


async def init_anonymous_voice() -> None:
    db = _db()
    async with db.acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.anon_voice_rooms (
                id uuid PRIMARY KEY,
                room_name varchar(80) UNIQUE NOT NULL,
                capacity smallint NOT NULL CHECK (capacity IN (2,3,4)),
                state varchar(16) NOT NULL DEFAULT 'open',
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.anon_voice_members (
                room_id uuid NOT NULL REFERENCES public.anon_voice_rooms(id) ON DELETE CASCADE,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                identity varchar(100) NOT NULL UNIQUE,
                alias varchar(32) NOT NULL,
                last_seen timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY(room_id,user_id)
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS anon_voice_members_seen_idx ON public.anon_voice_members(room_id,last_seen)")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.anon_voice_reports (
                id bigserial PRIMARY KEY,
                room_id uuid NOT NULL REFERENCES public.anon_voice_rooms(id) ON DELETE CASCADE,
                reporter_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                target_identity varchar(100) NOT NULL,
                reason varchar(240) NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS anon_voice_reports_created_idx ON public.anon_voice_reports(created_at DESC)")


class JoinRoomBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    capacity: int = Field(ge=2, le=4)


class RoomPresenceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    room_id: str = Field(min_length=32, max_length=36)
    identity: str = Field(min_length=12, max_length=100)


class VoiceReportBody(RoomPresenceBody):
    target_identity: str = Field(min_length=12, max_length=100)
    reason: str = Field(min_length=3, max_length=240)


def _config():
    url = os.getenv("LIVEKIT_URL", "").strip()
    key = os.getenv("LIVEKIT_API_KEY", "").strip()
    secret = os.getenv("LIVEKIT_API_SECRET", "").strip()
    if not (url.startswith("wss://") and key and secret):
        raise HTTPException(status_code=503, detail="Sesli sohbet henüz yapılandırılmadı. LiveKit sunucu anahtarları eksik.")
    return url, key, secret


def _alias():
    alphabet = string.ascii_uppercase + string.digits
    return "Gezgin-" + "".join(secrets.choice(alphabet) for _ in range(4))


@router.get("/rooms")
async def list_voice_rooms(user=Depends(current_user)):
    rows = await _db().fetch("""
        SELECT r.id::text AS id, r.capacity,
               count(m.identity) FILTER (WHERE m.last_seen > now() - interval '45 seconds')::int AS occupancy
        FROM public.anon_voice_rooms r
        LEFT JOIN public.anon_voice_members m ON m.room_id=r.id
        WHERE r.state='open'
        GROUP BY r.id
        ORDER BY r.created_at DESC
        LIMIT 60
    """)
    return {"rooms": [dict(row) for row in rows]}


@router.post("/rooms/join")
async def join_voice_room(body: JoinRoomBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    if body.capacity not in ROOM_CAPACITIES:
        raise HTTPException(status_code=400, detail="Oda kapasitesi geçersiz.")
    url, key, secret = _config()
    from livekit import api
    from uuid import uuid4

    db = _db()
    room_id = None
    room_name = None
    identity = "anon_" + secrets.token_urlsafe(18)
    alias = _alias()
    async with db.acquire() as conn:
        async with conn.transaction():
            await conn.execute("SELECT pg_advisory_xact_lock(hashtext($1))", f"delux_voice_capacity_{body.capacity}")
            await conn.execute("DELETE FROM public.anon_voice_members WHERE last_seen < now() - interval '45 seconds'")
            await conn.execute("DELETE FROM public.anon_voice_members WHERE user_id=$1", user["id"])
            existing = await conn.fetchrow("""
                SELECT r.id, r.room_name, count(m.identity)::int AS occupancy
                FROM public.anon_voice_rooms r
                LEFT JOIN public.anon_voice_members m ON m.room_id=r.id
                WHERE r.capacity=$1 AND r.state='open'
                GROUP BY r.id
                HAVING count(m.identity) < r.capacity
                ORDER BY r.created_at ASC
                LIMIT 1
            """, body.capacity)
            if existing:
                room_id, room_name = existing["id"], existing["room_name"]
            else:
                room_id = uuid4()
                room_name = "delux-voice-" + secrets.token_hex(12)
                client = api.LiveKitAPI(url=url, api_key=key, api_secret=secret)
                try:
                    await client.room.create_room(api.CreateRoomRequest(
                        name=room_name, max_participants=body.capacity, empty_timeout=60
                    ))
                except Exception as exc:
                    raise HTTPException(status_code=502, detail="LiveKit odası oluşturulamadı.") from exc
                finally:
                    await client.aclose()
                await conn.execute(
                    "INSERT INTO public.anon_voice_rooms(id,room_name,capacity) VALUES($1,$2,$3)",
                    room_id, room_name, body.capacity
                )
            await conn.execute("""
                INSERT INTO public.anon_voice_members(room_id,user_id,identity,alias,last_seen)
                VALUES($1,$2,$3,$4,now())
                ON CONFLICT(room_id,user_id) DO UPDATE SET identity=EXCLUDED.identity,alias=EXCLUDED.alias,last_seen=now()
            """, room_id, user["id"], identity, alias)

    try:
        token = (api.AccessToken(key, secret)
            .with_identity(identity)
            .with_name(alias)
            .with_grants(api.VideoGrants(
                room_join=True, room=room_name,
                can_publish=True, can_subscribe=True, can_publish_data=False
            ))
            .with_ttl(timedelta(hours=2))
            .to_jwt())
    except Exception as exc:
        await db.execute("DELETE FROM public.anon_voice_members WHERE room_id=$1 AND user_id=$2", room_id, user["id"])
        raise HTTPException(status_code=500, detail="Sesli sohbet erişim anahtarı üretilemedi.") from exc

    return {"room_id": str(room_id), "room_name": room_name, "capacity": body.capacity,
            "identity": identity, "alias": alias, "url": url, "token": token}


@router.post("/rooms/heartbeat")
async def voice_heartbeat(body: RoomPresenceBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    result = await _db().execute("""
        UPDATE public.anon_voice_members SET last_seen=now()
        WHERE room_id=$1 AND user_id=$2 AND identity=$3
    """, body.room_id, user["id"], body.identity)
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Oda oturumu bulunamadı.")
    return {"ok": True}


@router.post("/rooms/leave")
async def leave_voice_room(body: RoomPresenceBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    await _db().execute(
        "DELETE FROM public.anon_voice_members WHERE room_id=$1 AND user_id=$2 AND identity=$3",
        body.room_id, user["id"], body.identity
    )
    await _db().execute("""
        UPDATE public.anon_voice_rooms r SET state='closed'
        WHERE r.id=$1 AND NOT EXISTS (
            SELECT 1 FROM public.anon_voice_members m
            WHERE m.room_id=r.id AND m.last_seen > now() - interval '45 seconds'
        )
    """, body.room_id)
    return {"ok": True}


@router.post("/rooms/report")
async def report_voice_participant(body: VoiceReportBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    reason = " ".join(body.reason.split())[:240]
    if not reason:
        raise HTTPException(status_code=400, detail="Bildirim nedeni boş olamaz.")
    target = await _db().fetchval("""
        SELECT 1 FROM public.anon_voice_members
        WHERE room_id=$1 AND identity=$2 AND user_id<>$3
          AND last_seen > now() - interval '45 seconds'
    """, body.room_id, body.target_identity, user["id"])
    if not target:
        raise HTTPException(status_code=404, detail="Katılımcı artık bu odada değil.")
    await _db().execute("""
        INSERT INTO public.anon_voice_reports(room_id,reporter_user_id,target_identity,reason)
        VALUES($1,$2,$3,$4)
    """, body.room_id, user["id"], body.target_identity, reason)
    return {"reported": True}
