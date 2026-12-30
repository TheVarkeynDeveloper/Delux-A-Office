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
const databaseUrl = new URL(process.env.DATABASE_URL);
databaseUrl.searchParams.set("sslmode", "verify-full");
const pool = new Pool({ connectionString: databaseUrl.toString(), options: "-c search_path=delux_game_hack,public", max: 8, idleTimeoutMillis: 30000 });
const origin = process.env.FRONTEND_ORIGIN.replace(/\/$/, "");
app.disable("x-powered-by");
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin, methods: ["GET","POST","PATCH"], allowedHeaders: ["Content-Type","Authorization"] }));
app.use(express.json({ limit: "24kb" }));
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Çok fazla deneme yapıldı. Biraz sonra tekrar deneyin." } });
const writeLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Çok fazla istek gönderdiniz. Daha sonra tekrar deneyin." } });
const hashToken = token => crypto.createHash("sha256").update(token).digest("hex");
const makeToken = () => crypto.randomBytes(32).toString("base64url");
const encryptionKeyHex = String(process.env.APP_DATA_ENCRYPTION_KEY || "");
if (!/^[a-f0-9]{64}$/i.test(encryptionKeyHex)) throw new Error("APP_DATA_ENCRYPTION_KEY must be set to a 32-byte hexadecimal key.");
const masterDataKey = Buffer.from(encryptionKeyHex, "hex");
const dataEncryptionKey = crypto.createHmac("sha256", masterDataKey).update("delux-data-encryption-v1").digest();
const blindIndexKey = crypto.createHmac("sha256", masterDataKey).update("delux-data-index-v1").digest();
const encryptionReady = dataEncryptionKey.length === 32 && blindIndexKey.length === 32;
const isEncrypted = value => typeof value === "string" && value.startsWith("enc:v1:");
function encryptField(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", dataEncryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(String(value ?? ""), "utf8"), cipher.final()]);
  return "enc:v1:" + iv.toString("base64url") + "." + cipher.getAuthTag().toString("base64url") + "." + encrypted.toString("base64url");
}
function decryptField(value) {
  const stored = String(value ?? "");
  if (!isEncrypted(stored)) return stored;
  const parts = stored.slice(7).split(".");
  if (parts.length !== 3) throw new Error("Encrypted data envelope is malformed.");
  const iv = Buffer.from(parts[0], "base64url"), tag = Buffer.from(parts[1], "base64url"), ciphertext = Buffer.from(parts[2], "base64url");
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Encrypted data envelope has invalid parameters.");
  const decipher = crypto.createDecipheriv("aes-256-gcm", dataEncryptionKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
const blindIndex = value => crypto.createHmac("sha256", blindIndexKey).update(String(value ?? "").trim().toLowerCase()).digest("hex");
const cleanUser = row => ({ id: row.id, username: decryptField(row.username), email: decryptField(row.email), role: row.role || "user", membershipTier: row.membership_tier || "normal", createdAt: row.created_at });
const cleanTicket = row => ({ ...row, subject: decryptField(row.subject), message: decryptField(row.message), admin_reply: decryptField(row.admin_reply) });
const cleanGame = row => ({ id: row.id, slug: row.slug, title: row.title, description: row.description, platform: row.platform, category: row.category, icon: row.icon, status: row.status, version: row.version, sourceUrl: row.source_url, checksum: row.checksum, permissionNote: row.permission_note, createdAt: row.created_at, updatedAt: row.updated_at });
async function auth(req, res, next) {
  try {
    const token = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token || token.length > 200) return res.status(401).json({ error: "Oturum bulunamadı." });
    const result = await pool.query("SELECT u.id,u.username,u.email,u.role,u.membership_tier,u.created_at FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()", [hashToken(token)]);
    if (!result.rowCount) return res.status(401).json({ error: "Oturum süresi dolmuş. Tekrar giriş yapın." });
    req.user = cleanUser(result.rows[0]); req.tokenHash = hashToken(token); next();
  } catch (err) { next(err); }
}
function admin(req,res,next) {
  if (!["admin","founder"].includes(req.user?.role)) return res.status(403).json({ error:"Bu işlem için yönetici yetkisi gerekiyor." });
  next();
}
function founderOnly(req,res,next) {
  if (req.user?.role !== "founder") return res.status(403).json({ error:"Kullanıcı kayıtlarına yalnızca kurucu erişebilir." });
  next();
}
const slugify = value => String(value || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70);
const allowedPlatforms = new Set(["Mobil","PC","Mobil / PC"]);
const allowedStatuses = new Set(["draft","published","archived"]);
async function migratePrivateData() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const users = await client.query("SELECT id,username,username_norm,email,email_norm FROM users ORDER BY id FOR UPDATE");
    for (const row of users.rows) {
      const username = decryptField(row.username), email = decryptField(row.email);
      const storedUsername = isEncrypted(row.username) ? row.username : encryptField(username);
      const storedEmail = isEncrypted(row.email) ? row.email : encryptField(email);
      const usernameIndex = blindIndex(username), emailIndex = blindIndex(email);
      if (storedUsername !== row.username || storedEmail !== row.email || usernameIndex !== row.username_norm || emailIndex !== row.email_norm) {
        await client.query("UPDATE users SET username=$1,username_norm=$2,email=$3,email_norm=$4 WHERE id=$5", [storedUsername,usernameIndex,storedEmail,emailIndex,row.id]);
      }
    }
    const tickets = await client.query("SELECT id,subject,message,admin_reply FROM support_tickets ORDER BY id FOR UPDATE");
    for (const row of tickets.rows) {
      const subject = isEncrypted(row.subject) ? row.subject : encryptField(row.subject);
      const message = isEncrypted(row.message) ? row.message : encryptField(row.message);
      const reply = isEncrypted(row.admin_reply) ? row.admin_reply : encryptField(row.admin_reply);
      if (subject !== row.subject || message !== row.message || reply !== row.admin_reply) {
        await client.query("UPDATE support_tickets SET subject=$1,message=$2,admin_reply=$3 WHERE id=$4", [subject,message,reply,row.id]);
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch {}
    throw err;
  } finally { client.release(); }
}
async function initializeDatabase() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS delux_game_hack;
    CREATE TABLE IF NOT EXISTS users (id BIGSERIAL PRIMARY KEY, username TEXT NOT NULL, username_norm TEXT NOT NULL UNIQUE, email TEXT NOT NULL, email_norm TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, recovery_code_hash TEXT, role TEXT NOT NULL DEFAULT 'user', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    ALTER TABLE users ADD COLUMN IF NOT EXISTS recovery_code_hash TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS membership_tier TEXT NOT NULL DEFAULT 'normal';
    CREATE TABLE IF NOT EXISTS user_sessions (id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE INDEX IF NOT EXISTS user_sessions_expiry_idx ON user_sessions(expires_at);
    CREATE INDEX IF NOT EXISTS user_sessions_user_created_idx ON user_sessions(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS admin_bootstrap_claims (id SMALLINT PRIMARY KEY DEFAULT 1 CHECK(id=1), claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
    CREATE TABLE IF NOT EXISTS vip_invite_claims (id SMALLINT PRIMARY KEY DEFAULT 1 CHECK(id=1), claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), claimed_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL);
    CREATE TABLE IF NOT EXISTS games (
      id BIGSERIAL PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '', platform TEXT NOT NULL DEFAULT 'Mobil / PC',
      category TEXT NOT NULL DEFAULT 'Genel', icon TEXT NOT NULL DEFAULT '🎮',
      status TEXT NOT NULL DEFAULT 'draft', version TEXT NOT NULL DEFAULT '1.0',
      source_url TEXT NOT NULL DEFAULT '', checksum TEXT NOT NULL DEFAULT '',
      permission_note TEXT NOT NULL DEFAULT '', created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS games_status_updated_idx ON games(status,updated_at DESC);
    CREATE TABLE IF NOT EXISTS game_guide_sections (
      id BIGSERIAL PRIMARY KEY, game_slug TEXT NOT NULL REFERENCES games(slug) ON DELETE CASCADE,
      title TEXT NOT NULL, body TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(game_slug,sort_order)
    );
    INSERT INTO games(slug,title,description,platform,category,icon,status,version,permission_note) VALUES
    ('oxide-survival-island','OXIDE: Survival Island','Özgün başlangıç rehberi: hayatta kalma temelleri, kaynak yönetimi, ekipman planlaması ve performans ayarları. İndirilebilir mod dosyası içermez.','Mobil','Hayatta kalma','☣️','published','Rehber 1.0','Özgün bilgilendirici rehber; üçüncü taraf oyun dosyası dağıtımı veya oyun içi müdahale içermez.'),
    ('kingdom-rush','Kingdom Rush','Özgün strateji rehberi: kule yerleşimi, dalga planlaması, kahraman seçimi ve bölüm taktikleri. İndirilebilir mod dosyası içermez.','Mobil / PC','Strateji','🏰','published','Rehber 1.0','Özgün bilgilendirici rehber; üçüncü taraf oyun dosyası dağıtımı veya oyun içi müdahale içermez.')
    ON CONFLICT(slug) DO NOTHING;
    INSERT INTO game_guide_sections(game_slug,title,body,sort_order) VALUES
    ('oxide-survival-island','İlk oturum planı','Haritayı acele etmeden tanı. Güvenli ve kolay erişilen bölgeleri not al; ilk hedefini temel barınma ve düzenli kaynak toplama olarak belirle. Her oturum için küçük bir hedef seçmek ilerlemeyi takip etmeyi kolaylaştırır.',1),
    ('oxide-survival-island','Kaynak ve envanter düzeni','Envanterini sık kullandığın temel ihtiyaçlara göre düzenle. Gereksiz eşyaları taşımak yerine ihtiyaç listesi oluştur; kaynakları tek seferde tüketmek yerine sonraki oturumlar için paylaştır. Üretim tariflerini oyun içi resmi rehberden kontrol et.',2),
    ('oxide-survival-island','Performans ve kontrol ayarları','Cihazına uygun grafik kalitesini seç; kare hızı, dokunmatik hassasiyet ve ses ayarlarını tek tek değiştirerek etkilerini gözlemle. Kontrolleri değiştirdikten sonra güvenli bir alanda alışma süresi ayır.',3),
    ('oxide-survival-island','Hesap ve topluluk güvenliği','Hesap bilgilerini başka oyuncularla paylaşma. Yalnızca oyunun resmi kanallarından edinilen güncellemeleri kullan; kaynağı ve dosya bütünlüğü doğrulanamayan üçüncü taraf paketleri yükleme.',4),
    ('kingdom-rush','Harita ve dalga okuma','Bir bölüme başlamadan önce düşman yollarını ve kavşakları incele. Birden fazla yolun birleştiği noktalar, farklı kule rollerini birlikte kullanmak için elverişli yerler sunar. Her dalganın ardından düzenini yeniden değerlendir.',1),
    ('kingdom-rush','Kule rollerini dengeleme','Tek bir kule türüne bağlı kalma. Alan etkisi, tek hedefe odaklanma, yavaşlatma ve yol üzerinde geciktirme gibi farklı oyun içi rolleri haritanın ihtiyacına göre dengele. Dar geçitlerde kapsama alanlarını üst üste bindirmek verimliliği artırabilir.',2),
    ('kingdom-rush','Kahraman ve yükseltme planı','Kahramanını haritadaki boşlukları kapatacak şekilde konumlandır. Yükseltme puanlarını en sık kullandığın stratejiye göre dağıt; her yükseltmenin maliyetini ve sonraki dalgalara etkisini karşılaştır.',3),
    ('kingdom-rush','Bölüm tekrarından öğrenme','Zorlandığın dalgayı not et ve bir sonraki denemede yalnızca bir değişkeni değiştir. Böylece kule yerleşimi, yükseltme sırası ve kaynak kullanımı arasındaki farkı daha net görebilirsin.',4)
    ON CONFLICT(game_slug,sort_order) DO NOTHING;
    CREATE TABLE IF NOT EXISTS download_events (
      id BIGSERIAL PRIMARY KEY, game_slug TEXT NOT NULL, user_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS download_events_user_idx ON download_events(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS support_tickets (
      id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, subject TEXT NOT NULL,
      message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets(user_id,created_at DESC);
  `);
  await migratePrivateData();
  // Migrate the one-time legacy bootstrap administrator to the permanent Founder role.
  await pool.query(`
    UPDATE users
    SET role='founder'
    WHERE id = (
      SELECT id FROM users WHERE role='admin'
      ORDER BY created_at ASC,id ASC LIMIT 1
    )
    AND EXISTS (SELECT 1 FROM admin_bootstrap_claims WHERE id=1)
    AND NOT EXISTS (SELECT 1 FROM users WHERE role='founder');
  `);
  // Founder is the single VIP account; every other account remains normal by default.
  await pool.query("UPDATE users SET membership_tier='vip' WHERE role='founder' AND membership_tier<>'vip'");
}
app.get("/health", async (_req,res) => {
  const result=await pool.query("SELECT current_database() AS database, current_schema() AS schema, to_regclass('users') IS NOT NULL AS users_ready, to_regclass('games') IS NOT NULL AS games_ready, to_regclass('game_guide_sections') IS NOT NULL AS guides_ready, to_regclass('admin_bootstrap_claims') IS NOT NULL AS admin_setup_ready, to_regclass('vip_invite_claims') IS NOT NULL AS vip_invite_ready, EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='users' AND column_name='recovery_code_hash') AS recovery_ready");
  const row=result.rows[0];
  const membershipReady=await pool.query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='users' AND column_name='membership_tier') AS ready").then(r=>r.rows[0].ready);
  const privacyState=await pool.query("SELECT NOT EXISTS(SELECT 1 FROM users WHERE username NOT LIKE 'enc:v1:%' OR email NOT LIKE 'enc:v1:%' OR username_norm !~ '^[a-f0-9]{64}
});
app.post("/api/register", authLimiter, async (req,res,next) => {
  let client;
  try {
    const username = String(req.body?.username || "").trim();
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");
    const termsAccepted = req.body?.termsAccepted === true;
    if (!termsAccepted) return res.status(400).json({ error:"Kayıt olmak için kullanım koşullarını kabul etmelisiniz." });
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) return res.status(400).json({ error:"Kullanıcı adı 3-32 karakter olmalı; harf, rakam ve alt çizgi kullanın." });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error:"Geçerli bir e-posta adresi girin." });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ error:"Şifre 10-128 karakter arasında olmalı." });
    const passwordHash = await bcrypt.hash(password, 12);
    const recoveryCode = crypto.randomBytes(24).toString("hex").toUpperCase();
    const recoveryHash = hashToken(recoveryCode);
    const token = makeToken();
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_first_admin'))");
    const counts = await client.query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE role IN ('admin','founder'))::int AS admins FROM users");
    let role = "user";
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_vip_invite'))");
    const vipClaim = await client.query("INSERT INTO vip_invite_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
    let membershipTier = vipClaim.rowCount ? "vip" : "normal";
    if (counts.rows[0].total === 0 && counts.rows[0].admins === 0) {
      const claim = await client.query("INSERT INTO admin_bootstrap_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
      if (claim.rowCount) { role = "founder"; membershipTier = "vip"; }
    }
    const result = await client.query("INSERT INTO users(username,username_norm,email,email_norm,password_hash,recovery_code_hash,role,membership_tier) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,username,email,role,membership_tier,created_at", [encryptField(username),blindIndex(username),encryptField(email),blindIndex(email),passwordHash,recoveryHash,role,membershipTier]);
    if (vipClaim.rowCount) await client.query("UPDATE vip_invite_claims SET claimed_user_id=$1 WHERE id=1", [result.rows[0].id]);
    await client.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [result.rows[0].id,hashToken(token)]);
    await client.query("COMMIT");
    res.status(201).json({ token, user:cleanUser(result.rows[0]), firstAdmin:role==="admin"||role==="founder", firstFounder:role==="founder", firstVip:membershipTier==="vip", recoveryCode });
  } catch (err) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    if (err.code === "23505") return res.status(409).json({ error:"Bu kullanıcı adı veya e-posta zaten kayıtlı." });
    next(err);
  } finally { client?.release(); }
});
app.post("/api/login", authLimiter, async (req,res,next) => {
  try {
    const identity = String(req.body?.identity || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!identity || !password || identity.length > 254 || password.length > 128) return res.status(400).json({ error:"Kullanıcı adı/e-posta ve şifre gerekli." });
    const result = await pool.query("SELECT id,username,email,role,membership_tier,password_hash,created_at FROM users WHERE username_norm=$1 OR email_norm=$1 LIMIT 1", [blindIndex(identity)]);
    if (!result.rowCount || !(await bcrypt.compare(password,result.rows[0].password_hash))) return res.status(401).json({ error:"Giriş bilgileri hatalı." });
    const row=result.rows[0], token=makeToken();
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [row.id,hashToken(token)]);
    res.json({ token, user:cleanUser(row) });
  } catch(err) { next(err); }
});
app.post("/api/account/recover",authLimiter,async(req,res,next)=>{
  let client;
  try{
    const identity=String(req.body?.identity||"").trim().toLowerCase();
    const recoveryCode=String(req.body?.recoveryCode||"").replace(/[^a-f0-9]/gi,"").toUpperCase();
    const nextPassword=String(req.body?.newPassword||"");
    if(!identity||identity.length>254||recoveryCode.length!==48||nextPassword.length<10||nextPassword.length>128)
      return res.status(400).json({error:"Hesap bilgilerini, 48 karakterlik kurtarma kodunu ve 10-128 karakterlik yeni şifreyi kontrol edin."});
    const suppliedHash=hashToken(recoveryCode);
    const passwordHash=await bcrypt.hash(nextPassword,12);
    const nextRecoveryCode=crypto.randomBytes(24).toString("hex").toUpperCase();
    const token=makeToken();
    client=await pool.connect();
    await client.query("BEGIN");
    const found=await client.query("SELECT id,username,email,role,membership_tier,created_at,recovery_code_hash FROM users WHERE username_norm=$1 OR email_norm=$1 FOR UPDATE",[blindIndex(identity)]);
    if(!found.rowCount||!found.rows[0].recovery_code_hash){
      await client.query("ROLLBACK");return res.status(401).json({error:"Hesap veya kurtarma kodu doğrulanamadı."});
    }
    const stored=found.rows[0].recovery_code_hash;
    const valid=/^[a-f0-9]{64}$/i.test(stored)&&crypto.timingSafeEqual(Buffer.from(suppliedHash,"hex"),Buffer.from(stored,"hex"));
    if(!valid){await client.query("ROLLBACK");return res.status(401).json({error:"Hesap veya kurtarma kodu doğrulanamadı."});}
    const updated=await client.query("UPDATE users SET password_hash=$1,recovery_code_hash=$2 WHERE id=$3 RETURNING id,username,email,role,membership_tier,created_at",[passwordHash,hashToken(nextRecoveryCode),found.rows[0].id]);
    await client.query("DELETE FROM user_sessions WHERE user_id=$1",[found.rows[0].id]);
    await client.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",[found.rows[0].id,hashToken(token)]);
    await client.query("COMMIT");
    res.json({ok:true,message:"Şifren yenilendi. Eski oturumlar kapatıldı.",token,user:cleanUser(updated.rows[0]),recoveryCode:nextRecoveryCode});
  }catch(err){if(client){try{await client.query("ROLLBACK")}catch{}}next(err);}
  finally{client?.release();}
});
app.post("/api/me/recovery-code",auth,authLimiter,async(req,res,next)=>{
  try{
    const currentPassword=String(req.body?.currentPassword||"");
    const found=await pool.query("SELECT password_hash FROM users WHERE id=$1",[req.user.id]);
    if(!found.rowCount||!(await bcrypt.compare(currentPassword,found.rows[0].password_hash)))return res.status(401).json({error:"Mevcut şifre hatalı."});
    const recoveryCode=crypto.randomBytes(24).toString("hex").toUpperCase();
    await pool.query("UPDATE users SET recovery_code_hash=$1 WHERE id=$2",[hashToken(recoveryCode),req.user.id]);
    res.json({ok:true,recoveryCode,message:"Yeni kurtarma kodu oluşturuldu. Önceki kod artık geçersiz."});
  }catch(err){next(err);}
});
app.get("/api/bootstrap/status",auth,async(req,res,next)=>{
  try{
    const [admins,claim,oldest]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users WHERE role IN ('admin','founder')"),
      pool.query("SELECT COUNT(*)::int AS count FROM admin_bootstrap_claims"),
      pool.query("SELECT id FROM users ORDER BY created_at ASC,id ASC LIMIT 1")
    ]);
    const available=admins.rows[0].count===0&&claim.rows[0].count===0;
    const canClaim=available&&oldest.rowCount>0&&String(oldest.rows[0].id)===String(req.user.id);
    res.json({hasAdmin:admins.rows[0].count>0,claimed:claim.rows[0].count>0,available,canClaim});
  }catch(err){next(err);}
});
app.get("/api/me", auth, (req,res)=>res.json({user:req.user}));
app.post("/api/me/password",auth,authLimiter,async(req,res,next)=>{
  try{
    const current=String(req.body?.currentPassword||""),nextPassword=String(req.body?.newPassword||"");
    if(nextPassword.length<10||nextPassword.length>128)return res.status(400).json({error:"Yeni şifre 10-128 karakter arasında olmalı."});
    const result=await pool.query("SELECT password_hash FROM users WHERE id=$1",[req.user.id]);
    if(!result.rowCount||!(await bcrypt.compare(current,result.rows[0].password_hash)))return res.status(401).json({error:"Mevcut şifre hatalı."});
    const hash=await bcrypt.hash(nextPassword,12);
    await pool.query("UPDATE users SET password_hash=$1 WHERE id=$2",[hash,req.user.id]);
    await pool.query("DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2",[req.user.id,req.tokenHash]);
    res.json({ok:true,message:"Şifren güncellendi. Diğer oturumlar kapatıldı."});
  }catch(err){next(err);}
});
app.post("/api/admin/bootstrap",auth,authLimiter,async(req,res,next)=>{
  let client;
  try{
    client=await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_first_admin'))");
    const admins=await client.query("SELECT COUNT(*)::int AS count FROM users WHERE role IN ('admin','founder')");
    if(admins.rows[0].count>0){await client.query("ROLLBACK");return res.status(409).json({error:"Yönetici kurulumu daha önce tamamlanmış."});}
    const oldest=await client.query("SELECT id FROM users ORDER BY created_at ASC,id ASC LIMIT 1");
    if(!oldest.rowCount||String(oldest.rows[0].id)!==String(req.user.id)){await client.query("ROLLBACK");return res.status(403).json({error:"Yönetici kurulumunu yalnızca ilk kayıtlı hesap tamamlayabilir."});}
    const claimed=await client.query("INSERT INTO admin_bootstrap_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
    if(!claimed.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"Yönetici kurulumu daha önce tamamlanmış."});}
    const updated=await client.query("UPDATE users SET role='founder',membership_tier='vip' WHERE id=$1 RETURNING id,username,email,role,membership_tier,created_at",[req.user.id]);
    await client.query("COMMIT");
    res.json({ok:true,message:"Kurucu (FOUNDER) hesabı oluşturuldu.",user:cleanUser(updated.rows[0])});
  }catch(err){if(client){try{await client.query("ROLLBACK")}catch{}}next(err);}
  finally{client?.release();}
});
app.post("/api/logout", auth, async (req,res,next)=>{try{await pool.query("DELETE FROM user_sessions WHERE token_hash=$1",[req.tokenHash]);res.json({ok:true});}catch(err){next(err);}});
app.get("/api/games", async (req,res,next)=>{
  try {
    const search=String(req.query.q||"").trim().slice(0,80), platform=String(req.query.platform||"").trim();
    const values=[],where=["status='published'"];
    if(search){values.push("%"+search+"%");where.push("(title ILIKE $"+values.length+" OR description ILIKE $"+values.length+" OR category ILIKE $"+values.length+")");}
    if(allowedPlatforms.has(platform)){values.push(platform);where.push("platform=$"+values.length);}
    const result=await pool.query("SELECT * FROM games WHERE "+where.join(" AND ")+" ORDER BY updated_at DESC LIMIT 100",values);
    res.json({games:result.rows.map(cleanGame)});
  }catch(err){next(err);}
});
app.get("/api/games/:slug", async (req,res,next)=>{
  try{
    const result=await pool.query("SELECT * FROM games WHERE slug=$1 AND status='published'",[req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"Oyun bulunamadı."});
    const guide=await pool.query("SELECT title,body,sort_order FROM game_guide_sections WHERE game_slug=$1 ORDER BY sort_order",[req.params.slug]);
    res.json({game:cleanGame(result.rows[0]),sections:guide.rows});
  }catch(err){next(err);}
});
app.post("/api/games/:slug/download",auth,writeLimiter,async(req,res,next)=>{
  try{
    const result=await pool.query("SELECT slug,source_url,status FROM games WHERE slug=$1",[req.params.slug]);
    if(!result.rowCount||result.rows[0].status!=="published")return res.status(404).json({error:"İçerik bulunamadı."});
    if(!result.rows[0].source_url)return res.status(409).json({error:"Bu oyun için henüz indirme bağlantısı eklenmedi."});
    const full=await pool.query("SELECT title,checksum,permission_note FROM games WHERE slug=$1",[req.params.slug]);
    if(!/^[a-f0-9]{64}$/i.test(full.rows[0].checksum||""))return res.status(409).json({error:"İndirme dosyasının SHA-256 kontrol bilgisi hazır değil."});
    if((full.rows[0].permission_note||"").length<12)return res.status(409).json({error:"İçerik izin bilgisi eksik."});
    await pool.query("INSERT INTO download_events(game_slug,user_id) VALUES($1,$2)",[req.params.slug,String(req.user.id)]);
    res.json({url:result.rows[0].source_url,checksum:full.rows[0].checksum,title:full.rows[0].title});
  }catch(err){next(err);}
});
app.get("/api/me/downloads",auth,async(req,res,next)=>{
  try{
    const result=await pool.query("SELECT d.game_slug,d.created_at,g.title FROM download_events d LEFT JOIN games g ON g.slug=d.game_slug WHERE d.user_id=$1 ORDER BY d.created_at DESC LIMIT 100",[String(req.user.id)]);
    res.json({downloads:result.rows});
  }catch(err){next(err);}
});
app.post("/api/support",auth,writeLimiter,async(req,res,next)=>{
  try{
    const subject=String(req.body?.subject||"").trim(),message=String(req.body?.message||"").trim();
    if(subject.length<4||subject.length>120||message.length<10||message.length>4000)return res.status(400).json({error:"Konu 4-120, mesaj 10-4000 karakter olmalı."});
    const result=await pool.query("INSERT INTO support_tickets(user_id,subject,message) VALUES($1,$2,$3) RETURNING id,subject,message,status,created_at",[String(req.user.id),encryptField(subject),encryptField(message)]);
    res.status(201).json({ticket:cleanTicket(result.rows[0])});
  }catch(err){next(err);}
});
app.get("/api/me/tickets",auth,async(req,res,next)=>{
  try{const result=await pool.query("SELECT id,subject,message,status,admin_reply,created_at,updated_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[String(req.user.id)]);res.json({tickets:result.rows.map(cleanTicket)});}
  catch(err){next(err);}
});
app.get("/api/admin/overview",auth,admin,async(req,res,next)=>{
  try{
    const [users,games,tickets,downloads]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users"),
      pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status='published')::int AS published FROM games"),
      pool.query("SELECT COUNT(*) FILTER(WHERE status='open')::int AS open FROM support_tickets"),
      pool.query("SELECT COUNT(*)::int AS count FROM download_events")
    ]);
    res.json({users:users.rows[0].count,games:games.rows[0],openTickets:tickets.rows[0].open,downloads:downloads.rows[0].count});
  }catch(err){next(err);}
});
app.get("/api/admin/users",auth,founderOnly,async(req,res,next)=>{
  try{
    const page=Math.max(1,Math.min(100000,Number.parseInt(req.query.page,10)||1));
    const limit=Math.max(10,Math.min(100,Number.parseInt(req.query.limit,10)||40));
    const q=String(req.query.q||"").trim().slice(0,80);
    const role=String(req.query.role||"").trim();
    const tier=String(req.query.tier||"").trim();
    const values=[],where=[];
    if(q){values.push(blindIndex(q));const index=values.length;values.push(q);const idIndex=values.length;where.push("(u.username_norm=$"+index+" OR u.email_norm=$"+index+" OR u.id::text=$"+idIndex+")");}
    if(["founder","admin","user"].includes(role)){values.push(role);where.push("u.role=$"+values.length);}
    if(["vip","normal"].includes(tier)){values.push(tier);where.push("u.membership_tier=$"+values.length);}
    const whereSql=where.length?" WHERE "+where.join(" AND "):"";
    const countQuery=await pool.query("SELECT COUNT(*)::int AS total FROM users u"+whereSql,values);
    const [summary,rows]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE membership_tier='vip')::int AS vip,COUNT(*) FILTER(WHERE membership_tier='normal' OR membership_tier IS NULL)::int AS normal,COUNT(*) FILTER(WHERE role='founder')::int AS founders FROM users"),
      pool.query(
        "SELECT u.id,u.username,u.email,u.role,u.membership_tier,u.created_at,COALESCE(d.total_downloads,0)::int AS total_downloads,COALESCE(t.total_tickets,0)::int AS total_tickets,COALESCE(t.open_tickets,0)::int AS open_tickets,COALESCE(s.active_sessions,0)::int AS active_sessions,s.last_session_at FROM users u LEFT JOIN (SELECT user_id,COUNT(*)::int AS total_downloads FROM download_events GROUP BY user_id) d ON d.user_id=u.id::text LEFT JOIN (SELECT user_id,COUNT(*)::int AS total_tickets,COUNT(*) FILTER(WHERE status IN ('open','in_progress'))::int AS open_tickets FROM support_tickets GROUP BY user_id) t ON t.user_id=u.id::text LEFT JOIN (SELECT user_id,COUNT(*) FILTER(WHERE expires_at>NOW())::int AS active_sessions,MAX(created_at) AS last_session_at FROM user_sessions GROUP BY user_id) s ON s.user_id=u.id"+whereSql+" ORDER BY u.created_at DESC,u.id DESC LIMIT $"+(values.length+1)+" OFFSET $"+(values.length+2),
        [...values,limit,(page-1)*limit]
      )
    ]);
    const total=countQuery.rows[0].total;
    res.json({users:rows.rows.map(row=>({...row,username:decryptField(row.username),email:decryptField(row.email)})),summary:summary.rows[0],pagination:{page,limit,total,totalPages:Math.max(1,Math.ceil(total/limit))}});
  }catch(err){next(err);}
});
app.get("/api/admin/games",auth,admin,async(req,res,next)=>{
  try{const result=await pool.query("SELECT * FROM games ORDER BY updated_at DESC LIMIT 200");res.json({games:result.rows.map(cleanGame)});}
  catch(err){next(err);}
});
app.post("/api/admin/games",auth,admin,writeLimiter,async(req,res,next)=>{
  try{
    const title=String(req.body?.title||"").trim(),description=String(req.body?.description||"").trim(),platform=String(req.body?.platform||"Mobil / PC"),category=String(req.body?.category||"Genel").trim(),icon=String(req.body?.icon||"🎮").slice(0,12),version=String(req.body?.version||"1.0").slice(0,30),sourceUrl=String(req.body?.sourceUrl||"").trim(),checksum=String(req.body?.checksum||"").trim(),permissionNote=String(req.body?.permissionNote||"").trim(),status=String(req.body?.status||"draft");
    if(title.length<2||title.length>100||description.length>4000||category.length>60||!allowedPlatforms.has(platform)||!allowedStatuses.has(status))return res.status(400).json({error:"Oyun bilgilerini kontrol edin."});
    if(sourceUrl){let u;try{u=new URL(sourceUrl)}catch{return res.status(400).json({error:"İndirme adresi geçersiz."})}if(u.protocol!=="https:")return res.status(400).json({error:"İndirme adresi HTTPS olmalı."});}
    if(status==="published"&&permissionNote.length<12)return res.status(400).json({error:"Yayın için izin/lisans açıklaması zorunludur."});
    if(status==="published"&&sourceUrl&&!/^[a-f0-9]{64}$/i.test(checksum))return res.status(400).json({error:"İndirilebilir içerik yayınlamak için 64 karakterlik SHA-256 özeti zorunludur."});
    const slug=slugify(req.body?.slug||title);if(!slug)return res.status(400).json({error:"Geçerli bir URL adı gerekli."});
    const result=await pool.query("INSERT INTO games(slug,title,description,platform,category,icon,status,version,source_url,checksum,permission_note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(slug) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,platform=EXCLUDED.platform,category=EXCLUDED.category,icon=EXCLUDED.icon,status=EXCLUDED.status,version=EXCLUDED.version,source_url=EXCLUDED.source_url,checksum=EXCLUDED.checksum,permission_note=EXCLUDED.permission_note,updated_at=NOW() RETURNING *",[slug,title,description,platform,category,icon,status,version,sourceUrl,checksum,permissionNote,String(req.user.id)]);
    res.status(201).json({game:cleanGame(result.rows[0])});
  }catch(err){if(err.code==="23505")return res.status(409).json({error:"Bu oyun URL adı zaten kullanılıyor."});next(err);}
});
app.patch("/api/admin/games/:slug",auth,admin,writeLimiter,async(req,res,next)=>{
  try{
    const status=req.body?.status===undefined?null:String(req.body.status);
    const permissionNote=req.body?.permissionNote===undefined?null:String(req.body.permissionNote).trim();
    const sourceUrl=req.body?.sourceUrl===undefined?null:String(req.body.sourceUrl).trim();
    const checksum=req.body?.checksum===undefined?null:String(req.body.checksum).trim();
    if(status!==null&&!allowedStatuses.has(status))return res.status(400).json({error:"Geçersiz yayın durumu."});
    if(status==="published"&&permissionNote===null)return res.status(400).json({error:"Yayın için izin açıklaması gerekiyor."});
    if(status==="published"&&permissionNote.length<12)return res.status(400).json({error:"Yayın için izin/lisans açıklaması zorunludur."});
    if(status==="published"&&sourceUrl&&!/^[a-f0-9]{64}$/i.test(checksum||""))return res.status(400).json({error:"İndirilebilir içerik yayınlamak için 64 karakterlik SHA-256 özeti zorunludur."});
    if(sourceUrl!==null&&sourceUrl){let u;try{u=new URL(sourceUrl)}catch{return res.status(400).json({error:"İndirme adresi geçersiz."})}if(u.protocol!=="https:")return res.status(400).json({error:"İndirme adresi HTTPS olmalı."});}
    const result=await pool.query("UPDATE games SET status=COALESCE($1,status),permission_note=COALESCE($2,permission_note),source_url=COALESCE($3,source_url),checksum=COALESCE($4,checksum),updated_at=NOW() WHERE slug=$5 RETURNING *",[status,permissionNote,sourceUrl,checksum,req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"Oyun bulunamadı."});
    res.json({game:cleanGame(result.rows[0])});
  }catch(err){next(err);}
});
app.patch("/api/admin/tickets/:id",auth,founderOnly,async(req,res,next)=>{
  try{
    const status=String(req.body?.status||"open"),reply=String(req.body?.reply||"").trim();
    if(!["open","in_progress","resolved"].includes(status)||reply.length>4000)return res.status(400).json({error:"Talep durumu veya yanıt geçersiz."});
    const result=await pool.query("UPDATE support_tickets SET status=$1,admin_reply=$2,updated_at=NOW() WHERE id=$3 RETURNING id,status,admin_reply,updated_at",[status,encryptField(reply),req.params.id]);
    if(!result.rowCount)return res.status(404).json({error:"Destek talebi bulunamadı."});
    res.json({ticket:cleanTicket(result.rows[0])});
  }catch(err){next(err);}
});
app.get("/api/admin/tickets",auth,founderOnly,async(req,res,next)=>{
  try{const result=await pool.query("SELECT * FROM support_tickets ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,created_at DESC LIMIT 200");res.json({tickets:result.rows.map(cleanTicket)});}
  catch(err){next(err);}
});
app.use((err,_req,res,_next)=>{console.error("API error:",err.message);res.status(500).json({error:"Sunucuda bir hata oluştu. Lütfen daha sonra tekrar deneyin."});});
const port=Number(process.env.PORT||10000);
initializeDatabase().then(()=>app.listen(port,"0.0.0.0",()=>console.log(`DELUX GAME HACK API listening on ${port}`))).catch(err=>{console.error("Database initialization failed:",err);process.exit(1);});
 OR email_norm !~ '^[a-f0-9]{64}
});
app.post("/api/register", authLimiter, async (req,res,next) => {
  let client;
  try {
    const username = String(req.body?.username || "").trim();
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");
    const termsAccepted = req.body?.termsAccepted === true;
    if (!termsAccepted) return res.status(400).json({ error:"Kayıt olmak için kullanım koşullarını kabul etmelisiniz." });
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) return res.status(400).json({ error:"Kullanıcı adı 3-32 karakter olmalı; harf, rakam ve alt çizgi kullanın." });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error:"Geçerli bir e-posta adresi girin." });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ error:"Şifre 10-128 karakter arasında olmalı." });
    const passwordHash = await bcrypt.hash(password, 12);
    const recoveryCode = crypto.randomBytes(24).toString("hex").toUpperCase();
    const recoveryHash = hashToken(recoveryCode);
    const token = makeToken();
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_first_admin'))");
    const counts = await client.query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE role IN ('admin','founder'))::int AS admins FROM users");
    let role = "user";
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_vip_invite'))");
    const vipClaim = await client.query("INSERT INTO vip_invite_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
    let membershipTier = vipClaim.rowCount ? "vip" : "normal";
    if (counts.rows[0].total === 0 && counts.rows[0].admins === 0) {
      const claim = await client.query("INSERT INTO admin_bootstrap_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
      if (claim.rowCount) { role = "founder"; membershipTier = "vip"; }
    }
    const result = await client.query("INSERT INTO users(username,username_norm,email,email_norm,password_hash,recovery_code_hash,role,membership_tier) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,username,email,role,membership_tier,created_at", [encryptField(username),blindIndex(username),encryptField(email),blindIndex(email),passwordHash,recoveryHash,role,membershipTier]);
    if (vipClaim.rowCount) await client.query("UPDATE vip_invite_claims SET claimed_user_id=$1 WHERE id=1", [result.rows[0].id]);
    await client.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [result.rows[0].id,hashToken(token)]);
    await client.query("COMMIT");
    res.status(201).json({ token, user:cleanUser(result.rows[0]), firstAdmin:role==="admin"||role==="founder", firstFounder:role==="founder", firstVip:membershipTier==="vip", recoveryCode });
  } catch (err) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    if (err.code === "23505") return res.status(409).json({ error:"Bu kullanıcı adı veya e-posta zaten kayıtlı." });
    next(err);
  } finally { client?.release(); }
});
app.post("/api/login", authLimiter, async (req,res,next) => {
  try {
    const identity = String(req.body?.identity || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!identity || !password || identity.length > 254 || password.length > 128) return res.status(400).json({ error:"Kullanıcı adı/e-posta ve şifre gerekli." });
    const result = await pool.query("SELECT id,username,email,role,membership_tier,password_hash,created_at FROM users WHERE username_norm=$1 OR email_norm=$1 LIMIT 1", [blindIndex(identity)]);
    if (!result.rowCount || !(await bcrypt.compare(password,result.rows[0].password_hash))) return res.status(401).json({ error:"Giriş bilgileri hatalı." });
    const row=result.rows[0], token=makeToken();
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [row.id,hashToken(token)]);
    res.json({ token, user:cleanUser(row) });
  } catch(err) { next(err); }
});
app.post("/api/account/recover",authLimiter,async(req,res,next)=>{
  let client;
  try{
    const identity=String(req.body?.identity||"").trim().toLowerCase();
    const recoveryCode=String(req.body?.recoveryCode||"").replace(/[^a-f0-9]/gi,"").toUpperCase();
    const nextPassword=String(req.body?.newPassword||"");
    if(!identity||identity.length>254||recoveryCode.length!==48||nextPassword.length<10||nextPassword.length>128)
      return res.status(400).json({error:"Hesap bilgilerini, 48 karakterlik kurtarma kodunu ve 10-128 karakterlik yeni şifreyi kontrol edin."});
    const suppliedHash=hashToken(recoveryCode);
    const passwordHash=await bcrypt.hash(nextPassword,12);
    const nextRecoveryCode=crypto.randomBytes(24).toString("hex").toUpperCase();
    const token=makeToken();
    client=await pool.connect();
    await client.query("BEGIN");
    const found=await client.query("SELECT id,username,email,role,membership_tier,created_at,recovery_code_hash FROM users WHERE username_norm=$1 OR email_norm=$1 FOR UPDATE",[blindIndex(identity)]);
    if(!found.rowCount||!found.rows[0].recovery_code_hash){
      await client.query("ROLLBACK");return res.status(401).json({error:"Hesap veya kurtarma kodu doğrulanamadı."});
    }
    const stored=found.rows[0].recovery_code_hash;
    const valid=/^[a-f0-9]{64}$/i.test(stored)&&crypto.timingSafeEqual(Buffer.from(suppliedHash,"hex"),Buffer.from(stored,"hex"));
    if(!valid){await client.query("ROLLBACK");return res.status(401).json({error:"Hesap veya kurtarma kodu doğrulanamadı."});}
    const updated=await client.query("UPDATE users SET password_hash=$1,recovery_code_hash=$2 WHERE id=$3 RETURNING id,username,email,role,membership_tier,created_at",[passwordHash,hashToken(nextRecoveryCode),found.rows[0].id]);
    await client.query("DELETE FROM user_sessions WHERE user_id=$1",[found.rows[0].id]);
    await client.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",[found.rows[0].id,hashToken(token)]);
    await client.query("COMMIT");
    res.json({ok:true,message:"Şifren yenilendi. Eski oturumlar kapatıldı.",token,user:cleanUser(updated.rows[0]),recoveryCode:nextRecoveryCode});
  }catch(err){if(client){try{await client.query("ROLLBACK")}catch{}}next(err);}
  finally{client?.release();}
});
app.post("/api/me/recovery-code",auth,authLimiter,async(req,res,next)=>{
  try{
    const currentPassword=String(req.body?.currentPassword||"");
    const found=await pool.query("SELECT password_hash FROM users WHERE id=$1",[req.user.id]);
    if(!found.rowCount||!(await bcrypt.compare(currentPassword,found.rows[0].password_hash)))return res.status(401).json({error:"Mevcut şifre hatalı."});
    const recoveryCode=crypto.randomBytes(24).toString("hex").toUpperCase();
    await pool.query("UPDATE users SET recovery_code_hash=$1 WHERE id=$2",[hashToken(recoveryCode),req.user.id]);
    res.json({ok:true,recoveryCode,message:"Yeni kurtarma kodu oluşturuldu. Önceki kod artık geçersiz."});
  }catch(err){next(err);}
});
app.get("/api/bootstrap/status",auth,async(req,res,next)=>{
  try{
    const [admins,claim,oldest]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users WHERE role IN ('admin','founder')"),
      pool.query("SELECT COUNT(*)::int AS count FROM admin_bootstrap_claims"),
      pool.query("SELECT id FROM users ORDER BY created_at ASC,id ASC LIMIT 1")
    ]);
    const available=admins.rows[0].count===0&&claim.rows[0].count===0;
    const canClaim=available&&oldest.rowCount>0&&String(oldest.rows[0].id)===String(req.user.id);
    res.json({hasAdmin:admins.rows[0].count>0,claimed:claim.rows[0].count>0,available,canClaim});
  }catch(err){next(err);}
});
app.get("/api/me", auth, (req,res)=>res.json({user:req.user}));
app.post("/api/me/password",auth,authLimiter,async(req,res,next)=>{
  try{
    const current=String(req.body?.currentPassword||""),nextPassword=String(req.body?.newPassword||"");
    if(nextPassword.length<10||nextPassword.length>128)return res.status(400).json({error:"Yeni şifre 10-128 karakter arasında olmalı."});
    const result=await pool.query("SELECT password_hash FROM users WHERE id=$1",[req.user.id]);
    if(!result.rowCount||!(await bcrypt.compare(current,result.rows[0].password_hash)))return res.status(401).json({error:"Mevcut şifre hatalı."});
    const hash=await bcrypt.hash(nextPassword,12);
    await pool.query("UPDATE users SET password_hash=$1 WHERE id=$2",[hash,req.user.id]);
    await pool.query("DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2",[req.user.id,req.tokenHash]);
    res.json({ok:true,message:"Şifren güncellendi. Diğer oturumlar kapatıldı."});
  }catch(err){next(err);}
});
app.post("/api/admin/bootstrap",auth,authLimiter,async(req,res,next)=>{
  let client;
  try{
    client=await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_first_admin'))");
    const admins=await client.query("SELECT COUNT(*)::int AS count FROM users WHERE role IN ('admin','founder')");
    if(admins.rows[0].count>0){await client.query("ROLLBACK");return res.status(409).json({error:"Yönetici kurulumu daha önce tamamlanmış."});}
    const oldest=await client.query("SELECT id FROM users ORDER BY created_at ASC,id ASC LIMIT 1");
    if(!oldest.rowCount||String(oldest.rows[0].id)!==String(req.user.id)){await client.query("ROLLBACK");return res.status(403).json({error:"Yönetici kurulumunu yalnızca ilk kayıtlı hesap tamamlayabilir."});}
    const claimed=await client.query("INSERT INTO admin_bootstrap_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
    if(!claimed.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"Yönetici kurulumu daha önce tamamlanmış."});}
    const updated=await client.query("UPDATE users SET role='founder',membership_tier='vip' WHERE id=$1 RETURNING id,username,email,role,membership_tier,created_at",[req.user.id]);
    await client.query("COMMIT");
    res.json({ok:true,message:"Kurucu (FOUNDER) hesabı oluşturuldu.",user:cleanUser(updated.rows[0])});
  }catch(err){if(client){try{await client.query("ROLLBACK")}catch{}}next(err);}
  finally{client?.release();}
});
app.post("/api/logout", auth, async (req,res,next)=>{try{await pool.query("DELETE FROM user_sessions WHERE token_hash=$1",[req.tokenHash]);res.json({ok:true});}catch(err){next(err);}});
app.get("/api/games", async (req,res,next)=>{
  try {
    const search=String(req.query.q||"").trim().slice(0,80), platform=String(req.query.platform||"").trim();
    const values=[],where=["status='published'"];
    if(search){values.push("%"+search+"%");where.push("(title ILIKE $"+values.length+" OR description ILIKE $"+values.length+" OR category ILIKE $"+values.length+")");}
    if(allowedPlatforms.has(platform)){values.push(platform);where.push("platform=$"+values.length);}
    const result=await pool.query("SELECT * FROM games WHERE "+where.join(" AND ")+" ORDER BY updated_at DESC LIMIT 100",values);
    res.json({games:result.rows.map(cleanGame)});
  }catch(err){next(err);}
});
app.get("/api/games/:slug", async (req,res,next)=>{
  try{
    const result=await pool.query("SELECT * FROM games WHERE slug=$1 AND status='published'",[req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"Oyun bulunamadı."});
    const guide=await pool.query("SELECT title,body,sort_order FROM game_guide_sections WHERE game_slug=$1 ORDER BY sort_order",[req.params.slug]);
    res.json({game:cleanGame(result.rows[0]),sections:guide.rows});
  }catch(err){next(err);}
});
app.post("/api/games/:slug/download",auth,writeLimiter,async(req,res,next)=>{
  try{
    const result=await pool.query("SELECT slug,source_url,status FROM games WHERE slug=$1",[req.params.slug]);
    if(!result.rowCount||result.rows[0].status!=="published")return res.status(404).json({error:"İçerik bulunamadı."});
    if(!result.rows[0].source_url)return res.status(409).json({error:"Bu oyun için henüz indirme bağlantısı eklenmedi."});
    const full=await pool.query("SELECT title,checksum,permission_note FROM games WHERE slug=$1",[req.params.slug]);
    if(!/^[a-f0-9]{64}$/i.test(full.rows[0].checksum||""))return res.status(409).json({error:"İndirme dosyasının SHA-256 kontrol bilgisi hazır değil."});
    if((full.rows[0].permission_note||"").length<12)return res.status(409).json({error:"İçerik izin bilgisi eksik."});
    await pool.query("INSERT INTO download_events(game_slug,user_id) VALUES($1,$2)",[req.params.slug,String(req.user.id)]);
    res.json({url:result.rows[0].source_url,checksum:full.rows[0].checksum,title:full.rows[0].title});
  }catch(err){next(err);}
});
app.get("/api/me/downloads",auth,async(req,res,next)=>{
  try{
    const result=await pool.query("SELECT d.game_slug,d.created_at,g.title FROM download_events d LEFT JOIN games g ON g.slug=d.game_slug WHERE d.user_id=$1 ORDER BY d.created_at DESC LIMIT 100",[String(req.user.id)]);
    res.json({downloads:result.rows});
  }catch(err){next(err);}
});
app.post("/api/support",auth,writeLimiter,async(req,res,next)=>{
  try{
    const subject=String(req.body?.subject||"").trim(),message=String(req.body?.message||"").trim();
    if(subject.length<4||subject.length>120||message.length<10||message.length>4000)return res.status(400).json({error:"Konu 4-120, mesaj 10-4000 karakter olmalı."});
    const result=await pool.query("INSERT INTO support_tickets(user_id,subject,message) VALUES($1,$2,$3) RETURNING id,subject,message,status,created_at",[String(req.user.id),encryptField(subject),encryptField(message)]);
    res.status(201).json({ticket:cleanTicket(result.rows[0])});
  }catch(err){next(err);}
});
app.get("/api/me/tickets",auth,async(req,res,next)=>{
  try{const result=await pool.query("SELECT id,subject,message,status,admin_reply,created_at,updated_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[String(req.user.id)]);res.json({tickets:result.rows.map(cleanTicket)});}
  catch(err){next(err);}
});
app.get("/api/admin/overview",auth,admin,async(req,res,next)=>{
  try{
    const [users,games,tickets,downloads]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users"),
      pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status='published')::int AS published FROM games"),
      pool.query("SELECT COUNT(*) FILTER(WHERE status='open')::int AS open FROM support_tickets"),
      pool.query("SELECT COUNT(*)::int AS count FROM download_events")
    ]);
    res.json({users:users.rows[0].count,games:games.rows[0],openTickets:tickets.rows[0].open,downloads:downloads.rows[0].count});
  }catch(err){next(err);}
});
app.get("/api/admin/users",auth,founderOnly,async(req,res,next)=>{
  try{
    const page=Math.max(1,Math.min(100000,Number.parseInt(req.query.page,10)||1));
    const limit=Math.max(10,Math.min(100,Number.parseInt(req.query.limit,10)||40));
    const q=String(req.query.q||"").trim().slice(0,80);
    const role=String(req.query.role||"").trim();
    const tier=String(req.query.tier||"").trim();
    const values=[],where=[];
    if(q){values.push(blindIndex(q));const index=values.length;values.push(q);const idIndex=values.length;where.push("(u.username_norm=$"+index+" OR u.email_norm=$"+index+" OR u.id::text=$"+idIndex+")");}
    if(["founder","admin","user"].includes(role)){values.push(role);where.push("u.role=$"+values.length);}
    if(["vip","normal"].includes(tier)){values.push(tier);where.push("u.membership_tier=$"+values.length);}
    const whereSql=where.length?" WHERE "+where.join(" AND "):"";
    const countQuery=await pool.query("SELECT COUNT(*)::int AS total FROM users u"+whereSql,values);
    const [summary,rows]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE membership_tier='vip')::int AS vip,COUNT(*) FILTER(WHERE membership_tier='normal' OR membership_tier IS NULL)::int AS normal,COUNT(*) FILTER(WHERE role='founder')::int AS founders FROM users"),
      pool.query(
        "SELECT u.id,u.username,u.email,u.role,u.membership_tier,u.created_at,COALESCE(d.total_downloads,0)::int AS total_downloads,COALESCE(t.total_tickets,0)::int AS total_tickets,COALESCE(t.open_tickets,0)::int AS open_tickets,COALESCE(s.active_sessions,0)::int AS active_sessions,s.last_session_at FROM users u LEFT JOIN (SELECT user_id,COUNT(*)::int AS total_downloads FROM download_events GROUP BY user_id) d ON d.user_id=u.id::text LEFT JOIN (SELECT user_id,COUNT(*)::int AS total_tickets,COUNT(*) FILTER(WHERE status IN ('open','in_progress'))::int AS open_tickets FROM support_tickets GROUP BY user_id) t ON t.user_id=u.id::text LEFT JOIN (SELECT user_id,COUNT(*) FILTER(WHERE expires_at>NOW())::int AS active_sessions,MAX(created_at) AS last_session_at FROM user_sessions GROUP BY user_id) s ON s.user_id=u.id"+whereSql+" ORDER BY u.created_at DESC,u.id DESC LIMIT $"+(values.length+1)+" OFFSET $"+(values.length+2),
        [...values,limit,(page-1)*limit]
      )
    ]);
    const total=countQuery.rows[0].total;
    res.json({users:rows.rows.map(row=>({...row,username:decryptField(row.username),email:decryptField(row.email)})),summary:summary.rows[0],pagination:{page,limit,total,totalPages:Math.max(1,Math.ceil(total/limit))}});
  }catch(err){next(err);}
});
app.get("/api/admin/games",auth,admin,async(req,res,next)=>{
  try{const result=await pool.query("SELECT * FROM games ORDER BY updated_at DESC LIMIT 200");res.json({games:result.rows.map(cleanGame)});}
  catch(err){next(err);}
});
app.post("/api/admin/games",auth,admin,writeLimiter,async(req,res,next)=>{
  try{
    const title=String(req.body?.title||"").trim(),description=String(req.body?.description||"").trim(),platform=String(req.body?.platform||"Mobil / PC"),category=String(req.body?.category||"Genel").trim(),icon=String(req.body?.icon||"🎮").slice(0,12),version=String(req.body?.version||"1.0").slice(0,30),sourceUrl=String(req.body?.sourceUrl||"").trim(),checksum=String(req.body?.checksum||"").trim(),permissionNote=String(req.body?.permissionNote||"").trim(),status=String(req.body?.status||"draft");
    if(title.length<2||title.length>100||description.length>4000||category.length>60||!allowedPlatforms.has(platform)||!allowedStatuses.has(status))return res.status(400).json({error:"Oyun bilgilerini kontrol edin."});
    if(sourceUrl){let u;try{u=new URL(sourceUrl)}catch{return res.status(400).json({error:"İndirme adresi geçersiz."})}if(u.protocol!=="https:")return res.status(400).json({error:"İndirme adresi HTTPS olmalı."});}
    if(status==="published"&&permissionNote.length<12)return res.status(400).json({error:"Yayın için izin/lisans açıklaması zorunludur."});
    if(status==="published"&&sourceUrl&&!/^[a-f0-9]{64}$/i.test(checksum))return res.status(400).json({error:"İndirilebilir içerik yayınlamak için 64 karakterlik SHA-256 özeti zorunludur."});
    const slug=slugify(req.body?.slug||title);if(!slug)return res.status(400).json({error:"Geçerli bir URL adı gerekli."});
    const result=await pool.query("INSERT INTO games(slug,title,description,platform,category,icon,status,version,source_url,checksum,permission_note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(slug) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,platform=EXCLUDED.platform,category=EXCLUDED.category,icon=EXCLUDED.icon,status=EXCLUDED.status,version=EXCLUDED.version,source_url=EXCLUDED.source_url,checksum=EXCLUDED.checksum,permission_note=EXCLUDED.permission_note,updated_at=NOW() RETURNING *",[slug,title,description,platform,category,icon,status,version,sourceUrl,checksum,permissionNote,String(req.user.id)]);
    res.status(201).json({game:cleanGame(result.rows[0])});
  }catch(err){if(err.code==="23505")return res.status(409).json({error:"Bu oyun URL adı zaten kullanılıyor."});next(err);}
});
app.patch("/api/admin/games/:slug",auth,admin,writeLimiter,async(req,res,next)=>{
  try{
    const status=req.body?.status===undefined?null:String(req.body.status);
    const permissionNote=req.body?.permissionNote===undefined?null:String(req.body.permissionNote).trim();
    const sourceUrl=req.body?.sourceUrl===undefined?null:String(req.body.sourceUrl).trim();
    const checksum=req.body?.checksum===undefined?null:String(req.body.checksum).trim();
    if(status!==null&&!allowedStatuses.has(status))return res.status(400).json({error:"Geçersiz yayın durumu."});
    if(status==="published"&&permissionNote===null)return res.status(400).json({error:"Yayın için izin açıklaması gerekiyor."});
    if(status==="published"&&permissionNote.length<12)return res.status(400).json({error:"Yayın için izin/lisans açıklaması zorunludur."});
    if(status==="published"&&sourceUrl&&!/^[a-f0-9]{64}$/i.test(checksum||""))return res.status(400).json({error:"İndirilebilir içerik yayınlamak için 64 karakterlik SHA-256 özeti zorunludur."});
    if(sourceUrl!==null&&sourceUrl){let u;try{u=new URL(sourceUrl)}catch{return res.status(400).json({error:"İndirme adresi geçersiz."})}if(u.protocol!=="https:")return res.status(400).json({error:"İndirme adresi HTTPS olmalı."});}
    const result=await pool.query("UPDATE games SET status=COALESCE($1,status),permission_note=COALESCE($2,permission_note),source_url=COALESCE($3,source_url),checksum=COALESCE($4,checksum),updated_at=NOW() WHERE slug=$5 RETURNING *",[status,permissionNote,sourceUrl,checksum,req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"Oyun bulunamadı."});
    res.json({game:cleanGame(result.rows[0])});
  }catch(err){next(err);}
});
app.patch("/api/admin/tickets/:id",auth,founderOnly,async(req,res,next)=>{
  try{
    const status=String(req.body?.status||"open"),reply=String(req.body?.reply||"").trim();
    if(!["open","in_progress","resolved"].includes(status)||reply.length>4000)return res.status(400).json({error:"Talep durumu veya yanıt geçersiz."});
    const result=await pool.query("UPDATE support_tickets SET status=$1,admin_reply=$2,updated_at=NOW() WHERE id=$3 RETURNING id,status,admin_reply,updated_at",[status,encryptField(reply),req.params.id]);
    if(!result.rowCount)return res.status(404).json({error:"Destek talebi bulunamadı."});
    res.json({ticket:cleanTicket(result.rows[0])});
  }catch(err){next(err);}
});
app.get("/api/admin/tickets",auth,founderOnly,async(req,res,next)=>{
  try{const result=await pool.query("SELECT * FROM support_tickets ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,created_at DESC LIMIT 200");res.json({tickets:result.rows.map(cleanTicket)});}
  catch(err){next(err);}
});
app.use((err,_req,res,_next)=>{console.error("API error:",err.message);res.status(500).json({error:"Sunucuda bir hata oluştu. Lütfen daha sonra tekrar deneyin."});});
const port=Number(process.env.PORT||10000);
initializeDatabase().then(()=>app.listen(port,"0.0.0.0",()=>console.log(`DELUX GAME HACK API listening on ${port}`))).catch(err=>{console.error("Database initialization failed:",err);process.exit(1);});
) AS users_encrypted, NOT EXISTS(SELECT 1 FROM support_tickets WHERE subject NOT LIKE 'enc:v1:%' OR message NOT LIKE 'enc:v1:%' OR admin_reply NOT LIKE 'enc:v1:%') AS tickets_encrypted, NOT EXISTS(SELECT 1 FROM users WHERE password_hash NOT LIKE '$2%') AS passwords_hashed");
  const privacyMigrationReady=privacyState.rows[0].users_encrypted&&privacyState.rows[0].tickets_encrypted&&privacyState.rows[0].passwords_hashed;
  const ready=row.users_ready&&row.games_ready&&row.guides_ready&&row.admin_setup_ready&&row.vip_invite_ready&&row.recovery_ready&&membershipReady&&encryptionReady&&privacyMigrationReady;
  res.status(ready?200:503).json({ ok:ready, service:"deluxgamehack-api", database:"connected", schema:row.schema, usersReady:row.users_ready, gamesReady:row.games_ready, guidesReady:row.guides_ready, adminSetupReady:row.admin_setup_ready, vipInviteReady:row.vip_invite_ready, recoveryReady:row.recovery_ready, membershipReady, encryptionReady, privacyMigrationReady });
});
app.post("/api/register", authLimiter, async (req,res,next) => {
  let client;
  try {
    const username = String(req.body?.username || "").trim();
    const email = String(req.body?.email || "").trim();
    const password = String(req.body?.password || "");
    const termsAccepted = req.body?.termsAccepted === true;
    if (!termsAccepted) return res.status(400).json({ error:"Kayıt olmak için kullanım koşullarını kabul etmelisiniz." });
    if (!/^[a-zA-Z0-9_]{3,32}$/.test(username)) return res.status(400).json({ error:"Kullanıcı adı 3-32 karakter olmalı; harf, rakam ve alt çizgi kullanın." });
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error:"Geçerli bir e-posta adresi girin." });
    if (password.length < 10 || password.length > 128) return res.status(400).json({ error:"Şifre 10-128 karakter arasında olmalı." });
    const passwordHash = await bcrypt.hash(password, 12);
    const recoveryCode = crypto.randomBytes(24).toString("hex").toUpperCase();
    const recoveryHash = hashToken(recoveryCode);
    const token = makeToken();
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_first_admin'))");
    const counts = await client.query("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE role IN ('admin','founder'))::int AS admins FROM users");
    let role = "user";
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_vip_invite'))");
    const vipClaim = await client.query("INSERT INTO vip_invite_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
    let membershipTier = vipClaim.rowCount ? "vip" : "normal";
    if (counts.rows[0].total === 0 && counts.rows[0].admins === 0) {
      const claim = await client.query("INSERT INTO admin_bootstrap_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
      if (claim.rowCount) { role = "founder"; membershipTier = "vip"; }
    }
    const result = await client.query("INSERT INTO users(username,username_norm,email,email_norm,password_hash,recovery_code_hash,role,membership_tier) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,username,email,role,membership_tier,created_at", [encryptField(username),blindIndex(username),encryptField(email),blindIndex(email),passwordHash,recoveryHash,role,membershipTier]);
    if (vipClaim.rowCount) await client.query("UPDATE vip_invite_claims SET claimed_user_id=$1 WHERE id=1", [result.rows[0].id]);
    await client.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [result.rows[0].id,hashToken(token)]);
    await client.query("COMMIT");
    res.status(201).json({ token, user:cleanUser(result.rows[0]), firstAdmin:role==="admin"||role==="founder", firstFounder:role==="founder", firstVip:membershipTier==="vip", recoveryCode });
  } catch (err) {
    if (client) { try { await client.query("ROLLBACK"); } catch {} }
    if (err.code === "23505") return res.status(409).json({ error:"Bu kullanıcı adı veya e-posta zaten kayıtlı." });
    next(err);
  } finally { client?.release(); }
});
app.post("/api/login", authLimiter, async (req,res,next) => {
  try {
    const identity = String(req.body?.identity || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!identity || !password || identity.length > 254 || password.length > 128) return res.status(400).json({ error:"Kullanıcı adı/e-posta ve şifre gerekli." });
    const result = await pool.query("SELECT id,username,email,role,membership_tier,password_hash,created_at FROM users WHERE username_norm=$1 OR email_norm=$1 LIMIT 1", [blindIndex(identity)]);
    if (!result.rowCount || !(await bcrypt.compare(password,result.rows[0].password_hash))) return res.status(401).json({ error:"Giriş bilgileri hatalı." });
    const row=result.rows[0], token=makeToken();
    await pool.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')", [row.id,hashToken(token)]);
    res.json({ token, user:cleanUser(row) });
  } catch(err) { next(err); }
});
app.post("/api/account/recover",authLimiter,async(req,res,next)=>{
  let client;
  try{
    const identity=String(req.body?.identity||"").trim().toLowerCase();
    const recoveryCode=String(req.body?.recoveryCode||"").replace(/[^a-f0-9]/gi,"").toUpperCase();
    const nextPassword=String(req.body?.newPassword||"");
    if(!identity||identity.length>254||recoveryCode.length!==48||nextPassword.length<10||nextPassword.length>128)
      return res.status(400).json({error:"Hesap bilgilerini, 48 karakterlik kurtarma kodunu ve 10-128 karakterlik yeni şifreyi kontrol edin."});
    const suppliedHash=hashToken(recoveryCode);
    const passwordHash=await bcrypt.hash(nextPassword,12);
    const nextRecoveryCode=crypto.randomBytes(24).toString("hex").toUpperCase();
    const token=makeToken();
    client=await pool.connect();
    await client.query("BEGIN");
    const found=await client.query("SELECT id,username,email,role,membership_tier,created_at,recovery_code_hash FROM users WHERE username_norm=$1 OR email_norm=$1 FOR UPDATE",[blindIndex(identity)]);
    if(!found.rowCount||!found.rows[0].recovery_code_hash){
      await client.query("ROLLBACK");return res.status(401).json({error:"Hesap veya kurtarma kodu doğrulanamadı."});
    }
    const stored=found.rows[0].recovery_code_hash;
    const valid=/^[a-f0-9]{64}$/i.test(stored)&&crypto.timingSafeEqual(Buffer.from(suppliedHash,"hex"),Buffer.from(stored,"hex"));
    if(!valid){await client.query("ROLLBACK");return res.status(401).json({error:"Hesap veya kurtarma kodu doğrulanamadı."});}
    const updated=await client.query("UPDATE users SET password_hash=$1,recovery_code_hash=$2 WHERE id=$3 RETURNING id,username,email,role,membership_tier,created_at",[passwordHash,hashToken(nextRecoveryCode),found.rows[0].id]);
    await client.query("DELETE FROM user_sessions WHERE user_id=$1",[found.rows[0].id]);
    await client.query("INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '7 days')",[found.rows[0].id,hashToken(token)]);
    await client.query("COMMIT");
    res.json({ok:true,message:"Şifren yenilendi. Eski oturumlar kapatıldı.",token,user:cleanUser(updated.rows[0]),recoveryCode:nextRecoveryCode});
  }catch(err){if(client){try{await client.query("ROLLBACK")}catch{}}next(err);}
  finally{client?.release();}
});
app.post("/api/me/recovery-code",auth,authLimiter,async(req,res,next)=>{
  try{
    const currentPassword=String(req.body?.currentPassword||"");
    const found=await pool.query("SELECT password_hash FROM users WHERE id=$1",[req.user.id]);
    if(!found.rowCount||!(await bcrypt.compare(currentPassword,found.rows[0].password_hash)))return res.status(401).json({error:"Mevcut şifre hatalı."});
    const recoveryCode=crypto.randomBytes(24).toString("hex").toUpperCase();
    await pool.query("UPDATE users SET recovery_code_hash=$1 WHERE id=$2",[hashToken(recoveryCode),req.user.id]);
    res.json({ok:true,recoveryCode,message:"Yeni kurtarma kodu oluşturuldu. Önceki kod artık geçersiz."});
  }catch(err){next(err);}
});
app.get("/api/bootstrap/status",auth,async(req,res,next)=>{
  try{
    const [admins,claim,oldest]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users WHERE role IN ('admin','founder')"),
      pool.query("SELECT COUNT(*)::int AS count FROM admin_bootstrap_claims"),
      pool.query("SELECT id FROM users ORDER BY created_at ASC,id ASC LIMIT 1")
    ]);
    const available=admins.rows[0].count===0&&claim.rows[0].count===0;
    const canClaim=available&&oldest.rowCount>0&&String(oldest.rows[0].id)===String(req.user.id);
    res.json({hasAdmin:admins.rows[0].count>0,claimed:claim.rows[0].count>0,available,canClaim});
  }catch(err){next(err);}
});
app.get("/api/me", auth, (req,res)=>res.json({user:req.user}));
app.post("/api/me/password",auth,authLimiter,async(req,res,next)=>{
  try{
    const current=String(req.body?.currentPassword||""),nextPassword=String(req.body?.newPassword||"");
    if(nextPassword.length<10||nextPassword.length>128)return res.status(400).json({error:"Yeni şifre 10-128 karakter arasında olmalı."});
    const result=await pool.query("SELECT password_hash FROM users WHERE id=$1",[req.user.id]);
    if(!result.rowCount||!(await bcrypt.compare(current,result.rows[0].password_hash)))return res.status(401).json({error:"Mevcut şifre hatalı."});
    const hash=await bcrypt.hash(nextPassword,12);
    await pool.query("UPDATE users SET password_hash=$1 WHERE id=$2",[hash,req.user.id]);
    await pool.query("DELETE FROM user_sessions WHERE user_id=$1 AND token_hash<>$2",[req.user.id,req.tokenHash]);
    res.json({ok:true,message:"Şifren güncellendi. Diğer oturumlar kapatıldı."});
  }catch(err){next(err);}
});
app.post("/api/admin/bootstrap",auth,authLimiter,async(req,res,next)=>{
  let client;
  try{
    client=await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('delux_game_hack_first_admin'))");
    const admins=await client.query("SELECT COUNT(*)::int AS count FROM users WHERE role IN ('admin','founder')");
    if(admins.rows[0].count>0){await client.query("ROLLBACK");return res.status(409).json({error:"Yönetici kurulumu daha önce tamamlanmış."});}
    const oldest=await client.query("SELECT id FROM users ORDER BY created_at ASC,id ASC LIMIT 1");
    if(!oldest.rowCount||String(oldest.rows[0].id)!==String(req.user.id)){await client.query("ROLLBACK");return res.status(403).json({error:"Yönetici kurulumunu yalnızca ilk kayıtlı hesap tamamlayabilir."});}
    const claimed=await client.query("INSERT INTO admin_bootstrap_claims(id) VALUES(1) ON CONFLICT DO NOTHING RETURNING id");
    if(!claimed.rowCount){await client.query("ROLLBACK");return res.status(409).json({error:"Yönetici kurulumu daha önce tamamlanmış."});}
    const updated=await client.query("UPDATE users SET role='founder',membership_tier='vip' WHERE id=$1 RETURNING id,username,email,role,membership_tier,created_at",[req.user.id]);
    await client.query("COMMIT");
    res.json({ok:true,message:"Kurucu (FOUNDER) hesabı oluşturuldu.",user:cleanUser(updated.rows[0])});
  }catch(err){if(client){try{await client.query("ROLLBACK")}catch{}}next(err);}
  finally{client?.release();}
});
app.post("/api/logout", auth, async (req,res,next)=>{try{await pool.query("DELETE FROM user_sessions WHERE token_hash=$1",[req.tokenHash]);res.json({ok:true});}catch(err){next(err);}});
app.get("/api/games", async (req,res,next)=>{
  try {
    const search=String(req.query.q||"").trim().slice(0,80), platform=String(req.query.platform||"").trim();
    const values=[],where=["status='published'"];
    if(search){values.push("%"+search+"%");where.push("(title ILIKE $"+values.length+" OR description ILIKE $"+values.length+" OR category ILIKE $"+values.length+")");}
    if(allowedPlatforms.has(platform)){values.push(platform);where.push("platform=$"+values.length);}
    const result=await pool.query("SELECT * FROM games WHERE "+where.join(" AND ")+" ORDER BY updated_at DESC LIMIT 100",values);
    res.json({games:result.rows.map(cleanGame)});
  }catch(err){next(err);}
});
app.get("/api/games/:slug", async (req,res,next)=>{
  try{
    const result=await pool.query("SELECT * FROM games WHERE slug=$1 AND status='published'",[req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"Oyun bulunamadı."});
    const guide=await pool.query("SELECT title,body,sort_order FROM game_guide_sections WHERE game_slug=$1 ORDER BY sort_order",[req.params.slug]);
    res.json({game:cleanGame(result.rows[0]),sections:guide.rows});
  }catch(err){next(err);}
});
app.post("/api/games/:slug/download",auth,writeLimiter,async(req,res,next)=>{
  try{
    const result=await pool.query("SELECT slug,source_url,status FROM games WHERE slug=$1",[req.params.slug]);
    if(!result.rowCount||result.rows[0].status!=="published")return res.status(404).json({error:"İçerik bulunamadı."});
    if(!result.rows[0].source_url)return res.status(409).json({error:"Bu oyun için henüz indirme bağlantısı eklenmedi."});
    const full=await pool.query("SELECT title,checksum,permission_note FROM games WHERE slug=$1",[req.params.slug]);
    if(!/^[a-f0-9]{64}$/i.test(full.rows[0].checksum||""))return res.status(409).json({error:"İndirme dosyasının SHA-256 kontrol bilgisi hazır değil."});
    if((full.rows[0].permission_note||"").length<12)return res.status(409).json({error:"İçerik izin bilgisi eksik."});
    await pool.query("INSERT INTO download_events(game_slug,user_id) VALUES($1,$2)",[req.params.slug,String(req.user.id)]);
    res.json({url:result.rows[0].source_url,checksum:full.rows[0].checksum,title:full.rows[0].title});
  }catch(err){next(err);}
});
app.get("/api/me/downloads",auth,async(req,res,next)=>{
  try{
    const result=await pool.query("SELECT d.game_slug,d.created_at,g.title FROM download_events d LEFT JOIN games g ON g.slug=d.game_slug WHERE d.user_id=$1 ORDER BY d.created_at DESC LIMIT 100",[String(req.user.id)]);
    res.json({downloads:result.rows});
  }catch(err){next(err);}
});
app.post("/api/support",auth,writeLimiter,async(req,res,next)=>{
  try{
    const subject=String(req.body?.subject||"").trim(),message=String(req.body?.message||"").trim();
    if(subject.length<4||subject.length>120||message.length<10||message.length>4000)return res.status(400).json({error:"Konu 4-120, mesaj 10-4000 karakter olmalı."});
    const result=await pool.query("INSERT INTO support_tickets(user_id,subject,message) VALUES($1,$2,$3) RETURNING id,subject,message,status,created_at",[String(req.user.id),encryptField(subject),encryptField(message)]);
    res.status(201).json({ticket:cleanTicket(result.rows[0])});
  }catch(err){next(err);}
});
app.get("/api/me/tickets",auth,async(req,res,next)=>{
  try{const result=await pool.query("SELECT id,subject,message,status,admin_reply,created_at,updated_at FROM support_tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50",[String(req.user.id)]);res.json({tickets:result.rows.map(cleanTicket)});}
  catch(err){next(err);}
});
app.get("/api/admin/overview",auth,admin,async(req,res,next)=>{
  try{
    const [users,games,tickets,downloads]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS count FROM users"),
      pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status='published')::int AS published FROM games"),
      pool.query("SELECT COUNT(*) FILTER(WHERE status='open')::int AS open FROM support_tickets"),
      pool.query("SELECT COUNT(*)::int AS count FROM download_events")
    ]);
    res.json({users:users.rows[0].count,games:games.rows[0],openTickets:tickets.rows[0].open,downloads:downloads.rows[0].count});
  }catch(err){next(err);}
});
app.get("/api/admin/users",auth,founderOnly,async(req,res,next)=>{
  try{
    const page=Math.max(1,Math.min(100000,Number.parseInt(req.query.page,10)||1));
    const limit=Math.max(10,Math.min(100,Number.parseInt(req.query.limit,10)||40));
    const q=String(req.query.q||"").trim().slice(0,80);
    const role=String(req.query.role||"").trim();
    const tier=String(req.query.tier||"").trim();
    const values=[],where=[];
    if(q){values.push(blindIndex(q));const index=values.length;values.push(q);const idIndex=values.length;where.push("(u.username_norm=$"+index+" OR u.email_norm=$"+index+" OR u.id::text=$"+idIndex+")");}
    if(["founder","admin","user"].includes(role)){values.push(role);where.push("u.role=$"+values.length);}
    if(["vip","normal"].includes(tier)){values.push(tier);where.push("u.membership_tier=$"+values.length);}
    const whereSql=where.length?" WHERE "+where.join(" AND "):"";
    const countQuery=await pool.query("SELECT COUNT(*)::int AS total FROM users u"+whereSql,values);
    const [summary,rows]=await Promise.all([
      pool.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE membership_tier='vip')::int AS vip,COUNT(*) FILTER(WHERE membership_tier='normal' OR membership_tier IS NULL)::int AS normal,COUNT(*) FILTER(WHERE role='founder')::int AS founders FROM users"),
      pool.query(
        "SELECT u.id,u.username,u.email,u.role,u.membership_tier,u.created_at,COALESCE(d.total_downloads,0)::int AS total_downloads,COALESCE(t.total_tickets,0)::int AS total_tickets,COALESCE(t.open_tickets,0)::int AS open_tickets,COALESCE(s.active_sessions,0)::int AS active_sessions,s.last_session_at FROM users u LEFT JOIN (SELECT user_id,COUNT(*)::int AS total_downloads FROM download_events GROUP BY user_id) d ON d.user_id=u.id::text LEFT JOIN (SELECT user_id,COUNT(*)::int AS total_tickets,COUNT(*) FILTER(WHERE status IN ('open','in_progress'))::int AS open_tickets FROM support_tickets GROUP BY user_id) t ON t.user_id=u.id::text LEFT JOIN (SELECT user_id,COUNT(*) FILTER(WHERE expires_at>NOW())::int AS active_sessions,MAX(created_at) AS last_session_at FROM user_sessions GROUP BY user_id) s ON s.user_id=u.id"+whereSql+" ORDER BY u.created_at DESC,u.id DESC LIMIT $"+(values.length+1)+" OFFSET $"+(values.length+2),
        [...values,limit,(page-1)*limit]
      )
    ]);
    const total=countQuery.rows[0].total;
    res.json({users:rows.rows.map(row=>({...row,username:decryptField(row.username),email:decryptField(row.email)})),summary:summary.rows[0],pagination:{page,limit,total,totalPages:Math.max(1,Math.ceil(total/limit))}});
  }catch(err){next(err);}
});
app.get("/api/admin/games",auth,admin,async(req,res,next)=>{
  try{const result=await pool.query("SELECT * FROM games ORDER BY updated_at DESC LIMIT 200");res.json({games:result.rows.map(cleanGame)});}
  catch(err){next(err);}
});
app.post("/api/admin/games",auth,admin,writeLimiter,async(req,res,next)=>{
  try{
    const title=String(req.body?.title||"").trim(),description=String(req.body?.description||"").trim(),platform=String(req.body?.platform||"Mobil / PC"),category=String(req.body?.category||"Genel").trim(),icon=String(req.body?.icon||"🎮").slice(0,12),version=String(req.body?.version||"1.0").slice(0,30),sourceUrl=String(req.body?.sourceUrl||"").trim(),checksum=String(req.body?.checksum||"").trim(),permissionNote=String(req.body?.permissionNote||"").trim(),status=String(req.body?.status||"draft");
    if(title.length<2||title.length>100||description.length>4000||category.length>60||!allowedPlatforms.has(platform)||!allowedStatuses.has(status))return res.status(400).json({error:"Oyun bilgilerini kontrol edin."});
    if(sourceUrl){let u;try{u=new URL(sourceUrl)}catch{return res.status(400).json({error:"İndirme adresi geçersiz."})}if(u.protocol!=="https:")return res.status(400).json({error:"İndirme adresi HTTPS olmalı."});}
    if(status==="published"&&permissionNote.length<12)return res.status(400).json({error:"Yayın için izin/lisans açıklaması zorunludur."});
    if(status==="published"&&sourceUrl&&!/^[a-f0-9]{64}$/i.test(checksum))return res.status(400).json({error:"İndirilebilir içerik yayınlamak için 64 karakterlik SHA-256 özeti zorunludur."});
    const slug=slugify(req.body?.slug||title);if(!slug)return res.status(400).json({error:"Geçerli bir URL adı gerekli."});
    const result=await pool.query("INSERT INTO games(slug,title,description,platform,category,icon,status,version,source_url,checksum,permission_note,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(slug) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,platform=EXCLUDED.platform,category=EXCLUDED.category,icon=EXCLUDED.icon,status=EXCLUDED.status,version=EXCLUDED.version,source_url=EXCLUDED.source_url,checksum=EXCLUDED.checksum,permission_note=EXCLUDED.permission_note,updated_at=NOW() RETURNING *",[slug,title,description,platform,category,icon,status,version,sourceUrl,checksum,permissionNote,String(req.user.id)]);
    res.status(201).json({game:cleanGame(result.rows[0])});
  }catch(err){if(err.code==="23505")return res.status(409).json({error:"Bu oyun URL adı zaten kullanılıyor."});next(err);}
});
app.patch("/api/admin/games/:slug",auth,admin,writeLimiter,async(req,res,next)=>{
  try{
    const status=req.body?.status===undefined?null:String(req.body.status);
    const permissionNote=req.body?.permissionNote===undefined?null:String(req.body.permissionNote).trim();
    const sourceUrl=req.body?.sourceUrl===undefined?null:String(req.body.sourceUrl).trim();
    const checksum=req.body?.checksum===undefined?null:String(req.body.checksum).trim();
    if(status!==null&&!allowedStatuses.has(status))return res.status(400).json({error:"Geçersiz yayın durumu."});
    if(status==="published"&&permissionNote===null)return res.status(400).json({error:"Yayın için izin açıklaması gerekiyor."});
    if(status==="published"&&permissionNote.length<12)return res.status(400).json({error:"Yayın için izin/lisans açıklaması zorunludur."});
    if(status==="published"&&sourceUrl&&!/^[a-f0-9]{64}$/i.test(checksum||""))return res.status(400).json({error:"İndirilebilir içerik yayınlamak için 64 karakterlik SHA-256 özeti zorunludur."});
    if(sourceUrl!==null&&sourceUrl){let u;try{u=new URL(sourceUrl)}catch{return res.status(400).json({error:"İndirme adresi geçersiz."})}if(u.protocol!=="https:")return res.status(400).json({error:"İndirme adresi HTTPS olmalı."});}
    const result=await pool.query("UPDATE games SET status=COALESCE($1,status),permission_note=COALESCE($2,permission_note),source_url=COALESCE($3,source_url),checksum=COALESCE($4,checksum),updated_at=NOW() WHERE slug=$5 RETURNING *",[status,permissionNote,sourceUrl,checksum,req.params.slug]);
    if(!result.rowCount)return res.status(404).json({error:"Oyun bulunamadı."});
    res.json({game:cleanGame(result.rows[0])});
  }catch(err){next(err);}
});
app.patch("/api/admin/tickets/:id",auth,founderOnly,async(req,res,next)=>{
  try{
    const status=String(req.body?.status||"open"),reply=String(req.body?.reply||"").trim();
    if(!["open","in_progress","resolved"].includes(status)||reply.length>4000)return res.status(400).json({error:"Talep durumu veya yanıt geçersiz."});
    const result=await pool.query("UPDATE support_tickets SET status=$1,admin_reply=$2,updated_at=NOW() WHERE id=$3 RETURNING id,status,admin_reply,updated_at",[status,encryptField(reply),req.params.id]);
    if(!result.rowCount)return res.status(404).json({error:"Destek talebi bulunamadı."});
    res.json({ticket:cleanTicket(result.rows[0])});
  }catch(err){next(err);}
});
app.get("/api/admin/tickets",auth,founderOnly,async(req,res,next)=>{
  try{const result=await pool.query("SELECT * FROM support_tickets ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,created_at DESC LIMIT 200");res.json({tickets:result.rows.map(cleanTicket)});}
  catch(err){next(err);}
});
app.use((err,_req,res,_next)=>{console.error("API error:",err.message);res.status(500).json({error:"Sunucuda bir hata oluştu. Lütfen daha sonra tekrar deneyin."});});
const port=Number(process.env.PORT||10000);
initializeDatabase().then(()=>app.listen(port,"0.0.0.0",()=>console.log(`DELUX GAME HACK API listening on ${port}`))).catch(err=>{console.error("Database initialization failed:",err);process.exit(1);});
