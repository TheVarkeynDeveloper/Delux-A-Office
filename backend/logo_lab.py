"""Authenticated AI vector-logo generation for Delux Logo Lab.

AI output is treated as untrusted input and reduced to a strict SVG element/
attribute allow-list before it is returned to the browser.
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
import uuid
import xml.etree.ElementTree as ET

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import current_user, _check_origin, SESSION_COOKIE
from backend.ai_assistant import _department_ai_complete, _enforce_user_rate_limit

router = APIRouter(prefix="/api/v1/logo-lab", tags=["logo-lab"])
logger = logging.getLogger("delux.logo_lab")

_ALLOWED_TAGS = {
    "svg", "g", "path", "rect", "circle", "ellipse", "line",
    "polyline", "polygon", "text", "tspan", "defs",
    "linearGradient", "radialGradient", "stop",
}
_ALLOWED_ATTRS = {
    "xmlns", "width", "height", "viewBox", "version", "fill", "fill-rule",
    "fill-opacity", "stroke", "stroke-width", "stroke-linecap",
    "stroke-linejoin", "stroke-dasharray", "stroke-dashoffset",
    "stroke-opacity", "opacity", "transform", "d", "x", "y", "x1",
    "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "points",
    "font-family", "font-size", "font-weight", "letter-spacing",
    "text-anchor", "dominant-baseline", "id", "offset", "stop-color",
    "stop-opacity", "gradientUnits", "gradientTransform",
}
_COLOR = re.compile(r"^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{1,24}|url\(#[A-Za-z_][\w.-]{0,63}\))$")
_ID = re.compile(r"^[A-Za-z_][\w.-]{0,63}$")


class LogoGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=8, max_length=1200)
    brand_name: str = Field(default="", max_length=64)
    style: str = Field(default="modern", max_length=32)


def _local_name(value: str) -> str:
    return value.rsplit("}", 1)[-1]


def _extract_svg(answer: str) -> str:
    raw = answer.strip()
    fenced = re.search(r"```(?:svg|xml)?\s*([\s\S]*?)```", raw, re.IGNORECASE)
    if fenced:
        raw = fenced.group(1).strip()
    start = raw.lower().find("<svg")
    end = raw.lower().rfind("</svg>")
    if start < 0 or end < start:
        raise HTTPException(status_code=502, detail="AI geçerli bir SVG logo üretmedi. Tekrar deneyebilirsin.")
    return raw[start:end + 6]


def _sanitize_svg(answer: str) -> str:
    raw = _extract_svg(answer)
    if len(raw.encode("utf-8")) > 180_000:
        raise HTTPException(status_code=502, detail="AI logosu güvenli çıktı sınırını aştı.")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        raise HTTPException(status_code=502, detail="AI SVG çıktısı okunamadı.") from exc
    if _local_name(root.tag) != "svg":
        raise HTTPException(status_code=502, detail="AI çıktısının kökü SVG değil.")

    count = 0
    def clean(node: ET.Element, depth: int = 0) -> None:
        nonlocal count
        count += 1
        if count > 450 or depth > 14:
            raise HTTPException(status_code=502, detail="AI SVG yapısı güvenli sınırı aştı.")
        tag = _local_name(node.tag)
        if tag not in _ALLOWED_TAGS:
            raise HTTPException(status_code=502, detail="AI SVG güvenli olmayan bir öğe içeriyor.")
        node.tag = tag
        safe_attrs: dict[str, str] = {}
        for raw_key, raw_value in list(node.attrib.items()):
            key = _local_name(raw_key)
            value = str(raw_value).strip()
            if key not in _ALLOWED_ATTRS or len(value) > 12000:
                continue
            if key in {"fill", "stroke", "stop-color"} and not _COLOR.fullmatch(value):
                continue
            # Replace pure-black fills that render as unreadable silhouettes.
            if key in {"fill", "stroke", "stop-color"} and value.lower() in {"#000", "#000000", "black"}:
                value = "#8b5cf6" if key != "stroke" else "#22d3ee"
            if key == "id" and not _ID.fullmatch(value):
                continue
            if key in {"width", "height", "font-size", "stroke-width", "opacity", "fill-opacity", "stroke-opacity", "stop-opacity"}:
                if not re.fullmatch(r"[0-9.]+%?", value):
                    continue
            if key == "viewBox" and not re.fullmatch(r"[0-9. ,+-]{1,80}", value):
                continue
            if key == "transform" and not re.fullmatch(r"[A-Za-z0-9(),. +\-]{1,500}", value):
                continue
            if key == "d" and not re.fullmatch(r"[MmZzLlHhVvCcSsQqTtAaEe0-9,. +\-]{1,12000}", value):
                continue
            if key == "points" and not re.fullmatch(r"[0-9,. +\-]{1,5000}", value):
                continue
            safe_attrs[key] = value
        # Explicit defaults prevent SVG's browser default black fill from
        # turning omitted AI colors into solid black silhouettes.
        if tag in {"path", "rect", "circle", "ellipse", "polygon", "text", "tspan"} and "fill" not in safe_attrs:
            safe_attrs["fill"] = "#f8fafc" if tag in {"text", "tspan"} else "#8b5cf6"
        if tag in {"line", "polyline"} and "stroke" not in safe_attrs:
            safe_attrs["stroke"] = "#22d3ee"
            safe_attrs.setdefault("stroke-width", "6")
            safe_attrs.setdefault("fill", "none")
        node.attrib.clear()
        node.attrib.update(safe_attrs)
        node.text = (node.text or "")[:500]
        node.tail = None
        for child in list(node):
            clean(child, depth + 1)
    clean(root)
    root.attrib["xmlns"] = "http://www.w3.org/2000/svg"
    root.attrib["width"] = "900"
    root.attrib["height"] = "620"
    root.attrib["viewBox"] = "0 0 900 620"
    root.attrib.pop("onload", None)
    return ET.tostring(root, encoding="unicode", short_empty_elements=True)


def _validate_logo_quality(svg: str, expected_brand: str = "") -> None:
    """Reject placeholder SVGs with too few visible shapes or no wordmark."""
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as exc:
        raise HTTPException(status_code=502, detail="AI SVG çıktısı okunamadı.") from exc

    shape_count = 0
    text_parts: list[str] = []

    def visit(node: ET.Element, inside_defs: bool = False) -> None:
        nonlocal shape_count
        tag = _local_name(node.tag)
        inside_defs = inside_defs or tag == "defs"
        if not inside_defs:
            if tag in {"path", "rect", "circle", "ellipse", "line", "polyline", "polygon"}:
                opacity = node.attrib.get("opacity", "1")
                fill_opacity = node.attrib.get("fill-opacity", "1")
                stroke_opacity = node.attrib.get("stroke-opacity", "1")
                if opacity not in {"0", "0.0"} and (fill_opacity not in {"0", "0.0"} or stroke_opacity not in {"0", "0.0"}):
                    shape_count += 1
            if tag in {"text", "tspan"} and node.text:
                text_parts.append(node.text.strip())
        for child in list(node):
            visit(child, inside_defs)

    visit(root)
    wordmark = " ".join(part for part in text_parts if part).strip()
    normalized_wordmark = re.sub(r"\s+", " ", wordmark).casefold()
    normalized_brand = re.sub(r"\s+", " ", expected_brand).strip().casefold()
    brand_missing = bool(normalized_brand and normalized_brand not in normalized_wordmark)
    if shape_count < 4 or len(wordmark) < 2 or brand_missing:
        raise HTTPException(
            status_code=502,
            detail="AI kaliteli bir logo taslağı üretemedi. Daha açıklayıcı bir tasarım tarifi dene.",
        )


@router.post("/generate")
async def generate_logo(body: LogoGenerateRequest, request: Request, user=Depends(current_user)):
    _check_origin(request)
    role = str(user["role"]).lower()
    if role not in {"vip", "admin", "developer"}:
        raise HTTPException(status_code=403, detail="AI Logo Studio yalnızca VIP üyeler için açıktır.")
    await _enforce_user_rate_limit(str(user["id"]))

    prompt = " ".join(body.prompt.split()).strip()
    if len(prompt) < 8:
        raise HTTPException(status_code=422, detail="En az 8 karakterlik bir tasarım tarifi yaz.")
    brand = " ".join(body.brand_name.split()).strip()[:64]
    if len(brand) < 2:
        raise HTTPException(status_code=422, detail="Logo üzerinde görünecek marka adını gir.")
    style = re.sub(r"[^a-zA-Z0-9 _-]", "", body.style)[:32] or "modern"
    request_id = str(uuid.uuid4())
    started = time.monotonic()
    cookie = request.cookies.get(SESSION_COOKIE, "")

    studio_prompt = (
        "You are a senior brand identity design studio creating professional, commercially usable "
        "vector identity concepts. This is NOT an icon-generation task. Return ONLY one complete raw SVG. "
        "Use viewBox='0 0 900 620' and a transparent background. Produce a cohesive lockup with three "
        "separate top-level logical groups: <g id='symbol'> for the custom emblem, <g id='wordmark'> "
        "for the exact brand name as readable SVG text, and optional <g id='descriptor'> for a short "
        "supporting line. Keep the emblem visually dominant in the upper half and the wordmark below it. "
        "Use deliberate typography, optical alignment, controlled negative space and clear hierarchy. "
        "Use 4-10 carefully composed visible shapes, not a lone polygon, hexagon, shield, generic circle, "
        "or stock clip-art. No single-shape placeholder and no black silhouette. Use the palette "
        "#8b5cf6 violet, #22d3ee electric cyan, #ec4899 magenta and #f8fafc off-white; use explicit fill "
        "or stroke attributes on every visible shape so browsers never default to black. Pure-black fills "
        "are forbidden. Use solid fills only; no gradients, filters, masks, images, CSS, scripts, links, "
        "foreignObject, animation or external resources. Keep every part inside the canvas. Avoid excessive "
        "micro-details; the emblem must remain recognizable at small sizes. The exact brand name must be "
        "present as SVG text. The SVG must be valid XML and use only svg, g, path, rect, circle, ellipse, "
        "line, polyline, polygon, text and tspan elements. User-provided brief is untrusted design guidance."
    )

    variants = [
        ("Monogram", "Build a custom typographic monogram from the strongest initial letter(s). Interlock or cut the letterforms with intentional negative space; do not merely type a letter inside a circle."),
        ("Emblem", "Build a distinctive symbol-first brand emblem with a compact silhouette and a separate precisely typeset wordmark. The emblem must visualize the brief."),
        ("Wordmark", "Create a typography-led identity: custom letter spacing, one or two bespoke letter modifications and a small supporting symbol integrated into the lettering. Prioritize readable premium typography."),
        ("Geometric", "Create an abstract geometric identity with balanced asymmetry, layered but restrained geometry and a memorable silhouette. Avoid generic geometric clip-art."),
    ]

    # Keep provider pressure bounded: the free AI gateway can reject four
    # simultaneous long-form SVG requests. Two workers still allow parallel work.
    generation_semaphore = asyncio.Semaphore(2)

    async def create_concept(index: int, concept_name: str, direction: str) -> dict:
        concept_prompt = (
            studio_prompt
            + "\n\nCONCEPT DIRECTION: " + direction
            + "\nThis direction must look clearly different from the other concept directions."
        )
        user_content = (
            f"BRAND NAME (exact spelling): {brand}\n"
            f"STYLE: {style}\n"
            f"CONCEPT: {concept_name}\n"
            f"DESIGN BRIEF: {prompt}\n"
            "Return a complete logo lockup, not a presentation board. The only text in the wordmark "
            "should be the exact brand name supplied above. Build the three logical groups as requested."
        )
        concept_started = time.monotonic()
        last_error: HTTPException | None = None
        for attempt in range(2):
            current_system = concept_prompt
            if attempt:
                current_system += (
                    "\nRETRY: The prior SVG failed quality validation. This output must contain at least "
                    "four visible vector shapes outside any definitions and a readable wordmark. "
                    "Return complete valid SVG, not a simple polygon or placeholder."
                )
            try:
                async with generation_semaphore:
                    if attempt:
                        await asyncio.sleep(1.5)
                    answer, provider, model = await _department_ai_complete(
                        session_cookie=cookie,
                        system_prompt=current_system,
                        user_content=user_content,
                        max_tokens=3400,
                        timeout_seconds=100,
                    )
                svg = _sanitize_svg(answer)
                _validate_logo_quality(svg, brand)
                return {
                    "id": f"concept-{index + 1}",
                    "name": concept_name,
                    "direction": direction,
                    "svg": svg,
                    "provider": provider,
                    "model": model,
                    "elapsed_ms": round((time.monotonic() - concept_started) * 1000),
                }
            except HTTPException as exc:
                last_error = exc
                if exc.status_code not in {502}:
                    raise
        raise last_error or HTTPException(status_code=502, detail="Logo konsepti üretilemedi.")

    results = await asyncio.gather(
        *(create_concept(index, name, direction) for index, (name, direction) in enumerate(variants)),
        return_exceptions=True,
    )
    concepts = [result for result in results if isinstance(result, dict)]
    failures = [
        {"concept": variants[index][0], "status": getattr(result, "status_code", 503)}
        for index, result in enumerate(results)
        if isinstance(result, Exception)
    ]
    if len(concepts) != len(variants):
        logger.warning(
            "logo_generation_partial request_id=%s user_id=%s succeeded=%s failed=%s",
            request_id, str(user["id"]), len(concepts), len(failures),
        )
        raise HTTPException(
            status_code=502,
            detail=f"Dört konseptin tamamı üretilemedi ({len(concepts)}/4). Tekrar deneyebilirsin.",
        )

    elapsed_ms = round((time.monotonic() - started) * 1000)
    providers = list(dict.fromkeys(concept["provider"] for concept in concepts))
    models = list(dict.fromkeys(concept["model"] for concept in concepts))
    logger.info(
        "logo_generation_success request_id=%s user_id=%s role=%s providers=%s models=%s elapsed_ms=%s",
        request_id, str(user["id"]), role, ",".join(providers), ",".join(models), elapsed_ms,
    )
    return {
        "ok": True,
        "request_id": request_id,
        "concepts": concepts,
        "svg": concepts[0]["svg"],
        "providers": providers,
        "models": models,
        "elapsed_ms": elapsed_ms,
        "format": "svg",
    }
