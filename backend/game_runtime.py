"""Strict validation for isolated browser-based 2D games."""
from __future__ import annotations
import re
from urllib.parse import urlsplit

MAX_GAME_HTML_BYTES = 600_000
_ALLOWED_PHASER_PATH = "/npm/phaser@3.90.0/dist/phaser.min.js"
_FORBIDDEN_TAGS = re.compile(r"<\s*(?:iframe|object|embed|form|base|portal)\b", re.I)
_FORBIDDEN_URLS = re.compile(r"(?:javascript\s*:|<\s*meta\b[^>]*http-equiv\s*=\s*['\"]?refresh)", re.I)
_SCRIPT_TAG = re.compile(r"<\s*script\b([^>]*)>([\s\S]*?)</\s*script\s*>", re.I)
_SCRIPT_SRC = re.compile(r"\bsrc\s*=\s*['\"]([^'\"]+)['\"]", re.I)
_THREE_D_MARKERS = re.compile(
    r"(?:BABYLON|THREE\s*\.|three\.js|babylon(?:js)?|WebGLRenderingContext|WebGL2RenderingContext|getContext\s*\(\s*['\"]webgl2?['\"]|WebGPU)",
    re.I,
)
_NETWORK_MARKERS = re.compile(
    r"(?:\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|\bsendBeacon\s*\(|\bimportScripts\s*\(|\bnavigator\s*\.\s*serviceWorker\b|\bimport\s*\(|\beval\s*\(|\bnew\s+Function\s*\()",
    re.I,
)
_EXTERNAL_RESOURCE = re.compile(r"<\s*(?:img|audio|video|source|link)\b[^>]*\b(?:src|href)\s*=\s*['\"]https?://", re.I)


_PHASER_REFERENCE = re.compile(r"\bPhaser\s*(?:\.|\[)|\bnew\s+Phaser\b", re.I)
_PHASER_SCRIPT = '<script src="https://cdn.jsdelivr.net/npm/phaser@3.90.0/dist/phaser.min.js"></script>'


def ensure_phaser_runtime(value: object) -> str:
    """Repair a common model omission by adding the one approved Phaser runtime."""
    if not isinstance(value, str):
        raise ValueError("AI oyun HTML kaynak kodu üretmedi.")
    html = value.strip()
    if not _PHASER_REFERENCE.search(html):
        return html

    script_tags = list(_SCRIPT_TAG.finditer(html))
    approved = []
    for match in script_tags:
        src_match = _SCRIPT_SRC.search(match.group(1))
        if not src_match:
            continue
        parsed = urlsplit(src_match.group(1))
        if (
            parsed.scheme == "https"
            and parsed.netloc.lower() == "cdn.jsdelivr.net"
            and parsed.path == _ALLOWED_PHASER_PATH
            and not parsed.query
            and not parsed.fragment
        ):
            approved.append(match)

    first_inline = next((match for match in script_tags if not _SCRIPT_SRC.search(match.group(1))), None)
    if approved and (first_inline is None or approved[0].start() < first_inline.start()):
        return html

    # If the model placed the approved tag after game code, move it before inline scripts.
    if approved:
        match = approved[0]
        html = html[:match.start()] + html[match.end():]
        script_tags = list(_SCRIPT_TAG.finditer(html))
        first_inline = next((item for item in script_tags if not _SCRIPT_SRC.search(item.group(1))), None)

    if first_inline:
        insert_at = first_inline.start()
    else:
        body_end = re.search(r"</body\s*>", html, re.I)
        insert_at = body_end.start() if body_end else len(html)
    return html[:insert_at] + _PHASER_SCRIPT + html[insert_at:]


def normalize_generated_html(value: object) -> str:
    """Accept a complete, playable 2D HTML game and reject 3D/network-capable output."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError("AI gerçek oyun HTML kaynak kodu üretmedi.")
    html = value.strip()
    if len(html.encode("utf-8")) > MAX_GAME_HTML_BYTES:
        raise ValueError("Üretilen oyun kodu 600 KB güvenli boyut sınırını aşıyor.")
    lowered = html.casefold()
    if "<!doctype html" not in lowered or "<html" not in lowered:
        raise ValueError("AI tam HTML5 oyun belgesi üretmedi.")
    if "<body" not in lowered or "</body>" not in lowered or "</html>" not in lowered:
        raise ValueError("Oyun HTML belgesi eksik veya üretim sırasında kesilmiş.")
    if "<canvas" not in lowered:
        raise ValueError("Oyun sahnesinde 2D canvas bulunamadı.")
    if _FORBIDDEN_TAGS.search(html) or _FORBIDDEN_URLS.search(html):
        raise ValueError("Üretilen HTML güvenlik politikasını karşılamıyor.")
    script_tags = list(_SCRIPT_TAG.finditer(html))
    if not script_tags or len(script_tags) != len(re.findall(r"<\s*script\b", html, re.I)):
        raise ValueError("Oyun JavaScript kodu eksik veya script etiketi kapanmamış.")

    approved_phaser_scripts = []
    phaser_reference = re.compile(r"\bPhaser\s*(?:\.|\[)|\bnew\s+Phaser\b", re.I)
    for match in script_tags:
        attributes, script_body = match.groups()
        src_match = _SCRIPT_SRC.search(attributes)
        if src_match:
            parsed = urlsplit(src_match.group(1))
            if (
                parsed.scheme != "https"
                or parsed.netloc.lower() != "cdn.jsdelivr.net"
                or parsed.path != _ALLOWED_PHASER_PATH
                or parsed.query
                or parsed.fragment
            ):
                raise ValueError("Harici betik yalnızca doğrulanmış Phaser 3.90 CDN dosyası olabilir.")
            approved_phaser_scripts.append(match)
        elif phaser_reference.search(script_body):
            # Phaser must be loaded before the first inline script that uses it.
            continue

    if phaser_reference.search(html):
        if len(approved_phaser_scripts) != 1:
            raise ValueError("Phaser oyunu için doğrulanmış Phaser 3.90 CDN betiği tam bir kez yüklenmeli.")
        phaser_script = approved_phaser_scripts[0]
        phaser_attributes = phaser_script.group(1)
        if re.search(r"\b(?:async|defer)\b", phaser_attributes, re.I):
            raise ValueError("Phaser betiği oyun kodundan önce senkron yüklenmeli.")
        first_inline_use = next(
            (
                match.start()
                for match in script_tags
                if not _SCRIPT_SRC.search(match.group(1)) and phaser_reference.search(match.group(2))
            ),
            None,
        )
        if first_inline_use is not None and phaser_script.start() > first_inline_use:
            raise ValueError("Phaser kütüphanesi onu kullanan oyun kodundan önce yüklenmeli.")
    if _THREE_D_MARKERS.search(html):
        raise ValueError("DELUX GAME ARENA yalnızca 2D oyunları destekler.")
    if _NETWORK_MARKERS.search(html):
        raise ValueError("Oyun kaynak kodunda ağ erişimi veya dinamik kod çalıştırma bulundu.")
    if _EXTERNAL_RESOURCE.search(html):
        raise ValueError("Oyun dış kaynak görseli, ses dosyası veya stil dosyası yükleyemez.")
    has_canvas_2d = re.search(r"getContext\s*\(\s*['\"]2d['\"]", html, re.I)
    has_phaser_canvas = re.search(r"Phaser\s*\.\s*CANVAS", html, re.I)
    if not (has_canvas_2d or has_phaser_canvas):
        raise ValueError("Oyun Canvas 2D veya Phaser CANVAS motorunu açıkça başlatmıyor.")
    if not re.search(r"window\s*\.\s*DELUX_GAME_CONTROL\s*=", html):
        raise ValueError("Oyun duraklatma, devam ve yeniden başlatma kontrolünü tanımlamadı.")
    return html
