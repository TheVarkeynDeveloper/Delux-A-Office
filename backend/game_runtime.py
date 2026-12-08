"""Validation for isolated, browser-based 2D games only."""
from __future__ import annotations

import re
from urllib.parse import urlsplit

MAX_GAME_HTML_BYTES = 320_000
_ALLOWED_SCRIPT_HOSTS = {"cdn.jsdelivr.net"}
_FORBIDDEN_TAGS = re.compile(r"<\s*(?:iframe|object|embed|form|base|portal)\b", re.I)
_FORBIDDEN_URLS = re.compile(
    r"(?:javascript\s*:|<\s*meta\b[^>]*http-equiv\s*=\s*['\"]?refresh)",
    re.I,
)
_SCRIPT_SRC = re.compile(r"<\s*script\b[^>]*\bsrc\s*=\s*['\"]([^'\"]+)['\"]", re.I)
_THREE_D_MARKERS = re.compile(
    r"(?:BABYLON|THREE\s*\.|three\.js|babylon(?:js)?|"
    r"WebGLRenderingContext|webgl2?|getContext\s*\(\s*['\"]webgl)",
    re.I,
)


def normalize_generated_html(value: object) -> str:
    """Accept a complete 2D HTML game document and reject 3D/network-capable output."""
    if not isinstance(value, str) or not value.strip():
        return ""
    html = value.strip()
    if len(html.encode("utf-8")) > MAX_GAME_HTML_BYTES:
        raise ValueError("Üretilen oyun kodu 320 KB güvenli boyut sınırını aşıyor.")
    lowered = html.casefold()
    if not ("<!doctype html" in lowered or "<html" in lowered):
        raise ValueError("AI tam HTML oyun belgesi üretmedi.")
    if "<script" not in lowered or "<canvas" not in lowered:
        raise ValueError("Oyun belgesi gerçek bir Canvas tabanlı 2D oyun içermiyor.")
    if _FORBIDDEN_TAGS.search(html) or _FORBIDDEN_URLS.search(html):
        raise ValueError("Üretilen HTML güvenlik politikasını karşılamıyor.")
    if _THREE_D_MARKERS.search(html):
        raise ValueError("DELUX GAME ARENA yalnızca 2D oyunları destekler.")
    for source in _SCRIPT_SRC.findall(html):
        parsed = urlsplit(source)
        if parsed.scheme != "https" or parsed.hostname not in _ALLOWED_SCRIPT_HOSTS:
            raise ValueError("Oyun yalnızca izin verilen Phaser CDN adresini kullanabilir.")
        if "phaser" not in parsed.path.casefold():
            raise ValueError("Harici oyun betiği izin listesinde değil.")
    if not re.search(r"window\s*\.\s*DELUX_GAME_CONTROL", html):
        raise ValueError("Oyun duraklatma ve yeniden başlatma denetimini tanımlamadı.")
    return html
