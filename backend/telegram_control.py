"""Per-user Telegram bot control center. Bot tokens are encrypted at rest."""
from __future__ import annotations

import base64
import hashlib
import json
from uuid import UUID

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from cryptography.fernet import Fernet, InvalidToken

from backend.auth import _check_origin, _db, current_user, JWT_SECRET

router = APIRouter(prefix="/api/v1/telegram", tags=["telegram-control"])
TIMEOUT = aiohttp.ClientTimeout(total=12)


def _cipher() -> Fernet:
    key = base64.urlsafe_b64encode(hashlib.sha256(("delux-telegram:" + JWT_SECRET).encode()).digest())
    return Fernet(key)


def _seal(token: str) -> str:
    return _cipher().encrypt(token.encode()).decode()


def _open(token: str) -> str:
    try:
        return _cipher().decrypt(token.encode()).decode()
    except (InvalidToken, ValueError):
        raise HTTPException(status_code=503, detail="Bot anahtarı çözülemedi. Sunucu anahtarını kontrol et.") from None


async def init_telegram() -> None:
    async with _db().acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.telegram_bots (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                bot_id bigint NOT NULL,
                username varchar(64) NOT NULL,
                first_name varchar(128) NOT NULL,
                token_cipher text NOT NULL,
                update_offset bigint NOT NULL DEFAULT 0,
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE(user_id, bot_id)
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.telegram_chats (
                id bigserial PRIMARY KEY,
                bot_ref uuid NOT NULL REFERENCES delux_auth.telegram_bots(id) ON DELETE CASCADE,
                chat_id bigint NOT NULL,
                title varchar(256) NOT NULL DEFAULT '',
                chat_type varchar(32) NOT NULL DEFAULT 'private',
                username varchar(64),
                last_seen timestamptz NOT NULL DEFAULT now(),
                UNIQUE(bot_ref, chat_id)
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.telegram_messages (
                id bigserial PRIMARY KEY,
                bot_ref uuid NOT NULL REFERENCES delux_auth.telegram_bots(id) ON DELETE CASCADE,
                chat_id bigint NOT NULL,
                message_id bigint NOT NULL,
                text_preview varchar(500) NOT NULL DEFAULT '',
                created_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE(bot_ref, chat_id, message_id)
            )
        """)


class AddBotBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=20, max_length=256)
    bot_id: int | None = Field(default=None, gt=0)


class MessageBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    chat_id: int
    text: str = Field(min_length=1, max_length=4096)


class EditMessageBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    chat_id: int
    message_id: int
    text: str = Field(min_length=1, max_length=4096)


async def _telegram(token: str, method: str, payload: dict | None = None) -> dict:
    url = f"https://api.telegram.org/bot{token}/{method}"
    try:
        async with aiohttp.ClientSession(timeout=TIMEOUT) as session:
            async with session.post(url, json=payload or {}) as response:
                data = await response.json(content_type=None)
    except (aiohttp.ClientError, TimeoutError, ValueError):
        raise HTTPException(status_code=502, detail="Telegram API'ye bağlanılamadı veya geçersiz yanıt verdi.") from None
    if not isinstance(data, dict):
        raise HTTPException(status_code=502, detail="Telegram API geçersiz bir yanıt verdi.")
    if not data.get("ok"):
        description = str(data.get("description") or "Telegram isteği başarısız.")[:240]
        try:
            error_code = int(data.get("error_code") or response.status)
        except (TypeError, ValueError):
            error_code = response.status
        mapped_status = error_code if error_code in {400, 401, 403, 404, 409, 429} else 502
        raise HTTPException(status_code=mapped_status, detail=description)
    return data.get("result")


async def _owned_bot(bot_id: str, user) -> dict:
    try:
        parsed = UUID(bot_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Bot kimliği geçersiz.") from None
    row = await _db().fetchrow(
        "SELECT id, bot_id, username, first_name, token_cipher, update_offset FROM delux_auth.telegram_bots WHERE id=$1 AND user_id=$2",
        parsed, user["id"],
    )
    if not row:
        raise HTTPException(status_code=404, detail="Bot bulunamadı.")
    return dict(row)


@router.post("/bots")
async def add_bot(body: AddBotBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    token = body.token.strip()
    me = await _telegram(token, "getMe")
    if not me.get("is_bot") or not me.get("id"):
        raise HTTPException(status_code=400, detail="Bu token bir Telegram botuna ait değil.")
    if body.bot_id is not None and int(me["id"]) != body.bot_id:
        raise HTTPException(status_code=400, detail="Girilen Bot ID token ile eşleşmiyor. Alanı boş bırakıp otomatik doğrulamayı kullanabilirsin.")
    try:
        row = await _db().fetchrow("""
            INSERT INTO delux_auth.telegram_bots(user_id, bot_id, username, first_name, token_cipher)
            VALUES($1,$2,$3,$4,$5)
            ON CONFLICT(user_id, bot_id) DO UPDATE SET username=EXCLUDED.username,
                first_name=EXCLUDED.first_name, token_cipher=EXCLUDED.token_cipher
            RETURNING id, bot_id, username, first_name, created_at
        """, user["id"], int(me["id"]), str(me.get("username") or ""), str(me.get("first_name") or "Bot"), _seal(token))
    except Exception:
        raise HTTPException(status_code=500, detail="Bot kaydedilemedi.") from None
    return {"ok": True, "bot": {**dict(row), "id": str(row["id"]), "created_at": row["created_at"].isoformat()}}


@router.get("/bots")
async def list_bots(user=Depends(current_user)):
    rows = await _db().fetch("""
        SELECT b.id,b.bot_id,b.username,b.first_name,b.created_at,
               count(c.id)::int AS chat_count
        FROM delux_auth.telegram_bots b
        LEFT JOIN delux_auth.telegram_chats c ON c.bot_ref=b.id
        WHERE b.user_id=$1 GROUP BY b.id ORDER BY b.created_at DESC
    """, user["id"])
    return {"bots": [{**dict(r), "id": str(r["id"]), "created_at": r["created_at"].isoformat()} for r in rows]}


@router.delete("/bots/{bot_id}")
async def remove_bot(bot_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    bot = await _owned_bot(bot_id, user)
    await _db().execute("DELETE FROM delux_auth.telegram_bots WHERE id=$1 AND user_id=$2", bot["id"], user["id"])
    return {"ok": True}


@router.post("/bots/{bot_id}/sync")
async def sync_bot(bot_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    bot = await _owned_bot(bot_id, user)
    token = _open(bot["token_cipher"])
    webhook = await _telegram(token, "getWebhookInfo")
    if webhook.get("url"):
        raise HTTPException(status_code=409, detail="Bu botta webhook etkin. Sohbetleri almak için webhook entegrasyonu yapılandırılmalı.")
    updates = await _telegram(token, "getUpdates", {
        "offset": int(bot["update_offset"]), "timeout": 0,
        "allowed_updates": ["message", "channel_post", "edited_message", "edited_channel_post"]
    })
    newest = int(bot["update_offset"])
    saved = 0
    async with _db().acquire() as conn:
        for update in updates[:100]:
            newest = max(newest, int(update.get("update_id", 0)) + 1)
            message = update.get("message") or update.get("channel_post") or update.get("edited_message") or update.get("edited_channel_post")
            chat = (message or {}).get("chat") or {}
            if not chat.get("id"):
                continue
            await conn.execute("""
                INSERT INTO delux_auth.telegram_chats(bot_ref,chat_id,title,chat_type,username,last_seen)
                VALUES($1,$2,$3,$4,$5,now())
                ON CONFLICT(bot_ref,chat_id) DO UPDATE SET title=EXCLUDED.title,
                chat_type=EXCLUDED.chat_type,username=EXCLUDED.username,last_seen=now()
            """, bot["id"], int(chat["id"]), str(chat.get("title") or chat.get("first_name") or "Sohbet")[:256],
                 str(chat.get("type") or "private")[:32], chat.get("username"))
            if message.get("message_id"):
                await conn.execute("""
                    INSERT INTO delux_auth.telegram_messages(bot_ref,chat_id,message_id,text_preview)
                    VALUES($1,$2,$3,$4) ON CONFLICT(bot_ref,chat_id,message_id)
                    DO UPDATE SET text_preview=EXCLUDED.text_preview
                """, bot["id"], int(chat["id"]), int(message["message_id"]), str(message.get("text") or message.get("caption") or "")[:500])
            saved += 1
        await conn.execute("UPDATE delux_auth.telegram_bots SET update_offset=$2 WHERE id=$1", bot["id"], newest)
    return {"ok": True, "updates": len(updates), "chats_updated": saved}


@router.get("/bots/{bot_id}/chats")
async def list_chats(bot_id: str, user=Depends(current_user)):
    bot = await _owned_bot(bot_id, user)
    rows = await _db().fetch("""
        SELECT chat_id,title,chat_type,username,last_seen FROM delux_auth.telegram_chats
        WHERE bot_ref=$1 ORDER BY last_seen DESC LIMIT 300
    """, bot["id"])
    return {"chats": [{**dict(r), "chat_id": str(r["chat_id"]), "last_seen": r["last_seen"].isoformat()} for r in rows]}


@router.post("/bots/{bot_id}/messages")
async def send_message(bot_id: str, body: MessageBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    bot = await _owned_bot(bot_id, user)
    result = await _telegram(_open(bot["token_cipher"]), "sendMessage", {"chat_id": body.chat_id, "text": body.text})
    await _db().execute("""
        INSERT INTO delux_auth.telegram_messages(bot_ref,chat_id,message_id,text_preview)
        VALUES($1,$2,$3,$4) ON CONFLICT(bot_ref,chat_id,message_id) DO NOTHING
    """, bot["id"], body.chat_id, int(result["message_id"]), body.text[:500])
    return {"ok": True, "message_id": result["message_id"]}


@router.patch("/bots/{bot_id}/messages")
async def edit_message(bot_id: str, body: EditMessageBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    bot = await _owned_bot(bot_id, user)
    result = await _telegram(_open(bot["token_cipher"]), "editMessageText", {
        "chat_id": body.chat_id, "message_id": body.message_id, "text": body.text
    })
    await _db().execute("""
        UPDATE delux_auth.telegram_messages SET text_preview=$4
        WHERE bot_ref=$1 AND chat_id=$2 AND message_id=$3
    """, bot["id"], body.chat_id, body.message_id, body.text[:500])
    return {"ok": True, "message_id": result["message_id"]}


@router.delete("/bots/{bot_id}/messages/{chat_id}/{message_id}")
async def delete_message(bot_id: str, chat_id: int, message_id: int, request: Request, user=Depends(current_user)):
    _check_origin(request)
    bot = await _owned_bot(bot_id, user)
    await _telegram(_open(bot["token_cipher"]), "deleteMessage", {"chat_id": chat_id, "message_id": message_id})
    await _db().execute("""
        DELETE FROM delux_auth.telegram_messages WHERE bot_ref=$1 AND chat_id=$2 AND message_id=$3
    """, bot["id"], chat_id, message_id)
    return {"ok": True}


@router.get("/bots/{bot_id}/status")
async def bot_status(bot_id: str, user=Depends(current_user)):
    """Verify that the stored token is still valid and return safe bot diagnostics."""
    bot = await _owned_bot(bot_id, user)
    token = _open(bot["token_cipher"])
    me = await _telegram(token, "getMe")
    if not me.get("is_bot") or int(me.get("id", 0)) != int(bot["bot_id"]):
        raise HTTPException(status_code=409, detail="Kayıtlı bot kimliği Telegram yanıtıyla eşleşmiyor.")
    webhook = await _telegram(token, "getWebhookInfo")
    return {
        "ok": True,
        "bot_id": str(me["id"]),
        "username": str(me.get("username") or ""),
        "first_name": str(me.get("first_name") or "Bot"),
        "webhook_active": bool(webhook.get("url")),
        "pending_updates": int(webhook.get("pending_update_count") or 0),
        "last_error": str(webhook.get("last_error_message") or "")[:240],
    }


@router.get("/bots/{bot_id}/messages")
async def list_messages(bot_id: str, chat_id: int | None = None, limit: int = 50, user=Depends(current_user)):
    """Return the latest messages already observed or sent by this user's bot."""
    if limit < 1 or limit > 100:
        raise HTTPException(status_code=400, detail="Mesaj geçmişi limiti 1 ile 100 arasında olmalı.")
    bot = await _owned_bot(bot_id, user)
    rows = await _db().fetch("""
        SELECT chat_id,message_id,text_preview,created_at
        FROM delux_auth.telegram_messages
        WHERE bot_ref=$1 AND ($2::bigint IS NULL OR chat_id=$2)
        ORDER BY created_at DESC LIMIT $3
    """, bot["id"], chat_id, limit)
    return {"messages": [{
        "chat_id": str(row["chat_id"]),
        "message_id": str(row["message_id"]),
        "text": row["text_preview"],
        "created_at": row["created_at"].isoformat(),
    } for row in rows]}
