"""Authenticated WireGuard control-plane adapter for Delux.

The WireGuard data plane must run on a UDP-capable host. Render web services
cannot act as the VPN tunnel endpoint; this module talks privately to a
separately hosted Delux VPN manager over HTTPS.
"""
from __future__ import annotations

import os
from uuid import UUID

import aiohttp
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.auth import _check_origin, current_user

router = APIRouter(prefix="/api/v1/vpn", tags=["vpn-control"])
TIMEOUT = aiohttp.ClientTimeout(total=15)
MANAGER_URL = os.getenv("DELUX_VPN_MANAGER_URL", "").strip().rstrip("/")
MANAGER_TOKEN = os.getenv("DELUX_VPN_MANAGER_TOKEN", "").strip()


class CreateDeviceBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=2, max_length=40, pattern=r"^[\w .()\-]+$")
    platform: str = Field(pattern=r"^(android|ios|windows|macos|linux)$")
    region_id: str | None = Field(default=None, max_length=48)


def _manager_ready() -> bool:
    return bool(MANAGER_URL and MANAGER_TOKEN)


async def _manager(method: str, path: str, owner_id: str | None = None, payload: dict | None = None) -> dict:
    if not _manager_ready():
        raise HTTPException(status_code=503, detail="Delux VPN sunucusu henüz yapılandırılmadı.")
    if not MANAGER_URL.startswith("https://"):
        raise HTTPException(status_code=503, detail="VPN yönetim bağlantısı HTTPS olmalı.")
    headers = {"Authorization": "Bearer " + MANAGER_TOKEN, "Accept": "application/json"}
    params = {"owner_id": owner_id} if owner_id else None
    try:
        async with aiohttp.ClientSession(timeout=TIMEOUT) as session:
            async with session.request(
                method, MANAGER_URL + "/api/v1" + path,
                headers=headers, params=params, json=payload
            ) as response:
                body = await response.json(content_type=None)
                if response.status >= 400:
                    detail = body.get("detail") if isinstance(body, dict) else None
                    raise HTTPException(
                        status_code=response.status if response.status in {400, 401, 403, 404, 409, 429} else 502,
                        detail=str(detail or "VPN yönetim sunucusu isteği tamamlayamadı.")[:240],
                    )
                if not isinstance(body, dict):
                    raise HTTPException(status_code=502, detail="VPN yönetim sunucusundan geçersiz yanıt alındı.")
                return body
    except HTTPException:
        raise
    except (aiohttp.ClientError, TimeoutError, ValueError):
        raise HTTPException(status_code=502, detail="VPN yönetim sunucusuna ulaşılamadı.") from None


def _validate_peer_id(peer_id: str) -> str:
    try:
        return str(UUID(peer_id))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Cihaz kimliği geçersiz.") from None


@router.get("/status")
async def vpn_status(user=Depends(current_user)):
    if not _manager_ready():
        return {
            "configured": False,
            "online": False,
            "service": "WireGuard",
            "message": "VPN sunucusu henüz bağlanmadı. Kontrol paneli hazır, veri tüneli yapılandırması bekleniyor.",
        }
    data = await _manager("GET", "/status")
    return {
        "configured": True,
        "online": bool(data.get("online")),
        "service": "WireGuard",
        "server_name": str(data.get("server_name") or "Delux VPN")[:80],
        "region": str(data.get("region") or "")[:80],
        "endpoint": str(data.get("endpoint") or "")[:160],
        "public_ip": str(data.get("public_ip") or "")[:64],
        "active_devices": int(data.get("active_devices") or 0),
        "latency_ms": data.get("latency_ms"),
        "checked_at": data.get("checked_at"),
    }


@router.get("/regions")
async def vpn_regions(user=Depends(current_user)):
    if not _manager_ready():
        return {"configured": False, "regions": []}
    data = await _manager("GET", "/regions")
    return {"configured": True, "regions": data.get("regions", [])[:50]}


@router.get("/devices")
async def list_devices(user=Depends(current_user)):
    if not _manager_ready():
        return {"configured": False, "devices": []}
    data = await _manager("GET", "/peers", owner_id=str(user["id"]))
    return {"configured": True, "devices": data.get("devices", [])[:100]}


@router.post("/devices")
async def create_device(body: CreateDeviceBody, request: Request, user=Depends(current_user)):
    _check_origin(request)
    payload = {
        "owner_id": str(user["id"]),
        "name": body.name.strip(),
        "platform": body.platform,
        "region_id": body.region_id,
    }
    data = await _manager("POST", "/peers", payload=payload)
    device = data.get("device")
    if not isinstance(device, dict) or not device.get("id"):
        raise HTTPException(status_code=502, detail="VPN sunucusu cihaz profili oluşturduğunu doğrulamadı.")
    return {"ok": True, "device": device}


@router.get("/devices/{device_id}/config")
async def device_config(device_id: str, user=Depends(current_user)):
    peer_id = _validate_peer_id(device_id)
    data = await _manager("GET", f"/peers/{peer_id}/config", owner_id=str(user["id"]))
    config = data.get("config")
    if not isinstance(config, str) or len(config) > 24000 or "[Interface]" not in config or "[Peer]" not in config:
        raise HTTPException(status_code=502, detail="VPN sunucusu geçerli cihaz yapılandırması döndürmedi.")
    return {"config": config, "filename": "delux-" + peer_id[:8] + ".conf"}


@router.get("/devices/{device_id}/status")
async def device_status(device_id: str, user=Depends(current_user)):
    peer_id = _validate_peer_id(device_id)
    return await _manager("GET", f"/peers/{peer_id}/status", owner_id=str(user["id"]))


@router.delete("/devices/{device_id}")
async def revoke_device(device_id: str, request: Request, user=Depends(current_user)):
    _check_origin(request)
    peer_id = _validate_peer_id(device_id)
    await _manager("DELETE", f"/peers/{peer_id}", owner_id=str(user["id"]))
    return {"ok": True}


@router.get("/ping")
async def vpn_ping(user=Depends(current_user)):
    if not _manager_ready():
        return {"configured": False, "latency_ms": None}
    data = await _manager("GET", "/ping")
    return {
        "configured": True,
        "latency_ms": data.get("latency_ms"),
        "checked_at": data.get("checked_at"),
    }
