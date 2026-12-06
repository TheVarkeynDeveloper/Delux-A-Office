"""Delux account authentication: Argon2 passwords, signed sessions, TOTP MFA and CAPTCHA."""
from __future__ import annotations

import base64
import hashlib
import io
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional
from uuid import UUID

import asyncpg
import httpx
import jwt
import pyotp
import qrcode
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
ENROLL_COOKIE = "dht_enroll"
CHALLENGE_COOKIE = "dht_2fa"
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"


class RegisterBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=12, max_length=128)
    captcha_token: Optional[str] = Field(default=None, max_length=4096)
    captcha_answer: Optional[str] = Field(default=None, max_length=12)


class LoginBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    access_type: str = Field(default="member", pattern="^(member|vip|admin|developer)$")
    captcha_token: Optional[str] = Field(default=None, max_length=4096)
    captcha_answer: Optional[str] = Field(default=None, max_length=12)


class TotpBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=6, max_length=8, pattern="^[0-9]{6,8}$")


def _db() -> asyncpg.Pool:
    if pool is None:
        raise HTTPException(status_code=503, detail="Hesap veritabanı başlatılamadı.")
    return pool


def _token(payload: dict, minutes: int) -> str:
    now = datetime.now(timezone.utc)
    data = {**payload, "iat": now, "exp": now + timedelta(minutes=minutes)}
    return jwt.encode(data, JWT_SECRET, algorithm=JWT_ALGORITHM)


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
        secure=COOKIE_SECURE, samesite="lax", path="/"
    )


def _clear_auth_cookies(response: Response) -> None:
    for name in (SESSION_COOKIE, ENROLL_COOKIE, CHALLENGE_COOKIE):
        response.delete_cookie(name, path="/", secure=COOKIE_SECURE, httponly=True, samesite="lax")


def _check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") != FRONTEND_ORIGIN.rstrip("/"):
        raise HTTPException(status_code=403, detail="İstek kaynağı doğrulanamadı.")


async def _captcha_config() -> tuple[str, str]:
    sitekey = os.getenv("TURNSTILE_SITE_KEY", "").strip()
    secret = os.getenv("TURNSTILE_SECRET_KEY", "").strip()
    return sitekey, secret


async def _verify_captcha(request: Request, token: str | None, answer: str | None) -> None:
    sitekey, secret = await _captcha_config()
    if sitekey and secret:
        if not token:
            raise HTTPException(status_code=400, detail="Cloudflare doğrulamasını tamamla.")
        try:
            async with httpx.AsyncClient(timeout=6.0) as client:
                result = await client.post(
                    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
                    data={"secret": secret, "response": token},
                )
            data = result.json()
            if not data.get("success"):
                raise HTTPException(status_code=400, detail="Cloudflare doğrulaması başarısız. Tekrar dene.")
            expected = os.getenv("TURNSTILE_EXPECTED_HOSTNAME", "deluxhacktools.onrender.com").strip()
            if expected and data.get("hostname") != expected:
                raise HTTPException(status_code=400, detail="CAPTCHA alan adı eşleşmedi.")
            return
        except httpx.HTTPError:
            raise HTTPException(status_code=503, detail="Cloudflare doğrulama servisine ulaşılamıyor.") from None

    if not token or not answer:
        raise HTTPException(status_code=400, detail="Güvenlik sorusunu cevapla.")
    challenge = _decode(token, "captcha")
    row = await _db().fetchrow(
        "DELETE FROM delux_auth.captcha_challenges WHERE id=$1 AND expires_at > now() RETURNING answer_hash,salt",
        challenge["jti"],
    )
    if not row:
        raise HTTPException(status_code=400, detail="Güvenlik sorusu süresi doldu veya kullanıldı. Yeni soru al.")
    digest = hashlib.sha256((row["salt"] + answer.strip()).encode()).hexdigest()
    if not secrets.compare_digest(digest, row["answer_hash"]):
        raise HTTPException(status_code=400, detail="Güvenlik cevabı yanlış. Yeni soru al.")


def _request_fingerprint(request: Request) -> str:
    # Do not persist raw IP addresses.
    address = request.client.host if request.client else "unknown"
    return hashlib.sha256(address.encode()).hexdigest()


async def _rate_limit(request: Request, username: str) -> None:
    db = _db()
    fingerprint = _request_fingerprint(request)
    row = await db.fetchrow(
        """SELECT count(*) AS attempts FROM delux_auth.auth_attempts
           WHERE created_at > now() - interval '15 minutes'
           AND (username = $1 OR ip_hash = $2)""",
        username.lower(), fingerprint,
    )
    if row and row["attempts"] >= 12:
        raise HTTPException(status_code=429, detail="Çok fazla deneme. 15 dakika sonra tekrar dene.")


async def _record_attempt(request: Request, username: str, success: bool) -> None:
    await _db().execute(
        "INSERT INTO delux_auth.auth_attempts(username, ip_hash, success) VALUES($1,$2,$3)",
        username.lower(), _request_fingerprint(request), success,
    )
    if success:
        await _db().execute(
            "DELETE FROM delux_auth.auth_attempts WHERE username=$1 AND success=false",
            username.lower(),
        )


def _qr_data_uri(uri: str) -> str:
    image = qrcode.make(uri)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


async def _enroll_user(request: Request) -> asyncpg.Record:
    token = request.cookies.get(ENROLL_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Önce parola doğrulaması yap.")
    data = _decode(token, "totp_enroll")
    user = await _db().fetchrow(
        "SELECT id, username, role, pending_totp_secret FROM delux_auth.users WHERE id=$1",
        UUID(data["sub"]),
    )
    if not user:
        raise HTTPException(status_code=401, detail="Hesap bulunamadı.")
    return user


async def current_user(request: Request) -> asyncpg.Record:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Giriş yapmalısın.")
    data = _decode(token, "session")
    user = await _db().fetchrow(
        "SELECT id, username, role, totp_enabled FROM delux_auth.users WHERE id=$1",
        UUID(data["sub"]),
    )
    if not user or not user["totp_enabled"]:
        raise HTTPException(status_code=401, detail="İki aşamalı doğrulama gerekli.")
    return user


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
                created_at timestamptz NOT NULL DEFAULT now()
            )
        """)
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_created_idx ON delux_auth.auth_attempts(created_at)")
        await conn.execute("CREATE INDEX IF NOT EXISTS auth_attempts_username_idx ON delux_auth.auth_attempts(username, created_at)")
        await conn.execute("""
            CREATE TABLE IF NOT EXISTS delux_auth.captcha_challenges (
                id text PRIMARY KEY,
                salt text NOT NULL,
                answer_hash text NOT NULL,
                expires_at timestamptz NOT NULL
            )
        """)
        # Optional one-time seed. Remove these Render variables after the first successful boot.
        seed_user = os.getenv("BOOTSTRAP_MEMBER_USERNAME", "").strip()
        seed_password = os.getenv("BOOTSTRAP_MEMBER_PASSWORD", "")
        if seed_user and seed_password:
            exists = await conn.fetchval("SELECT 1 FROM delux_auth.users WHERE username=$1", seed_user.lower())
            if not exists:
                await conn.execute(
                    "INSERT INTO delux_auth.users(username,password_hash,role) VALUES($1,$2,'member')",
                    seed_user.lower(), password_hasher.hash(seed_password),
                )


@router.get("/config")
async def auth_config():
    sitekey, secret = await _captcha_config()
    return {"captcha_mode": "turnstile" if sitekey and secret else "math", "turnstile_site_key": sitekey or None, "two_factor": "totp"}


@router.get("/captcha")
async def captcha_challenge(request: Request):
    await _rate_limit(request, "captcha")
    sitekey, secret = await _captcha_config()
    if sitekey and secret:
        await _record_attempt(request, "captcha", False)
        return {"mode": "turnstile", "site_key": sitekey}
    left, right = secrets.randbelow(8) + 2, secrets.randbelow(8) + 2
    salt = secrets.token_urlsafe(12)
    challenge_id = secrets.token_urlsafe(18)
    answer_hash = hashlib.sha256((salt + str(left + right)).encode()).hexdigest()
    await _db().execute(
        "INSERT INTO delux_auth.captcha_challenges(id,salt,answer_hash,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')",
        challenge_id, salt, answer_hash,
    )
    await _db().execute("DELETE FROM delux_auth.captcha_challenges WHERE expires_at < now()")
    await _record_attempt(request, "captcha", False)
    return {"mode": "math", "question": f"{left} + {right} = ?", "token": _token({"purpose": "captcha", "jti": challenge_id}, 5)}


@router.post("/register")
async def register(body: RegisterBody, request: Request, response: Response):
    _check_origin(request)
    username = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{2,23}", username):
        raise HTTPException(status_code=400, detail="Kullanıcı adı 3-24 karakter olmalı; harf, rakam, nokta, tire kullan.")
    if len(body.password) < 12:
        raise HTTPException(status_code=400, detail="Parola en az 12 karakter olmalı.")
    await _verify_captcha(request, body.captcha_token, body.captcha_answer)
    await _rate_limit(request, username)
    try:
        row = await _db().fetchrow(
            "INSERT INTO delux_auth.users(username,password_hash,role) VALUES($1,$2,'member') RETURNING id",
            username, password_hasher.hash(body.password),
        )
    except asyncpg.UniqueViolationError:
        raise HTTPException(status_code=409, detail="Bu kullanıcı adı zaten kullanılıyor.") from None
    await _record_attempt(request, username, True)
    _set_cookie(response, ENROLL_COOKIE, _token({"purpose": "totp_enroll", "sub": str(row["id"])}, 10), 10)
    return {"ok": True, "next": "totp_setup", "message": "Hesap oluşturuldu. Giriş için 2FA kurulumu zorunlu."}


@router.post("/login")
async def login(body: LoginBody, request: Request, response: Response):
    _check_origin(request)
    username = body.username.strip().lower()
    await _verify_captcha(request, body.captcha_token, body.captcha_answer)
    await _rate_limit(request, username)
    user = await _db().fetchrow(
        "SELECT id, username, password_hash, role, totp_enabled FROM delux_auth.users WHERE username=$1",
        username,
    )
    if not user or not password_hasher.verify(body.password, user["password_hash"]):
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=401, detail="Kullanıcı adı veya parola hatalı.")
    if user["role"] != body.access_type:
        await _record_attempt(request, username, False)
        raise HTTPException(status_code=403, detail="Bu hesap seçilen giriş türüne yetkili değil.")
    await _record_attempt(request, username, True)
    if user["totp_enabled"]:
        _set_cookie(response, CHALLENGE_COOKIE, _token({"purpose": "totp_login", "sub": str(user["id"])}, 5), 5)
        return {"ok": True, "next": "totp_verify"}
    _set_cookie(response, ENROLL_COOKIE, _token({"purpose": "totp_enroll", "sub": str(user["id"])}, 10), 10)
    return {"ok": True, "next": "totp_setup"}


@router.get("/totp/setup")
async def totp_setup(request: Request):
    user = await _enroll_user(request)
    secret = user["pending_totp_secret"] or pyotp.random_base32()
    await _db().execute(
        "UPDATE delux_auth.users SET pending_totp_secret=$1 WHERE id=$2",
        secret, user["id"],
    )
    uri = pyotp.TOTP(secret).provisioning_uri(name=user["username"], issuer_name="DELUX HACK TOOLS")
    return {"username": user["username"], "secret": secret, "otpauth_uri": uri, "qr_data_uri": _qr_data_uri(uri)}


@router.post("/totp/verify-setup")
async def totp_verify_setup(body: TotpBody, request: Request, response: Response):
    user = await _enroll_user(request)
    secret = user["pending_totp_secret"]
    await _rate_limit(request, user["username"])
    if not secret or not pyotp.TOTP(secret).verify(body.code, valid_window=1):
        await _record_attempt(request, user["username"], False)
        raise HTTPException(status_code=400, detail="Kod doğrulanamadı. Telefonundaki güncel 6 haneli kodu gir.")
    await _record_attempt(request, user["username"], True)
    await _db().execute(
        "UPDATE delux_auth.users SET totp_secret=$1,pending_totp_secret=NULL,totp_enabled=true WHERE id=$2",
        secret, user["id"],
    )
    _clear_auth_cookies(response)
    _set_cookie(response, SESSION_COOKIE, _token({"purpose": "session", "sub": str(user["id"]), "role": user["role"]}, 720), 720)
    return {"ok": True, "user": {"username": user["username"], "role": user["role"]}}


@router.post("/totp/verify")
async def totp_verify(body: TotpBody, request: Request, response: Response):
    token = request.cookies.get(CHALLENGE_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Önce kullanıcı adı ve parola doğrulanmalı.")
    data = _decode(token, "totp_login")
    user = await _db().fetchrow(
        "SELECT id, username, role, totp_secret, totp_enabled FROM delux_auth.users WHERE id=$1",
        UUID(data["sub"]),
    )
    if not user or not user["totp_enabled"]:
        raise HTTPException(status_code=401, detail="İki aşamalı doğrulama kodu hatalı.")
    await _rate_limit(request, user["username"])
    if not pyotp.TOTP(user["totp_secret"]).verify(body.code, valid_window=1):
        await _record_attempt(request, user["username"], False)
        raise HTTPException(status_code=401, detail="İki aşamalı doğrulama kodu hatalı.")
    await _record_attempt(request, user["username"], True)
    _clear_auth_cookies(response)
    _set_cookie(response, SESSION_COOKIE, _token({"purpose": "session", "sub": str(user["id"]), "role": user["role"]}, 720), 720)
    return {"ok": True, "user": {"username": user["username"], "role": user["role"]}}


@router.get("/me")
async def me(user: asyncpg.Record = Depends(current_user)):
    return {"authenticated": True, "user": {"username": user["username"], "role": user["role"], "two_factor_enabled": user["totp_enabled"]}}


@router.post("/logout")
async def logout(response: Response):
    _clear_auth_cookies(response)
    return {"ok": True}


