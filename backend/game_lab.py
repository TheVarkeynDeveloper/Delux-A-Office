"""Delux Game Lab: real AI-generated 2D games, streaming source code and project exports."""
from __future__ import annotations

import asyncio
import io
import json
import logging
import os
import re
import time
import zipfile
from collections import defaultdict, deque
from uuid import UUID, uuid4

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _db, _check_origin, SESSION_COOKIE
from backend.game_runtime import ensure_phaser_runtime, normalize_generated_html

router = APIRouter(prefix="/api/v1/game-lab", tags=["game-lab"])
logger = logging.getLogger("delux.game_lab")
RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
RATE_LOCK = asyncio.Lock()
STREAM_PROGRESS_START = 18
STREAM_PROGRESS_MAX = 86
STREAM_PROGRESS_CHARS_PER_POINT = 300


def _stream_progress(char_count: int) -> int:
    """Report source-stream progress from bytes actually received, never elapsed time."""
    chars = max(0, int(char_count))
    return min(STREAM_PROGRESS_MAX, STREAM_PROGRESS_START + chars // STREAM_PROGRESS_CHARS_PER_POINT)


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


def _normalize_spec(raw: object, prompt: str) -> dict:
    if not isinstance(raw, dict):
        raise ValueError("AI oyun verisi geçersiz.")
    html = normalize_generated_html(raw.get("html"))
    if not html:
        raise ValueError("Gerçek oyun kaynak kodu üretilmedi.")
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    title = re.sub(r"<[^>]+>", "", title_match.group(1)).strip() if title_match else ""
    engine = "phaser" if re.search(r"\bPhaser\s*(?:\.|\[)|\bnew\s+Phaser\b", html, re.I) else "canvas"
    return {
        "kind": "custom",
        "title": _clean_text(raw.get("title") or title, "Yeni 2D Oyun", 48),
        "subtitle": "AI tarafından bu isteğe özel oluşturulmuş 2D oyun",
        "world": _clean_text(raw.get("world"), "2D OYUN DÜNYASI", 40),
        "mission": _clean_text(raw.get("mission") or prompt, prompt, 180),
        "difficulty": raw.get("difficulty") if raw.get("difficulty") in {"easy", "normal", "hard"} else "normal",
        "player_color": raw.get("player_color") if isinstance(raw.get("player_color"), str) else "#00e5f5",
        "accent_color": raw.get("accent_color") if isinstance(raw.get("accent_color"), str) else "#5ce1ff",
        "background_color": raw.get("background_color") if isinstance(raw.get("background_color"), str) else "#080d18",
        "target_score": 0,
        "speed": 5,
        "schema_version": 3,
        "engine": engine,
        "runtime": "generated",
        "html": html,
    }


async def _limit_generation(user_id: str) -> None:
    now = time.monotonic()
    async with RATE_LOCK:
        bucket = RATE_BUCKETS[user_id]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= 5:
            raise HTTPException(status_code=429, detail="Oyun üretim sınırına ulaşıldı. Bir dakika sonra tekrar dene.")
        bucket.append(now)


def _provider_headers(session_cookie: str | None = None) -> dict[str, str]:
    """Send the server key and only the Delux session cookie to the first-party game Worker."""
    api_key = os.getenv("GAME_AI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="Gerçek oyun üretimi için sunucuda GAME_AI_API_KEY yapılandırılmalı.",
        )
    if not session_cookie or len(session_cookie) > 4096:
        raise HTTPException(
            status_code=401,
            detail="Oyun üretimi için geçerli Delux oturumu gerekiyor.",
        )
    return {
        "Authorization": "Bearer " + api_key,
        "Cookie": f"{SESSION_COOKIE}={session_cookie}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


async def _generate_with_ai(prompt: str, progress_callback=None, session_cookie: str | None = None) -> dict:
    base_url = os.getenv("GAME_AI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/")
    model = os.getenv("GAME_AI_MODEL", "gpt-4o-mini").strip()
    if not base_url.startswith("https://") or not model:
        raise HTTPException(status_code=503, detail="Game Lab AI servis yapılandırması geçersiz.")
    headers = _provider_headers(session_cookie)

    async def report(percent: int, stage: str, code_chunk: str | None = None) -> None:
        if progress_callback:
            await progress_callback(percent, stage, code_chunk)

    system_prompt = (
        "You are DELUX GAME ARENA, a senior 2D browser-game engineering agent. "
        "Implement the user's actual game request as a complete, playable 2D game. "
        "Output ONLY one complete standalone HTML document, with no markdown fences, "
        "no explanations, and no JSON wrapper. The HTML must include a canvas, all required "
        "CSS, and the actual JavaScript game source. Use the output budget for real gameplay systems: target about 8,000-13,000 output tokens for a substantial game, but do not pad with unused features or comments. Prioritize reliable mechanics over decoration. Prefer the native HTML5 2D Canvas API and implement "
        "the complete game loop yourself. You MAY use Phaser 3.90 for a richer 2D game, but ONLY by "
        "including exactly this synchronous script before every inline game script: "
        "<script src='https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js'></script>. "
        "Never use any other framework, script host, CDN, or third-party library. "
        "If you do not use Phaser, initialize the scene with canvas.getContext('2d'). "
        "STRICTLY 2D ONLY: no 3D, no Babylon.js, no Three.js, no WebGL, no WebGPU, "
        "no 3D camera, no 3D models. If the user describes a 3D game, adapt its idea "
        "to a proper side-view or top-down 2D version instead of generating 3D. "
        "Do not choose or reskin a generic template. Implement the specific world, "
        "player, enemies, objects, UI, rules, objectives, progression and mechanics "
        "the user described. Use procedural 2D art (Canvas shapes, gradients, particles, "
        "sprite-like drawings) rather than placeholder rectangles when possible. "
        "GAMEPLAY CONTRACT: the game starts in a non-playing menu state and has a visible semantic HTML start button with a genuine click, pointer, and touch handler. Define window.DELUX_GAME_CONTROL(action) and explicitly handle 'start', 'pause', 'resume', and 'restart'. Return true after a recognized action and false for an unknown action. 'start' hides the menu and begins exactly one animation loop. 'pause' stops updates without losing state. 'resume' continues the existing loop without creating another loop. 'restart' cancels any pending animation frame, resets the player, score, enemies, objects and timers, hides overlays, and starts exactly one new loop. Keyboard controls must work without requiring the user to click the canvas first. "
        "The game must have correct collisions, responsive scaling, keyboard and touch controls, visible instructions, score/objective feedback, and a meaningful win or game-over condition. "
        
        "Send score updates using parent.postMessage({channel:'delux-game-lab',type:'score',score:n},'*') "
        "and game completion using type:'gameover' and a short Turkish message. "
        "All game UI text must be Turkish. The page must work in an isolated iframe. "
        "SECURITY: do not create forms, iframe/object/embed elements, cookies, localStorage, "
        "service workers, fetch/XHR, WebSocket, EventSource, dynamic script loading, eval, "
        "Function constructor, external navigation, analytics, or any network calls. "
        "No external script or library is allowed except the single exact Phaser 3.90 script URL above when Phaser is used. "
        "Do not load external images, fonts, audio, models or other assets. Keep all assets "
        "procedural or embedded as data. Include a title, a visible canvas, and a working "
        "script. Before returning, inspect syntax and controls. Do not claim unimplemented features."
    )
    timeout = aiohttp.ClientTimeout(total=300, connect=12, sock_read=270)
    payload = {
        "model": model,
        "temperature": 0.4,
        "max_completion_tokens": 16000,
        "stream": True,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": prompt},
        ],
    }

    try:
        await report(12, "AI OYUN MİMARİSİ HAZIRLANIYOR")
        async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as session:
            async with session.post(base_url + "/chat/completions", json=payload, headers=headers) as response:
                if response.status >= 400:
                    data = await response.json(content_type=None)
                    error_data = data.get("error", {}) if isinstance(data, dict) else {}
                    detail = error_data.get("message", "AI sağlayıcısı isteği reddetti.") if isinstance(error_data, dict) else "AI sağlayıcısı isteği reddetti."
                    raise HTTPException(status_code=502, detail=_clean_text(detail, "AI üretimi başarısız.", 180))

                content_parts: list[str] = []
                last_reported = 12
                char_count = 0
                finish_reason = None
                if "text/event-stream" not in response.headers.get("Content-Type", "").lower():
                    packet = await response.json(content_type=None)
                    if isinstance(packet, dict) and packet.get("error"):
                        provider_error = packet["error"]
                        detail = provider_error.get("message") if isinstance(provider_error, dict) else str(provider_error)
                        raise HTTPException(status_code=502, detail=_clean_text(detail, "AI sağlayıcı hatası.", 180))
                    choices = packet.get("choices", []) if isinstance(packet, dict) else []
                    if not choices or not isinstance(choices[0], dict):
                        raise ValueError("AI sağlayıcısı geçerli chat completion yanıtı döndürmedi.")
                    message = choices[0].get("message", {})
                    piece = message.get("content", "") if isinstance(message, dict) else ""
                    if isinstance(piece, list):
                        piece = "".join(part.get("text", "") for part in piece if isinstance(part, dict))
                    if not isinstance(piece, str) or not piece:
                        raise ValueError("AI sağlayıcısı oyun kaynak kodu içermeyen yanıt döndürdü.")
                    content_parts.append(piece)
                    char_count += len(piece)
                    finish_reason = choices[0].get("finish_reason")
                    await report(_stream_progress(char_count), "AI KAYNAK KODU ALINDI", piece)
                else:
                    await report(18, "GERÇEK OYUN KAYNAK KODU ÜRETİLİYOR")
                    while True:
                        raw_line = await response.content.readline()
                        if not raw_line:
                            break
                        line = raw_line.decode("utf-8", errors="ignore").strip()
                        if not line.startswith("data:"):
                            continue
                        data_line = line[5:].strip()
                        if not data_line:
                            continue
                        if data_line == "[DONE]":
                            break
                        try:
                            packet = json.loads(data_line)
                        except json.JSONDecodeError:
                            continue
                        if isinstance(packet, dict) and packet.get("error"):
                            provider_error = packet["error"]
                            detail = provider_error.get("message") if isinstance(provider_error, dict) else str(provider_error)
                            raise HTTPException(status_code=502, detail=_clean_text(detail, "AI akış hatası.", 180))
                        choices = packet.get("choices", []) if isinstance(packet, dict) else []
                        if not choices or not isinstance(choices[0], dict):
                            continue
                        finish_reason = choices[0].get("finish_reason") or finish_reason
                        delta = choices[0].get("delta", {})
                        piece = delta.get("content", "") if isinstance(delta, dict) else ""
                        if isinstance(piece, list):
                            piece = "".join(part.get("text", "") for part in piece if isinstance(part, dict))
                        if isinstance(piece, str) and piece:
                            content_parts.append(piece)
                            char_count += len(piece)
                            percent = _stream_progress(char_count)
                            last_reported = max(last_reported, percent)
                            await report(last_reported, "GERÇEK 2D OYUN KODU AKTARILIYOR", piece)
    
                if finish_reason == "length":
                    raise ValueError("AI yanıtı modelin çıktı sınırında kesildi. Daha küçük kapsamlı bir oyun iste.")
                candidate = "".join(content_parts).strip()
                if candidate.startswith(chr(96) * 3):
                    candidate = re.sub(r"^" + chr(96) * 3 + r"(?:html)?\s*|\s*" + chr(96) * 3 + r"$", "", candidate, flags=re.I)
                document_start = re.search(r"<!doctype\s+html|<html\b", candidate, re.I)
                if document_start:
                    candidate = candidate[document_start.start():]
                html_end = candidate.lower().rfind("</html>")
                if html_end >= 0:
                    candidate = candidate[:html_end + len("</html>")]
                if not candidate:
                    raise ValueError("AI boş oyun kodu döndürdü.")
                await report(92, "2D OYUN KODU DOĞRULANIYOR")
                candidate = ensure_phaser_runtime(candidate)
                spec = _normalize_spec({"html": candidate}, prompt)
                logger.info("Game Arena generated valid project: model=%s chars=%s engine=%s", model, len(candidate), spec["engine"])
                return spec
    except HTTPException as exc:
        logger.warning("Game Arena provider error: status=%s detail=%s", exc.status_code, str(exc.detail)[:220])
        raise
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, KeyError, IndexError, TypeError) as exc:
        logger.exception("Game Arena generation failed: model=%s", model)
        if isinstance(exc, ValueError):
            raise HTTPException(status_code=502, detail=str(exc)[:220]) from exc
        raise HTTPException(status_code=502, detail="AI oyun üretimi bağlantı veya yanıt hatası verdi. Ayrıntı sunucu kayıtlarına yazıldı.") from exc
    except Exception as exc:
        logger.exception("Unexpected Game Arena generation error.")
        raise HTTPException(status_code=500, detail="Oyun motorunda beklenmeyen hata oluştu.") from exc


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
async def generate_game(body: GenerateBody, request: Request, user=Depends(current_user)):
    prompt = " ".join(body.prompt.split()).strip()
    if len(prompt) < 12:
        raise HTTPException(status_code=422, detail="Oyun fikrini biraz daha ayrıntılı yaz.")
    await _limit_generation(str(user["id"]))

    async def event_stream():
        queue: asyncio.Queue = asyncio.Queue()

        async def report(percent: int, stage: str, code_chunk: str | None = None) -> None:
            if code_chunk:
                await queue.put({"type": "code", "chunk": code_chunk})
            await queue.put({
                "type": "progress",
                "progress": max(1, min(99, int(percent))),
                "stage": stage,
            })

        async def build() -> None:
            try:
                await report(4, "PROMPT ANALİZ EDİLİYOR")
                spec = await _generate_with_ai(prompt, report, request.cookies.get(SESSION_COOKIE))
                await report(96, "2D OYUN ÖNİZLEME İÇİN HAZIRLANIYOR")
                await queue.put({
                    "type": "result",
                    "spec": spec,
                    "ai_status": "connected",
                    "message": "Gerçek 2D oyun kaynak kodu AI tarafından üretildi ve doğrulandı.",
                })
            except HTTPException as exc:
                logger.warning("Game Arena stream failed: status=%s detail=%s", exc.status_code, str(exc.detail)[:220])
                await queue.put({"type": "error", "message": str(exc.detail), "status": exc.status_code})
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Unhandled Game Arena stream failure.")
                await queue.put({"type": "error", "message": "Oyun motorunda beklenmeyen hata oluştu. Sunucu hata kaydını kontrol et.", "status": 500})
            finally:
                await queue.put(None)

        task = asyncio.create_task(build())
        try:
            while True:
                try:
                    item = await asyncio.wait_for(queue.get(), timeout=12)
                except asyncio.TimeoutError:
                    yield ": delux-game-arena-keepalive\n\n"
                    continue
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
    try:
        spec = _normalize_spec(body.spec, prompt)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if not title:
        title = spec["title"]
    db = _db()
    if body.id:
        row = await db.fetchrow("""
            UPDATE public.dht_game_projects
            SET title=$3, prompt=$4, game_type='2d', spec=$5::jsonb, updated_at=now()
            WHERE id=$1 AND user_id=$2
            RETURNING id, title, prompt, game_type, spec, created_at, updated_at
        """, body.id, user["id"], title, prompt, json.dumps(spec))
        if not row:
            raise HTTPException(status_code=404, detail="Bu oyun projesi bulunamadı.")
    else:
        row = await db.fetchrow("""
            INSERT INTO public.dht_game_projects(id,user_id,title,prompt,game_type,spec)
            VALUES($1,$2,$3,$4,'2d',$5::jsonb)
            RETURNING id,title,prompt,game_type,spec,created_at,updated_at
        """, uuid4(), user["id"], title, prompt, json.dumps(spec))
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


def _safe_project_filename(title: str) -> str:
    name = re.sub(r"[^a-zA-Z0-9_-]+", "-", title.strip()).strip("-_").lower()
    return (name or "delux-2d-game")[:64]


@router.get("/projects/{project_id}/export")
async def export_project(project_id: UUID, user=Depends(current_user)):
    row = await _db().fetchrow("""
        SELECT id,title,prompt,spec
        FROM public.dht_game_projects
        WHERE id=$1 AND user_id=$2
    """, project_id, user["id"])
    if not row:
        raise HTTPException(status_code=404, detail="Bu oyun projesi bulunamadı.")
    spec = row["spec"]
    if isinstance(spec, str):
        spec = json.loads(spec)
    html = normalize_generated_html(spec.get("html"))
    if not html:
        raise HTTPException(status_code=422, detail="Projede indirilebilir gerçek 2D kaynak kodu bulunamadı.")

    inline_scripts = re.findall(
        r"<script\b(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)</script>",
        html,
        re.I,
    )
    styles = re.findall(r"<style\b[^>]*>([\s\S]*?)</style>", html, re.I)
    game_js = "\n\n".join(script.strip() for script in inline_scripts if script.strip())
    style_css = "\n\n".join(style.strip() for style in styles if style.strip())
    config = {
        "name": row["title"],
        "engine": spec.get("engine", "canvas"),
        "rendering": "2D Canvas",
        "prompt": row["prompt"],
        "project_id": str(row["id"]),
    }
    readme = (
        "# " + row["title"] + "\n\n"
        "This is a DELUX GAME ARENA 2D game project.\n\n"
        "Open index.html in a modern browser. If Phaser is used, the browser must be able to load the Phaser 3.90 CDN script.\n\n"
        "The complete playable game is in index.html. Editable source mirrors are in src/game.js and src/style.css.\n"
    )
    archive = io.BytesIO()
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        bundle.writestr("index.html", html)
        bundle.writestr("src/game.js", game_js)
        bundle.writestr("src/style.css", style_css)
        bundle.writestr("game-config.json", json.dumps(config, ensure_ascii=False, indent=2))
        bundle.writestr("README.md", readme)
    archive.seek(0)
    filename = _safe_project_filename(row["title"]) + ".zip"
    return StreamingResponse(
        archive,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"', "Cache-Control": "no-store"},
    )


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
