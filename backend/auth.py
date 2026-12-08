"""Delux account authentication: Argon2 passwords and signed sessions."""
from __future__ import annotations

import asyncio
import json
import hashlib
import hmac
import ipaddress
import os
import re
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import asyncpg
import aiohttp
import jwt
from fastapi import APIRouter, HTTPException, Request, Response, Depends
from pydantic import BaseModel, ConfigDict, Field
from pwdlib import PasswordHash

router = APIRouter(prefix="/api/v1/auth", tags=["authentication"])
password_hasher = PasswordHash.recommended()
pool: asyncpg.Pool | None = None
GEO_CACHE: dict[str, tuple[datetime, dict]] = {}
retention_task: asyncio.Task | None = None
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "https://deluxhacktools.onrender.com")
JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_ALGORITHM = "HS256"
SESSION_COOKIE = "dht_session"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"
PRIVACY_NOTICE_VERSION = "2026-12-09-v1"


class RegisterBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=12, max_length=128)
    privacy_acknowledged: bool = False
    privacy_notice_version: str = Field(default="", max_length=40)


class LoginBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    access_type: str = Field(default="member", pattern="^(member|vip|admin|developer)$")


class RoleChangeBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: str = Field(pattern="^(member|vip|admin|developer)$")


def _db() -> asyncpg.Pool:
    if pool is None:
        raise HTTPException(status_code=503, detail="Hesap veritabanı başlatılamadı.")
    return pool


async def database_ready() -> bool:
    try:
        return await _db().fetchval("SELECT 1") == 1
    except Exception:
        return False


def _token(payload: dict, minutes: int) -> str:
    now = datetime.now(timezone.utc)
    data = {**payload, "iat": now, "exp": now + timedelta(minutes=minutes)}
    return jwt.encode(data, JWT_SECRET, algorithm=JWT_ALGORITHM)



def _mark_partitioned_cookie(response: Response) -> None:
    """Keep the API session cookie available in this site's cross-site context."""
    if not COOKIE_SECURE:
        return
    cookie_header = response.headers.get("set-cookie")
    if cookie_header and "partitioned" not in cookie_header.lower():
        response.headers["set-cookie"] = f"{cookie_header}; Partitioned"


def _decode(token: str, purpose: str) -> dict:
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if data.get("purpose") != purpose:
            raise ValueError("wrong purpose")
        return data
    except (jwt.PyJWTError, ValueError):
        raise HTTPException(status_code=401, detail="Oturum süresi doldu. Yeniden giriş yap.") from None


def _set_cookie(response: Response, name: str, value: str, minutes: int) -> None:
    response.set_cookie(
        key=name, value=value, max_age=minutes * 60, httponly=True,
        secure=COOKIE_SECURE, samesite="none", path="/"
    )
    _mark_partitioned_cookie(response)


def _clear_auth_cookies(response: Response) -> None:
    for name in (SESSION_COOKIE,):
        response.delete_cookie(name, path="/", secure=COOKIE_SECURE, httponly=True, samesite="none")
        _mark_partitioned_cookie(response)


def _check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if not origin or origin.rstrip("/") != FRONTEND_ORIGIN.rstrip("/"):
        raise HTTPException(status_code=403, detail="İstek kaynağı doğrulanamadı.")


def _request_fingerprint(request: Request) -> str:
    address = _client_ip(request) or "unknown"
    return hmac.new(JWT_SECRET.encode(), address.encode(), hashlib.sha256).hexdigest()


def _client_ip(request: Request) -> str | None:
    # Render public web services sit behind Cloudflare; this header is overwritten at the edge.
    candidates = [request.headers.get("cf-connecting-ip"), request.client.host if request.client else None]
    for candidate in candidates:
        if not candidate:
            continue
        try:
            address = ipaddress.ip_address(candidate.strip())
        except ValueError:
            continue
        if address.is_global:
            return str(address)
    return None


async def _rate_limit(request: Request, username: str, action: str = "login") -> None:
    db = _db()
    fingerprint = _request_fingerprint(request)
    row = await db.fetchrow(
        """SELECT count(*) AS attempts FROM delux_auth.auth_attempts
           WHERE action = $3
           AND ($3 = 'register' OR success = false)
           AND created_at > now() - interval '15 minutes'
           AND (username = $1 OR ip_hash = $2)""",
        username.lower(), fingerprint, action,
    )
    if row and row["attempts"] >= 12:
        raise HTTPException(status_code=429, detail="Çok fazla deneme. 15 dakika sonra tekrar dene.")


async def _geo_for_ip(ip: str | None) -> dict:
    if not ip:
        return {}
    now = datetime.now(timezone.utc)
    cached = GEO_CACHE.get(ip)
    if cached and cached[0] > now:
        return dict(cached[1])
    timeout = aiohttp.ClientTimeout(total=4, connect=2, sock_read=2)
    try:
        async with aiohttp.ClientSession(timeout=timeout, trust_env=False) as session:
            async with session.get(
                f"https://ipwho.is/{ip}",
                headers={"Accept": "application/json", "User-Agent": "Delux-Account-Security/1.0"},
                allow_redirects=False,
            ) as response:
                if response.status != 200:
                    return {}
                data = await response.json(content_type=None)
        if not isinstance(data, dict) or data.get("success") is not True:
            return {}
        connection = data.get("connection") if isinstance(data.get("connection"), dict) else {}
        timezone_data = data.get("timezone") if isinstance(data.get("timezone"), dict) else {}
        result = {
            "city": str(data.get("city") or "")[:100] or None,
            "region": str(data.get("region") or "")[:100] or None,
            "country": str(data.get("country") or "")[:100] or None,
            "isp": str(connection.get("isp") or "")[:160] or None,
            "timezone": str(timezone_data.get("id") or "")[:80] or None,
        }
        GEO_CACHE[ip] = (now + timedelta(hours=24), result)
        return result
    except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
        return {}


def _client_metadata(request: Request) -> dict:
    ua = request.headers.get("user-agent", "")[:500].lower()
    browser = next((name for token, name in (("edg/", "Edge"), ("opr/", "Opera"), ("firefox/", "Firefox"), ("chrome/", "Chrome"), ("safari/", "Safari")) if token in ua), "Bilinmiyor")
    platform_hint = request.headers.get("sec-ch-ua-platform", "").strip().strip('"').lower()
    os_map = {"windows": "Windows", "android": "Android", "ios": "iOS", "macos": "macOS", "linux": "Linux"}
    os_name = os_map.get(platform_hint) or next((name for token, name in (("windows", "Windows"), ("android", "Android"), ("iphone", "iOS"), ("ipad", "iPadOS"), ("mac os", "macOS"), ("macintosh", "macOS"), ("linux", "Linux")) if token in ua), "Bilinmiyor")
    mobile_hint = request.headers.get("sec-ch-ua-mobile", "").strip()
    device_type = "Mobil" if mobile_hint == "?1" or any(x in ua for x in ("mobile", "android", "iphone")) else ("Tablet" if "ipad" in ua or "tablet" in ua else "Masaüstü")
    model = request.headers.get("sec-ch-ua-model", "").strip().strip('"')[:80] or None
    return {"browser": browser, "os": os_name, "device_type": device_type, "device_model": model}


async def _record_attempt(request: Request, username: str, success: bool, action: str = "login") -> None:
    ip = _client_ip(request)
    geo = await _geo_for_ip(ip)
    meta = _client_metadata(request)
    await _db().execute("DELETE FROM delux_auth.auth_attempts WHERE created_at < now() - interval '30 days'")
    await _db().execute(
        """INSERT INTO delux_auth.auth_attempts
           (username, ip_hash, success, action, browser, operating_system, device_type,
            device_model, client_ip, city, region, country, isp, timezone)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)""",
        username.lower(), _request_fingerprint(request), success, action,
        meta["browser"], meta["os"], meta["device_type"], meta["device_model"],
        ipaddress.ip_address(ip) if ip else None,
        geo.get("city"), geo.get("region"), geo.get("country"),
        geo.get("isp"), geo.get("timezone"),
    )

async def _create_auth_session(request: Request, user_id: UUID, username: str) -> str:
    session_id = uuid4()
    ip = _client_ip(request)
    geo = await _geo_for_ip(ip)
    meta = _client_metadata(request)
    await _db().execute("DELETE FROM delux_auth.auth_sessions WHERE started_at < now() - interval '30 days'")
    await _db().execute(
        """INSERT INTO delux_auth.auth_sessions
           (id, user_id, username, ip_hash, browser, operating_system, device_type,
            device_model, client_ip, city, region, country, isp, timezone)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)""",
        session_id, user_id, username, _request_fingerprint(request),
        meta["browser"], meta["os"], meta["device_type"], meta["device_model"],
        ipaddress.ip_address(ip) if ip else None,
        geo.get("city"), geo.get("region"), geo.get("country"),
        geo.get("isp"), geo.get("timezone"),
    )
    return str(session_id)



def _require_admin(user: asyncpg.Record) -> None:
    if not user or user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Bu işlem için yönetici yetkisi gerekli.")


async def current_user(request: Request) -> asyncpg.Record:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Giriş yapmalısın.")
    data = _decode(token, "session")
    try:
        user_id = UUID(data["sub"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(status_code=401, detail="Oturum geçersiz. Yeniden giriş yap.") from None
    user = await _db().fetchrow(
        "SELECT id, username, role, is_active FROM delux_auth.users WHERE id=$1",
        user_id,
    )
    if not user or not user["is_active"]:
        raise HTTPException(status_code=401, detail="Hesap devre dışı veya bulunamadı.")
    return user


async def _auth_retention_loop() -> None:
    while True:
        await asyncio.sleep(3600)
        if pool is None:
            continue
        try:
            async with pool.acquire() as conn:
                await conn.execute("DELETE FROM delux_auth.auth_attempts WHERE created_at < now() - interval '30 days'")
                await conn.execute("DELETE FROM delux_auth.auth_sessions WHERE started_at < now() - interval '30 days'")
        except (asyncpg.PostgresError, asyncio.TimeoutError):
            continue


async def close_auth() -> None:
    global pool, retention_task
    if retention_task is not None:
        retention_task.cancel()
        try:
            await retention_task
        except asyncio.CancelledError:
            pass
        retention_task = None
    if pool is not None:
        await pool.close()
        pool = None


async def init_auth() -> None:
    global pool
    if not JWT_SECRET or len(JWT_SECRET) < 40:
        raise RuntimeError("JWT_SECRET must be a random secret with at least 40 characters.")
    # asyncpg receives TLS explicitly below; discard libpq-only URL query flags.
    dsn = os.getenv("DATABASE_URL", "").strip().split("?", 1)[0]
    if not dsn:
        raise RuntimeError("DATABASE_URL is required for persistent account storage.")
    pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=5, command_timeout=12, ssl="require")
    async with pool.acquire() as conn:
        await conn.execute("CREATE SCHEMA IF NOT EXISTS delux_auth")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.users (
                id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
                username varchar(24) NOT NULL UNIQUE,
                email varchar(254) UNIQUE,
                password_hash text NOT NULL,
                role varchar(16) NOT NULL DEFAULT 'member'
                    CHECK (role IN ('member','vip','admin','developer')),
                totp_secret text,
                pending_totp_secret text,
                totp_enabled boolean NOT NULL DEFAULT false,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.auth_attempts (
                id bigserial PRIMARY KEY,
                username text NOT NULL,
                ip_hash text NOT NULL,
                success boolean NOT NULL DEFAULT false,
                action text NOT NULL DEFAULT 'login',
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("ALTER TABLE delux_auth.users ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true")
        await conn.execute("ALTER TABLE delux_auth.users ADD COLUMN IF NOT EXISTS privacy_notice_version text")
        await conn.execute("ALTER TABLE delux_auth.users ADD COLUMN IF NOT EXISTS privacy_accepted_at timestamptz")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS browser text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS operating_system text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS device_type text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS device_model text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS client_ip inet")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS city text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS region text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS country text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS isp text")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS timezone text")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.auth_sessions (
                id uuid PRIMARY KEY,
                user_id uuid NOT NULL REFERENCES delux_auth.users(id) ON DELETE CASCADE,
                username text NOT NULL, ip_hash text NOT NULL, browser text,
                operating_system text, device_type text, device_model text,
                started_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz
            )
        """)
        await conn.execute("ALTER TABLE delux_auth.auth_sessions ADD COLUMN IF NOT EXISTS client_ip inet")
        await conn.execute("ALTER TABLE delux_auth.auth_sessions ADD COLUMN IF NOT EXISTS city text")
        await conn.execute("ALTER TABLE delux_auth.auth_sessions ADD COLUMN IF NOT EXISTS region text")
        await conn.execute("ALTER TABLE delux_auth.auth_sessions ADD COLUMN IF NOT EXISTS country text")
        await conn.execute("ALTER TABLE delux_auth.auth_sessions ADD COLUMN IF NOT EXISTS isp text")
        await conn.execute("ALTER TABLE delux_auth.auth_sessions ADD COLUMN IF NOT EXISTS timezone text")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_sessions_user_started_idx ON delux_auth.auth_sessions(user_id, started_at DESC)")
        await conn.execute("DELETE FROM delux_auth.auth_sessions WHERE started_at < now() - interval '30 days'")
        await conn.execute("DELETE FROM delux_auth.auth_attempts WHERE created_at < now() - interval '30 days'")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.admin_announcements (
                id bigserial PRIMARY KEY, title varchar(120) NOT NULL,
                body varchar(2000) NOT NULL, created_by varchar(24) NOT NULL,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.admin_settings (
                key varchar(64) PRIMARY KEY, value jsonb NOT NULL,
                updated_by varchar(24) NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.admin_audit_log (
                id bigserial PRIMARY KEY,
                actor varchar(24) NOT NULL,
                action varchar(64) NOT NULL,
                target_username varchar(24),
                details jsonb NOT NULL DEFAULT '{}'::jsonb,
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS admin_audit_created_idx ON delux_auth.admin_audit_log(created_at DESC)")
        await conn.execute("ALTER TABLE delux_auth.auth_attempts ADD COLUMN IF NOT EXISTS action text NOT NULL DEFAULT 'login'")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_created_idx ON delux_auth.auth_attempts(created_at)")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_username_idx ON delux_auth.auth_attempts(username, created_at)")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_ip_idx ON delux_auth.auth_attempts(ip_hash, created_at)")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_action_ip_idx ON delux_auth.auth_attempts(action, ip_hash, created_at)")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_action_username_idx ON delux_auth.auth_attempts(action, username, created_at)")
        await conn.execute("DELETE FROM delux_auth.auth_attempts WHERE created_at < now() - interval '30 days'")
        # One-time role account provisioning; remove BOOTSTRAP_ACCOUNTS_JSON after successful boot.
        import json
        raw_accounts = os.getenv("BOOTSTRAP_ACCOUNTS_JSON", "").strip()
        if raw_accounts:
            for account in json.loads(raw_accounts):
                username = str(account["username"]).strip().lower()
                password = str(account["password"])
                role = str(account["role"])
                if role not in {"member", "vip", "admin", "developer"} or not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{2,23}", username) or len(password) < 16:
                    raise RuntimeError("Invalid bootstrap account configuration.")
                exists = await conn.fetchval("SELECT 1 FROM delux_auth.users WHERE username=$1", username)
                if not exists:
                    await conn.execute(
                        "INSERT INTO delux_auth.users(username,password_hash,role) VALUES($1,$2,$3)",
                        username, password_hasher.hash(password), role,
                    )
    global retention_task
    if retention_task is None or retention_task.done():
        retention_task = asyncio.create_task(_auth_retention_loop())

@router.get("/config")
async def auth_config():
    return {"captcha_mode": "disabled", "two_factor": "disabled"}




@router.post("/register")
async def register(body: RegisterBody, request: Request, response: Response):
    _check_origin(request)
    username = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{2,23}", username):
        raise HTTPException(status_code=400, detail="Kullanıcı adı 3-24 karakter olmalı; harf, rakam, nokta, tire kullan.")
    if len(body.password) < 12:
        raise HTTPException(status_code=400, detail="Parola en az 12 karakter olmalı.")
    if body.privacy_acknowledged is not True or body.privacy_notice_version != PRIVACY_NOTICE_VERSION:
        raise HTTPException(status_code=400, detail="Kayıt için güncel gizlilik bilgilendirmesini okuyup onaylamalısın.")
    await _rate_limit(request, username, "register")
    try:
        row = await _db().fetchrow(
            """INSERT INTO delux_auth.users
               (username,password_hash,role,privacy_notice_version,privacy_accepted_at)
               VALUES($1,$2,'member',$3,now()) RETURNING id""",
            username, password_hasher.hash(body.password), PRIVACY_NOTICE_VERSION,
        )
    except asyncpg.UniqueViolationError:
        await _record_attempt(request, username, False, "register")
        raise HTTPException(status_code=409, detail="Bu kullanıcı adı zaten kullanılıyor.") from None
    await _record_attempt(request, username, True, "register")
    session_id = await _create_auth_session(request, row["id"], username)
    _set_cookie(response, SESSION_COOKIE, _token({"purpose": "session", "sub": str(row["id"]), "role": "member", "jti": session_id}, 720), 720)
    return {"ok": True, "user": {"username": username, "role": "member"}}


@router.post("/login")
async def login(body: LoginBody, request: Request, response: Response):
    _check_origin(request)
    username = body.username.strip().lower()
    await _rate_limit(request, username)
    user = await _db().fetchrow(
        "SELECT id, username, password_hash, role, is_active FROM delux_auth.users WHERE username=$1",
        username,
    )
    if not user or not password_hasher.verify(body.password, user["password_hash"]):
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=401, detail="Kullanıcı adı veya parola hatalı.")
    if not user["is_active"]:
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=403, detail="Bu hesap devre dışı bırakılmış.")
    if user["role"] != body.access_type:
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=403, detail="Bu hesap seçilen giriş türüne yetkili değil.")
    await _record_attempt(request, username, True)
    session_id = await _create_auth_session(request, user["id"], username)
    _set_cookie(response, SESSION_COOKIE, _token({"purpose": "session", "sub": str(user["id"]), "role": user["role"], "jti": session_id}, 720), 720)
    return {"ok": True, "user": {"username": user["username"], "role": user["role"]}}


@router.get("/me")
async def me(user: asyncpg.Record = Depends(current_user)):
    return {"authenticated": True, "user": {"username": user["username"], "role": user["role"]}}


@router.get("/admin/users")
async def admin_users(user: asyncpg.Record = Depends(current_user)):
    _require_admin(user)
    rows = await _db().fetch(
        """SELECT id, username, role, created_at, is_active
           FROM delux_auth.users
           ORDER BY created_at DESC
           LIMIT 250"""
    )
    return {
        "users": [
            {
                "id": str(row["id"]),
                "username": row["username"],
                "role": row["role"],
                "created_at": row["created_at"].isoformat(),
                "is_active": row["is_active"],
            }
            for row in rows
        ]
    }


@router.patch("/admin/users/{target_id}/role")
async def update_user_role(
    target_id: str,
    body: RoleChangeBody,
    request: Request,
    user: asyncpg.Record = Depends(current_user),
):
    _check_origin(request)
    _require_admin(user)
    try:
        parsed_id = UUID(target_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Geçersiz kullanıcı kimliği.") from None
    if parsed_id == user["id"]:
        raise HTTPException(status_code=400, detail="Kendi yönetici rolünü buradan değiştiremezsin.")

    target = await _db().fetchrow(
        "SELECT id, username, role FROM delux_auth.users WHERE id=$1",
        parsed_id,
    )
    if not target:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı.")
    if target["username"] == "owner":
        raise HTTPException(status_code=403, detail="Owner hesabının rolü değiştirilemez.")
    if target["role"] == "admin" and body.role != "admin":
        admins = await _db().fetchval(
            "SELECT count(*) FROM delux_auth.users WHERE role='admin'"
        )
        if admins <= 1:
            raise HTTPException(status_code=409, detail="Son yönetici hesabının yetkisi kaldırılamaz.")

    updated = await _db().fetchrow(
        """UPDATE delux_auth.users SET role=$2
           WHERE id=$1
           RETURNING id, username, role""",
        parsed_id, body.role,
    )
    await _audit(user["username"], "user.role_changed", updated["username"], {"role": updated["role"]})
    return {
        "ok": True,
        "user": {
            "id": str(updated["id"]),
            "username": updated["username"],
            "role": updated["role"],
        },
    }


def _require_owner(user: asyncpg.Record) -> None:
    if not user or user["role"] != "admin" or user["username"] != "owner":
        raise HTTPException(status_code=403, detail="Bu işlem yalnızca Owner hesabına açıktır.")


async def _audit(actor: str, action: str, target: str | None = None, details: dict | None = None) -> None:
    await _db().execute(
        """INSERT INTO delux_auth.admin_audit_log(actor, action, target_username, details)
           VALUES($1,$2,$3,$4::jsonb)""",
        actor, action, target, json.dumps(details or {}),
    )


@router.get("/admin/overview")
async def admin_overview(user: asyncpg.Record = Depends(current_user)):
    _require_owner(user)
    db = _db()
    row = await db.fetchrow("""
        SELECT count(*) AS total, count(*) FILTER (WHERE is_active) AS active,
               count(*) FILTER (WHERE created_at > now() - interval '24 hours') AS new_24h
        FROM delux_auth.users
    """)
    failed = await db.fetchval("""
        SELECT count(*) FROM delux_auth.auth_attempts
        WHERE success=false AND created_at > now() - interval '24 hours'
    """)
    return {"users_total": row["total"], "users_active": row["active"],
            "users_new_24h": row["new_24h"], "failed_logins_24h": failed,
            "database": "online"}


@router.get("/admin/activity")
async def admin_activity(user: asyncpg.Record = Depends(current_user)):
    _require_owner(user)
    rows = await _db().fetch("""
        SELECT username, action, success, created_at FROM delux_auth.auth_attempts
        ORDER BY created_at DESC LIMIT 100
    """)
    return {"items": [{"username": r["username"], "action": r["action"],
        "success": r["success"], "created_at": r["created_at"].isoformat()} for r in rows]}


@router.patch("/admin/users/{target_id}/status")
async def update_user_status(target_id: str, request: Request,
    user: asyncpg.Record = Depends(current_user)):
    _check_origin(request)
    _require_owner(user)
    try:
        parsed_id = UUID(target_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Geçersiz kullanıcı kimliği.") from None
    body = await request.json()
    active = body.get("is_active")
    if not isinstance(active, bool):
        raise HTTPException(status_code=400, detail="is_active boolean olmalı.")
    target = await _db().fetchrow("SELECT id, username FROM delux_auth.users WHERE id=$1", parsed_id)
    if not target:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı.")
    if target["username"] == "owner" or parsed_id == user["id"]:
        raise HTTPException(status_code=403, detail="Owner hesabı devre dışı bırakılamaz.")
    await _db().execute("UPDATE delux_auth.users SET is_active=$2 WHERE id=$1", parsed_id, active)
    await _audit(user["username"], "user.status_changed", target["username"], {"is_active": active})
    return {"ok": True, "user": {"id": str(parsed_id), "is_active": active}}


@router.get("/admin/announcements")
async def list_admin_announcements(user: asyncpg.Record = Depends(current_user)):
    _require_owner(user)
    rows = await _db().fetch("""
        SELECT id, title, body, created_by, created_at
        FROM delux_auth.admin_announcements ORDER BY created_at DESC LIMIT 50
    """)
    return {"items": [{"id": r["id"], "title": r["title"], "body": r["body"],
        "created_by": r["created_by"], "created_at": r["created_at"].isoformat()} for r in rows]}


@router.post("/admin/announcements")
async def create_admin_announcement(request: Request, user: asyncpg.Record = Depends(current_user)):
    _check_origin(request)
    _require_owner(user)
    body = await request.json()
    title = str(body.get("title", "")).strip()
    message = str(body.get("body", "")).strip()
    if not title or len(title) > 120 or not message or len(message) > 2000:
        raise HTTPException(status_code=400, detail="Başlık ve mesaj gerekli; sınırlar 120/2000 karakter.")
    row = await _db().fetchrow("""
        INSERT INTO delux_auth.admin_announcements(title, body, created_by)
        VALUES($1,$2,$3) RETURNING id, title, body, created_by, created_at
    """, title, message, user["username"])
    await _audit(user["username"], "announcement.created", None, {"announcement_id": row["id"], "title": title})
    return {"ok": True, "item": {"id": row["id"], "title": row["title"],
        "body": row["body"], "created_by": row["created_by"],
        "created_at": row["created_at"].isoformat()}}


@router.delete("/admin/announcements/{announcement_id}")
async def delete_admin_announcement(announcement_id: int, request: Request,
    user: asyncpg.Record = Depends(current_user)):
    _check_origin(request)
    _require_owner(user)
    result = await _db().execute("DELETE FROM delux_auth.admin_announcements WHERE id=$1", announcement_id)
    if result.endswith("0"):
        raise HTTPException(status_code=404, detail="Duyuru bulunamadı.")
    await _audit(user["username"], "announcement.deleted", None, {"announcement_id": announcement_id})
    return {"ok": True}


@router.get("/admin/settings")
async def get_admin_settings(user: asyncpg.Record = Depends(current_user)):
    _require_owner(user)
    row = await _db().fetchrow("SELECT value FROM delux_auth.admin_settings WHERE key='maintenance'")
    value = row["value"] if row else {}
    if isinstance(value, str):
        value = json.loads(value)
    return {"maintenance": bool(value.get("enabled", False))}


@router.put("/admin/settings/maintenance")
async def set_maintenance(request: Request, user: asyncpg.Record = Depends(current_user)):
    _check_origin(request)
    _require_owner(user)
    body = await request.json()
    enabled = body.get("enabled")
    if not isinstance(enabled, bool):
        raise HTTPException(status_code=400, detail="enabled boolean olmalı.")
    await _db().execute("""
        INSERT INTO delux_auth.admin_settings(key, value, updated_by)
        VALUES('maintenance', $1::jsonb, $2)
        ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,
        updated_by=EXCLUDED.updated_by, updated_at=now()
    """, json.dumps({"enabled": enabled}), user["username"])
    await _audit(user["username"], "maintenance.changed", None, {"enabled": enabled})
    return {"ok": True, "maintenance": enabled}


@router.get("/admin/users/{target_id}/details")
async def admin_user_details(target_id: str, user: asyncpg.Record = Depends(current_user)):
    _require_owner(user)
    try:
        parsed_id = UUID(target_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Geçersiz kullanıcı kimliği.") from None
    target = await _db().fetchrow(
        """SELECT id, username, email, role, created_at, is_active, totp_enabled,
                  privacy_notice_version, privacy_accepted_at
           FROM delux_auth.users WHERE id=$1""", parsed_id
    )
    if not target:
        raise HTTPException(status_code=404, detail="Kullanıcı bulunamadı.")
    events = await _db().fetch(
        """SELECT action, success, ip_hash, client_ip, city, region, country, isp, timezone,
                  browser, operating_system, device_type, device_model, created_at
           FROM delux_auth.auth_attempts
           WHERE username=$1 ORDER BY created_at DESC LIMIT 25""",
        target["username"],
    )
    sessions = await _db().fetch(
        """SELECT ip_hash, client_ip, city, region, country, isp, timezone,
                  browser, operating_system, device_type, device_model,
                  started_at, ended_at FROM delux_auth.auth_sessions
           WHERE user_id=$1 ORDER BY started_at DESC LIMIT 10""", parsed_id
    )
    failed_count = await _db().fetchval(
        """SELECT count(*) FROM delux_auth.auth_attempts
           WHERE username=$1 AND action='login' AND success=false
             AND created_at > now() - interval '30 days'""", target["username"]
    )
    last_login = await _db().fetchval(
        """SELECT max(created_at) FROM delux_auth.auth_attempts
           WHERE username=$1 AND action='login' AND success=true""",
        target["username"],
    )
    return {
        "user": {
            "id": str(target["id"]), "username": target["username"],
            "email": target["email"], "role": target["role"],
            "created_at": target["created_at"].isoformat(),
            "is_active": target["is_active"], "two_factor_enabled": target["totp_enabled"],
            "last_login": last_login.isoformat() if last_login else None,
            "privacy_notice_version": target["privacy_notice_version"],
            "privacy_accepted_at": target["privacy_accepted_at"].isoformat() if target["privacy_accepted_at"] else None,
            "failed_login_attempts_30d": failed_count or 0,
        },
        "security_events": [{
            "action": event["action"], "success": event["success"],
            "ip_fingerprint": event["ip_hash"][:16],
            "ip_address": str(event["client_ip"]) if event["client_ip"] else None,
            "city": event["city"], "region": event["region"], "country": event["country"],
            "isp": event["isp"], "timezone": event["timezone"],
            "browser": event["browser"] or "Bilinmiyor",
            "operating_system": event["operating_system"] or "Bilinmiyor",
            "device_type": event["device_type"] or "Bilinmiyor",
            "device_model": event["device_model"] or "Tarayıcı sağlamadı",
            "created_at": event["created_at"].isoformat(),
        } for event in events],
        "sessions": [{
            "ip_fingerprint": row["ip_hash"][:16],
            "ip_address": str(row["client_ip"]) if row["client_ip"] else None,
            "city": row["city"], "region": row["region"], "country": row["country"],
            "isp": row["isp"], "timezone": row["timezone"],
            "browser": row["browser"] or "Bilinmiyor",
            "operating_system": row["operating_system"] or "Bilinmiyor",
            "device_type": row["device_type"] or "Bilinmiyor",
            "device_model": row["device_model"] or "Tarayıcı sağlamadı",
            "started_at": row["started_at"].isoformat(),
            "ended_at": row["ended_at"].isoformat() if row["ended_at"] else None,
            "duration_seconds": int(((row["ended_at"] or min(datetime.now(timezone.utc), row["started_at"] + timedelta(hours=12))) - row["started_at"]).total_seconds()),
        } for row in sessions],
        "ip_note": "IP, Render/Cloudflare tarafından sağlanan CF-Connecting-IP başlığından alınır; IP adresi ve IPWho.is üzerinden yaklaşık şehir/bölge/ülke/ISP bilgisi 30 güne kadar güvenlik kayıtlarında tutulur. IP konumu kesin değildir; VPN, mobil operatör ve proxy nedeniyle sapabilir. IPWho.is üçüncü taraf hizmetidir. Kesin GPS veya ev adresi alınmaz. Cihaz modeli yalnızca tarayıcı sağlarsa görünür.",
    }


@router.get("/admin/audit")
async def admin_audit(user: asyncpg.Record = Depends(current_user)):
    _require_owner(user)
    rows = await _db().fetch(
        """SELECT actor, action, target_username, details, created_at
           FROM delux_auth.admin_audit_log ORDER BY created_at DESC LIMIT 200"""
    )
    return {"items": [{
        "actor": row["actor"], "action": row["action"],
        "target_username": row["target_username"],
        "details": row["details"] if isinstance(row["details"], dict) else json.loads(row["details"] or "{}"),
        "created_at": row["created_at"].isoformat(),
    } for row in rows]}


@router.post("/logout")
async def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        try:
            data = _decode(token, "session")
            session_id = data.get("jti")
            if session_id:
                await _db().execute(
                    "UPDATE delux_auth.auth_sessions SET ended_at=now() WHERE id=$1 AND ended_at IS NULL",
                    UUID(session_id),
                )
        except (HTTPException, ValueError, TypeError):
            pass
    _clear_auth_cookies(response)
    return {"ok": True}


