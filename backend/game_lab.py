"""Delux Game Lab: safe schema-driven browser game generation and project storage."""
from __future__ import annotations

import asyncio
import json
import os
import re
import time
from collections import defaultdict, deque
from uuid import UUID, uuid4

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db, _check_origin

router = APIRouter(prefix="/api/v1/game-lab", tags=["game-lab"])
GAME_KINDS = {"runner", "platformer", "topdown", "breakout"}
RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = asyncio.Lock()

KIND_LABELS = {
    "runner": "NEON RUNNER",
    "platformer": "NEON PLATFORMER",
    "topdown": "NEON ADVENTURE",
    "breakout": "NEON BREAKER",
}


async def init_game_lab() -> None:
    async with _db().acquire() as conn:
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS public.dht_game_projects (
                id uuid PRIMARY KEY,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                title varchar(80) NOT NULL,
                prompt varchar(1200) NOT NULL,
                game_type varchar(24) NOT NULL,
                spec jsonb NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now(),
                updated_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE INDEX IF NOT EXISTS dht_game_projects_user_updated_idx
            ON public.dht_game_projects(user_id, updated_at DESC)
        """)


class GenerateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=12, max_length=1200)


class SaveProjectBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID | None = None
    title: str = Field(min_length=1, max_length=80)
    prompt: str = Field(min_length=12, max_length=1200)
    spec: dict


def _clean_text(value: object, fallback: str, limit: int) -> str:
    if not isinstance(value, str):
        return fallback
    cleaned = " ".join(value.split()).strip()
    return cleaned[:limit] or fallback


def _safe_color(value: object, fallback: str) -> str:
    if isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value):
        return value.lower()
    return fallback


def _normalize_spec(raw: object, prompt: str) -> dict:
    if not isinstance(raw, dict):
        raw = {}
    raw_kind = raw.get("kind")
    kind = raw_kind if isinstance(raw_kind, str) and raw_kind in GAME_KINDS else "runner"
    defaults = {
        "title": KIND_LABELS[kind],
        "subtitle": "DELUX GAME LAB tarafından hazırlanan oynanabilir prototip",
        "world": "Neon şehir",
        "mission": "Engellerden kaç, enerji kürelerini topla ve rekorunu kır.",
        "difficulty": "normal",
        "player_color": "#ff8a26",
        "accent_color": "#5ce1ff",
        "background_color": "#090d18",
        "target_score": 30,
        "speed": 5,
        "schema_version": 1,
        "kind": kind,
    }
    result = {**defaults, **raw}
    result["kind"] = kind
    result["title"] = _clean_text(result.get("title"), defaults["title"], 48)
    result["subtitle"] = _clean_text(result.get("subtitle"), defaults["subtitle"], 100)
    result["world"] = _clean_text(result.get("world"), defaults["world"], 40)
    result["mission"] = _clean_text(result.get("mission"), defaults["mission"], 180)
    difficulty = result.get("difficulty")
    result["difficulty"] = difficulty if isinstance(difficulty, str) and difficulty in {"easy", "normal", "hard"} else "normal"
    result["player_color"] = _safe_color(result.get("player_color"), defaults["player_color"])
    result["accent_color"] = _safe_color(result.get("accent_color"), defaults["accent_color"])
    result["background_color"] = _safe_color(result.get("background_color"), defaults["background_color"])
    try:
        result["target_score"] = max(10, min(100, int(result.get("target_score", 30))))
    except (TypeError, ValueError):
        result["target_score"] = 30
    try:
        result["speed"] = max(3, min(9, int(result.get("speed", 5))))
    except (TypeError, ValueError):
        result["speed"] = 5
    result["schema_version"] = 1
    return result


def _local_spec(prompt: str) -> dict:
    normalized = prompt.casefold()
    if any(word in normalized for word in ("platform", "zıpla", "zıplama", "platformer")):
        kind = "platformer"
    elif any(word in normalized for word in ("tuğla", "brick", "blok kır", "breakout")):
        kind = "breakout"
    elif any(word in normalized for word in ("şehir", "açık dünya", "macera", "zombi", "araba", "keşfet")):
        kind = "topdown"
    else:
        kind = "runner"
    if any(word in normalized for word in ("uzay", "space", "galaksi")):
        colors = ("#67e8f9", "#c084fc", "#070b20")
        world = "Galaktik istasyon"
    elif any(word in normalized for word in ("orman", "forest", "doğa")):
        colors = ("#a3e635", "#facc15", "#07150f")
        world = "Neon orman"
    elif any(word in normalized for word in ("buz", "ice", "kar")):
        colors = ("#7dd3fc", "#e0f2fe", "#071421")
        world = "Buz gezegeni"
    else:
        colors = ("#ff8a26", "#5ce1ff", "#090d18")
        world = "Neon şehir"
    missions = {
        "runner": "Engellerden sıyrıl, enerji kürelerini topla ve en yüksek skora ulaş.",
        "platformer": "Platformlarda ilerle, enerji kristallerini topla ve çıkış portalına ulaş.",
        "topdown": "Haritayı keşfet, enerji kristallerini topla ve devriye botlarından uzak dur.",
        "breakout": "Topu platformla sektir, blokları temizle ve tüm seviyeyi tamamla.",
    }
    return _normalize_spec({
        "kind": kind,
        "title": KIND_LABELS[kind],
        "subtitle": "Promptundan oluşturulan oynanabilir oyun taslağı",
        "world": world,
        "mission": missions[kind],
        "difficulty": "normal",
        "player_color": colors[0],
        "accent_color": colors[1],
        "background_color": colors[2],
        "target_score": 35,
        "speed": 5,
    }, prompt)


async def _limit_generation(user_id: str) -> None:
    now = time.monotonic()
    async with RATE_LOCK:
        bucket = RATE_BUCKETS[user_id]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= 5:
            raise HTTPException(status_code=429, detail="Oyun üretim sınırına ulaşıldı. Bir dakika sonra tekrar dene.")
        bucket.append(now)


async def _generate_with_ai(prompt: str) -> dict | None:
    api_key = os.getenv("GAME_AI_API_KEY", "").strip()
    if not api_key:
        return None
    base_url = os.getenv("GAME_AI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/")
    model = os.getenv("GAME_AI_MODEL", "gpt-4o-mini").strip()
    if not base_url.startswith("https://") or not model:
        raise HTTPException(status_code=503, detail="Game Lab AI servis yapılandırması geçersiz.")
    system_prompt = (
        "You are Delux Game Lab. Return only one valid JSON object, no markdown and no code. "
        "Generate a fun, age-appropriate, browser-playable 2D game concept as data for a fixed game engine. "
        "Never return JavaScript, HTML, URLs, external assets, or executable code. "
        "Schema: {title:string,kind:runner|platformer|topdown|breakout,subtitle:string,world:string,"
        "mission:string,difficulty:easy|normal|hard,player_color:#RRGGBB,accent_color:#RRGGBB,"
        "background_color:#RRGGBB,target_score:integer 10..100,speed:integer 3..9}. "
        "Keep all text concise and in Turkish. Choose the best kind for the request. "
        "Do not include extra keys."
    )
    timeout = aiohttp.ClientTimeout(total=32, connect=8, sock_read=24)
    headers = {"Authorization": "Bearer " + api_key, "Content-Type": "application/json"}
    payload = {
        "model": model,
        "temperature": 0.8,
        "max_tokens": 700,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
    }
    try:
        async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as session:
            async with session.post(base_url + "/chat/completions", json=payload, headers=headers) as response:
                data = await response.json(content_type=None)
                if response.status >= 400:
                    error_data = data.get("error", {}) if isinstance(data, dict) else {}
                    detail = error_data.get("message", "AI sağlayıcısı isteği reddetti.") if isinstance(error_data, dict) else "AI sağlayıcısı isteği reddetti."
                    raise HTTPException(status_code=502, detail=_clean_text(detail, "AI üretimi başarısız.", 180))
                choices = data.get("choices", []) if isinstance(data, dict) else []
                message = choices[0].get("message", {}) if choices and isinstance(choices[0], dict) else {}
                content = message.get("content", "") if isinstance(message, dict) else ""
                if isinstance(content, list):
                    content = "".join(part.get("text", "") for part in content if isinstance(part, dict))
                if not isinstance(content, str) or not content.strip():
                    raise ValueError("AI boş yanıt döndürdü.")
                candidate = content.strip()
                fence = chr(96) * 3
                if candidate.startswith(fence):
                    candidate = re.sub(r"^" + re.escape(fence) + r"(?:json)?\s*|\s*" + re.escape(fence) + r"$", "", candidate, flags=re.IGNORECASE)
                parsed = json.loads(candidate)
                if not isinstance(parsed, dict):
                    raise ValueError("AI yanıt biçimi geçersiz.")
                return _normalize_spec(parsed, prompt)
    except HTTPException:
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="Yapay zekâ oyun taslağı üretemedi. Tekrar deneyebilirsin.") from exc


def _project_row(row) -> dict:
    spec = row["spec"]
    if isinstance(spec, str):
        try:
            spec = json.loads(spec)
        except json.JSONDecodeError:
            spec = {}
    return {
        "id": str(row["id"]),
        "title": row["title"],
        "prompt": row["prompt"],
        "game_type": row["game_type"],
        "spec": spec,
        "created_at": row["created_at"].isoformat() if row["created_at"] else None,
        "updated_at": row["updated_at"].isoformat() if row["updated_at"] else None,
    }


@router.post("/generate")
async def generate_game(body: GenerateBody, user=Depends(current_user)):
    prompt = " ".join(body.prompt.split()).strip()
    if len(prompt) < 12:
        raise HTTPException(status_code=422, detail="Oyun fikrini biraz daha ayrıntılı yaz.")
    await _limit_generation(str(user["id"]))
    spec = await _generate_with_ai(prompt)
    if spec is not None:
        return {"spec": spec, "ai_status": "connected", "message": "Yapay zekâ oyun taslağını oluşturdu."}
    return {
        "spec": _local_spec(prompt),
        "ai_status": "not_configured",
        "message": "Oynanabilir başlangıç motoru hazır. Gerçek AI üretimi için sunucuya GAME_AI_API_KEY eklenmesi gerekiyor.",
    }


@router.get("/projects")
async def list_projects(user=Depends(current_user)):
    rows = await _db().fetch("""
        SELECT id, title, prompt, game_type, spec, created_at, updated_at
        FROM public.dht_game_projects
        WHERE user_id=$1
        ORDER BY updated_at DESC
        LIMIT 40
    """, user["id"])
    return {"projects": [_project_row(row) for row in rows]}


@router.post("/projects")
async def save_project(body: SaveProjectBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    prompt = " ".join(body.prompt.split()).strip()
    title = " ".join(body.title.split()).strip()
    if not isinstance(body.spec, dict) or not body.spec:
        raise HTTPException(status_code=422, detail="Oyun ayarları geçersiz.")
    spec = _normalize_spec(body.spec, prompt)
    if not title:
        title = spec["title"]
    db = _db()
    if body.id:
        row = await db.fetchrow("""
            UPDATE public.dht_game_projects
            SET title=$3, prompt=$4, game_type=$5, spec=$6::jsonb, updated_at=now()
            WHERE id=$1 AND user_id=$2
            RETURNING id, title, prompt, game_type, spec, created_at, updated_at
        """, body.id, user["id"], title, prompt, spec["kind"], json.dumps(spec))
        if not row:
            raise HTTPException(status_code=404, detail="Bu oyun projesi bulunamadı.")
    else:
        row = await db.fetchrow("""
            INSERT INTO public.dht_game_projects(id,user_id,title,prompt,game_type,spec)
            VALUES($1,$2,$3,$4,$5,$6::jsonb)
            RETURNING id,title,prompt,game_type,spec,created_at,updated_at
        """, uuid4(), user["id"], title, prompt, spec["kind"], json.dumps(spec))
    return {"project": _project_row(row)}


@router.get("/projects/{project_id}")
async def get_project(project_id: UUID, user=Depends(current_user)):
    row = await _db().fetchrow("""
        SELECT id,title,prompt,game_type,spec,created_at,updated_at
        FROM public.dht_game_projects
        WHERE id=$1 AND user_id=$2
    """, project_id, user["id"])
    if not row:
        raise HTTPException(status_code=404, detail="Bu oyun projesi bulunamadı.")
    return {"project": _project_row(row)}


@router.delete("/projects/{project_id}")
async def delete_project(project_id: UUID, request: Request, user=Depends(current_user)):
    _check_origin(request)
    result = await _db().execute(
        "DELETE FROM public.dht_game_projects WHERE id=$1 AND user_id=$2",
        project_id, user["id"]
    )
    if result.endswith(" 0"):
        raise HTTPException(status_code=404, detail="Bu oyun projesi bulunamadı.")
    return {"deleted": True}
