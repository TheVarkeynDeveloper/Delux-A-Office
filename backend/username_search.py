"""Public username profile URL checks.

This module only makes bounded, unauthenticated GET requests to a curated
allowlist of public profile URLs. It does not log in, submit forms, crawl,
collect contact details, or bypass platform controls.
"""
from __future__ import annotations

import asyncio
import json
import re
from datetime import datetime, timezone
from urllib.parse import quote

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from backend.auth import current_user

router = APIRouter()
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{2,30}$")
TIMEOUT = aiohttp.ClientTimeout(total=8, connect=4, sock_read=5)
MAX_BODY = 24 * 1024
CONCURRENCY = 5

# The first release deliberately includes only known public profile URL patterns.
# A platform is counted as "possible" only when its profile URL returns a page
# that does not look like a generic missing-profile or anti-bot page.
PLATFORMS = [
    ("Instagram", "https://www.instagram.com/{u}/"),
    ("TikTok", "https://www.tiktok.com/@{u}"),
    ("X", "https://x.com/{u}"),
    ("YouTube", "https://www.youtube.com/@{u}"),
    ("Reddit", "https://www.reddit.com/user/{u}/"),
    ("Twitch", "https://www.twitch.tv/{u}"),
    ("GitHub", "https://github.com/{u}"),
    ("GitLab", "https://gitlab.com/{u}"),
    ("Pinterest", "https://www.pinterest.com/{u}/"),
    ("Facebook", "https://www.facebook.com/{u}"),
    ("Threads", "https://www.threads.net/@{u}"),
    ("Bluesky", "https://bsky.app/profile/{u}.bsky.social"),
    ("Medium", "https://medium.com/@{u}"),
    ("DEV Community", "https://dev.to/{u}"),
    ("CodePen", "https://codepen.io/{u}"),
    ("Replit", "https://replit.com/@{u}"),
    ("SoundCloud", "https://soundcloud.com/{u}"),
    ("Vimeo", "https://vimeo.com/{u}"),
    ("Behance", "https://www.behance.net/{u}"),
    ("Dribbble", "https://dribbble.com/{u}"),
    ("Flickr", "https://www.flickr.com/people/{u}/"),
    ("Tumblr", "https://{u}.tumblr.com/"),
    ("WordPress", "https://{u}.wordpress.com/"),
    ("Blogger", "https://www.blogger.com/profile/{u}"),
    ("Patreon", "https://www.patreon.com/{u}"),
    ("Ko-fi", "https://ko-fi.com/{u}"),
    ("Buy Me a Coffee", "https://buymeacoffee.com/{u}"),
    ("Chess.com", "https://www.chess.com/member/{u}"),
    ("Lichess", "https://lichess.org/@/{u}"),
    ("Letterboxd", "https://letterboxd.com/{u}/"),
    ("Goodreads", "https://www.goodreads.com/{u}"),
    ("Last.fm", "https://www.last.fm/user/{u}"),
    ("Mixcloud", "https://www.mixcloud.com/{u}/"),
    ("Bandcamp", "https://bandcamp.com/{u}"),
    ("Product Hunt", "https://www.producthunt.com/@{u}"),
    ("Hacker News", "https://news.ycombinator.com/user?id={u}"),
    ("Stack Overflow", "https://stackoverflow.com/users/"),
    ("Bitbucket", "https://bitbucket.org/{u}/"),
    ("Codeberg", "https://codeberg.org/{u}"),
    ("Keybase", "https://keybase.io/{u}"),
    ("Linktree", "https://linktr.ee/{u}"),
    ("About.me", "https://about.me/{u}"),
    ("Gravatar", "https://gravatar.com/{u}"),
    ("Giphy", "https://giphy.com/{u}"),
    ("MyAnimeList", "https://myanimelist.net/profile/{u}"),
    ("AniList", "https://anilist.co/user/{u}/"),
    ("Kaggle", "https://www.kaggle.com/{u}"),
    ("Hugging Face", "https://huggingface.co/{u}"),
    ("npm", "https://www.npmjs.com/~{u}"),
    ("PyPI", "https://pypi.org/user/{u}/"),
]

NOT_FOUND_MARKERS = (
    "user not found", "profile not found", "page not found", "doesn't exist",
    "does not exist", "couldn't find this account", "could not find this user",
    "this account doesn't exist", "sorry, this page isn't available",
    "the page you were looking for doesn't exist",
)
CHALLENGE_MARKERS = (
    "verify you are human", "unusual traffic", "captcha", "checking your browser",
    "automated requests", "access denied",
)


class UsernameSearchRequest(BaseModel):
    username: str = Field(min_length=2, max_length=30)


def _event(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n"


async def _check_one(session: aiohttp.ClientSession, name: str, template: str, username: str) -> dict:
    encoded = quote(username, safe="._-")
    url = template.format(u=encoded)
    try:
        async with session.get(url, allow_redirects=False) as response:
            status = response.status
            if status in {404, 410}:
                return {"platform": name, "url": url, "state": "not_found", "status": status,
                        "detail": "Profil yolu bulunamadı (HTTP yanıtı)."}
            if status in {401, 403, 429, 451}:
                return {"platform": name, "url": url, "state": "blocked", "status": status,
                        "detail": "Platform erişimi sınırladı; sonuç doğrulanamadı."}
            if 300 <= status < 400:
                return {"platform": name, "url": url, "state": "unknown", "status": status,
                        "detail": "Yönlendirme/login duvarı görüldü; profil doğrulanamadı."}
            if status >= 500:
                return {"platform": name, "url": url, "state": "error", "status": status,
                        "detail": "Platform geçici sunucu hatası döndürdü."}

            body = (await response.content.read(MAX_BODY)).decode(
                response.charset or "utf-8", errors="replace"
            ).lower()
            if any(marker in body for marker in CHALLENGE_MARKERS):
                state, detail = "blocked", "Bot koruması veya doğrulama ekranı görüldü."
            elif any(marker in body for marker in NOT_FOUND_MARKERS):
                state, detail = "not_found", "Sayfa içeriği profilin bulunamadığını belirtiyor."
            elif status == 200:
                state, detail = "possible", "Profil URL'si yanıt verdi; platform bunu kesin hesap doğrulaması olarak garanti etmiyor."
            else:
                state, detail = "unknown", "Beklenmeyen yanıt; profil doğrulanamadı."
            return {"platform": name, "url": url, "state": state, "status": status, "detail": detail}
    except asyncio.TimeoutError:
        return {"platform": name, "url": url, "state": "error", "status": None,
                "detail": "Zaman aşımı; sonuç alınamadı."}
    except (aiohttp.ClientError, UnicodeError, ValueError):
        return {"platform": name, "url": url, "state": "error", "status": None,
                "detail": "Bağlantı kurulamadı; sonuç alınamadı."}


async def _scan(username: str):
    total = len(PLATFORMS)
    yield _event({"type": "progress", "percent": 1, "completed": 0, "total": total,
                  "stage": "Kullanıcı adı biçimi doğrulandı; herkese açık profil URL'leri kontrol ediliyor."})
    connector = aiohttp.TCPConnector(limit=CONCURRENCY, ttl_dns_cache=120)
    headers = {"User-Agent": "DeluxPublicUsernameChecker/1.0 (+https://deluxhacktools.onrender.com)",
               "Accept": "text/html,application/xhtml+xml"}
    results = []
    semaphore = asyncio.Semaphore(CONCURRENCY)

    async with aiohttp.ClientSession(connector=connector, timeout=TIMEOUT,
                                     trust_env=False, headers=headers) as session:
        async def bounded(item):
            async with semaphore:
                return await _check_one(session, item[0], item[1], username)

        tasks = [asyncio.create_task(bounded(item)) for item in PLATFORMS]
        completed = 0
        for task in asyncio.as_completed(tasks):
            result = await task
            results.append(result)
            completed += 1
            percent = min(99, 1 + int(completed / total * 98))
            yield _event({"type": "progress", "percent": percent, "completed": completed,
                          "total": total, "stage": f"{result['platform']} kontrol edildi."})
            yield _event({"type": "item", "data": result})

    possible = sum(item["state"] == "possible" for item in results)
    not_found = sum(item["state"] == "not_found" for item in results)
    blocked = sum(item["state"] == "blocked" for item in results)
    unknown = sum(item["state"] in {"unknown", "error"} for item in results)
    yield _event({"type": "progress", "percent": 100, "completed": total, "total": total,
                  "stage": "Gerçek HTTP kontrolleri tamamlandı."})
    yield _event({"type": "result", "data": {
        "username": username, "total": total, "possible": possible, "not_found": not_found,
        "blocked": blocked, "unknown": unknown, "results": results,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "note": "Bu sonuçlar herkese açık profil URL'lerine yapılan GET kontrolleridir. HTTP 200 kesin hesap sahipliği kanıtı değildir; bazı platformlar bot kontrolleri, giriş duvarları veya özel sayfa yanıtları nedeniyle doğrulanamayabilir. Özel bilgi toplanmaz."
    }})


@router.post("/api/v1/username-search")
async def username_search(request: Request, payload: UsernameSearchRequest,
                          user=Depends(current_user)):
    username = payload.username.strip()
    if not USERNAME_RE.fullmatch(username):
        raise HTTPException(status_code=400,
                            detail="Kullanıcı adı 2-30 karakter olmalı; harf, rakam, nokta, alt çizgi ve tire kullan.")
    # Small per-user rate limit; scans are network-intensive.
    now = asyncio.get_running_loop().time()
    bucket = getattr(request.app.state, "username_scan_buckets", None)
    if bucket is None:
        bucket = {}
        request.app.state.username_scan_buckets = bucket
    key = str(user.get("id") or user.get("username") or "authenticated")
    previous = bucket.get(key, 0.0)
    if now - previous < 30:
        raise HTTPException(status_code=429, detail="Yeni tarama için 30 saniye bekle.")
    bucket[key] = now
    return StreamingResponse(_scan(username), media_type="application/x-ndjson",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
