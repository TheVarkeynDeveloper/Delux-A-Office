"""Delux WireGuard peer manager.

Run this only on a Linux host that owns the WireGuard UDP interface.
The HTTP manager binds to localhost and must sit behind an HTTPS reverse proxy.
"""
from __future__ import annotations

import hmac
import ipaddress
import json
import os
import re
import secrets
import sqlite3
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

APP = FastAPI(title="Delux VPN Manager", docs_url=None, redoc_url=None)
LOCK = threading.RLock()

INTERFACE = os.getenv("VPN_INTERFACE", "wg0")
WG_CONFIG = Path(os.getenv("VPN_SERVER_CONFIG", f"/etc/wireguard/{INTERFACE}.conf"))
STATE_DIR = Path(os.getenv("VPN_STATE_DIR", "/var/lib/delux-vpn"))
PROFILE_DIR = STATE_DIR / "profiles"
DB_PATH = STATE_DIR / "peers.sqlite3"
TOKEN = os.getenv("DELUX_VPN_MANAGER_TOKEN", "")
ENDPOINT = os.getenv("VPN_ENDPOINT", "")
SERVER_NAME = os.getenv("VPN_SERVER_NAME", "Delux VPN")
REGION_ID = os.getenv("VPN_REGION_ID", "free-node")
REGION_NAME = os.getenv("VPN_REGION_NAME", "Ücretsiz Ana Sunucu")
REGION_COUNTRY = os.getenv("VPN_REGION_COUNTRY", "")
PUBLIC_IP = os.getenv("VPN_PUBLIC_IP", "")
DNS_SERVERS = os.getenv("VPN_DNS", "1.1.1.1,1.0.0.1")
IPV4_NETWORK = ipaddress.ip_network(os.getenv("VPN_IPV4_NETWORK", "10.73.0.0/24"))
IPV6_NETWORK = ipaddress.ip_network(os.getenv("VPN_IPV6_NETWORK", "fd73:1::/64"))
MAX_PEERS = int(os.getenv("VPN_MAX_PEERS", "100"))
KEEPALIVE = 25
PEER_MARKER_START = "# DELUX_PEERS_BEGIN"
PEER_MARKER_END = "# DELUX_PEERS_END"


class CreatePeer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    owner_id: str = Field(min_length=8, max_length=64)
    name: str = Field(min_length=2, max_length=40, pattern=r"^[A-Za-z0-9_ .()-]+$")
    platform: str = Field(pattern=r"^(android|ios|windows|macos|linux)$")
    region_id: str | None = Field(default=None, max_length=48)


def _db() -> sqlite3.Connection:
    STATE_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    PROFILE_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("""
        CREATE TABLE IF NOT EXISTS peers (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            name TEXT NOT NULL,
            platform TEXT NOT NULL,
            ipv4 TEXT NOT NULL UNIQUE,
            ipv6 TEXT NOT NULL UNIQUE,
            public_key TEXT NOT NULL UNIQUE,
            preshared_key TEXT NOT NULL,
            created_at TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1
        )
    """)
    conn.commit()
    try:
        os.chmod(DB_PATH, 0o600)
    except OSError:
        pass
    return conn


def _authorize(authorization: str | None) -> None:
    if not TOKEN or len(TOKEN) < 32:
        raise HTTPException(status_code=503, detail="VPN yönetim anahtarı sunucuda yapılandırılmamış.")
    scheme, _, supplied = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not supplied or not hmac.compare_digest(supplied, TOKEN):
        raise HTTPException(status_code=401, detail="VPN yönetim yetkisi doğrulanamadı.")


def _run(args: list[str], *, input_text: str | None = None, timeout: int = 8) -> str:
    try:
        result = subprocess.run(
            args, input=input_text, text=True, capture_output=True,
            timeout=timeout, check=False
        )
    except FileNotFoundError:
        raise HTTPException(status_code=503, detail="WireGuard araçları sunucuda kurulu değil.") from None
    except subprocess.TimeoutExpired:
        raise HTTPException(status_code=504, detail="WireGuard işlemi zaman aşımına uğradı.") from None
    if result.returncode:
        detail = (result.stderr or result.stdout or "WireGuard komutu başarısız.")[-300:]
        raise HTTPException(status_code=502, detail=detail)
    return result.stdout.strip()


def _require_interface() -> None:
    if not WG_CONFIG.exists():
        raise HTTPException(status_code=503, detail="WireGuard sunucu yapılandırması bulunamadı.")
    _run(["wg", "show", INTERFACE, "public-key"])


def _parse_dump() -> dict[str, dict]:
    raw = _run(["wg", "show", INTERFACE, "dump"])
    rows = raw.splitlines()
    peers: dict[str, dict] = {}
    for line in rows[1:]:
        parts = line.split("\t")
        if len(parts) < 8:
            continue
        pub, _psk, endpoint, allowed, handshake, rx, tx, keepalive = parts[:8]
        try:
            handshake_ts = int(handshake)
            rx_bytes = int(rx)
            tx_bytes = int(tx)
        except ValueError:
            continue
        peers[pub] = {
            "endpoint": endpoint if endpoint != "(none)" else "",
            "allowed_ips": allowed,
            "last_handshake": handshake_ts,
            "transfer_rx": rx_bytes,
            "transfer_tx": tx_bytes,
            "persistent_keepalive": keepalive,
            "online": handshake_ts > 0 and (int(time.time()) - handshake_ts) < 180,
        }
    return peers


def _peer_record(row: sqlite3.Row, live: dict[str, dict]) -> dict:
    net = live.get(row["public_key"], {})
    handshake = int(net.get("last_handshake") or 0)
    return {
        "id": row["id"],
        "owner_id": row["owner_id"],
        "name": row["name"],
        "platform": row["platform"],
        "address": row["ipv4"] + ", " + row["ipv6"],
        "vpn_ip": row["ipv4"],
        "public_ip": PUBLIC_IP,
        "online": bool(net.get("online", False)) if row["enabled"] else False,
        "connected": bool(net.get("online", False)) if row["enabled"] else False,
        "enabled": bool(row["enabled"]),
        "last_handshake_at": datetime.fromtimestamp(handshake, timezone.utc).isoformat() if handshake else None,
        # From the client perspective, server TX is client download and server RX is client upload.
        "download_bytes": int(net.get("transfer_tx") or 0),
        "upload_bytes": int(net.get("transfer_rx") or 0),
        "transfer_rx": int(net.get("transfer_tx") or 0),
        "transfer_tx": int(net.get("transfer_rx") or 0),
        "created_at": row["created_at"],
        "endpoint": net.get("endpoint", ""),
    }


def _peer_config(row: sqlite3.Row) -> str:
    server_public = _run(["wg", "show", INTERFACE, "public-key"])
    dns = ", ".join(part.strip() for part in DNS_SERVERS.split(",") if part.strip())
    return (
        "[Interface]\n"
        f"PrivateKey = {Path(PROFILE_DIR / (row['id'] + '.key')).read_text().strip()}\n"
        f"Address = {row['ipv4']}/32, {row['ipv6']}/128\n"
        f"DNS = {dns}\n"
        "MTU = 1280\n\n"
        "[Peer]\n"
        f"PublicKey = {server_public}\n"
        f"PresharedKey = {row['preshared_key']}\n"
        f"Endpoint = {ENDPOINT}\n"
        "AllowedIPs = 0.0.0.0/0, ::/0\n"
        f"PersistentKeepalive = {KEEPALIVE}\n"
    )


def _persist_config() -> None:
    current = WG_CONFIG.read_text()
    if PEER_MARKER_START not in current or PEER_MARKER_END not in current:
        raise HTTPException(status_code=500, detail="WireGuard yapılandırmasında Delux peer işaretleri eksik.")
    prefix = current.split(PEER_MARKER_START, 1)[0]
    suffix = current.split(PEER_MARKER_END, 1)[1]
    conn = _db()
    try:
        rows = conn.execute("SELECT * FROM peers WHERE enabled=1 ORDER BY created_at").fetchall()
    finally:
        conn.close()
    blocks = []
    for row in rows:
        blocks.append(
            "\n[Peer]\n"
            f"# DELUX:{row['id']}\n"
            f"PublicKey = {row['public_key']}\n"
            f"PresharedKey = {row['preshared_key']}\n"
            f"AllowedIPs = {row['ipv4']}/32, {row['ipv6']}/128\n"
        )
    content = prefix + PEER_MARKER_START + "\n" + "".join(blocks) + PEER_MARKER_END + suffix
    fd, tmp_name = tempfile.mkstemp(prefix="wg0-", dir=str(WG_CONFIG.parent))
    try:
        with os.fdopen(fd, "w") as target:
            target.write(content)
            target.flush()
            os.fsync(target.fileno())
        os.chmod(tmp_name, 0o600)
        os.replace(tmp_name, WG_CONFIG)
    finally:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)


def _allocate_addresses(conn: sqlite3.Connection) -> tuple[str, str]:
    used4 = {row[0] for row in conn.execute("SELECT ipv4 FROM peers")}
    used6 = {row[0] for row in conn.execute("SELECT ipv6 FROM peers")}
    for host in IPV4_NETWORK.hosts():
        if host == IPV4_NETWORK.network_address + 1:
            continue
        candidate4 = str(host)
        if candidate4 in used4:
            continue
        suffix = int(host) - int(IPV4_NETWORK.network_address)
        candidate6 = str(IPV6_NETWORK.network_address + suffix)
        if candidate6 not in used6:
            return candidate4, candidate6
    raise HTTPException(status_code=409, detail="Ücretsiz VPN sunucusunun cihaz kapasitesi doldu.")


def _owner_uuid(value: str) -> str:
    try:
        return str(UUID(value))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Kullanıcı kimliği geçersiz.") from None


def _find_peer(peer_id: str, owner_id: str) -> sqlite3.Row:
    try:
        parsed = str(UUID(peer_id))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Cihaz kimliği geçersiz.") from None
    conn = _db()
    try:
        row = conn.execute("SELECT * FROM peers WHERE id=? AND owner_id=?", (parsed, _owner_uuid(owner_id))).fetchone()
    finally:
        conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="VPN cihaz profili bulunamadı.")
    return row


@APP.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    return response


@APP.get("/health")
def health():
    try:
        _require_interface()
        return {"ok": True, "service": "delux-vpn-manager"}
    except HTTPException as exc:
        return JSONResponse({"ok": False, "detail": exc.detail}, status_code=exc.status_code)


@APP.get("/api/v1/status")
def status(authorization: str | None = Header(default=None)):
    _authorize(authorization)
    start = time.perf_counter()
    _require_interface()
    live = _parse_dump()
    active = sum(1 for item in live.values() if item["online"])
    return {
        "online": True,
        "server_name": SERVER_NAME,
        "region": REGION_NAME,
        "endpoint": ENDPOINT,
        "public_ip": PUBLIC_IP,
        "active_devices": active,
        "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }


@APP.get("/api/v1/regions")
def regions(authorization: str | None = Header(default=None)):
    _authorize(authorization)
    return {"regions": [{
        "id": REGION_ID,
        "name": REGION_NAME,
        "country": REGION_COUNTRY,
    }]}


@APP.get("/api/v1/peers")
def list_peers(owner_id: str = Query(min_length=8, max_length=64), authorization: str | None = Header(default=None)):
    _authorize(authorization)
    owner = _owner_uuid(owner_id)
    _require_interface()
    live = _parse_dump()
    conn = _db()
    try:
        rows = conn.execute("SELECT * FROM peers WHERE owner_id=? ORDER BY created_at DESC", (owner,)).fetchall()
    finally:
        conn.close()
    return {"devices": [_peer_record(row, live) for row in rows]}


@APP.post("/api/v1/peers")
def create_peer(body: CreatePeer, authorization: str | None = Header(default=None)):
    _authorize(authorization)
    _require_interface()
    endpoint_match = re.fullmatch(r"([A-Za-z0-9.-]+):([0-9]{1,5})", ENDPOINT)
    if not endpoint_match or not 1 <= int(endpoint_match.group(2)) <= 65535:
        raise HTTPException(status_code=503, detail="VPN sunucu adresi ve geçerli UDP portu yapılandırılmamış.")
    if body.region_id and body.region_id != REGION_ID:
        raise HTTPException(status_code=400, detail="Seçilen VPN konumu bu sunucuda bulunmuyor.")
    owner = _owner_uuid(body.owner_id)
    with LOCK:
        conn = _db()
        profile_id = str(uuid4())
        key_path = PROFILE_DIR / (profile_id + ".key")
        config_path = PROFILE_DIR / (profile_id + ".conf")
        psk_path = PROFILE_DIR / (profile_id + ".psk")
        wg_added = False
        public_key = ""
        try:
            total = conn.execute("SELECT COUNT(*) FROM peers").fetchone()[0]
            own = conn.execute("SELECT COUNT(*) FROM peers WHERE owner_id=?", (owner,)).fetchone()[0]
            if total >= MAX_PEERS:
                raise HTTPException(status_code=409, detail="Ücretsiz VPN sunucusunun kapasitesi doldu.")
            if own >= 5:
                raise HTTPException(status_code=409, detail="Bir hesap en fazla 5 cihaz bağlayabilir.")
            ipv4, ipv6 = _allocate_addresses(conn)
            private_key = _run(["wg", "genkey"])
            public_key = _run(["wg", "pubkey"], input_text=private_key + "\n")
            psk = _run(["wg", "genpsk"])
            created_at = datetime.now(timezone.utc).isoformat()
            key_path.write_text(private_key + "\n")
            psk_path.write_text(psk + "\n")
            os.chmod(key_path, 0o600)
            os.chmod(psk_path, 0o600)
            conn.execute(
                """INSERT INTO peers(id,owner_id,name,platform,ipv4,ipv6,public_key,preshared_key,created_at,enabled)
                   VALUES(?,?,?,?,?,?,?,?,?,1)""",
                (profile_id, owner, body.name.strip(), body.platform, ipv4, ipv6, public_key, psk, created_at),
            )
            conn.commit()
            _run([
                "wg", "set", INTERFACE, "peer", public_key,
                "preshared-key", str(psk_path),
                "allowed-ips", f"{ipv4}/32,{ipv6}/128",
            ])
            wg_added = True
            config = _peer_config(conn.execute("SELECT * FROM peers WHERE id=?", (profile_id,)).fetchone())
            config_path.write_text(config)
            os.chmod(config_path, 0o600)
            _persist_config()
        except HTTPException:
            conn.execute("DELETE FROM peers WHERE id=?", (profile_id,))
            conn.commit()
            if wg_added and public_key:
                try:
                    _run(["wg", "set", INTERFACE, "peer", public_key, "remove"])
                except HTTPException:
                    pass
            for path in (key_path, config_path, psk_path):
                path.unlink(missing_ok=True)
            try:
                _persist_config()
            except HTTPException:
                pass
            raise
        except Exception:
            conn.execute("DELETE FROM peers WHERE id=?", (profile_id,))
            conn.commit()
            if wg_added and public_key:
                try:
                    _run(["wg", "set", INTERFACE, "peer", public_key, "remove"])
                except HTTPException:
                    pass
            for path in (key_path, config_path, psk_path):
                path.unlink(missing_ok=True)
            try:
                _persist_config()
            except HTTPException:
                pass
            raise HTTPException(status_code=500, detail="VPN cihaz profili oluşturulamadı.") from None
        finally:
            conn.close()
    row = _find_peer(profile_id, owner)
    return {"device": _peer_record(row, {})}


@APP.get("/api/v1/peers/{peer_id}/config")
def peer_config(peer_id: str, owner_id: str = Query(min_length=8, max_length=64), authorization: str | None = Header(default=None)):
    _authorize(authorization)
    row = _find_peer(peer_id, owner_id)
    profile = PROFILE_DIR / (row["id"] + ".conf")
    if not profile.exists():
        raise HTTPException(status_code=404, detail="Cihaz yapılandırma dosyası bulunamadı.")
    return {"config": profile.read_text(), "filename": "delux-" + row["id"][:8] + ".conf"}


@APP.get("/api/v1/peers/{peer_id}/status")
def peer_status(peer_id: str, owner_id: str = Query(min_length=8, max_length=64), authorization: str | None = Header(default=None)):
    _authorize(authorization)
    row = _find_peer(peer_id, owner_id)
    _require_interface()
    return _peer_record(row, _parse_dump())


@APP.delete("/api/v1/peers/{peer_id}")
def delete_peer(peer_id: str, owner_id: str = Query(min_length=8, max_length=64), authorization: str | None = Header(default=None)):
    _authorize(authorization)
    row = _find_peer(peer_id, owner_id)
    with LOCK:
        _run(["wg", "set", INTERFACE, "peer", row["public_key"], "remove"])
        conn = _db()
        try:
            conn.execute("DELETE FROM peers WHERE id=? AND owner_id=?", (row["id"], _owner_uuid(owner_id)))
            conn.commit()
            try:
                _persist_config()
            except HTTPException:
                conn.execute(
                    """INSERT OR REPLACE INTO peers(id,owner_id,name,platform,ipv4,ipv6,public_key,preshared_key,created_at,enabled)
                       VALUES(?,?,?,?,?,?,?,?,?,?)""",
                    (row["id"], row["owner_id"], row["name"], row["platform"], row["ipv4"], row["ipv6"],
                     row["public_key"], row["preshared_key"], row["created_at"], row["enabled"]),
                )
                conn.commit()
                psk_path = PROFILE_DIR / (row["id"] + ".psk")
                _run([
                    "wg", "set", INTERFACE, "peer", row["public_key"],
                    "preshared-key", str(psk_path),
                    "allowed-ips", f"{row['ipv4']}/32,{row['ipv6']}/128",
                ])
                raise
        finally:
            conn.close()
        for suffix in (".key", ".conf", ".psk"):
            (PROFILE_DIR / (row["id"] + suffix)).unlink(missing_ok=True)
    return {"ok": True}


@APP.get("/api/v1/ping")
def ping(authorization: str | None = Header(default=None)):
    _authorize(authorization)
    start = time.perf_counter()
    _require_interface()
    return {
        "latency_ms": round((time.perf_counter() - start) * 1000, 1),
        "checked_at": datetime.now(timezone.utc).isoformat(),
    }
