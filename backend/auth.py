"""Delux account authentication: Argon2 passwords and signed sessions."""
from __future__ import annotations

import hashlib
import hmac
import os
import re
from datetime import datetime, timedelta, timezone
from uuid import UUID

import asyncpg
import jwt
from fastapi import APIRouter, HTTPException, Request, Response, Depends
from pydantic import BaseModel, ConfigDict, Field
from pwdlib import PasswordHash

router = APIRouter(prefix="/api/v1/auth", tags=["authentication"])
password_hasher = PasswordHash.recommended()
pool: asyncpg.Pool | None = None
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "https://deluxhacktools.onrender.com")
JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_ALGORITHM = "HS256"
SESSION_COOKIE = "dht_session"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"


class RegisterBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=12, max_length=128)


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
    # Do not persist raw IP addresses.
    address = request.client.host if request.client else "unknown"
    return hmac.new(JWT_SECRET.encode(), address.encode(), hashlib.sha256).hexdigest()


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


async def _record_attempt(request: Request, username: str, success: bool, action: str = "login") -> None:
    await _db().execute(
        "INSERT INTO delux_auth.auth_attempts(username, ip_hash, success, action) VALUES($1,$2,$3,$4)",
        username.lower(), _request_fingerprint(request), success, action,
    )
    if success and action == "login":
        await _db().execute(
            "DELETE FROM delux_auth.auth_attempts WHERE username=$1 AND success=false AND action='login'",
            username.lower(),
        )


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
        "SELECT id, username, role FROM delux_auth.users WHERE id=$1",
        user_id,
    )
    if not user:
        raise HTTPException(status_code=401, detail="Hesap bulunamadı.")
    return user


async def close_auth() -> None:
    global pool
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
    await _rate_limit(request, username, "register")
    try:
        row = await _db().fetchrow(
            "INSERT INTO delux_auth.users(username,password_hash,role) VALUES($1,$2,'member') RETURNING id",
            username, password_hasher.hash(body.password),
        )
    except asyncpg.UniqueViolationError:
        await _record_attempt(request, username, False, "register")
        raise HTTPException(status_code=409, detail="Bu kullanıcı adı zaten kullanılıyor.") from None
    await _record_attempt(request, username, True, "register")
    _set_cookie(response, SESSION_COOKIE, _token({"purpose": "session", "sub": str(row["id"]), "role": "member"}, 720), 720)
    return {"ok": True, "user": {"username": username, "role": "member"}}


@router.post("/login")
async def login(body: LoginBody, request: Request, response: Response):
    _check_origin(request)
    username = body.username.strip().lower()
    await _rate_limit(request, username)
    user = await _db().fetchrow(
        "SELECT id, username, password_hash, role FROM delux_auth.users WHERE username=$1",
        username,
    )
    if not user or not password_hasher.verify(body.password, user["password_hash"]):
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=401, detail="Kullanıcı adı veya parola hatalı.")
    if user["role"] != body.access_type:
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=403, detail="Bu hesap seçilen giriş türüne yetkili değil.")
    await _record_attempt(request, username, True)
    _set_cookie(response, SESSION_COOKIE, _token({"purpose": "session", "sub": str(user["id"]), "role": user["role"]}, 720), 720)
    return {"ok": True, "user": {"username": user["username"], "role": user["role"]}}


@router.get("/me")
async def me(user: asyncpg.Record = Depends(current_user)):
    return {"authenticated": True, "user": {"username": user["username"], "role": user["role"]}}


@router.get("/admin/users")
async def admin_users(user: asyncpg.Record = Depends(current_user)):
    _require_admin(user)
    rows = await _db().fetch(
        """SELECT id, username, role, created_at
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
    return {
        "ok": True,
        "user": {
            "id": str(updated["id"]),
            "username": updated["username"],
            "role": updated["role"],
        },
    }


@router.post("/logout")
async def logout(response: Response):
    _clear_auth_cookies(response)
    return {"ok": True}


