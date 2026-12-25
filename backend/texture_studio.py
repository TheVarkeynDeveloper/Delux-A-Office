from __future__ import annotations

import asyncio
import base64
import json
import os
import re
from urllib.parse import urlsplit
from uuid import UUID
from typing import Literal

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import _check_origin, _db, current_user, SESSION_COOKIE

router = APIRouter(prefix="/api/v1/texture-studio", tags=["texture-studio"])
AI_WORKER_URL = os.getenv(
    "TEXTURE_AI_WORKER_URL",
    "https://delux-game-ai.deluxhacktools.workers.dev/images/generations",
).strip()
VIP_ROLES = {"vip", "admin", "developer"}
MAX_PROJECT_BYTES = 4_500_000
MAX_PROJECT_ASSETS = 200


class ProjectBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    name: str = Field(min_length=1, max_length=70)
    version: str = Field(min_length=1, max_length=16)
    data: dict


class GenerateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=4, max_length=500)
    kind: Literal["block", "item", "gui", "crosshair"] = "item"


def _user_is_vip(user) -> bool:
    return str(user["role"]) in VIP_ROLES


async def init_texture_studio() -> None:
    async with _db().acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.texture_studio_projects (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                name varchar(70) NOT NULL,
                minecraft_version varchar(16) NOT NULL,
                project_data jsonb NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS texture_studio_projects_user_updated_idx
            ON delux_auth.texture_studio_projects(user_id, updated_at DESC)
        """)



MAX_VANILLA_JAR_BYTES = 200 * 1024 * 1024
MOJANG_VERSION_MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
MOJANG_METADATA_HOSTS = {"piston-meta.mojang.com", "launchermeta.mojang.com"}
MOJANG_CLIENT_JAR_RE = re.compile(
    r"^https://(?:piston-data|launcher)\.mojang\.com/(?:v1/objects|mc/game/[A-Za-z0-9._-]+/client)/([a-f0-9]{40})/client\.jar$"
)


@router.get("/vanilla/{version}/client.jar")
async def download_vanilla_client(version: str):
    """Stream the official client JAR for the selected release through a fixed Mojang-only proxy."""
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,16}", version):
        raise HTTPException(status_code=400, detail="Minecraft sürüm kimliği geçersiz.")

    timeout = aiohttp.ClientTimeout(total=180, connect=8, sock_read=60)
    session = aiohttp.ClientSession(
        timeout=timeout,
        trust_env=False,
        headers={"User-Agent": "Delux-Texture-Studio/1.0", "Accept": "application/json"},
    )
    jar_response = None
    try:
        async with session.get(MOJANG_VERSION_MANIFEST, allow_redirects=False) as response:
            if response.status != 200:
                raise HTTPException(status_code=502, detail="Mojang sürüm listesine ulaşılamadı.")
            manifest = await response.json(content_type=None)

        version_entry = next(
            (entry for entry in manifest.get("versions", []) if entry.get("id") == version),
            None,
        )
        if not version_entry:
            raise HTTPException(status_code=404, detail=f"Java {version} Mojang sürüm listesinde bulunamadı.")

        metadata_url = version_entry.get("url", "")
        metadata_parts = urlsplit(metadata_url)
        if (
            metadata_parts.scheme != "https"
            or metadata_parts.hostname not in MOJANG_METADATA_HOSTS
            or metadata_parts.query
            or metadata_parts.fragment
        ):
            raise HTTPException(status_code=502, detail="Mojang sürüm adresi doğrulanamadı.")

        async with session.get(metadata_url, allow_redirects=False) as response:
            if response.status != 200:
                raise HTTPException(status_code=502, detail="Minecraft sürüm bilgisi indirilemedi.")
            metadata = await response.json(content_type=None)

        client_download = metadata.get("downloads", {}).get("client") or {}
        download_url = client_download.get("url", "")
        match = MOJANG_CLIENT_JAR_RE.fullmatch(download_url)
        if not match:
            raise HTTPException(status_code=502, detail="Resmî Minecraft istemci dosyası doğrulanamadı.")

        expected_size = int(client_download.get("size") or 0)
        if expected_size <= 0 or expected_size > MAX_VANILLA_JAR_BYTES:
            raise HTTPException(status_code=413, detail="Seçilen sürümün JAR dosyası izin verilen boyut sınırını aşıyor.")

        jar_response = await session.get(download_url, allow_redirects=False)
        if jar_response.status != 200:
            raise HTTPException(status_code=502, detail="Resmî Minecraft JAR dosyası indirilemedi.")
        response_length = int(jar_response.headers.get("Content-Length") or expected_size)
        if response_length <= 0 or response_length > MAX_VANILLA_JAR_BYTES:
            raise HTTPException(status_code=413, detail="Minecraft JAR dosyası boyut sınırını aşıyor.")
        if response_length != expected_size:
            raise HTTPException(status_code=502, detail="İndirilen JAR boyutu Mojang verisiyle eşleşmiyor.")

        first_chunk = await jar_response.content.read(256 * 1024)
        if not first_chunk:
            raise HTTPException(status_code=502, detail="Mojang boş bir JAR yanıtı döndürdü.")

        async def stream_jar():
            total = len(first_chunk)
            try:
                yield first_chunk
                async for chunk in jar_response.content.iter_chunked(256 * 1024):
                    total += len(chunk)
                    if total > MAX_VANILLA_JAR_BYTES:
                        raise RuntimeError("Minecraft JAR indirme boyut sınırını aştı.")
                    yield chunk
                if total != expected_size:
                    raise RuntimeError("Minecraft JAR indirmesi eksik tamamlandı.")
            finally:
                jar_response.release()
                await session.close()

        headers = {
            "Content-Disposition": f'attachment; filename="minecraft-{version}.jar"',
            "Content-Length": str(expected_size),
            "X-Mojang-SHA1": match.group(1),
            "Cache-Control": "private, max-age=3600",
        }
        return StreamingResponse(stream_jar(), media_type="application/java-archive", headers=headers)
    except HTTPException:
        if jar_response is not None:
            jar_response.release()
        await session.close()
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, TypeError, KeyError):
        if jar_response is not None:
            jar_response.release()
        await session.close()
        raise HTTPException(status_code=502, detail="Mojang sürüm dosyası şu anda alınamadı.") from None


@router.get("/status")
async def texture_studio_status(user=Depends(current_user)):
    return {
        "ok": True,
        "ai_configured": bool(AI_WORKER_URL),
        "vip_required": True,
        "role": user["role"],
    }


@router.get("/projects")
async def list_texture_projects(user=Depends(current_user)):
    rows = await _db().fetch(
        """SELECT id, name, minecraft_version, updated_at
           FROM delux_auth.texture_studio_projects
           WHERE user_id=$1 ORDER BY updated_at DESC LIMIT 100""",
        user["id"],
    )
    return {"projects": [
        {"id": str(row["id"]), "name": row["name"], "version": row["minecraft_version"],
         "updated_at": row["updated_at"].isoformat()}
        for row in rows
    ]}


@router.get("/projects/{project_id}")
async def get_texture_project(project_id: str, user=Depends(current_user)):
    try:
        parsed = UUID(project_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Proje kimliği geçersiz.") from None
    row = await _db().fetchrow(
        """SELECT id, name, minecraft_version, project_data
           FROM delux_auth.texture_studio_projects WHERE id=$1 AND user_id=$2""",
        parsed, user["id"],
    )
    if not row:
        raise HTTPException(status_code=404, detail="Proje bulunamadı.")
    project_data = row["project_data"]
    if isinstance(project_data, str):
        try:
            project_data = json.loads(project_data)
        except json.JSONDecodeError:
            raise HTTPException(status_code=500, detail="Kayıtlı proje verisi okunamadı.") from None
    return {"project": {
        "id": str(row["id"]), "name": row["name"], "version": row["minecraft_version"],
        "data": project_data,
    }}


@router.post("/projects")
async def save_texture_project(body: ProjectBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    if len(body.data.get("assets", [])) > MAX_PROJECT_ASSETS:
        raise HTTPException(status_code=413, detail="Bir projede en fazla 200 doku saklanabilir.")
    try:
        serialized = json.dumps(body.data, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Proje verisi geçersiz.") from None
    if len(serialized.encode("utf-8")) > MAX_PROJECT_BYTES:
        raise HTTPException(status_code=413, detail="Proje çok büyük. Eski dokuları kaldır veya ZIP olarak dışa aktar.")
    row = await _db().fetchrow(
        """INSERT INTO delux_auth.texture_studio_projects
           (id, user_id, name, minecraft_version, project_data)
           VALUES($1,$2,$3,$4,$5::jsonb)
           ON CONFLICT(id) DO UPDATE SET
             name=EXCLUDED.name, minecraft_version=EXCLUDED.minecraft_version,
             project_data=EXCLUDED.project_data, updated_at=now()
           WHERE delux_auth.texture_studio_projects.user_id=EXCLUDED.user_id
           RETURNING id, name, minecraft_version, updated_at""",
        body.id, user["id"], body.name, body.version, serialized,
    )
    if not row:
        raise HTTPException(status_code=404, detail="Bu proje kimliğine erişilemiyor.")
    return {"ok": True, "project": {
        "id": str(row["id"]), "name": row["name"], "version": row["minecraft_version"],
        "updated_at": row["updated_at"].isoformat(),
    }}


@router.delete("/projects/{project_id}")
async def delete_texture_project(project_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    try:
        parsed = UUID(project_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Proje kimliği geçersiz.") from None
    result = await _db().execute(
        "DELETE FROM delux_auth.texture_studio_projects WHERE id=$1 AND user_id=$2",
        parsed, user["id"],
    )
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Proje bulunamadı.")
    return {"ok": True}


@router.post("/ai/generate")
async def generate_texture(body: GenerateBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    if not _user_is_vip(user):
        raise HTTPException(status_code=403, detail="AI Texture Lab yalnızca VIP üyeler için açık.")
    cookie = request.cookies.get(SESSION_COOKIE, "")
    if not cookie or len(cookie) > 4096:
        raise HTTPException(status_code=401, detail="Delux oturumu doğrulanamadı.")
    timeout = aiohttp.ClientTimeout(total=180, connect=8, sock_read=160)
    try:
        async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as session:
            async with session.post(
                AI_WORKER_URL,
                json={"prompt": body.prompt, "kind": body.kind},
                headers={"Cookie": cookie, "Accept": "image/png"},
                allow_redirects=False,
            ) as response:
                if response.status != 200:
                    try:
                        failure = await response.json(content_type=None)
                        message = failure.get("error", {}).get("message") or failure.get("detail")
                    except (ValueError, AttributeError):
                        message = None
                    raise HTTPException(
                        status_code=502,
                        detail=(str(message or "Delux görsel servisi isteği tamamlayamadı.")[:240]),
                    )
                content_type = response.headers.get("Content-Type", "").split(";")[0].lower()
                if content_type != "image/png":
                    raise HTTPException(status_code=502, detail="AI servisi PNG yerine farklı bir yanıt döndürdü.")
                image_bytes = await response.content.read(4 * 1024 * 1024 + 1)
                if not image_bytes or len(image_bytes) > 4 * 1024 * 1024:
                    raise HTTPException(status_code=502, detail="Oluşturulan görsel boş veya 4 MB sınırını aşıyor.")
                return {"image_base64": base64.b64encode(image_bytes).decode("ascii"), "mime_type": "image/png"}
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="AI görsel üretimi zaman aşımına uğradı.") from None
    except aiohttp.ClientError:
        raise HTTPException(status_code=503, detail="Delux görsel servisine ulaşılamadı.") from None
