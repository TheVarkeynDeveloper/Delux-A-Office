"""Anonymous global chat with persistent messages and restricted moderation logs."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db

router = APIRouter(prefix="/api/v1/anonymous-chat", tags=["anonymous-chat"])
URL_RE = re.compile(r"(https?://|www\.|\b[a-z0-9.-]+\.(com|net|org|io|gg|ru|xyz|tr)\b)", re.I)
EMAIL_RE = re.compile(r"\b[^\s@]+@[^\s@]+\.[^\s@]+\b")
CODE_RE = re.compile(r"(```|<script|</script>|<iframe|javascript:)", re.I)
AD_RE = re.compile(r"\b(reklam|sponsorlu|satın al|indirim kodu|promo code|takip et|kanalıma gel)\b", re.I)

class MessageBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=4000)

def _public(row):
    return {"id": row["id"], "message": row["message"], "created_at": row["created_at"].isoformat()}

@router.get("/messages")
async def messages(after: int = Query(0, ge=0, le=9_000_000_000_000), limit: int = Query(80, ge=1, le=100), user=Depends(current_user)):
    rows = await _db().fetch(
        """SELECT id, message, created_at FROM public.anon_chat_messages
           WHERE deleted_at IS NULL AND id > $1 ORDER BY id DESC LIMIT $2""",
        after, limit
    )
    return {"messages": [_public(row) for row in reversed(rows)], "server_time": datetime.now(timezone.utc).isoformat()}

@router.post("/messages")
async def send_message(body: MessageBody, request: Request, user=Depends(current_user)):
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

@router.get("/admin/logs")
async def admin_logs(limit: int = Query(100, ge=1, le=300), before: int = Query(9_000_000_000_000, ge=0), user=Depends(current_user)):
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Bu kayıtları yalnızca yönetim ekibi görebilir.")
    rows = await _db().fetch(
        """SELECT id, sender_user_id, sender_username, message, created_at, deleted_at
           FROM public.anon_chat_messages WHERE id < $1 ORDER BY id DESC LIMIT $2""",
        before, limit
    )
    return {"logs": [{
        "id": r["id"], "sender_user_id": str(r["sender_user_id"]),
        "sender_username": r["sender_username"], "message": r["message"],
        "created_at": r["created_at"].isoformat(),
        "deleted_at": r["deleted_at"].isoformat() if r["deleted_at"] else None
    } for r in rows]}

@router.delete("/admin/messages/{message_id}")
async def delete_message(message_id: int, user=Depends(current_user)):
    if user["role"] not in {"admin", "developer"}:
        raise HTTPException(status_code=403, detail="Yönetici yetkisi gerekli.")
    result = await _db().execute(
        """UPDATE public.anon_chat_messages SET deleted_at=now(), deleted_by=$2
           WHERE id=$1 AND deleted_at IS NULL""", message_id, user["id"]
    )
    if result.endswith("0"):
        raise HTTPException(status_code=404, detail="Mesaj bulunamadı.")
    return {"deleted": True}
