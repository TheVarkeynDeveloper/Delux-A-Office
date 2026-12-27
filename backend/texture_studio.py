from __future__ import annotations

import asyncio
import base64
import json
import os
import re
import time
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
MAX_PROJECT_BYTES = 12_000_000
MAX_PROJECT_ASSETS = 500
MAX_ASSET_BYTES = 4 * 1024 * 1024
MAX_USER_TEXTURE_ASSETS = 500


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
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.texture_studio_assets (
                id uuid PRIMARY KEY,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                minecraft_version varchar(16) NOT NULL,
                asset_kind varchar(16) NOT NULL CHECK (asset_kind IN ('block','item','gui','crosshair')),
                name varchar(72) NOT NULL,
                texture_path varchar(220) NOT NULL,
                resolution smallint NOT NULL CHECK (resolution IN (16,32,64,128)),
                image_data text NOT NULL,
                preview_data text NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now(),
                UNIQUE(user_id, minecraft_version, texture_path)
            )
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS texture_studio_assets_user_version_updated_idx
            ON delux_auth.texture_studio_assets(user_id, minecraft_version, updated_at DESC)
        """)
        await conn.execute("""
            ALTER TABLE delux_auth.texture_studio_assets
            ADD COLUMN IF NOT EXISTS face_data jsonb
        """)
        await conn.execute("""
            ALTER TABLE delux_auth.texture_studio_assets
            ADD COLUMN IF NOT EXISTS block_models jsonb
        """)
        await conn.execute("""
            ALTER TABLE delux_auth.texture_studio_assets
            ADD COLUMN IF NOT EXISTS blockstate_data jsonb
        """)
        await conn.execute("""
            ALTER TABLE delux_auth.texture_studio_assets
            ADD COLUMN IF NOT EXISTS block_id varchar(120)
        """)



MAX_VANILLA_JAR_BYTES = 200 * 1024 * 1024
MOJANG_VERSION_MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json"
MOJANG_METADATA_HOSTS = {"piston-meta.mojang.com", "launchermeta.mojang.com"}
MOJANG_CLIENT_JAR_RE = re.compile(
    r"^https://(?:piston-data|launcher)\.mojang\.com/(?:v1/objects|mc/game/[A-Za-z0-9._-]+/client)/([a-f0-9]{40})/client\.jar$"
)
_VERSION_MANIFEST_CACHE: dict | None = None
_VERSION_MANIFEST_CACHE_AT = 0.0
_VERSION_MANIFEST_CACHE_TTL = 1800


@router.get("/vanilla/versions")
async def list_vanilla_versions(include_snapshots: bool = False):
    """Return the current official Mojang Java version list without relying on a stale frontend table."""
    global _VERSION_MANIFEST_CACHE, _VERSION_MANIFEST_CACHE_AT
    now = time.monotonic()
    if _VERSION_MANIFEST_CACHE is None or now - _VERSION_MANIFEST_CACHE_AT > _VERSION_MANIFEST_CACHE_TTL:
        timeout = aiohttp.ClientTimeout(total=20, connect=8, sock_read=12)
        try:
            async with aiohttp.ClientSession(
                timeout=timeout,
                trust_env=False,
                headers={"User-Agent": "Delux-Texture-Studio/1.0", "Accept": "application/json"},
            ) as session:
                async with session.get(MOJANG_VERSION_MANIFEST, allow_redirects=False) as response:
                    if response.status != 200:
                        raise HTTPException(status_code=502, detail="Mojang sürüm listesine ulaşılamadı.")
                    manifest = await response.json(content_type=None)
            versions = [
                {
                    "id": str(item.get("id", "")),
                    "type": str(item.get("type", "")),
                    "release_time": item.get("releaseTime"),
                }
                for item in manifest.get("versions", [])
                if item.get("type") in {"release", "snapshot"}
                and re.fullmatch(r"[A-Za-z0-9._-]{1,16}", str(item.get("id", "")))
            ]
            _VERSION_MANIFEST_CACHE = {
                "versions": versions,
                "latest_release": (manifest.get("latest") or {}).get("release"),
                "latest_snapshot": (manifest.get("latest") or {}).get("snapshot"),
                "fetched_at": int(time.time()),
            }
            _VERSION_MANIFEST_CACHE_AT = now
        except HTTPException:
            raise
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, TypeError):
            raise HTTPException(status_code=502, detail="Mojang sürüm listesi şu anda alınamıyor.") from None

    cached = _VERSION_MANIFEST_CACHE or {"versions": [], "latest_release": None, "latest_snapshot": None}
    selected = cached["versions"] if include_snapshots else [
        item for item in cached["versions"] if item["type"] == "release"
    ]
    return {
        "versions": selected,
        "latest_release": cached.get("latest_release"),
        "latest_snapshot": cached.get("latest_snapshot") if include_snapshots else None,
        "source": "mojang",
        "cached": now - _VERSION_MANIFEST_CACHE_AT < _VERSION_MANIFEST_CACHE_TTL,
        "fetched_at": cached.get("fetched_at"),
    }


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



class TextureAssetBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    version: str = Field(min_length=1, max_length=16)
    kind: Literal["block", "item", "gui", "crosshair"]
    name: str = Field(min_length=1, max_length=72)
    path: str = Field(min_length=30, max_length=220)
    resolution: Literal[16, 32, 64, 128]
    data: str = Field(min_length=32, max_length=5_600_000)
    preview_data: str = Field(min_length=32, max_length=100_000)
    faces: dict[str, str] = Field(default_factory=dict)
    block_models: dict[str, dict] = Field(default_factory=dict)
    blockstate_data: dict | None = None
    block_id: str | None = Field(default=None, max_length=120)


def _validate_png_data_url(value: str, label: str, max_bytes: int) -> int:
    prefix = "data:image/png;base64,"
    if not value.startswith(prefix):
        raise HTTPException(status_code=400, detail=f"{label} PNG biçiminde olmalı.")
    try:
        raw = base64.b64decode(value[len(prefix):], validate=True)
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"{label} verisi geçersiz.") from None
    if not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=400, detail=f"{label} geçerli bir PNG değil.")
    if not raw or len(raw) > max_bytes:
        raise HTTPException(status_code=413, detail=f"{label} boyut sınırını aşıyor.")
    return len(raw)


def _asset_summary(row) -> dict:
    return {
        "id": str(row["id"]),
        "version": row["minecraft_version"],
        "kind": row["asset_kind"],
        "name": row["name"],
        "path": row["texture_path"],
        "resolution": int(row["resolution"]),
        "preview_data": row["preview_data"],
        "updated_at": row["updated_at"].isoformat(),
        "has_faces": bool(row["has_faces"]) if "has_faces" in row.keys() else False,
        "face_count": int(row["face_count"] or 0) if "face_count" in row.keys() else 0,
        "block_id": row["block_id"] if "block_id" in row.keys() else None,
    }


@router.get("/assets")
async def list_texture_assets(
    version: str | None = None,
    kind: Literal["block", "item", "gui", "crosshair"] | None = None,
    limit: int = 300,
    user=Depends(current_user),
):
    if version is not None and not re.fullmatch(r"[A-Za-z0-9._-]{1,16}", version):
        raise HTTPException(status_code=400, detail="Minecraft sürüm kimliği geçersiz.")
    if not 1 <= limit <= MAX_USER_TEXTURE_ASSETS:
        raise HTTPException(status_code=400, detail="Doku listeleme sınırı geçersiz.")
    rows = await _db().fetch(
        """SELECT id, minecraft_version, asset_kind, name, texture_path,
                  resolution, preview_data, updated_at, block_id,
                  (face_data IS NOT NULL) AS has_faces,
                  (SELECT COUNT(*) FROM jsonb_object_keys(COALESCE(face_data, '{}'::jsonb))) AS face_count
           FROM delux_auth.texture_studio_assets
           WHERE user_id=$1
             AND ($2::text IS NULL OR minecraft_version=$2)
             AND ($3::text IS NULL OR asset_kind=$3)
           ORDER BY updated_at DESC LIMIT $4""",
        user["id"], version, kind, limit,
    )
    return {"assets": [_asset_summary(row) for row in rows]}


@router.get("/assets/{asset_id}")
async def get_texture_asset(asset_id: str, user=Depends(current_user)):
    try:
        parsed = UUID(asset_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Doku kimliği geçersiz.") from None
    row = await _db().fetchrow(
        """SELECT id, minecraft_version, asset_kind, name, texture_path,
                  resolution, image_data, preview_data, updated_at, face_data,
                  block_models, blockstate_data, block_id,
                  (face_data IS NOT NULL) AS has_faces,
                  (SELECT COUNT(*) FROM jsonb_object_keys(COALESCE(face_data, '{}'::jsonb))) AS face_count
           FROM delux_auth.texture_studio_assets WHERE id=$1 AND user_id=$2""",
        parsed, user["id"],
    )
    if not row:
        raise HTTPException(status_code=404, detail="Kayıtlı doku bulunamadı.")
    face_data = row["face_data"] or {}
    block_models = row["block_models"] or {}
    blockstate_data = row["blockstate_data"]
    if isinstance(face_data, str):
        try: face_data = json.loads(face_data)
        except json.JSONDecodeError: face_data = {}
    if isinstance(block_models, str):
        try: block_models = json.loads(block_models)
        except json.JSONDecodeError: block_models = {}
    if isinstance(blockstate_data, str):
        try: blockstate_data = json.loads(blockstate_data)
        except json.JSONDecodeError: blockstate_data = None
    return {"asset": {
        **_asset_summary(row),
        "data": row["image_data"],
        "faces": face_data,
        "block_models": block_models,
        "blockstate_data": blockstate_data,
    }}


@router.post("/assets")
async def save_texture_asset(body: TextureAssetBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    if not re.fullmatch(r"[A-Za-z0-9._-]{1,16}", body.version):
        raise HTTPException(status_code=400, detail="Minecraft sürüm kimliği geçersiz.")
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,72}", body.name):
        raise HTTPException(status_code=400, detail="Doku adı geçersiz.")
    if (
        not body.path.startswith("assets/minecraft/textures/")
        or not body.path.endswith(".png")
        or ".." in body.path
        or "\\" in body.path
        or any(part in {"", ".", ".."} for part in body.path.split("/"))
    ):
        raise HTTPException(status_code=400, detail="Kaynak paketi doku yolu geçersiz.")
    image_bytes = _validate_png_data_url(body.data, "Doku", MAX_ASSET_BYTES)
    _validate_png_data_url(body.preview_data, "Önizleme", 96 * 1024)
    allowed_faces = {"front", "back", "right", "left", "top", "bottom"}
    if set(body.faces) - allowed_faces:
        raise HTTPException(status_code=400, detail="Blok yüzü anahtarları geçersiz.")
    face_bytes = 0
    for face_name, face_data in body.faces.items():
        face_bytes += _validate_png_data_url(face_data, f"{face_name} yüzü", MAX_ASSET_BYTES)
    if face_bytes > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Altı yüzün toplam doku boyutu 8 MB sınırını aşıyor.")
    if body.block_id is not None and (
        not re.fullmatch(r"(?:minecraft:)?[a-z0-9_./-]{1,112}", body.block_id)
        or ".." in body.block_id
    ):
        raise HTTPException(status_code=400, detail="Blok kimliği geçersiz.")
    try:
        model_payload = json.dumps(body.block_models, ensure_ascii=False, separators=(",", ":"))
        state_payload = json.dumps(body.blockstate_data, ensure_ascii=False, separators=(",", ":")) if body.blockstate_data is not None else "null"
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Blok model verisi geçersiz.") from None
    if len(model_payload.encode("utf-8")) > 1_000_000 or len(state_payload.encode("utf-8")) > 1_000_000:
        raise HTTPException(status_code=413, detail="Blok model verisi 1 MB sınırını aşıyor.")

    existing = await _db().fetchrow(
        """SELECT id FROM delux_auth.texture_studio_assets
           WHERE user_id=$1 AND minecraft_version=$2 AND texture_path=$3""",
        user["id"], body.version, body.path,
    )
    if not existing:
        count_row = await _db().fetchrow(
            "SELECT count(*) AS total FROM delux_auth.texture_studio_assets WHERE user_id=$1",
            user["id"],
        )
        if int(count_row["total"] or 0) >= MAX_USER_TEXTURE_ASSETS:
            raise HTTPException(status_code=413, detail="Doku arşivin 500 kayıt sınırına ulaştı.")
    row = await _db().fetchrow(
        """INSERT INTO delux_auth.texture_studio_assets
           (id, user_id, minecraft_version, asset_kind, name, texture_path,
            resolution, image_data, preview_data, face_data, block_models,
            blockstate_data, block_id)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12::jsonb,$13)
           ON CONFLICT(user_id, minecraft_version, texture_path) DO UPDATE SET
             asset_kind=EXCLUDED.asset_kind, name=EXCLUDED.name,
             resolution=EXCLUDED.resolution, image_data=EXCLUDED.image_data,
             preview_data=EXCLUDED.preview_data, face_data=EXCLUDED.face_data,
             block_models=EXCLUDED.block_models, blockstate_data=EXCLUDED.blockstate_data,
             block_id=EXCLUDED.block_id, updated_at=now()
           RETURNING id, minecraft_version, asset_kind, name, texture_path,
                     resolution, preview_data, updated_at, block_id,
                     (face_data IS NOT NULL) AS has_faces,
                     (SELECT COUNT(*) FROM jsonb_object_keys(COALESCE(face_data, '{}'::jsonb))) AS face_count""",
        body.id, user["id"], body.version, body.kind, body.name, body.path,
        body.resolution, body.data, body.preview_data,
        json.dumps(body.faces, ensure_ascii=False) if body.faces else None,
        model_payload, state_payload if body.blockstate_data is not None else None,
        body.block_id,
    )
    return {"ok": True, "asset": _asset_summary(row), "bytes": image_bytes}


@router.delete("/assets/{asset_id}")
async def delete_texture_asset(asset_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    try:
        parsed = UUID(asset_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Doku kimliği geçersiz.") from None
    result = await _db().execute(
        "DELETE FROM delux_auth.texture_studio_assets WHERE id=$1 AND user_id=$2",
        parsed, user["id"],
    )
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Kayıtlı doku bulunamadı.")
    return {"ok": True}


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
    if not isinstance(body.data.get("assets", []), list):
        raise HTTPException(status_code=400, detail="Proje doku listesi geçersiz.")
    if len(body.data.get("assets", [])) > MAX_PROJECT_ASSETS:
        raise HTTPException(status_code=413, detail="Bir projede en fazla 500 doku saklanabilir.")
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
