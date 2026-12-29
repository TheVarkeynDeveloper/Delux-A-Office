import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import pg from "pg";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const app = express();
const { Pool } = pg;
const required = ["DATABASE_URL", "FRONTEND_ORIGIN"];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required environment variable: ${key}`);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 5, idleTimeoutMillis: 30000 });
const origin = process.env.FRONTEND_ORIGIN.replace(/\/$/, "");
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin, methods: ["GET","POST"], allowedHeaders: ["Content-Type","Authorization"] }));
app.use(express.json({ limit: "12kb" }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin." } });
const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");
const makeToken = () => crypto.randomBytes(32).toString("base64url");
const cleanUser = row => ({ id: row.id, username: row.username, email: row.email, createdAt: row.created_at });
async function auth(req, res, next) {
  try {
    const token = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token || token.length > 200) return res.status(401).json({ error: "Oturum bulunamadı." });
    const result = await pool.query("SELECT u.id,u.username,u.email,u.created_at FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()", [hashToken(token)]);
    if (!result.rowCount) return res.status(401).json({ error: "Oturum süresi dolmuş. Tekrar giriş yapın." });
    req.user = cleanUser(result.rows[0]); req.tokenHash = hashToken(token); next();
  } catch (err) { next(err); }
}
app.get("/health", async (_req,res) => { await pool.query("SELECT 1"); res.json({ ok:true, service:"deluxgamehack-api" }); });
app.post("/api/register", authLimiter, async (req,res,next) => {
  try {
    const username = String(req.body?.username || "").trim();
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) return res.status(400).json({ error:"Kullanıcı adı 3-32 karakter olmalı; harf, rakam ve alt çizgi kullanın." });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error:"Geçerli bir e-posta adresi girin." });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ error:"Şifre 10-128 karakter arasında olmalı." });
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query("INSERT INTO users(username,username_norm,email,email_norm,password_hash) VALUES($1,$2,$3,$4,$5) RETURNING id,username,email,created_at", [username,username.toLowerCase(),email,email.toLowerCase(),passwordHash]);
    const token = makeToken();
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [result.rows[0].id,hashToken(token)]);
    res.status(201).json({ token, user:cleanUser(result.rows[0]) });
  } catch (err) { if (err.code === "23505") return res.status(409).json({ error:"Bu kullanıcı adı veya e-posta zaten kayıtlı." }); next(err); }
});
app.post("/api/login", authLimiter, async (req,res,next) => {
  try {
    const identity = String(req.body?.identity || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!identity || !password || identity.length > 254 || password.length > 128) return res.status(400).json({ error:"Kullanıcı adı/e-posta ve şifre gerekli." });
    const result = await pool.query("SELECT id,username,email,password_hash,created_at FROM users WHERE username_norm=$1 OR email_norm=$1 LIMIT 1", [identity]);
    if (!result.rowCount || !(await bcrypt.compare(password,result.rows[0].password_hash))) return res.status(401).json({ error:"Giriş bilgileri hatalı." });
    const row=result.rows[0], token=makeToken();
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [row.id,hashToken(token)]);
    res.json({ token, user:cleanUser(row) });
  } catch(err) { next(err); }
});
app.get("/api/me", auth, (req,res)=>res.json({user:req.user}));
app.post("/api/logout", auth, async (req,res,next)=>{try{await pool.query("DELETE FROM user_sessions WHERE token_hash=$1",[req.tokenHash]);res.json({ok:true});}catch(err){next(err);}});
app.use((err,_req,res,_next)=>{ console.error("API error:",err.message); res.status(500).json({error:"Sunucuda bir hata oluştu. Lütfen daha sonra tekrar deneyin."}); });
const port=Number(process.env.PORT||10000);
app.listen(port,"0.0.0.0",()=>console.log(`DELUX GAME HACK API listening on ${port}`));
