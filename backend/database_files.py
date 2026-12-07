"""Private per-user file vault backed by Postgres bytea storage."""
from __future__ import annotations

import hashlib
import re
from pathlib import PurePath
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import Response

from backend.auth import _check_origin, _db, current_user

router = APIRouter(prefix="/api/v1/database", tags=["database"])
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_USER_BYTES = 50 * 1024 * 1024


async def init_database_files() -> None:
    async with _db().acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.database_files (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                filename varchar(180) NOT NULL,
                content_type varchar(160) NOT NULL,
                size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 8388608),
                sha256 char(64) NOT NULL,
                file_data bytea NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS database_files_user_created_idx ON delux_auth.database_files(user_id, created_at DESC)")


@router.get("/files")
async def list_files(user=Depends(current_user)):
    rows = await _db().fetch(
        """SELECT id, filename, content_type, size_bytes, sha256, created_at
           FROM delux_auth.database_files WHERE user_id=$1
           ORDER BY created_at DESC LIMIT 200""",
        user["id"],
    )
    total = await _db().fetchval(
        "SELECT COALESCE(sum(size_bytes),0) FROM delux_auth.database_files WHERE user_id=$1",
        user["id"],
    )
    return {
        "files": [{
            "id": str(row["id"]), "filename": row["filename"],
            "content_type": row["content_type"], "size_bytes": row["size_bytes"],
            "sha256": row["sha256"], "created_at": row["created_at"].isoformat()
        } for row in rows],
        "used_bytes": int(total or 0), "limit_bytes": MAX_USER_BYTES
    }


@router.post("/files")
async def upload_file(request: Request, file: UploadFile = File(...), user=Depends(current_user)):
    _check_origin(request)
    data = await file.read(MAX_FILE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="Boş dosya yüklenemez.")
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(status_code=413, detail="Dosya başına üst sınır 8 MB.")
    used = await _db().fetchval(
        "SELECT COALESCE(sum(size_bytes),0) FROM delux_auth.database_files WHERE user_id=$1",
        user["id"],
    )
    if int(used or 0) + len(data) > MAX_USER_BYTES:
        raise HTTPException(status_code=413, detail="Kişisel DATABASE alanın 50 MB sınırına ulaştı.")
    raw_name = PurePath((file.filename or "dosya").replace("\\", "/")).name
    filename = re.sub(r"[^a-zA-Z0-9._() -]+", "_", raw_name).strip(" .")[:180] or "dosya"
    content_type = (file.content_type or "application/octet-stream").split(";")[0][:160]
    digest = hashlib.sha256(data).hexdigest()
    row = await _db().fetchrow(
        """INSERT INTO delux_auth.database_files
           (user_id, filename, content_type, size_bytes, sha256, file_data)
           VALUES ($1,$2,$3,$4,$5,$6)
           RETURNING id, filename, content_type, size_bytes, sha256, created_at""",
        user["id"], filename, content_type, len(data), digest, data,
    )
    return {"ok": True, "file": {
        "id": str(row["id"]), "filename": row["filename"], "content_type": row["content_type"],
        "size_bytes": row["size_bytes"], "sha256": row["sha256"], "created_at": row["created_at"].isoformat()
    }}


@router.get("/files/{file_id}/download")
async def download_file(file_id: str, user=Depends(current_user)):
    try:
        parsed_id = UUID(file_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Dosya kimliği geçersiz.") from None
    row = await _db().fetchrow(
        """SELECT filename, content_type, file_data FROM delux_auth.database_files
           WHERE id=$1 AND user_id=$2""", parsed_id, user["id"]
    )
    if not row:
        raise HTTPException(status_code=404, detail="Dosya bulunamadı.")
    safe_name = row["filename"].replace('"', "")
    return Response(
        content=bytes(row["file_data"]),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.delete("/files/{file_id}")
async def delete_file(file_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    try:
        parsed_id = UUID(file_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Dosya kimliği geçersiz.") from None
    result = await _db().execute(
        "DELETE FROM delux_auth.database_files WHERE id=$1 AND user_id=$2",
        parsed_id, user["id"]
    )
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Dosya bulunamadı.")
    return {"ok": True}
