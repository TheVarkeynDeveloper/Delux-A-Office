"""Authenticated Delux support tickets, private image attachments, and in-app notifications."""
from __future__ import annotations

import re
from pathlib import PurePath
from typing import Literal
from urllib.parse import quote
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, ConfigDict
from backend.auth import _check_origin, _db, current_user

router = APIRouter(prefix="/api/v1/support", tags=["support"])
STAFF_ROLES = {"admin", "developer"}
TICKET_STATUSES = {"open", "in_progress", "waiting_user", "resolved", "closed"}
TICKET_PRIORITIES = {"low", "normal", "high", "urgent"}
TICKET_CATEGORIES = {"account", "access", "technical", "suggestion", "other"}
MAX_SUBJECT_LENGTH = 120
MAX_MESSAGE_LENGTH = 5000
MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024
MAX_TOTAL_ATTACHMENT_BYTES = 5 * 1024 * 1024
MAX_ATTACHMENTS = 3


class TicketUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["open", "in_progress", "waiting_user", "resolved", "closed"] | None = None
    priority: Literal["low", "normal", "high", "urgent"] | None = None


def is_support_operator(user) -> bool:
    return bool(user and user["role"] in STAFF_ROLES)


def clean_subject(value: str) -> str:
    subject = " ".join((value or "").split())
    if len(subject) < 5 or len(subject) > MAX_SUBJECT_LENGTH:
        raise HTTPException(status_code=400, detail="Konu başlığı 5-120 karakter olmalı.")
    return subject


def clean_message(value: str) -> str:
    message = (value or "").strip()
    if len(message) < 10 or len(message) > MAX_MESSAGE_LENGTH:
        raise HTTPException(status_code=400, detail="Mesaj 10-5000 karakter arasında olmalı.")
    return message


def detect_image_type(data: bytes) -> tuple[str, str]:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ".jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ".png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ".webp"
    raise HTTPException(status_code=415, detail="Yalnızca geçerli JPEG, PNG veya WebP görselleri yüklenebilir.")


async def read_attachments(files: list[UploadFile] | None) -> list[dict]:
    selected = files or []
    if len(selected) > MAX_ATTACHMENTS:
        raise HTTPException(status_code=413, detail="Bir mesajda en fazla 3 görsel ekleyebilirsin.")
    result = []
    total_size = 0
    for upload in selected:
        data = await upload.read(MAX_ATTACHMENT_BYTES + 1)
        if not data:
            continue
        if len(data) > MAX_ATTACHMENT_BYTES:
            raise HTTPException(status_code=413, detail="Her görsel en fazla 2 MB olabilir.")
        total_size += len(data)
        if total_size > MAX_TOTAL_ATTACHMENT_BYTES:
            raise HTTPException(status_code=413, detail="Toplam görsel boyutu 5 MB sınırını aşamaz.")
        content_type, extension = detect_image_type(data)
        raw_name = PurePath((upload.filename or "ek").replace("\\", "/")).name
        base_name = re.sub(r"[^a-zA-Z0-9._-]+", "_", raw_name).strip("._")[:100] or "ek"
        base_name = re.sub(r"\.[^.]+$", "", base_name) + extension
        result.append({
            "filename": base_name,
            "content_type": content_type,
            "size_bytes": len(data),
            "data": data,
        })
    return result


async def init_support() -> None:
    """Create support tables after the auth database pool is ready."""
    db = _db()
    async with db.acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.support_tickets (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                ticket_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                subject varchar(120) NOT NULL,
                category varchar(24) NOT NULL CHECK (category IN ('account','access','technical','suggestion','other')),
                priority varchar(12) NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
                status varchar(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_user','resolved','closed')),
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now(),
                last_message_at timestamptz NOT NULL DEFAULT now(),
                resolved_at timestamptz
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.support_messages (
                id bigserial PRIMARY KEY,
                ticket_id uuid NOT NULL REFERENCES delux_auth.support_tickets(id) ON DELETE CASCADE,
                sender_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                body varchar(5000) NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.support_attachments (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                message_id bigint NOT NULL REFERENCES delux_auth.support_messages(id) ON DELETE CASCADE,
                uploaded_by uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                filename varchar(160) NOT NULL,
                content_type varchar(32) NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
                size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
                file_data bytea NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.support_notifications (
                id bigserial PRIMARY KEY,
                recipient_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                ticket_id uuid NOT NULL REFERENCES delux_auth.support_tickets(id) ON DELETE CASCADE,
                message_id bigint REFERENCES delux_auth.support_messages(id) ON DELETE CASCADE,
                notification_type varchar(24) NOT NULL CHECK (notification_type IN ('new_ticket','new_reply','status_changed')),
                title varchar(160) NOT NULL,
                body varchar(240) NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                read_at timestamptz
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON delux_auth.support_tickets(user_id, last_message_at DESC)")
        await conn.execute("CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON delux_auth.support_tickets(status, last_message_at DESC)")
        await conn.execute("CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON delux_auth.support_messages(ticket_id, created_at)")
        await conn.execute("CREATE INDEX IF NOT EXISTS support_attachments_message_idx ON delux_auth.support_attachments(message_id)")
        await conn.execute("CREATE INDEX IF NOT EXISTS support_notifications_unread_idx ON delux_auth.support_notifications(recipient_id, created_at DESC) WHERE read_at IS NULL")
        await conn.execute("CREATE INDEX IF NOT EXISTS support_notifications_ticket_idx ON delux_auth.support_notifications(ticket_id, recipient_id)")
        await conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS support_notifications_new_ticket_once_idx ON delux_auth.support_notifications(recipient_id, ticket_id) WHERE notification_type='new_ticket'")


def _parse_ticket_id(raw_id: str) -> UUID:
    try:
        return UUID(raw_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Talep kimliği geçersiz.") from None


def _require_operator(user) -> None:
    if not is_support_operator(user):
        raise HTTPException(status_code=403, detail="Bu alan yalnızca yönetici ve geliştirici ekibine açıktır.")


async def _notify_staff(conn, ticket_id: UUID, message_id: int, title: str, body: str, kind: str) -> None:
    await conn.execute(
        """INSERT INTO delux_auth.support_notifications
           (recipient_id, ticket_id, message_id, notification_type, title, body)
           SELECT id, $1, $2, $3, $4, $5
           FROM delux_auth.users WHERE role IN ('admin','developer')""",
        ticket_id, message_id, kind, title[:160], body[:240],
    )


async def _store_attachments(conn, message_id: int, user_id: UUID, attachments: list[dict]) -> None:
    for item in attachments:
        await conn.execute(
            """INSERT INTO delux_auth.support_attachments
               (message_id, uploaded_by, filename, content_type, size_bytes, file_data)
               VALUES ($1,$2,$3,$4,$5,$6)""",
            message_id, user_id, item["filename"], item["content_type"], item["size_bytes"], item["data"],
        )



async def _backfill_open_ticket_notifications(user_id: UUID) -> None:
    """Make already-open tickets visible to staff accounts created after the tickets."""
    await _db().execute(
        """INSERT INTO delux_auth.support_notifications
           (recipient_id, ticket_id, notification_type, title, body)
           SELECT $1, t.id, 'new_ticket',
                  'Açık destek talebi #' || t.ticket_number,
                  left(t.subject, 220)
           FROM delux_auth.support_tickets t
           WHERE t.status IN ('open','in_progress','waiting_user')
             AND NOT EXISTS (
                 SELECT 1 FROM delux_auth.support_notifications n
                 WHERE n.recipient_id=$1 AND n.ticket_id=t.id
                   AND n.notification_type='new_ticket'
             )
           ON CONFLICT (recipient_id, ticket_id)
             WHERE notification_type='new_ticket' DO NOTHING""",
        user_id,
    )


@router.get("/notifications/unread-count")
async def unread_count(user=Depends(current_user)):
    _require_operator(user)
    await _backfill_open_ticket_notifications(user["id"])
    count = await _db().fetchval(
        "SELECT count(*) FROM delux_auth.support_notifications WHERE recipient_id=$1 AND read_at IS NULL",
        user["id"],
    )
    return {"unread": int(count or 0)}


@router.get("/notifications")
async def list_notifications(user=Depends(current_user)):
    _require_operator(user)
    await _backfill_open_ticket_notifications(user["id"])
    rows = await _db().fetch(
        """SELECT n.id, n.ticket_id, t.ticket_number, n.notification_type,
                  n.title, n.body, n.created_at, n.read_at
           FROM delux_auth.support_notifications n
           JOIN delux_auth.support_tickets t ON t.id=n.ticket_id
           WHERE n.recipient_id=$1 ORDER BY n.created_at DESC LIMIT 40""",
        user["id"],
    )
    return {"notifications": [dict(row) for row in rows]}


@router.post("/notifications/read-all")
async def read_all_notifications(request: Request, user=Depends(current_user)):
    _check_origin(request)
    _require_operator(user)
    result = await _db().execute(
        """UPDATE delux_auth.support_notifications SET read_at=now()
           WHERE recipient_id=$1 AND read_at IS NULL""",
        user["id"],
    )
    return {"ok": True, "updated": int(result.split()[-1])}


@router.get("/tickets")
async def list_my_tickets(user=Depends(current_user)):
    rows = await _db().fetch(
        """SELECT t.id, t.ticket_number, t.subject, t.category, t.priority, t.status,
                  t.created_at, t.updated_at, t.last_message_at,
                  (SELECT left(m.body, 180) FROM delux_auth.support_messages m
                   WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) AS last_message
           FROM delux_auth.support_tickets t WHERE t.user_id=$1
           ORDER BY t.last_message_at DESC LIMIT 100""",
        user["id"],
    )
    return {"tickets": [dict(row) for row in rows]}


@router.get("/admin/tickets")
async def list_all_tickets(status_filter: str | None = None, search: str | None = None, user=Depends(current_user)):
    _require_operator(user)
    if status_filter in {"", "all"}:
        status_filter = None
    if status_filter and status_filter not in TICKET_STATUSES:
        raise HTTPException(status_code=400, detail="Durum filtresi geçersiz.")
    query = (search or "").strip()[:80]
    rows = await _db().fetch(
        """SELECT t.id, t.ticket_number, t.subject, t.category, t.priority, t.status,
                  t.created_at, t.updated_at, t.last_message_at,
                  u.username AS requester, u.role AS requester_role,
                  (SELECT left(m.body, 180) FROM delux_auth.support_messages m
                   WHERE m.ticket_id=t.id ORDER BY m.created_at DESC LIMIT 1) AS last_message,
                  (SELECT count(*) FROM delux_auth.support_notifications n
                   WHERE n.ticket_id=t.id AND n.recipient_id=$1 AND n.read_at IS NULL) AS unread_count
           FROM delux_auth.support_tickets t
           JOIN delux_auth.users u ON u.id=t.user_id
           WHERE ($2::text IS NULL OR t.status=$2)
             AND ($3::text = '' OR t.subject ILIKE '%' || $3 || '%' OR u.username ILIKE '%' || $3 || '%')
           ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1
                    WHEN 'waiting_user' THEN 2 WHEN 'resolved' THEN 3 ELSE 4 END,
                    t.last_message_at DESC LIMIT 100""",
        user["id"], status_filter, query,
    )
    return {"tickets": [dict(row) for row in rows]}


@router.post("/tickets")
async def create_ticket(
    request: Request,
    subject: str = Form(...),
    category: str = Form("technical"),
    priority: str = Form("normal"),
    message: str = Form(...),
    attachments: list[UploadFile] | None = File(default=None),
    user=Depends(current_user),
):
    _check_origin(request)
    if int(request.headers.get("content-length", "0") or 0) > MAX_TOTAL_ATTACHMENT_BYTES + 256_000:
        raise HTTPException(status_code=413, detail="Talep boyutu sınırı aşıldı.")
    clean_title = clean_subject(subject)
    clean_body = clean_message(message)
    if category not in TICKET_CATEGORIES:
        raise HTTPException(status_code=400, detail="Talep kategorisi geçersiz.")
    if priority not in {"low", "normal", "high"}:
        raise HTTPException(status_code=400, detail="Talep önceliği geçersiz.")
    files = await read_attachments(attachments)
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            recent = await conn.fetchval(
                """SELECT count(*) FROM delux_auth.support_tickets
                   WHERE user_id=$1 AND created_at > now() - interval '1 hour'""",
                user["id"],
            )
            if recent >= 5:
                raise HTTPException(status_code=429, detail="Bir saat içinde en fazla 5 yeni talep açabilirsin.")
            open_count = await conn.fetchval(
                """SELECT count(*) FROM delux_auth.support_tickets
                   WHERE user_id=$1 AND status IN ('open','in_progress','waiting_user')""",
                user["id"],
            )
            if open_count >= 10:
                raise HTTPException(status_code=429, detail="Açık talep sınırına ulaştın. Önce mevcut taleplerini takip et.")
            ticket = await conn.fetchrow(
                """INSERT INTO delux_auth.support_tickets(user_id, subject, category, priority)
                   VALUES ($1,$2,$3,$4) RETURNING id, ticket_number, created_at""",
                user["id"], clean_title, category, priority,
            )
            first_message = await conn.fetchrow(
                """INSERT INTO delux_auth.support_messages(ticket_id, sender_id, body)
                   VALUES ($1,$2,$3) RETURNING id""",
                ticket["id"], user["id"], clean_body,
            )
            await _store_attachments(conn, first_message["id"], user["id"], files)
            await _notify_staff(
                conn, ticket["id"], first_message["id"],
                f"Yeni destek talebi #{ticket['ticket_number']}",
                f"{user['username']}: {clean_title}", "new_ticket",
            )
    return {"ok": True, "ticket": {
        "id": str(ticket["id"]), "ticket_number": ticket["ticket_number"],
        "subject": clean_title, "status": "open", "created_at": ticket["created_at"],
    }}


@router.get("/tickets/{ticket_id}")
async def get_ticket(ticket_id: str, user=Depends(current_user)):
    parsed_id = _parse_ticket_id(ticket_id)
    db = _db()
    ticket = await db.fetchrow(
        """SELECT t.id, t.ticket_number, t.user_id, t.subject, t.category,
                  t.priority, t.status, t.created_at, t.updated_at, t.last_message_at,
                  u.username AS requester, u.role AS requester_role
           FROM delux_auth.support_tickets t
           JOIN delux_auth.users u ON u.id=t.user_id WHERE t.id=$1""",
        parsed_id,
    )
    if not ticket:
        raise HTTPException(status_code=404, detail="Destek talebi bulunamadı.")
    operator = is_support_operator(user)
    if ticket["user_id"] != user["id"] and not operator:
        raise HTTPException(status_code=403, detail="Bu talebi görüntüleme yetkin yok.")
    messages = await db.fetch(
        """SELECT m.id, m.body, m.created_at, u.id AS sender_id,
                  u.username AS sender, u.role AS sender_role
           FROM delux_auth.support_messages m
           JOIN delux_auth.users u ON u.id=m.sender_id
           WHERE m.ticket_id=$1 ORDER BY m.created_at ASC""",
        parsed_id,
    )
    message_ids = [row["id"] for row in messages]
    attachment_rows = []
    if message_ids:
        attachment_rows = await db.fetch(
            """SELECT id, message_id, filename, content_type, size_bytes
               FROM delux_auth.support_attachments
               WHERE message_id=ANY($1::bigint[]) ORDER BY created_at""",
            message_ids,
        )
    attachment_map: dict[int, list[dict]] = {}
    for item in attachment_rows:
        attachment_map.setdefault(item["message_id"], []).append({
            "id": str(item["id"]), "filename": item["filename"],
            "content_type": item["content_type"], "size_bytes": item["size_bytes"],
        })
    if operator:
        await db.execute(
            """UPDATE delux_auth.support_notifications SET read_at=now()
               WHERE recipient_id=$1 AND ticket_id=$2 AND read_at IS NULL""",
            user["id"], parsed_id,
        )
    serialized_messages = [{
        "id": row["id"], "body": row["body"], "created_at": row["created_at"],
        "sender_id": str(row["sender_id"]), "sender": row["sender"],
        "sender_role": row["sender_role"], "is_staff": row["sender_role"] in STAFF_ROLES,
        "attachments": attachment_map.get(row["id"], []),
    } for row in messages]
    ticket_data = dict(ticket)
    ticket_data["id"] = str(ticket_data["id"])
    ticket_data["user_id"] = str(ticket_data["user_id"])
    return {"ticket": ticket_data, "messages": serialized_messages}


@router.post("/tickets/{ticket_id}/messages")
async def add_ticket_message(
    ticket_id: str,
    request: Request,
    message: str = Form(...),
    attachments: list[UploadFile] | None = File(default=None),
    user=Depends(current_user),
):
    _check_origin(request)
    if int(request.headers.get("content-length", "0") or 0) > MAX_TOTAL_ATTACHMENT_BYTES + 256_000:
        raise HTTPException(status_code=413, detail="Mesaj boyutu sınırı aşıldı.")
    parsed_id = _parse_ticket_id(ticket_id)
    clean_body = clean_message(message)
    files = await read_attachments(attachments)
    operator = is_support_operator(user)
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            ticket = await conn.fetchrow(
                "SELECT id, user_id, ticket_number, status, subject FROM delux_auth.support_tickets WHERE id=$1 FOR UPDATE",
                parsed_id,
            )
            if not ticket:
                raise HTTPException(status_code=404, detail="Destek talebi bulunamadı.")
            if ticket["user_id"] != user["id"] and not operator:
                raise HTTPException(status_code=403, detail="Bu talebe yanıt verme yetkin yok.")
            recent_messages = await conn.fetchval(
                """SELECT count(*) FROM delux_auth.support_messages m
                   WHERE m.sender_id=$1 AND m.created_at > now() - interval '1 minute'""",
                user["id"],
            )
            if not operator and recent_messages >= 5:
                raise HTTPException(status_code=429, detail="Çok hızlı mesaj gönderiyorsun. Bir dakika sonra tekrar dene.")
            inserted = await conn.fetchrow(
                """INSERT INTO delux_auth.support_messages(ticket_id, sender_id, body)
                   VALUES ($1,$2,$3) RETURNING id, created_at""",
                parsed_id, user["id"], clean_body,
            )
            await _store_attachments(conn, inserted["id"], user["id"], files)
            if operator:
                new_status = "waiting_user"
                await conn.execute(
                    """UPDATE delux_auth.support_tickets SET status=$2, updated_at=now(),
                       last_message_at=now(), resolved_at=NULL WHERE id=$1""",
                    parsed_id, new_status,
                )
                await conn.execute(
                    """INSERT INTO delux_auth.support_notifications
                       (recipient_id, ticket_id, message_id, notification_type, title, body)
                       VALUES ($1,$2,$3,'new_reply',$4,$5)""",
                    ticket["user_id"], parsed_id, inserted["id"],
                    f"Talebine yanıt geldi · #{ticket['ticket_number']}",
                    f"Destek ekibi: {clean_body[:180]}",
                )
            else:
                new_status = "open"
                await conn.execute(
                    """UPDATE delux_auth.support_tickets SET status=$2, updated_at=now(),
                       last_message_at=now(), resolved_at=NULL WHERE id=$1""",
                    parsed_id, new_status,
                )
                await _notify_staff(
                    conn, parsed_id, inserted["id"],
                    f"Talebe yeni yanıt · #{ticket['ticket_number']}",
                    f"{user['username']}: {clean_body[:180]}", "new_reply",
                )
    return {"ok": True, "message_id": inserted["id"], "created_at": inserted["created_at"], "status": new_status}


@router.patch("/admin/tickets/{ticket_id}")
async def update_ticket(ticket_id: str, request: Request, body: TicketUpdateBody, user=Depends(current_user)):
    _check_origin(request)
    _require_operator(user)
    parsed_id = _parse_ticket_id(ticket_id)
    if body.status is None and body.priority is None:
        raise HTTPException(status_code=400, detail="Güncellenecek bir durum veya öncelik seç.")
    db = _db()
    async with db.acquire() as conn:
        async with conn.transaction():
            ticket = await conn.fetchrow(
                "SELECT id, user_id, ticket_number, subject, status, priority FROM delux_auth.support_tickets WHERE id=$1 FOR UPDATE",
                parsed_id,
            )
            if not ticket:
                raise HTTPException(status_code=404, detail="Destek talebi bulunamadı.")
            status_value = body.status or ticket["status"]
            priority_value = body.priority or ticket["priority"]
            await conn.execute(
                """UPDATE delux_auth.support_tickets
                   SET status=$2, priority=$3, updated_at=now(),
                       resolved_at=CASE WHEN $2 IN ('resolved','closed') THEN COALESCE(resolved_at,now()) ELSE NULL END
                   WHERE id=$1""",
                parsed_id, status_value, priority_value,
            )
            if body.status and body.status != ticket["status"]:
                await conn.execute(
                    """INSERT INTO delux_auth.support_notifications
                       (recipient_id, ticket_id, notification_type, title, body)
                       VALUES ($1,$2,'status_changed',$3,$4)""",
                    ticket["user_id"], parsed_id,
                    f"Talep durumu güncellendi · #{ticket['ticket_number']}",
                    f"{ticket['subject']} · Yeni durum: {status_value}",
                )
    return {"ok": True, "status": status_value, "priority": priority_value}


@router.get("/attachments/{attachment_id}")
async def get_attachment(attachment_id: str, user=Depends(current_user)):
    try:
        parsed_id = UUID(attachment_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Görsel kimliği geçersiz.") from None
    row = await _db().fetchrow(
        """SELECT a.filename, a.content_type, a.file_data, t.user_id
           FROM delux_auth.support_attachments a
           JOIN delux_auth.support_messages m ON m.id=a.message_id
           JOIN delux_auth.support_tickets t ON t.id=m.ticket_id
           WHERE a.id=$1""",
        parsed_id,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Görsel bulunamadı.")
    if row["user_id"] != user["id"] and not is_support_operator(user):
        raise HTTPException(status_code=403, detail="Bu görseli görüntüleme yetkin yok.")
    safe_filename = re.sub(r"[^a-zA-Z0-9._-]", "_", row["filename"])[:120] or "attachment"
    return Response(
        content=row["file_data"], media_type=row["content_type"],
        headers={
            "Content-Disposition": f'inline; filename="{quote(safe_filename)}"',
            "Cache-Control": "private, no-store, max-age=0",
            "X-Content-Type-Options": "nosniff",
        },
    )
