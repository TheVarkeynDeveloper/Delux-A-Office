import os
import re
import time
import hmac
import hashlib
import secrets
import asyncio
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import psycopg
from psycopg.rows import dict_row
from fastapi import FastAPI, Request, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, Field, EmailStr

try:
    from livekit import api as livekit_api
except Exception:
    livekit_api = None

DATABASE_URL = os.getenv("DATABASE_URL", "")
SESSION_SECRET = os.getenv("SESSION_SECRET", "")
LIVEKIT_URL = os.getenv("LIVEKIT_URL", "")
LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY", "")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET", "")
COOKIE_NAME = "asena_session"
IS_PROD = os.getenv("RENDER", "") == "true" or os.getenv("ENVIRONMENT") == "production"

if not SESSION_SECRET:
    SESSION_SECRET = secrets.token_urlsafe(48)

app = FastAPI(title="AsenaFlex API", version="1.0.0")
rate_buckets = {}
rate_lock = asyncio.Lock()

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS users (
        id BIGSERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    "CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users (lower(username))",
    """CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS guilds (
        id BIGSERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        color TEXT NOT NULL DEFAULT '#8b7cff',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS members (
        guild_id BIGINT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
        user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (guild_id, user_id)
    )""",
    """CREATE TABLE IF NOT EXISTS roles (
        id BIGSERIAL PRIMARY KEY,
        guild_id BIGINT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        color TEXT NOT NULL DEFAULT '#a8a4c4',
        permissions INTEGER NOT NULL DEFAULT 3,
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE(guild_id, name)
    )""",
    """CREATE TABLE IF NOT EXISTS member_roles (
        guild_id BIGINT NOT NULL,
        user_id BIGINT NOT NULL,
        role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
        PRIMARY KEY (guild_id, user_id, role_id),
        FOREIGN KEY (guild_id, user_id) REFERENCES members(guild_id, user_id) ON DELETE CASCADE
    )""",
    """CREATE TABLE IF NOT EXISTS channels (
        id BIGSERIAL PRIMARY KEY,
        guild_id BIGINT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        channel_type TEXT NOT NULL CHECK (channel_type IN ('text','voice')),
        position INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS messages (
        id BIGSERIAL PRIMARY KEY,
        channel_id BIGINT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
        author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        edited_at TIMESTAMPTZ
    )""",
    """CREATE TABLE IF NOT EXISTS invites (
        code TEXT PRIMARY KEY,
        guild_id BIGINT NOT NULL REFERENCES guilds(id) ON DELETE CASCADE,
        created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    """CREATE TABLE IF NOT EXISTS dm_threads (
        id BIGSERIAL PRIMARY KEY,
        user_a BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        user_b BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        pair_key TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK (user_a < user_b)
    )""",
    """CREATE TABLE IF NOT EXISTS dm_messages (
        id BIGSERIAL PRIMARY KEY,
        thread_id BIGINT NOT NULL REFERENCES dm_threads(id) ON DELETE CASCADE,
        author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
    "CREATE INDEX IF NOT EXISTS messages_channel_id_id_idx ON messages(channel_id, id)",
    "CREATE INDEX IF NOT EXISTS dm_messages_thread_id_id_idx ON dm_messages(thread_id, id)",
    "CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id)"
]

def db():
    if not DATABASE_URL:
        raise HTTPException(503, "Veritabanı bağlantısı yapılandırılmamış.")
    return psycopg.connect(DATABASE_URL, row_factory=dict_row, connect_timeout=10)

def init_db():
    with db() as conn:
        for statement in SCHEMA:
            conn.execute(statement)

@app.on_event("startup")
def startup():
    if DATABASE_URL:
        init_db()

@app.middleware("http")
async def security_headers(request: Request, call_next):
    if request.method in ("POST", "PATCH", "DELETE") and request.url.path.startswith("/api/"):
        origin = request.headers.get("origin")
        host = request.headers.get("host")
        if origin and host and urlparse(origin).netloc.lower() != host.lower():
            return JSONResponse({"detail": "Origin doğrulaması başarısız."}, status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = "microphone=(self), camera=()"
    response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline'; connect-src 'self' https://*.livekit.cloud wss://*.livekit.cloud; img-src 'self' data: https:; media-src 'self' blob:; font-src 'self' data:;"
    return response

async def rate_limit(key, limit=12, window=60):
    now = time.monotonic()
    async with rate_lock:
        bucket = [stamp for stamp in rate_buckets.get(key, []) if now - stamp < window]
        if len(bucket) >= limit:
            raise HTTPException(429, "Çok fazla istek gönderildi. Biraz sonra tekrar dene.")
        bucket.append(now)
        rate_buckets[key] = bucket

def make_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 310000)
    return salt.hex() + "$" + digest.hex()

def check_password(password, stored):
    try:
        salt_hex, digest_hex = stored.split("$", 1)
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), 310000)
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False

def make_session(user_id, response):
    raw = secrets.token_urlsafe(42)
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    with db() as conn:
        conn.execute(
            "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(%s,%s,%s)",
            (token_hash, user_id, datetime.now(timezone.utc) + timedelta(days=14))
        )
    response.set_cookie(
        COOKIE_NAME, raw, max_age=14 * 24 * 3600, httponly=True,
        secure=IS_PROD, samesite="lax", path="/"
    )

def current_user(request: Request):
    raw = request.cookies.get(COOKIE_NAME)
    if not raw:
        raise HTTPException(401, "Oturum açmalısın.")
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    with db() as conn:
        row = conn.execute(
            "SELECT u.id,u.email,u.username,u.created_at FROM sessions s "
            "JOIN users u ON u.id=s.user_id WHERE s.token_hash=%s AND s.expires_at>now()",
            (token_hash,)
        ).fetchone()
    if not row:
        raise HTTPException(401, "Oturum sona ermiş. Tekrar giriş yap.")
    return row

def ws_user(websocket: WebSocket):
    raw = websocket.cookies.get(COOKIE_NAME)
    if not raw:
        return None
    token_hash = hashlib.sha256(raw.encode()).hexdigest()
    with db() as conn:
        return conn.execute(
            "SELECT u.id,u.username FROM sessions s JOIN users u ON u.id=s.user_id "
            "WHERE s.token_hash=%s AND s.expires_at>now()", (token_hash,)
        ).fetchone()

def member_permissions(conn, guild_id, user_id):
    row = conn.execute(
        "SELECT g.owner_id, COALESCE(bit_or(r.permissions),0) AS perms "
        "FROM guilds g JOIN members m ON m.guild_id=g.id "
        "LEFT JOIN member_roles mr ON mr.guild_id=m.guild_id AND mr.user_id=m.user_id "
        "LEFT JOIN roles r ON r.id=mr.role_id "
        "WHERE g.id=%s AND m.user_id=%s GROUP BY g.owner_id",
        (guild_id, user_id)
    ).fetchone()
    if not row:
        raise HTTPException(403, "Bu sunucunun üyesi değilsin.")
    if row["owner_id"] == user_id:
        return 15
    return int(row["perms"])

def need_permission(conn, guild_id, user_id, bit):
    perms = member_permissions(conn, guild_id, user_id)
    if not (perms & bit):
        raise HTTPException(403, "Bu işlem için yetkin yok.")

class RegisterIn(BaseModel):
    email: EmailStr
    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=10, max_length=128)

class LoginIn(BaseModel):
    login: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)

class GuildIn(BaseModel):
    name: str = Field(min_length=2, max_length=64)
    color: str = Field(default="#8b7cff", pattern=r"^#[0-9a-fA-F]{6}$")

class ChannelIn(BaseModel):
    name: str = Field(min_length=2, max_length=48)
    channel_type: str = Field(pattern=r"^(text|voice)$")

class MessageIn(BaseModel):
    content: str = Field(min_length=1, max_length=2000)

class InviteIn(BaseModel):
    expires_hours: int = Field(default=168, ge=1, le=720)

class DmIn(BaseModel):
    username: str = Field(min_length=3, max_length=24)

class RoleIn(BaseModel):
    name: str = Field(min_length=2, max_length=32)
    color: str = Field(default="#a8a4c4", pattern=r"^#[0-9a-fA-F]{6}$")
    permissions: int = Field(default=3, ge=1, le=15)

@app.get("/", response_class=HTMLResponse)
def index():
    path = os.path.join(os.path.dirname(__file__), "index.html")
    try:
        with open(path, "r", encoding="utf-8") as file:
            return HTMLResponse(file.read())
    except OSError:
        return HTMLResponse("<h1>AsenaFlex</h1><p>Arayüz dosyası bulunamadı.</p>", status_code=500)

@app.get("/health")
def health():
    if not DATABASE_URL:
        return {"ok": True, "ready": False, "app": "AsenaFlex", "database": "not_configured", "voice_configured": False}
    with db() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"ok": True, "ready": True, "app": "AsenaFlex", "database": "connected", "voice_configured": bool(LIVEKIT_API_KEY and LIVEKIT_API_SECRET and LIVEKIT_URL)}

@app.post("/api/auth/register")
async def register(data: RegisterIn, request: Request):
    await rate_limit("register:" + (request.client.host if request.client else "unknown"), 6)
    email = str(data.email).lower()
    username = data.username.strip()
    if not re.fullmatch(r"[A-Za-z0-9_]{3,24}", username):
        raise HTTPException(400, "Kullanıcı adı 3-24 karakter olmalı; harf, sayı ve alt çizgi kullanılabilir.")
    if len(data.password) < 10:
        raise HTTPException(400, "Şifre en az 10 karakter olmalı.")
    try:
        with db() as conn:
            user = conn.execute(
                "INSERT INTO users(email,username,password_hash) VALUES(%s,%s,%s) RETURNING id,email,username,created_at",
                (email, username, make_password(data.password))
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "Bu e-posta veya kullanıcı adı zaten kullanılıyor.")
    response = JSONResponse({"user": user})
    make_session(user["id"], response)
    return response

@app.post("/api/auth/login")
async def login(data: LoginIn, request: Request):
    await rate_limit("login:" + (request.client.host if request.client else "unknown"), 12)
    login_value = data.login.strip()
    with db() as conn:
        user = conn.execute(
            "SELECT id,email,username,password_hash,created_at FROM users "
            "WHERE lower(email)=lower(%s) OR lower(username)=lower(%s) LIMIT 1",
            (login_value, login_value)
        ).fetchone()
    if not user or not check_password(data.password, user["password_hash"]):
        raise HTTPException(401, "Giriş bilgileri hatalı.")
    public_user = {k: user[k] for k in ("id", "email", "username", "created_at")}
    response = JSONResponse({"user": public_user})
    make_session(user["id"], response)
    return response

@app.post("/api/auth/logout")
def logout(request: Request):
    raw = request.cookies.get(COOKIE_NAME)
    if raw:
        with db() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash=%s", (hashlib.sha256(raw.encode()).hexdigest(),))
    response = JSONResponse({"ok": True})
    response.delete_cookie(COOKIE_NAME, path="/")
    return response

@app.get("/api/auth/me")
def me(request: Request):
    return {"user": current_user(request)}

@app.get("/api/guilds")
def guilds(request: Request):
    user = current_user(request)
    with db() as conn:
        rows = conn.execute(
            "SELECT g.id,g.name,g.color,g.owner_id,count(m2.user_id) AS member_count "
            "FROM guilds g JOIN members m ON m.guild_id=g.id "
            "LEFT JOIN members m2 ON m2.guild_id=g.id "
            "WHERE m.user_id=%s GROUP BY g.id ORDER BY g.created_at",
            (user["id"],)
        ).fetchall()
    return {"guilds": rows}

@app.post("/api/guilds")
def create_guild(data: GuildIn, request: Request):
    user = current_user(request)
    with db() as conn:
        guild = conn.execute(
            "INSERT INTO guilds(name,owner_id,color) VALUES(%s,%s,%s) RETURNING id,name,color,owner_id",
            (data.name.strip(), user["id"], data.color)
        ).fetchone()
        conn.execute("INSERT INTO members(guild_id,user_id) VALUES(%s,%s)", (guild["id"], user["id"]))
        everyone = conn.execute(
            "INSERT INTO roles(guild_id,name,color,permissions,is_default) VALUES(%s,'@everyone','#a8a4c4',3,true) RETURNING id",
            (guild["id"],)
        ).fetchone()
        owner_role = conn.execute(
            "INSERT INTO roles(guild_id,name,color,permissions) VALUES(%s,'Yönetici','#8b7cff',15) RETURNING id",
            (guild["id"],)
        ).fetchone()
        conn.execute("INSERT INTO member_roles(guild_id,user_id,role_id) VALUES(%s,%s,%s)", (guild["id"], user["id"], everyone["id"]))
        conn.execute("INSERT INTO member_roles(guild_id,user_id,role_id) VALUES(%s,%s,%s)", (guild["id"], user["id"], owner_role["id"]))
        conn.execute(
            "INSERT INTO channels(guild_id,name,channel_type,position) VALUES(%s,'genel','text',0),(%s,'Sohbet','voice',1)",
            (guild["id"], guild["id"])
        )
    return {"guild": guild}

@app.get("/api/guilds/{guild_id}")
def guild_detail(guild_id: int, request: Request):
    user = current_user(request)
    with db() as conn:
        member_permissions(conn, guild_id, user["id"])
        guild = conn.execute(
            "SELECT g.id,g.name,g.color,g.owner_id,count(m.user_id) AS member_count "
            "FROM guilds g JOIN members m ON m.guild_id=g.id WHERE g.id=%s GROUP BY g.id",
            (guild_id,)
        ).fetchone()
        channels = conn.execute(
            "SELECT id,name,channel_type,position FROM channels WHERE guild_id=%s ORDER BY position,id",
            (guild_id,)
        ).fetchall()
        members = conn.execute(
            "SELECT u.id,u.username FROM members m JOIN users u ON u.id=m.user_id "
            "WHERE m.guild_id=%s ORDER BY u.username LIMIT 100",
            (guild_id,)
        ).fetchall()
    return {"guild": guild, "channels": channels, "members": members}

@app.post("/api/guilds/{guild_id}/channels")
def create_channel(guild_id: int, data: ChannelIn, request: Request):
    user = current_user(request)
    name = re.sub(r"[^a-zA-Z0-9_-]", "-", data.name.strip().lower()).strip("-")
    if not name:
        raise HTTPException(400, "Kanal adı geçersiz.")
    with db() as conn:
        need_permission(conn, guild_id, user["id"], 4)
        pos = conn.execute("SELECT COALESCE(MAX(position),0)+1 AS p FROM channels WHERE guild_id=%s", (guild_id,)).fetchone()["p"]
        channel = conn.execute(
            "INSERT INTO channels(guild_id,name,channel_type,position) VALUES(%s,%s,%s,%s) RETURNING id,name,channel_type,position",
            (guild_id, name[:48], data.channel_type, pos)
        ).fetchone()
    return {"channel": channel}

@app.get("/api/channels/{channel_id}/messages")
def get_messages(channel_id: int, request: Request, before_id: int | None = None):
    user = current_user(request)
    with db() as conn:
        channel = conn.execute("SELECT id,guild_id,channel_type FROM channels WHERE id=%s", (channel_id,)).fetchone()
        if not channel or channel["channel_type"] != "text":
            raise HTTPException(404, "Metin kanalı bulunamadı.")
        member_permissions(conn, channel["guild_id"], user["id"])
        if before_id:
            rows = conn.execute(
                "SELECT m.id,m.content,m.created_at,m.author_id,u.username FROM messages m "
                "JOIN users u ON u.id=m.author_id WHERE m.channel_id=%s AND m.id<%s ORDER BY m.id DESC LIMIT 80",
                (channel_id, before_id)
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT m.id,m.content,m.created_at,m.author_id,u.username FROM messages m "
                "JOIN users u ON u.id=m.author_id WHERE m.channel_id=%s ORDER BY m.id DESC LIMIT 80",
                (channel_id,)
            ).fetchall()
    rows.reverse()
    return {"messages": rows}

class ConnectionManager:
    def __init__(self):
        self.rooms = {}

    async def connect(self, channel_id, websocket):
        await websocket.accept()
        self.rooms.setdefault(channel_id, set()).add(websocket)

    def disconnect(self, channel_id, websocket):
        self.rooms.get(channel_id, set()).discard(websocket)

    async def broadcast(self, channel_id, payload):
        dead = []
        for ws in list(self.rooms.get(channel_id, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(channel_id, ws)

manager = ConnectionManager()

@app.post("/api/channels/{channel_id}/messages")
async def send_message(channel_id: int, data: MessageIn, request: Request):
    user = current_user(request)
    content = data.content.strip()
    if not content:
        raise HTTPException(400, "Mesaj boş olamaz.")
    with db() as conn:
        channel = conn.execute("SELECT id,guild_id,channel_type FROM channels WHERE id=%s", (channel_id,)).fetchone()
        if not channel or channel["channel_type"] != "text":
            raise HTTPException(404, "Metin kanalı bulunamadı.")
        need_permission(conn, channel["guild_id"], user["id"], 2)
        message = conn.execute(
            "INSERT INTO messages(channel_id,author_id,content) VALUES(%s,%s,%s) "
            "RETURNING id,content,created_at,author_id",
            (channel_id, user["id"], content)
        ).fetchone()
        message["username"] = user["username"]
    await manager.broadcast(channel_id, {"type": "message", "message": message})
    return {"message": message}

@app.websocket("/ws/channels/{channel_id}")
async def channel_socket(websocket: WebSocket, channel_id: int):
    user = ws_user(websocket)
    if not user:
        await websocket.close(code=4401)
        return
    try:
        with db() as conn:
            channel = conn.execute("SELECT guild_id,channel_type FROM channels WHERE id=%s", (channel_id,)).fetchone()
            if not channel or channel["channel_type"] != "text":
                await websocket.close(code=4404)
                return
            member_permissions(conn, channel["guild_id"], user["id"])
    except Exception:
        await websocket.close(code=4403)
        return
    await manager.connect(channel_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(channel_id, websocket)
    except Exception:
        manager.disconnect(channel_id, websocket)

@app.post("/api/guilds/{guild_id}/invites")
def create_invite(guild_id: int, data: InviteIn, request: Request):
    user = current_user(request)
    code = secrets.token_urlsafe(9).replace("-", "").replace("_", "")[:12]
    with db() as conn:
        need_permission(conn, guild_id, user["id"], 4)
        conn.execute(
            "INSERT INTO invites(code,guild_id,created_by,expires_at) VALUES(%s,%s,%s,%s)",
            (code, guild_id, user["id"], datetime.now(timezone.utc) + timedelta(hours=data.expires_hours))
        )
    return {"code": code, "expires_hours": data.expires_hours}

@app.post("/api/invites/{code}/join")
def join_invite(code: str, request: Request):
    user = current_user(request)
    with db() as conn:
        invite = conn.execute(
            "SELECT i.guild_id FROM invites i WHERE i.code=%s AND i.expires_at>now()",
            (code,)
        ).fetchone()
        if not invite:
            raise HTTPException(404, "Davet kodu geçersiz veya süresi dolmuş.")
        guild_id = invite["guild_id"]
        conn.execute(
            "INSERT INTO members(guild_id,user_id) VALUES(%s,%s) ON CONFLICT DO NOTHING",
            (guild_id, user["id"])
        )
        default_role = conn.execute(
            "SELECT id FROM roles WHERE guild_id=%s AND is_default=true LIMIT 1",
            (guild_id,)
        ).fetchone()
        if default_role:
            conn.execute(
                "INSERT INTO member_roles(guild_id,user_id,role_id) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",
                (guild_id, user["id"], default_role["id"])
            )
        guild = conn.execute("SELECT id,name,color FROM guilds WHERE id=%s", (guild_id,)).fetchone()
    return {"guild": guild}

@app.get("/api/guilds/{guild_id}/roles")
def get_roles(guild_id: int, request: Request):
    user = current_user(request)
    with db() as conn:
        member_permissions(conn, guild_id, user["id"])
        rows = conn.execute(
            "SELECT id,name,color,permissions,is_default FROM roles WHERE guild_id=%s ORDER BY is_default DESC,id",
            (guild_id,)
        ).fetchall()
    return {"roles": rows}

@app.post("/api/guilds/{guild_id}/roles")
def create_role(guild_id: int, data: RoleIn, request: Request):
    user = current_user(request)
    with db() as conn:
        need_permission(conn, guild_id, user["id"], 4)
        role = conn.execute(
            "INSERT INTO roles(guild_id,name,color,permissions) VALUES(%s,%s,%s,%s) "
            "RETURNING id,name,color,permissions,is_default",
            (guild_id, data.name.strip(), data.color, data.permissions)
        ).fetchone()
    return {"role": role}

@app.get("/api/users/search")
def search_users(q: str, request: Request):
    user = current_user(request)
    q = q.strip()[:24]
    if len(q) < 3:
        return {"users": []}
    with db() as conn:
        rows = conn.execute(
            "SELECT id,username FROM users WHERE lower(username) LIKE lower(%s) AND id<>%s "
            "ORDER BY username LIMIT 10",
            ("%" + q + "%", user["id"])
        ).fetchall()
    return {"users": rows}

@app.get("/api/dms")
def list_dms(request: Request):
    user = current_user(request)
    with db() as conn:
        rows = conn.execute(
            "SELECT t.id,CASE WHEN t.user_a=%s THEN b.id ELSE a.id END AS partner_id,"
            "CASE WHEN t.user_a=%s THEN b.username ELSE a.username END AS partner_username,"
            "t.created_at FROM dm_threads t "
            "JOIN users a ON a.id=t.user_a JOIN users b ON b.id=t.user_b "
            "WHERE t.user_a=%s OR t.user_b=%s ORDER BY t.created_at DESC",
            (user["id"], user["id"], user["id"], user["id"])
        ).fetchall()
    return {"threads": rows}

@app.post("/api/dms")
def start_dm(data: DmIn, request: Request):
    user = current_user(request)
    with db() as conn:
        partner = conn.execute(
            "SELECT id,username FROM users WHERE lower(username)=lower(%s)",
            (data.username.strip(),)
        ).fetchone()
        if not partner:
            raise HTTPException(404, "Kullanıcı bulunamadı.")
        if partner["id"] == user["id"]:
            raise HTTPException(400, "Kendine mesaj gönderemezsin.")
        a, b = sorted([user["id"], partner["id"]])
        pair_key = str(a) + ":" + str(b)
        thread = conn.execute(
            "INSERT INTO dm_threads(user_a,user_b,pair_key) VALUES(%s,%s,%s) "
            "ON CONFLICT(pair_key) DO UPDATE SET pair_key=EXCLUDED.pair_key RETURNING id",
            (a, b, pair_key)
        ).fetchone()
    return {"thread_id": thread["id"], "partner": partner}

@app.get("/api/dms/{thread_id}/messages")
def get_dm_messages(thread_id: int, request: Request):
    user = current_user(request)
    with db() as conn:
        thread = conn.execute(
            "SELECT id FROM dm_threads WHERE id=%s AND (user_a=%s OR user_b=%s)",
            (thread_id, user["id"], user["id"])
        ).fetchone()
        if not thread:
            raise HTTPException(403, "Bu özel konuşmaya erişimin yok.")
        rows = conn.execute(
            "SELECT m.id,m.content,m.created_at,m.author_id,u.username FROM dm_messages m "
            "JOIN users u ON u.id=m.author_id WHERE m.thread_id=%s ORDER BY m.id DESC LIMIT 80",
            (thread_id,)
        ).fetchall()
    rows.reverse()
    return {"messages": rows}

@app.post("/api/dms/{thread_id}/messages")
def send_dm(thread_id: int, data: MessageIn, request: Request):
    user = current_user(request)
    content = data.content.strip()
    if not content:
        raise HTTPException(400, "Mesaj boş olamaz.")
    with db() as conn:
        thread = conn.execute(
            "SELECT id FROM dm_threads WHERE id=%s AND (user_a=%s OR user_b=%s)",
            (thread_id, user["id"], user["id"])
        ).fetchone()
        if not thread:
            raise HTTPException(403, "Bu özel konuşmaya erişimin yok.")
        message = conn.execute(
            "INSERT INTO dm_messages(thread_id,author_id,content) VALUES(%s,%s,%s) "
            "RETURNING id,content,created_at,author_id",
            (thread_id, user["id"], content)
        ).fetchone()
        message["username"] = user["username"]
    return {"message": message}

@app.post("/api/channels/{channel_id}/voice-token")
def voice_token(channel_id: int, request: Request):
    user = current_user(request)
    if livekit_api is None or not (LIVEKIT_URL and LIVEKIT_API_KEY and LIVEKIT_API_SECRET):
        raise HTTPException(503, "Sesli odalar için LiveKit sunucu anahtarları henüz Render ortamına eklenmedi.")
    with db() as conn:
        channel = conn.execute(
            "SELECT c.id,c.name,c.guild_id,c.channel_type FROM channels c WHERE c.id=%s",
            (channel_id,)
        ).fetchone()
        if not channel or channel["channel_type"] != "voice":
            raise HTTPException(404, "Ses kanalı bulunamadı.")
        member_permissions(conn, channel["guild_id"], user["id"])
    room_name = "asena-g" + str(channel["guild_id"]) + "-c" + str(channel["id"])
    token = livekit_api.AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET)
    token = token.with_identity("u" + str(user["id"]))
    token = token.with_name(user["username"])
    token = token.with_grants(livekit_api.VideoGrants(
        room_join=True, room=room_name, can_publish=True,
        can_subscribe=True, can_publish_data=True
    ))
    return {"server_url": LIVEKIT_URL, "participant_token": token.to_jwt(), "room_name": room_name}

@app.get("/api/meta")
def meta():
    return {"name": "AsenaFlex", "features": ["accounts", "servers", "channels", "roles", "invites", "messages", "direct-messages", "voice-rooms"]}

@app.exception_handler(HTTPException)
async def http_exception_handler(request, exc):
    return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)

@app.exception_handler(Exception)
async def general_exception_handler(request, exc):
    return JSONResponse({"detail": "Sunucuda beklenmeyen bir hata oluştu."}, status_code=500)
