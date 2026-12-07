"""Anonymous global chat with persistent messages and restricted moderation logs."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db, _check_origin

router = APIRouter(prefix="/api/v1/anonymous-chat", tags=["anonymous-chat"])

async def init_anonymous_chat() -> None:
    """Create durable chat, report, and private moderation-audit tables."""
    db = _db()
    async with db.acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.anon_chat_messages (
                id bigserial PRIMARY KEY,
                sender_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE RESTRICT,
                sender_username varchar(24) NOT NULL,
                message text NOT NULL CHECK (char_length(message) <= 4000),
                created_at timestamptz NOT NULL DEFAULT now(),
                deleted_at timestamptz,
                deleted_by uuid REFERENCES delux_auth.users(id) ON DELETE SET NULL
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS anon_chat_messages_created_idx ON public.anon_chat_messages(created_at DESC)")
        await conn.execute("CREATE INDEX IF NOT EXISTS anon_chat_messages_sender_idx ON public.anon_chat_messages(sender_user_id, created_at DESC)")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.anon_chat_reports (
                id bigserial PRIMARY KEY,
                message_id bigint NOT NULL REFERENCES public.anon_chat_messages(id) ON DELETE CASCADE,
                reporter_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                reason varchar(240) NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE(message_id, reporter_user_id)
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS anon_chat_reports_created_idx ON public.anon_chat_reports(created_at DESC)")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.anon_chat_audit (
                id bigserial PRIMARY KEY,
                actor_user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE RESTRICT,
                actor_username varchar(24) NOT NULL,
                action varchar(40) NOT NULL,
                message_id bigint,
                target_user_id uuid,
                details varchar(500) NOT NULL DEFAULT '',
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS anon_chat_audit_created_idx ON public.anon_chat_audit(created_at DESC)")


URL_RE = re.compile(r"(https?://|www\.|\b[a-z0-9.-]+\.(com|net|org|io|gg|ru|xyz|tr)\b)", re.I)
EMAIL_RE = re.compile(r"\b[^\s@]+@[^\s@]+\.[^\s@]+\b")
CODE_RE = re.compile(r"(```|<script|</script>|<iframe|javascript:)", re.I)
AD_RE = re.compile(r"\b(reklam|sponsorlu|satın al|indirim kodu|promo code|takip et|kanalıma gel)\b", re.I)

class MessageBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=4000)

class ReportBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(min_length=3, max_length=240)

def _public(row):
    return {"id": row["id"], "message": row["message"], "created_at": row["created_at"].isoformat()}

@router.get("/messages")
async def messages(after: int = Query(0, ge=0, le=9_000_000_000_000), limit: int = Query(80, ge=1, le=100)):
    rows = await _db().fetch(
        """SELECT id, message, created_at FROM public.anon_chat_messages
           WHERE deleted_at IS NULL AND id > $1 ORDER BY id DESC LIMIT $2""",
        after, limit
    )
    return {"messages": [_public(row) for row in reversed(rows)], "server_time": datetime.now(timezone.utc).isoformat()}

@router.post("/messages")
async def send_message(body: MessageBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    message = body.message.strip()
    if not message:
        raise HTTPException(status_code=400, detail="Boş mesaj gönderilemez.")
    if len(message.split()) > 200:
        raise HTTPException(status_code=400, detail="Bir mesaj en fazla 200 kelime olabilir.")
    if URL_RE.search(message) or EMAIL_RE.search(message):
        raise HTTPException(status_code=400, detail="Bağlantı ve e-posta paylaşımı yasak.")
    if CODE_RE.search(message):
        raise HTTPException(status_code=400, detail="Kod, betik ve araç içeriği bu sohbette yasak.")
    if AD_RE.search(message):
        raise HTTPException(status_code=400, detail="Reklam ve tanıtım içerikleri yasak.")
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            # Serialize sends per account even when the user has no prior message row.
            await conn.fetchval(
                "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
                str(user["id"])
            )
            last = await conn.fetchval(
                "SELECT created_at FROM public.anon_chat_messages WHERE sender_user_id=$1 ORDER BY id DESC LIMIT 1",
                user["id"]
            )
            if last:
                remaining = 10 - (datetime.now(timezone.utc) - last).total_seconds()
                if remaining > 0:
                    raise HTTPException(status_code=429, detail="Yeni mesaj için biraz bekle.", headers={"Retry-After": str(max(1, int(remaining + .99)))})
            row = await conn.fetchrow(
                """INSERT INTO public.anon_chat_messages(sender_user_id,sender_username,message)
                   VALUES($1,$2,$3) RETURNING id,message,created_at""",
                user["id"], user["username"], message
            )
    return {"message": _public(row), "next_allowed_in": 10}


@router.post("/messages/{message_id}/report")
async def report_message(message_id: int, body: ReportBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    reason = " ".join(body.reason.split())
    if not reason:
        raise HTTPException(status_code=400, detail="Şikâyet nedeni boş olamaz.")
    exists = await _db().fetchval(
        "SELECT 1 FROM public.anon_chat_messages WHERE id=$1 AND deleted_at IS NULL",
        message_id
    )
    if not exists:
        raise HTTPException(status_code=404, detail="Mesaj bulunamadı.")
    await _db().execute(
        """INSERT INTO public.anon_chat_reports(message_id, reporter_user_id, reason)
           VALUES($1,$2,$3) ON CONFLICT (message_id, reporter_user_id) DO UPDATE
           SET reason=EXCLUDED.reason, created_at=now()""",
        message_id, user["id"], reason
    )
    return {"reported": True}



@router.get("/admin/audit")
async def admin_audit(limit: int = Query(100, ge=1, le=300), user=Depends(current_user)):
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Bu kayıtları yalnızca yönetim ekibi görebilir.")
    rows = await _db().fetch(
        """SELECT id, actor_user_id, actor_username, action, message_id, target_user_id, details, created_at
           FROM public.anon_chat_audit ORDER BY created_at DESC LIMIT $1""",
        limit
    )
    return {"audit": [{
        "id": r["id"], "actor_user_id": str(r["actor_user_id"]),
        "actor_username": r["actor_username"], "action": r["action"],
        "message_id": r["message_id"],
        "target_user_id": str(r["target_user_id"]) if r["target_user_id"] else None,
        "details": r["details"], "created_at": r["created_at"].isoformat()
    } for r in rows]}

@router.get("/admin/reports")
async def admin_reports(limit: int = Query(100, ge=1, le=300), user=Depends(current_user)):
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Bu kayıtları yalnızca yönetim ekibi görebilir.")
    rows = await _db().fetch(
        """SELECT r.id, r.message_id, r.reporter_user_id, u.username AS reporter_username,
                  r.reason, r.created_at, m.message, m.sender_user_id, m.sender_username
           FROM public.anon_chat_reports r
           JOIN public.anon_chat_messages m ON m.id=r.message_id
           JOIN delux_auth.users u ON u.id=r.reporter_user_id
           ORDER BY r.created_at DESC LIMIT $1""",
        limit
    )
    return {"reports": [{
        "id": r["id"], "message_id": r["message_id"],
        "reporter_user_id": str(r["reporter_user_id"]),
        "reporter_username": r["reporter_username"], "reason": r["reason"],
        "created_at": r["created_at"].isoformat(), "message": r["message"],
        "sender_user_id": str(r["sender_user_id"]), "sender_username": r["sender_username"]
    } for r in rows]}


@router.get("/admin/logs")
async def admin_logs(limit: int = Query(100, ge=1, le=300), before: int = Query(9_000_000_000_000, ge=0), user=Depends(current_user)):
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Bu kayıtları yalnızca yönetim ekibi görebilir.")
    rows = await _db().fetch(
        """SELECT m.id, m.sender_user_id, m.sender_username, m.message, m.created_at, m.deleted_at,
                  (SELECT count(*) FROM public.anon_chat_reports r WHERE r.message_id=m.id) AS report_count
           FROM public.anon_chat_messages m WHERE m.id < $1 ORDER BY m.id DESC LIMIT $2""",
        before, limit
    )
    return {"logs": [{
        "id": r["id"], "sender_user_id": str(r["sender_user_id"]),
        "sender_username": r["sender_username"], "message": r["message"],
        "created_at": r["created_at"].isoformat(),
        "deleted_at": r["deleted_at"].isoformat() if r["deleted_at"] else None, "report_count": r["report_count"]
    } for r in rows]}

@router.delete("/admin/messages/{message_id}")
async def delete_message(message_id: int, request: Request, user=Depends(current_user)):
    _check_origin(request)
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Yönetici yetkisi gerekli.")
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            row = await conn.fetchrow(
                """UPDATE public.anon_chat_messages SET deleted_at=now(), deleted_by=$2
                   WHERE id=$1 AND deleted_at IS NULL
                   RETURNING id, sender_user_id""",
                message_id, user["id"]
            )
            if not row:
                raise HTTPException(status_code=404, detail="Mesaj bulunamadı.")
            await conn.execute(
                """INSERT INTO public.anon_chat_audit(actor_user_id, actor_username, action, message_id, target_user_id, details)
                   VALUES($1,$2,'message_deleted',$3,$4,'Yönetici mesajı yayından kaldırdı.')""",
                user["id"], user["username"], message_id, row["sender_user_id"]
            )
    return {"deleted": True}
