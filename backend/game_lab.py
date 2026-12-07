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
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db, _check_origin
from backend.game_runtime import dragon_flight_html, normalize_generated_html

router = APIRouter(prefix="/api/v1/game-lab", tags=["game-lab"])
GAME_KINDS = {"runner", "platformer", "topdown", "breakout", "slicer", "custom"}
RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = asyncio.Lock()

class GameAICreditsRequired(Exception):
    pass

KIND_LABELS = {
    "runner": "NEON RUNNER",
    "platformer": "NEON PLATFORMER",
    "topdown": "NEON ADVENTURE",
    "breakout": "NEON BREAKER",
    "slicer": "NEON SLICER",
    "custom": "AI CUSTOM GAME",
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
        "player_color": "#00e5f5",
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
    generated_html = normalize_generated_html(raw.get("html"))
    if generated_html:
        result["kind"] = "custom"
        result["runtime"] = "generated"
        engine = result.get("engine")
        result["engine"] = engine if engine in {"babylonjs", "phaser", "canvas"} else "canvas"
        result["html"] = generated_html
    else:
        result["runtime"] = "canvas"
        result["engine"] = "canvas"
        result["html"] = ""
    result["schema_version"] = 2
    return result


def _local_spec(prompt: str) -> dict:
    """Prompt-aware offline builder. Keeps output inside the fixed, safe Canvas engine."""
    normalized = prompt.casefold()
    flying = any(word in normalized for word in (
        "ejderha", "dragon", "uçurma", "uçan ejder", "gökyüzünde uç",
        "uçuş oyunu", "dragon flight", "flying dragon"
    ))
    if flying:
        return _normalize_spec({
            "kind": "custom",
            "title": "EJDERHA UÇUŞU",
            "subtitle": "3D fantastik uçuş macerası",
            "world": "EFSANE DİYARLAR",
            "mission": "Ejderhanı gökyüzünde yönlendir, kristalleri topla, kayalardan kaç ve uçuş rekorunu yükselt.",
            "difficulty": "normal",
            "player_color": "#9b74ff",
            "accent_color": "#55efff",
            "background_color": "#080d24",
            "target_score": 45,
            "speed": 6,
            "engine": "babylonjs",
            "html": dragon_flight_html(),
        }, prompt)
    bread = any(word in normalized for word in ("ekmek", "somun", "baget", "bread", "fırın", "firin"))
    fruit = any(word in normalized for word in ("meyve", "karpuz", "elma", "portakal", "fruit"))
    slicing = bread or fruit or any(word in normalized for word in ("dilimle", "dilimleme", "kesme oyunu", "slice", "slicer"))

    if slicing:
        kind = "slicer"
    elif any(word in normalized for word in ("platform", "zıpla", "zıplama", "platformer")):
        kind = "platformer"
    elif any(word in normalized for word in ("tuğla", "brick", "blok kır", "breakout")):
        kind = "breakout"
    elif any(word in normalized for word in ("şehir", "açık dünya", "macera", "zombi", "araba", "keşfet", "labirent", "maze")):
        kind = "topdown"
    else:
        kind = "runner"

    if bread:
        colors = ("#f5b65c", "#ffe08a", "#1b100b")
        world = "NEON FIRIN"
        title = "EKMEK DİLİMLEME USTASI"
        mission = "Havaya fırlayan ekmekleri fareyle veya parmağınla kaydırarak dilimle. Kombo yap, puanını yükselt ve beş ekmeği kaçırmadan rekor kır."
    elif fruit:
        colors = ("#fb7185", "#a3e635", "#130d1b")
        world = "MEYVE LABORATUVARI"
        title = "MEYVE DİLİMLEME USTASI"
        mission = "Havaya fırlayan meyveleri kaydırarak dilimle, art arda kesişlerle kombo yap ve rekorunu kır."
    elif any(word in normalized for word in ("uzay", "space", "galaksi")):
        colors = ("#67e8f9", "#c084fc", "#070b20")
        world = "GALAKTİK İSTASYON"
        title = KIND_LABELS[kind]
        mission = "Enerji parçalarını topla, engellerden kaç ve bölüm hedefini tamamla."
    elif any(word in normalized for word in ("orman", "forest", "doğa")):
        colors = ("#a3e635", "#facc15", "#07150f")
        world = "NEON ORMAN"
        title = KIND_LABELS[kind]
        mission = "Ormanı keşfet, kristalleri topla ve çıkış portalına ulaş."
    elif any(word in normalized for word in ("buz", "ice", "kar")):
        colors = ("#7dd3fc", "#e0f2fe", "#071421")
        world = "BUZ GEZEGENİ"
        title = KIND_LABELS[kind]
        mission = "Buz dünyasında ilerle, enerji kristallerini topla ve engelleri aş."
    else:
        colors = ("#00ddeb", "#8bfbff", "#07131b")
        world = "NEON ŞEHİR"
        title = KIND_LABELS[kind]
        mission = {
            "runner": "Engellerden sıyrıl, enerji kürelerini topla ve en yüksek skora ulaş.",
            "platformer": "Platformlarda ilerle, enerji kristallerini topla ve çıkış portalına ulaş.",
            "topdown": "Haritayı keşfet, enerji kristallerini topla ve devriye botlarından uzak dur.",
            "breakout": "Topu platformla sektir, blokları temizle ve tüm seviyeyi tamamla.",
            "slicer": "Hedefleri kaydırarak dilimle, kombo yap ve rekorunu kır.",
        }[kind]

    return _normalize_spec({
        "kind": kind,
        "title": title,
        "subtitle": "İsteğine göre düzenlenmiş oynanabilir oyun",
        "world": world,
        "mission": mission,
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


async def _generate_with_ai(prompt: str, progress_callback=None) -> dict | None:
    api_key = os.getenv("GAME_AI_API_KEY", "").strip()
    if not api_key:
        return None

    base_url = os.getenv("GAME_AI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/")
    model = os.getenv("GAME_AI_MODEL", "gpt-4o-mini").strip()
    if not base_url.startswith("https://") or not model:
        raise HTTPException(status_code=503, detail="Game Lab AI servis yapılandırması geçersiz.")

    async def report(percent: int, stage: str) -> None:
        if progress_callback:
            await progress_callback(percent, stage)

    system_prompt = (
        "You are Delux Game Lab's senior browser-game engineer. Build the user's exact game idea "
        "as a complete, playable browser game. This is implementation, not a game description "
        "and not a selection from a fixed template list. Return exactly one valid JSON object; "
        "no markdown fences. JSON fields: title, kind, subtitle, world, mission, difficulty, "
        "player_color, accent_color, background_color, target_score, speed, engine, html. "
        "Always set kind to custom. Put the COMPLETE standalone HTML document in html. "
        "For true 3D games use Babylon.js via https://cdn.babylonjs.com/babylon.js and set "
        "engine=babylonjs. For 2D games use Phaser 3.90 via "
        "https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js or native Canvas. "
        "Implement the exact requested characters, world, objectives, perspective, game rules "
        "and mechanics. Do not replace the requested game with a generic runner or reskinned demo. "
        "Every game needs a responsive 16:9 play area, an actual update/render loop, keyboard "
        "and touch controls, score/objective feedback, challenge/collision logic, start/restart, "
        "pause/resume and a win/game-over state. Prefer procedural models and effects over "
        "downloaded assets; make the experience polished and immediately playable. "
        "The HTML must expose window.DELUX_GAME_CONTROL(action) and support pause, resume, restart. "
        "Send score updates with parent.postMessage({channel:'delux-game-lab',type:'score',score:n},'*') "
        "and game end with type:'gameover' plus a short message. "
        "SECURITY: no nested iframe, object, embed, form, external navigation, tracking, analytics, "
        "cookies, localStorage, service worker, fetch, XMLHttpRequest, WebSocket, EventSource, eval, "
        "Function, dynamic script loading or other network calls. The only allowed external script "
        "hosts are cdn.babylonjs.com, cdn.jsdelivr.net and unpkg.com. No external model/image assets. "
        "All UI text must be Turkish. HTML must be a complete document containing a canvas and a "
        "working game script. Self-check syntax and actual play controls before returning. "
        "JSON schema: {title:string,kind:'custom',engine:'babylonjs'|'phaser'|'canvas',subtitle:string,"
        "world:string,mission:string,difficulty:'easy'|'normal'|'hard',player_color:'#RRGGBB',"
        "accent_color:'#RRGGBB',background_color:'#RRGGBB',target_score:integer,speed:integer,html:string}."
    )
    timeout = aiohttp.ClientTimeout(total=180, connect=10, sock_read=150)
    headers = {"Authorization": "Bearer " + api_key, "Content-Type": "application/json"}
    payload = {
        "model": model,
        "temperature": 0.65,
        "max_tokens": 16000,
        "stream": True,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
    }

    try:
        await report(16, "YAPAY ZEKÂ SERVİSİNE BAĞLANILIYOR")
        async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as session:
            async with session.post(base_url + "/chat/completions", json=payload, headers=headers) as response:
                if response.status >= 400:
                    data = await response.json(content_type=None)
                    error_data = data.get("error", {}) if isinstance(data, dict) else {}
                    unavailable_reason = data.get("unavailable_reason") if isinstance(data, dict) else None
                    if not unavailable_reason and isinstance(error_data, dict):
                        unavailable_reason = error_data.get("unavailable_reason")
                    if response.status == 403 and unavailable_reason == "paid_plan_required":
                        raise GameAICreditsRequired()
                    detail = error_data.get("message", "AI sağlayıcısı isteği reddetti.") if isinstance(error_data, dict) else "AI sağlayıcısı isteği reddetti."
                    raise HTTPException(status_code=502, detail=_clean_text(detail, "AI üretimi başarısız.", 180))

                content_parts: list[str] = []
                last_reported = 16
                await report(22, "PROMPT YAPAY ZEKÂ TARAFINDAN İŞLENİYOR")
                while True:
                    raw_line = await response.content.readline()
                    if not raw_line:
                        break
                    line = raw_line.decode("utf-8", errors="ignore").strip()
                    if not line.startswith("data:"):
                        continue
                    data_line = line[5:].strip()
                    if not data_line or data_line == "[DONE]":
                        if data_line == "[DONE]":
                            break
                        continue
                    try:
                        packet = json.loads(data_line)
                    except json.JSONDecodeError:
                        continue
                    choices = packet.get("choices", []) if isinstance(packet, dict) else []
                    if not choices or not isinstance(choices[0], dict):
                        continue
                    delta = choices[0].get("delta", {})
                    piece = delta.get("content", "") if isinstance(delta, dict) else ""
                    if isinstance(piece, list):
                        piece = "".join(part.get("text", "") for part in piece if isinstance(part, dict))
                    if isinstance(piece, str) and piece:
                        content_parts.append(piece)
                        char_count = sum(len(part) for part in content_parts)
                        percent = min(88, 22 + char_count // 600)
                        if percent >= last_reported + 2:
                            last_reported = percent
                            await report(percent, "OYUN TASARIMI GERÇEK ZAMANLI ÜRETİLİYOR")

                candidate = "".join(content_parts).strip()
                if not candidate:
                    raise ValueError("AI boş yanıt döndürdü.")
                fence = chr(96) * 3
                if candidate.startswith(fence):
                    candidate = re.sub(r"^" + re.escape(fence) + r"(?:json)?\s*|\s*" + re.escape(fence) + r"$", "", candidate, flags=re.IGNORECASE)
                parsed = json.loads(candidate)
                if not isinstance(parsed, dict):
                    raise ValueError("AI yanıt biçimi geçersiz.")
                await report(92, "OYUN KODU VE GÜVENLİK KONTROLÜ YAPILIYOR")
                normalized = _normalize_spec(parsed, prompt)
                if normalized.get("runtime") != "generated" or not normalized.get("html"):
                    raise ValueError("AI oynanabilir HTML oyun kodu üretmedi.")
                return normalized
    except GameAICreditsRequired:
        raise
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

    async def event_stream():
        queue: asyncio.Queue = asyncio.Queue()

        async def report(percent: int, stage: str) -> None:
            await queue.put({
                "type": "progress",
                "progress": max(1, min(99, int(percent))),
                "stage": stage,
            })

        async def build() -> None:
            try:
                await report(4, "İSTEK ANALİZ EDİLİYOR")
                await asyncio.sleep(0.12)
                await report(10, "OYUN TÜRÜ VE MEKANİKLER BELİRLENİYOR")
                await asyncio.sleep(0.12)
                credits_required = False
                ai_error = ""
                try:
                    spec = await _generate_with_ai(prompt, report)
                except GameAICreditsRequired:
                    spec = None
                    credits_required = True
                except HTTPException as exc:
                    if exc.status_code in {502, 503}:
                        spec = None
                        ai_error = _clean_text(exc.detail, "AI servisi yanıt vermiyor.", 180)
                    else:
                        raise

                if spec is not None:
                    ai_status = "connected"
                    message = "Yapay zekâ bu isteğe özel, çalıştırılabilir oyun kodu üretti."
                else:
                    await report(24, "YEREL PROMPT MOTORU ÇALIŞTIRILIYOR")
                    await asyncio.sleep(0.18)
                    spec = _local_spec(prompt)
                    await report(72, "OYUN SAHNESİ VE KONTROLLER HAZIRLANIYOR")
                    await asyncio.sleep(0.16)
                    await report(91, "OYUN ÖNİZLEME İÇİN DOĞRULANIYOR")
                    if credits_required:
                        ai_status = "credits_required"
                        if spec.get("runtime") == "generated":
                            message = (
                                "Neon AI Gateway kredisi bulunmadığından ejderha uçuşu yerleşik 3D "
                                "oyun motoruyla açıldı. Serbest promptlardan özel oyun kodu üretmek "
                                "için Neon Console > Billing bölümünde AI Gateway kredisi gerekir."
                            )
                        else:
                            message = (
                                "Neon AI Gateway kredisi bulunmadığından yerel oyun motoru kullanıldı. "
                                "Serbest promptlardan özel oyun kodu üretmek için Neon AI Gateway kredisi gerekir."
                            )
                    elif ai_error:
                        ai_status = "ai_error_fallback"
                        message = "AI üretimi tamamlanamadı: " + ai_error + " Yerel oyun motoru açıldı."
                    else:
                        ai_status = "not_configured"
                        message = (
                            "Yerel oyun motoru kullanıldı. Özel oyun kodu üretimi için sunucu tarafı "
                            "GAME_AI_API_KEY yapılandırılmalı."
                        )

                await report(98, "OYUN MOTORUNA YÜKLENİYOR")
                await asyncio.sleep(0.08)
                await queue.put({
                    "type": "result",
                    "spec": spec,
                    "ai_status": ai_status,
                    "message": message,
                })
            except HTTPException as exc:
                await queue.put({"type": "error", "message": str(exc.detail), "status": exc.status_code})
            except Exception:
                await queue.put({"type": "error", "message": "Oyun oluşturulurken beklenmeyen bir hata oluştu.", "status": 500})
            finally:
                await queue.put(None)

        task = asyncio.create_task(build())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                yield "data: " + json.dumps(item, ensure_ascii=False, separators=(",", ":")) + "\n\n"
        finally:
            if not task.done():
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-store",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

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
