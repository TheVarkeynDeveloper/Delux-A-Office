import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, Check, CheckCircle2, ChevronRight,
  CircleHelp, Clipboard, Code2, Cpu, Crosshair, Crown, Download, ExternalLink, FileCode2, FolderOpen,
  Gauge, Globe2, HardDrive, LayoutDashboard, LockKeyhole, Menu, Network, Plus,
  RefreshCw, Search, Shield, ShieldCheck, SlidersHorizontal, Terminal, Trash2, UserRound, X, Zap
} from "lucide-react";
import "./style.css";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "https://deluxhacktools-api.onrender.com";
const STORAGE = {
  notes: "dht.network.notes.v1",
  mods: "dht.mods.v1",
  crosshair: "dht.crosshair.v1"
};

const TOOLS = [
  { id: "sentinel", name: "HIRA SENTINEL", category: "Güvenlik", type: "ONLINE", icon: ShieldCheck, description: "Yetkili olduğun web sitelerinde GET tabanlı, pasif güvenlik başlığı ve TLS kontrolü." },
  { id: "headers", name: "HTTP Header Inspector", category: "Güvenlik", type: "ONLINE", icon: Globe2, description: "HTTP yanıt durumunu, güvenlik başlıklarını ve yönlendirme bilgisini incele." },
  { id: "network", name: "Local Network Notes", category: "Ağ", type: "LOCAL", icon: Network, description: "Kendi ağındaki cihazları manuel olarak envantere kaydet. Ağ taraması yapmaz." },
  { id: "fps", name: "FPS Overlay Demo", category: "Oyun", type: "LOCAL", icon: Gauge, description: "Tarayıcı içindeki FPS göstergesini canlı önizle ve görünümünü ayarla." },
  { id: "crosshair", name: "Crosshair Studio", category: "Oyun", type: "LOCAL", icon: Crosshair, description: "Nişangâh tasarla, renk ve ölçüleri ayarla, PNG olarak dışa aktar." },
  { id: "mods", name: "Mod Organizer", category: "Oyun", type: "LOCAL", icon: FolderOpen, description: "Tek oyunculu oyun modlarını yerel bir listede düzenle ve not tut." }
];

function readStore(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* local storage may be unavailable */ }
}
function App() {
  const [page, setPage] = useState("home");
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Tümü");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiState, setApiState] = useState("checking");
  const [toast, setToast] = useState("");
  const [portal, setPortal] = useState("welcome");
  const [accessType, setAccessType] = useState(null);
  const [user, setUser] = useState(null);

  const chooseAccess = (entry) => {
    if (portal !== "welcome") return;
    setAccessType(entry);
    setPortal("transition");
    window.setTimeout(() => setPortal("login"), 820);
  };

  useEffect(() => {
    let alive = true;
    fetch(API_BASE + "/api/v1/auth/me", { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (alive && data?.authenticated) { setUser(data.user); setPortal("open"); }
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(API_BASE + "/health", { method: "GET" })
      .then((r) => { if (!r.ok) throw new Error("API unavailable"); return r.json(); })
      .then(() => { if (alive) setApiState("online"); })
      .catch(() => { if (alive) setApiState("offline"); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);

  const visibleTools = useMemo(() => TOOLS.filter((tool) => {
    const matchCategory = category === "Tümü" || tool.category === category;
    const q = search.trim().toLocaleLowerCase("tr-TR");
    return matchCategory && (!q || (tool.name + " " + tool.description).toLocaleLowerCase("tr-TR").includes(q));
  }), [search, category]);

  const openTool = (id) => { setSelected(id); setPage("tools"); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const nav = [
    ["home", "Kontrol Merkezi", LayoutDashboard],
    ["tools", "Tool Kütüphanesi", Cpu],
    ["local", "Yerel Kayıtlar", HardDrive],
    ["about", "Platform Bilgisi", CircleHelp]
  ];

  if (portal !== "open") {
    return <EntryGate
      screen={portal}
      access={accessType}
      onSelect={chooseAccess}
      onBack={() => { setPortal("welcome"); setAccessType(null); }}
      onAuthenticated={(signedInUser) => { setUser(signedInUser); setPortal("open"); }}
    />;
  }

  return <div className="shell">
    <aside className={"sidebar " + (mobileOpen ? "sidebar-open" : "")}>
      <div className="brand">
        <div className="brand-mark"><Terminal size={22} /></div>
        <div><b>DELUX <em>HACK TOOLS</em></b><small>DEFENSIVE TOOLKIT</small></div>
        <button className="close-mobile" onClick={() => setMobileOpen(false)} aria-label="Menüyü kapat"><X size={18}/></button>
      </div>
      <div className="sidebar-status"><span className="live-dot"/> PLATFORM <b>ACTIVE</b></div>
      <div className="nav-caption">ÇALIŞMA ALANI</div>
      {nav.map(([id, label, Icon]) => <button key={id} className={"nav-link " + (page === id ? "nav-active" : "")} onClick={() => { setPage(id); setSelected(""); setMobileOpen(false); }}>
        <Icon size={17}/><span>{label}</span><ChevronRight size={14}/>
      </button>)}
      <div className="sidebar-bottom">
        <div className="mini-shield"><Shield size={18}/></div>
        <div><b>Önce güvenlik</b><small>Yalnızca izinli kullanım</small></div>
      </div>
      <div className="side-version">DHT CORE <span>v1.0.0</span></div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <button className="mobile-menu" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Menüyü aç"><Menu size={20}/></button>
        <div className="breadcrumb">DELUX <span>/</span> {selected ? (TOOLS.find(t => t.id === selected)?.name || "Tool") : (nav.find(n => n[0] === page)?.[1] || "Kontrol Merkezi")}</div>
        <div className="top-right">
          <span className={"api-indicator " + (apiState === "online" ? "api-online" : apiState === "checking" ? "api-checking" : "api-offline")}>
            <i/> {apiState === "online" ? "ANALİZ API ÇEVRİMİÇİ" : apiState === "checking" ? "API KONTROL EDİLİYOR" : "ANALİZ API UYKUDA"}
          </span>
          {user && <span className="signed-user">{user.username}</span>}
          <button className="logout-mini" onClick={async () => {
            await fetch(API_BASE + "/api/v1/auth/logout", { method:"POST", credentials:"include" }).catch(()=>{});
            setUser(null); setPortal("welcome"); setAccessType(null);
          }}>ÇIKIŞ</button>
          <span className="avatar"><ShieldCheck size={16}/></span>
        </div>
      </header>

      <section className="page-content">
        {page === "home" && <HomePage apiState={apiState} openTool={openTool} setPage={setPage}/>}
        {page === "tools" && <ToolsPage tools={visibleTools} search={search} setSearch={setSearch} category={category} setCategory={setCategory} selected={selected} setSelected={setSelected} notify={setToast}/>}
        {page === "local" && <LocalDataPage notify={setToast}/>}
        {page === "about" && <AboutPage apiState={apiState}/>}
      </section>
      <footer className="footer"><span>© 2026 DELUX HACK TOOLS</span><span>READ-ONLY SECURITY CHECKS <i>·</i> LOCAL-FIRST UTILITIES</span></footer>
    </main>
    {toast && <div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>;
}


const ACCESS_OPTIONS = [
  {
    id: "member", title: "ÜYE GİRİŞİ", subtitle: "Standart hesap",
    description: "Delux platformunun temel araçlarına ve kişisel çalışma alanına eriş.",
    label: "COMMUNITY", icon: UserRound, accent: "red"
  },
  {
    id: "vip", title: "VIP GİRİŞİ", subtitle: "Özel üyelik",
    description: "VIP üyeler için ayrılmış özel alan ve ayrıcalıklı içerik bölümü.",
    label: "EXCLUSIVE", icon: Crown, accent: "purple"
  },
  {
    id: "admin", title: "YÖNETİCİ GİRİŞİ", subtitle: "Platform yönetimi",
    description: "İçerik, talepler ve platform yönetimi için yetkili erişim alanı.",
    label: "CONTROL", icon: ShieldCheck, accent: "white"
  },
  {
    id: "developer", title: "DEVELOPER GİRİŞİ", subtitle: "Geliştirici alanı",
    description: "Araç geliştirme ve teknik yönetim için ayrılmış çalışma alanı.",
    label: "CORE ACCESS", icon: Code2, accent: "violet"
  }
];

function EntryGate({ screen, access, onSelect, onBack, onAuthenticated }) {
  const [clock, setClock] = useState(() => new Date());
  const [mode, setMode] = useState("login");
  const [stage, setStage] = useState("credentials");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [captcha, setCaptcha] = useState(null);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaMode, setCaptchaMode] = useState("math");
  const [siteKey, setSiteKey] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [totpSetup, setTotpSetup] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const turnstileRef = useRef(null);
  const turnstileWidget = useRef(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const chosen = ACCESS_OPTIONS.find(option => option.id === access?.id) || ACCESS_OPTIONS[0];
  const ChosenIcon = chosen.icon;

  const loadCaptcha = async () => {
    try {
      const response = await fetch(API_BASE + "/api/v1/auth/captcha");
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "CAPTCHA alınamadı.");
      setCaptcha(data);
      setCaptchaMode(data.mode);
      setCaptchaAnswer("");
      setTurnstileToken("");
      if (data.mode === "turnstile") setSiteKey(data.site_key || "");
    } catch (e) { setError(e.message); }
  };

  useEffect(() => {
    fetch(API_BASE + "/api/v1/auth/config")
      .then(r => r.json())
      .then(data => {
        if (data.captcha_mode === "turnstile" && data.turnstile_site_key) {
          setCaptchaMode("turnstile");
          setSiteKey(data.turnstile_site_key);
        }
      })
      .catch(() => {});
    loadCaptcha();
  }, []);

  useEffect(() => {
    if (stage !== "credentials" || captchaMode !== "turnstile" || !siteKey || !turnstileRef.current) return;
    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !window.turnstile || !turnstileRef.current) return;
      if (turnstileWidget.current !== null) {
        try { window.turnstile.remove(turnstileWidget.current); } catch {}
      }
      turnstileWidget.current = window.turnstile.render(turnstileRef.current, {
        sitekey: siteKey,
        callback: token => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken("")
      });
    };
    if (window.turnstile) renderWidget();
    else {
      let script = document.querySelector('script[data-turnstile-script="true"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.turnstileScript = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", renderWidget);
    }
    return () => {
      cancelled = true;
      if (turnstileWidget.current !== null && window.turnstile) {
        try { window.turnstile.remove(turnstileWidget.current); } catch {}
        turnstileWidget.current = null;
      }
    };
  }, [stage, captchaMode, siteKey]);

  const loadTotpSetup = async () => {
    const response = await fetch(API_BASE + "/api/v1/auth/totp/setup", { credentials: "include" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "2FA kurulumu açılamadı.");
    setTotpSetup(data);
    setStage("totp_setup");
  };

  const submitCredentials = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint = mode === "register" ? "/register" : "/login";
      const body = {
        username, password,
        access_type: chosen.id,
        captcha_token: captchaMode === "turnstile" ? turnstileToken : captcha?.token,
        captcha_answer: captchaMode === "math" ? captchaAnswer : undefined
      };
      const response = await fetch(API_BASE + "/api/v1/auth" + endpoint, {
        method: "POST", credentials: "include",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "İşlem tamamlanamadı.");
      if (data.next === "totp_setup") await loadTotpSetup();
      else if (data.next === "totp_verify") setStage("totp_verify");
      else throw new Error("Beklenmeyen giriş yanıtı.");
    } catch (e) {
      setError(e.message);
      await loadCaptcha();
    } finally { setBusy(false); }
  };

  const submitTotp = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint = stage === "totp_setup" ? "/totp/verify-setup" : "/totp/verify";
      const response = await fetch(API_BASE + "/api/v1/auth" + endpoint, {
        method:"POST", credentials:"include",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({code})
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Kod doğrulanamadı.");
      onAuthenticated(data.user);
    } catch (e) { setError(e.message); setCode(""); }
    finally { setBusy(false); }
  };

  return <main className="entry-shell">
    <div className="entry-bg-grid"/>
    <div className="entry-glow entry-glow-red"/>
    <div className="entry-glow entry-glow-purple"/>
    <div className="entry-scanline"/>
    <header className="entry-top">
      <div className="entry-brand">
        <div className="entry-brand-mark"><Terminal size={24}/></div>
        <div><b>DELUX <i>HACK TOOLS</i></b><small>SECURE ACCESS TERMINAL</small></div>
      </div>
      <div className="entry-top-right">
        <span><i className="entry-live-dot"/> SYSTEM ONLINE</span>
        <span className="entry-clock">{clock.toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</span>
      </div>
    </header>

    {screen === "welcome" || screen === "transition" ? <section className={"entry-content " + (screen === "transition" ? "entry-is-transitioning" : "")}>
      <div className="entry-heading">
        <div className="entry-kicker"><span/> AUTHENTICATION GATE <span/></div>
        <h1>GİRİŞ <em>KAPISINI</em><br/>SEÇ.</h1>
        <p>Delux dünyasına açılan erişim alanını belirle.</p>
        <div className="entry-heading-line"><span/></div>
      </div>
      <div className="entry-options">
        {ACCESS_OPTIONS.map((option,index) => {
          const Icon = option.icon;
          const active = access?.id === option.id;
          return <button key={option.id}
            className={"entry-option accent-" + option.accent + (active ? " entry-option-selected" : "") + (screen === "transition" && !active ? " entry-option-dimmed" : "")}
            onClick={() => onSelect(option)} disabled={screen !== "welcome"}
            style={{"--entry-delay": (index * 90) + "ms"}}>
            <div className="entry-option-top"><span className="entry-option-index">0{index+1}</span><span className="entry-option-label">{option.label}</span></div>
            <div className="entry-option-icon"><Icon size={27}/><span/></div>
            <div className="entry-option-copy"><small>{option.subtitle}</small><b>{option.title}</b><p>{option.description}</p></div>
            <div className="entry-option-bottom"><span>ACCESS PORTAL</span><span className="entry-option-arrow"><ArrowUpRight size={18}/></span></div>
            <div className="entry-option-shine"/>
          </button>;
        })}
      </div>
      <div className="entry-footer-note"><LockKeyhole size={14}/> ŞİFRELİ ERİŞİM ARAYÜZÜ <span/> FOUR ACCESS LEVELS <span/> DELUX CORE</div>
      {screen === "transition" && <div className="entry-transition-label"><span className="entry-loading-orb"/><b>{chosen.title}</b><small>ERİŞİM EKRANI HAZIRLANIYOR</small></div>}
    </section> : <section className="entry-login-wrap">
      <button className="entry-back" onClick={onBack}><ArrowLeft size={16}/> ERİŞİM SEÇİMİNE DÖN</button>
      <div className={"entry-login-card accent-" + chosen.accent}>
        <div className="entry-login-art">
          <div className="entry-login-orbit orbit-a"/><div className="entry-login-orbit orbit-b"/>
          <div className="entry-login-emblem"><ChosenIcon size={42}/></div>
          <div className="entry-login-art-label">DELUX IDENTITY SYSTEM</div>
          <div className="entry-login-art-bottom"><span>ACCESS LEVEL</span><b>{chosen.label}</b></div>
        </div>
        <div className="entry-login-form">
          {stage === "credentials" ? <>
            <div className="entry-kicker"><span/> SECURE AUTHENTICATION</div>
            <h2>{mode === "register" ? "HESAP OLUŞTUR" : chosen.title}</h2>
            <p className="entry-login-subtitle">{chosen.description}</p>
            <form onSubmit={submitCredentials} className="auth-form">
              <label>KULLANICI ADI<div><UserRound size={16}/><input required minLength={3} maxLength={24} autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Kullanıcı adın"/></div></label>
              <label>PAROLA<div><LockKeyhole size={16}/><input required minLength={mode==="register"?12:1} maxLength={128} type="password" autoComplete={mode==="register"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==="register"?"En az 12 karakter":"Parolan"}/></div></label>
              {captchaMode === "turnstile" ? <div className="auth-captcha"><small>CLOUDFLARE TURNSTILE</small><div ref={turnstileRef}/></div> :
                <label className="math-captcha">GÜVENLİK KONTROLÜ · {captcha?.question || "Soru yükleniyor"}<div><ShieldCheck size={16}/><input inputMode="numeric" value={captchaAnswer} onChange={e=>setCaptchaAnswer(e.target.value)} placeholder="Cevap"/></div></label>}
              {error && <div className="auth-error">{error}</div>}
              <button className="entry-login-submit auth-submit" disabled={busy || !captcha || (captchaMode==="math" && !captchaAnswer) || (captchaMode==="turnstile" && !turnstileToken)}>
                {busy ? "İŞLENİYOR..." : mode==="register" ? "HESAP OLUŞTUR" : "GÜVENLİ GİRİŞ YAP"} <ArrowUpRight size={16}/>
              </button>
            </form>
            {chosen.id === "member" && <div className="auth-switch">
              {mode === "login" ? <>Hesabın yok mu? <button onClick={()=>{setMode("register");setError("");loadCaptcha();}}>Üye ol</button></> : <>Zaten hesabın var mı? <button onClick={()=>{setMode("login");setError("");loadCaptcha();}}>Giriş yap</button></>}
            </div>}
            {chosen.id !== "member" && <div className="auth-switch">Bu erişim seviyesi yalnızca yetkili hesaplara açıktır.</div>}
          </> : stage === "totp_setup" ? <>
            <div className="entry-kicker"><span/> SECOND FACTOR ENROLLMENT</div>
            <h2>2FA KURULUMU</h2>
            <p className="entry-login-subtitle">Hesabın için doğrulama uygulamasını bağla. QR kodunu okut veya gizli anahtarı elle ekle.</p>
            {totpSetup && <div className="totp-setup">
              <img src={totpSetup.qr_data_uri} alt="İki aşamalı doğrulama QR kodu"/>
              <small>MANUEL KURULUM ANAHTARI</small>
              <code>{totpSetup.secret}</code>
            </div>}
            <form onSubmit={submitTotp} className="auth-form">
              <label>6 HANELİ DOĞRULAMA KODU<div><ShieldCheck size={16}/><input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))} placeholder="000000"/></div></label>
              {error && <div className="auth-error">{error}</div>}
              <button className="entry-login-submit auth-submit" disabled={busy || code.length!==6}>{busy?"DOĞRULANIYOR...":"2FA'YI ETKİNLEŞTİR"}</button>
            </form>
          </> : <>
            <div className="entry-kicker"><span/> TWO-FACTOR VERIFICATION</div>
            <h2>GİRİŞİ ONAYLA</h2>
            <p className="entry-login-subtitle">Doğrulama uygulamandaki güncel 6 haneli kodu gir.</p>
            <form onSubmit={submitTotp} className="auth-form">
              <label>AUTHENTICATOR KODU<div><ShieldCheck size={16}/><input required autoFocus inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))} placeholder="000000"/></div></label>
              {error && <div className="auth-error">{error}</div>}
              <button className="entry-login-submit auth-submit" disabled={busy || code.length!==6}>{busy?"DOĞRULANIYOR...":"GİRİŞİ TAMAMLA"}</button>
            </form>
          </>}
          <div className="entry-login-bottom"><span>Hesap güvenliği · Argon2 + TOTP</span><span>DELUX AUTH CORE</span></div>
        </div>
      </div>
    </section>}

    <footer className="entry-bottom">
      <span>© 2026 DELUX HACK TOOLS</span>
      <span>BLACK / CRIMSON / ULTRAVIOLET</span>
      <span>SECURE ACCESS ENVIRONMENT <i/></span>
    </footer>
  </main>;
}

function HomePage({ apiState, openTool, setPage }) {
  return <>
    <section className="hero-panel">
      <div className="hero-copy">
        <div className="eyebrow"><span className="live-dot"/> DELUX TOOL ENVIRONMENT</div>
        <h1>Kontrol sende.<br/><i>Güvenlik önceliğimiz.</i></h1>
        <p>Web güvenliği için pasif kontroller, ağ envanteri ve oyun arayüzü yardımcıları tek yerde.</p>
        <button className="btn-primary" onClick={() => setPage("tools")}>Araçları keşfet <ArrowUpRight size={16}/></button>
      </div>
      <div className="hero-visual">
        <div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-core"><ShieldCheck size={42}/><b>DHT</b></div>
        <div className="hero-chip chip-one"><LockKeyhole size={14}/> READ ONLY</div>
        <div className="hero-chip chip-two"><Activity size={14}/> LOCAL TOOLS</div>
      </div>
    </section>

    <div className="section-heading"><div><div className="eyebrow">SYSTEM OVERVIEW</div><h2>Platform durumu</h2></div><span className="subtle">Gerçek sistem kontrolü</span></div>
    <div className="metrics">
      <Metric icon={Cpu} label="Kullanılabilir araç" value="06" note="6 araç modülü"/>
      <Metric icon={ShieldCheck} label="Analiz API" value={apiState === "online" ? "ONLINE" : apiState === "checking" ? "CHECK" : "SLEEP"} note={apiState === "online" ? "Bağlantı kuruldu" : "Ücretsiz sunucu uykuya geçebilir"}/>
      <Metric icon={HardDrive} label="Yerel kayıt" value="LOCAL" note="Veriler bu tarayıcıda"/>
      <Metric icon={Zap} label="İstek yöntemi" value="GET" note="Web incelemesinde salt okunur"/>
    </div>

    <div className="section-heading"><div><div className="eyebrow">QUICK ACCESS</div><h2>Hızlı erişim</h2></div><button className="link-btn" onClick={() => setPage("tools")}>Tüm araçlar <ArrowRight size={15}/></button></div>
    <div className="tool-grid">
      {TOOLS.slice(0, 3).map(t => <ToolCard key={t.id} tool={t} onClick={() => openTool(t.id)}/>)}
    </div>
    <div className="notice-strip"><Shield size={17}/><span>Web kontrolleri yalnızca sahibi olduğun veya açıkça test iznin bulunan adreslerde kullanılmalıdır. Araçlar parola denemez, açık aramaz ve sisteme değişiklik göndermez.</span></div>
  </>;
}

function Metric({ icon: Icon, label, value, note }) {
  return <div className="metric-card"><div className="metric-label"><Icon size={16}/>{label}</div><strong>{value}</strong><small>{note}</small></div>;
}
function ToolCard({ tool, onClick }) {
  const Icon = tool.icon;
  return <button className="tool-card" onClick={onClick}>
    <div className="tool-card-head"><span className="tool-icon"><Icon size={20}/></span><span className={"tool-kind " + (tool.type === "ONLINE" ? "kind-online" : "kind-local")}>{tool.type}</span></div>
    <h3>{tool.name}</h3><p>{tool.description}</p>
    <div className="tool-card-bottom"><span>{tool.category}</span><span className="open-label">AÇ <ArrowUpRight size={14}/></span></div>
  </button>;
}

function ToolsPage({ tools, search, setSearch, category, setCategory, selected, setSelected, notify }) {
  const current = TOOLS.find(t => t.id === selected);
  if (current) return <div className="tool-workspace">
    <button className="back-link" onClick={() => setSelected("")}><ArrowLeft size={15}/> Araç kütüphanesine dön</button>
    <div className="tool-title"><div className="eyebrow">TOOL MODULE / {current.type}</div><h1>{current.name}</h1><p>{current.description}</p></div>
    {selected === "sentinel" && <WebInspector mode="sentinel" notify={notify}/>}
    {selected === "headers" && <WebInspector mode="headers" notify={notify}/>}
    {selected === "network" && <NetworkNotes notify={notify}/>}
    {selected === "fps" && <FpsDemo/>}
    {selected === "crosshair" && <CrosshairStudio notify={notify}/>}
    {selected === "mods" && <ModOrganizer notify={notify}/>}
  </div>;

  return <>
    <div className="page-heading"><div className="eyebrow">LIBRARY / TOOLS</div><h1>Tool <i>kütüphanesi</i></h1><p>İşlevi açıklanmış, çalışan ve kapsamı belirli araçlar.</p></div>
    <div className="tool-filters">
      <div className="search-box"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Araç adı veya açıklama ara..."/></div>
      <div className="filter-pills">{["Tümü", "Güvenlik", "Ağ", "Oyun"].map(c => <button key={c} className={category === c ? "pill-active" : ""} onClick={() => setCategory(c)}>{c}</button>)}</div>
    </div>
    <div className="tool-grid">{tools.map(t => <ToolCard key={t.id} tool={t} onClick={() => setSelected(t.id)}/>)}</div>
    {!tools.length && <div className="empty-state">Bu aramayla eşleşen araç bulunamadı.</div>}
  </>;
}

function WebInspector({ mode, notify }) {
  const [url, setUrl] = useState("https://example.com");
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const isSentinel = mode === "sentinel";

  async function runCheck(event) {
    event.preventDefault();
    setError(""); setResult(null);
    if (!authorized) { setError("Devam etmek için hedef üzerinde test iznin olduğunu onaylamalısın."); return; }
    setBusy(true);
    try {
      const response = await fetch(API_BASE + "/api/v1/inspect", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), authorized: true })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Kontrol tamamlanamadı.");
      setResult(body);
      notify("Pasif kontrol tamamlandı.");
    } catch (err) {
      setError(err.message || "API'ye ulaşılamadı. Ücretsiz sunucu uyanıyor olabilir; tekrar dene.");
    } finally { setBusy(false); }
  }

  return <div className="work-card">
    <div className="work-intro"><div className="work-icon"><ShieldCheck size={20}/></div><div><b>{isSentinel ? "Pasif web güvenlik kontrolü" : "HTTP yanıt başlıkları"}</b><p>Yalnızca sınırlı GET isteği. Form gönderimi, oturum açma, parola denemesi, port taraması veya içerik indirme yoktur.</p></div></div>
    <form className="inspect-form" onSubmit={runCheck}>
      <label className="field-label" htmlFor="inspect-url">İncelenecek web adresi</label>
      <div className="url-input"><Globe2 size={17}/><input id="inspect-url" type="url" required value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com"/></div>
      <label className="permission-check"><input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)}/><span>Bu web sitesi bana ait veya sahibi tarafından açıkça test izni verildi.</span></label>
      <button className="btn-primary" disabled={busy}>{busy ? <><RefreshCw className="spin" size={15}/> Kontrol ediliyor</> : <>GET kontrolünü başlat <ArrowUpRight size={15}/></>}</button>
    </form>
    {error && <div className="error-box">{error}</div>}
    {result && <InspectionResults result={result} detailed={!isSentinel}/>}
  </div>;
}

function InspectionResults({ result, detailed }) {
  return <div className="results-panel">
    <div className="results-head"><div><div className="eyebrow">INSPECTION RESULT</div><h3>Kontrol tamamlandı</h3></div><span className="status-pill">{result.status_code} HTTP</span></div>
    <div className="result-meta"><span><b>Adres</b>{result.final_url}</span><span><b>Yönlendirme</b>{result.redirects} adet</span><span><b>Kontrol zamanı</b>{new Date(result.checked_at).toLocaleString("tr-TR")}</span></div>
    <div className="score-row"><div><small>Güvenlik başlığı kontrolü</small><strong>{result.header_score}/100</strong></div><div className="score-track"><span style={{width: result.header_score + "%"}}/></div></div>
    <div className="check-list">
      {result.checks.map(item => <div className="check-row" key={item.name}><span className={item.present ? "check-good" : "check-missing"}>{item.present ? <Check size={15}/> : <X size={15}/>}</span><div><b>{item.name}</b><small>{item.detail}</small></div><em>{item.present ? "VAR" : "EKSİK"}</em></div>)}
    </div>
    <div className="tls-box"><div className="tls-icon"><LockKeyhole size={17}/></div><div><b>TLS bağlantısı</b><p>{result.tls ? (result.tls.version + " · " + result.tls.cipher) : "TLS bilgisi alınamadı veya HTTPS kullanılmıyor."}</p>{result.tls?.expires && <small>Sertifika bitişi: {result.tls.expires}</small>}</div></div>
    {result.cookie_flags && <div className="cookie-row"><b>Cookie bayrakları</b><span>{result.cookie_flags.length ? result.cookie_flags.join(" · ") : "Yanıtta Set-Cookie başlığı yok"}</span></div>}
    {detailed && <details className="raw-headers"><summary>Seçili HTTP başlıklarını göster</summary><pre>{JSON.stringify(result.headers, null, 2)}</pre></details>}
    <p className="result-disclaimer">Bu kontrol temel yapılandırma işaretlerini gösterir; kapsamlı güvenlik denetimi veya güvenlik garantisi değildir.</p>
  </div>;
}

function useSavedList(key) {
  const [items, setItems] = useState(() => readStore(key, []));
  useEffect(() => writeStore(key, items), [key, items]);
  return [items, setItems];
}

function NetworkNotes({ notify }) {
  const [items, setItems] = useSavedList(STORAGE.notes);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  function add(event) {
    event.preventDefault();
    if (!name.trim()) return;
    setItems([{ id: crypto.randomUUID(), name: name.trim(), address: address.trim(), note: note.trim(), created: new Date().toISOString() }, ...items]);
    setName(""); setAddress(""); setNote(""); notify("Cihaz notu bu tarayıcıya kaydedildi.");
  }
  return <div className="work-card">
    <div className="local-warning"><HardDrive size={17}/> Bu modül ağ taramaz ve cihaz keşfetmez. Sadece senin elle girdiğin envanter notlarını saklar.</div>
    <form className="local-form" onSubmit={add}>
      <div className="form-grid"><label>Cihaz adı<input required value={name} onChange={e => setName(e.target.value)} placeholder="Örn. Ev bilgisayarı"/></label><label>Yerel IP / not<input value={address} onChange={e => setAddress(e.target.value)} placeholder="Örn. 192.168.1.20"/></label></div>
      <label>Açıklama<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Cihaz sahibi, oda, not..."/></label>
      <button className="btn-primary"><Plus size={15}/> Envantere ekle</button>
    </form>
    <div className="list-heading"><b>Kaydedilen cihazlar</b><span>{items.length} kayıt</span></div>
    {items.length === 0 ? <div className="empty-state">Henüz kayıt yok. İlk cihazını manuel ekle.</div> : <div className="saved-list">{items.map(item => <div className="saved-item" key={item.id}><div className="saved-device"><Network size={17}/><div><b>{item.name}</b><small>{item.address || "Adres belirtilmedi"} {item.note ? " · " + item.note : ""}</small></div></div><button className="icon-action danger" onClick={() => setItems(items.filter(x => x.id !== item.id))} aria-label="Kaydı sil"><Trash2 size={16}/></button></div>)}</div>}
  </div>;
}

function CrosshairStudio({ notify }) {
  const saved = readStore(STORAGE.crosshair, { color: "#a6ff6b", size: 34, gap: 7, thickness: 3, outline: true });
  const [config, setConfig] = useState(saved);
  useEffect(() => writeStore(STORAGE.crosshair, config), [config]);
  const update = (key, value) => setConfig(v => ({...v, [key]: value}));
  function download() {
    const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d"); const c = config.color; const s = Number(config.size); const g = Number(config.gap); const t = Number(config.thickness);
    ctx.translate(128, 128); ctx.lineCap = "square";
    const segments = [[0,-g-s,0,-g],[0,g,0,g+s],[-g-s,0,-g,0],[g,0,g+s,0]];
    const drawSegments = () => segments.forEach(a => {ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(a[2],a[3]);ctx.stroke();});
    if (config.outline) { ctx.strokeStyle = "#111111"; ctx.lineWidth = t + 3; drawSegments(); }
    ctx.strokeStyle = c; ctx.lineWidth = t; drawSegments();
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(128,128,Math.max(1,t/2),0,Math.PI*2); ctx.fill();
    const link = document.createElement("a"); link.download = "delux-crosshair.png"; link.href = canvas.toDataURL("image/png"); link.click();
    notify("Nişangâh PNG olarak dışa aktarıldı.");
  }
  return <div className="work-card">
    <div className="crosshair-layout">
      <div className="crosshair-preview"><div className="preview-label">CANLI ÖNİZLEME</div><CrosshairShape config={config}/></div>
      <div className="control-panel">
        <label className="control-line">Renk <input type="color" value={config.color} onChange={e => update("color", e.target.value)}/></label>
        <RangeControl label="Boyut" min="8" max="70" value={config.size} onChange={v => update("size", Number(v))}/>
        <RangeControl label="Merkez boşluğu" min="0" max="24" value={config.gap} onChange={v => update("gap", Number(v))}/>
        <RangeControl label="Kalınlık" min="1" max="8" value={config.thickness} onChange={v => update("thickness", Number(v))}/>
        <label className="toggle-line"><input type="checkbox" checked={config.outline} onChange={e => update("outline", e.target.checked)}/> Koyu dış çizgi</label>
        <button className="btn-primary" onClick={download}><Download size={15}/> PNG dışa aktar</button>
      </div>
    </div>
    <p className="small-note">Bu araç görsel tasarım ve PNG üretir. Diğer masaüstü veya mobil uygulamaların üzerine sistem düzeyinde katman çizmez.</p>
  </div>;
}
function CrosshairShape({ config }) {
  const arm = {position:"absolute", background:config.color, boxShadow:config.outline ? "0 0 0 1.5px #111" : "none", borderRadius:"1px"};
  const s = Number(config.size), g = Number(config.gap), t = Number(config.thickness);
  return <div className="crosshair-shape"><span style={{...arm,width:t,height:s,left:"50%",top:"50%",transform:"translate(-50%,-100%)",marginTop:-g}}/><span style={{...arm,width:t,height:s,left:"50%",top:"50%",transform:"translate(-50%,0)",marginTop:g}}/><span style={{...arm,width:s,height:t,left:"50%",top:"50%",transform:"translate(-100%,-50%)",marginLeft:-g}}/><span style={{...arm,width:s,height:t,left:"50%",top:"50%",transform:"translate(0,-50%)",marginLeft:g}}/><i style={{position:"absolute",width:t,height:t,borderRadius:"50%",background:config.color,left:"50%",top:"50%",transform:"translate(-50%,-50%)"}}/></div>;
}
function RangeControl({label,min,max,value,onChange}) {
  return <label className="range-control"><span>{label}<b>{value}</b></span><input type="range" min={min} max={max} value={value} onChange={e => onChange(e.target.value)}/></label>;
}

function FpsDemo() {
  const [fps, setFps] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const [showGraph, setShowGraph] = useState(true);
  useEffect(() => {
    let frame = 0, start = performance.now(), last = start, raf;
    const tick = (now) => {
      frame++;
      if (now - start >= 600) { setFps(Math.round(frame * 1000 / (now - start))); frame = 0; start = now; }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div className="work-card">
    <div className="fps-demo-stage">
      <div className="fps-stage-label">BROWSER PREVIEW</div>
      {enabled && <div className="fps-counter"><span className="live-dot"/><b>{fps}</b><small>FPS</small></div>}
      <div className="fps-center-art"><div className="fps-ring"/><div className="fps-square"><Activity size={30}/></div></div>
      {showGraph && <div className="fps-graph">{[20,38,30,55,42,67,48,78,57,70,45,62,80,52].map((v,i)=><i key={i} style={{height:v+"%"}}/>)}</div>}
    </div>
    <div className="fps-controls"><label className="toggle-line"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)}/> FPS göstergesini göster</label><label className="toggle-line"><input type="checkbox" checked={showGraph} onChange={e => setShowGraph(e.target.checked)}/> Grafik göster</label></div>
    <p className="small-note">Gösterilen değer bu sayfanın requestAnimationFrame hızıdır; başka oyunların FPS değerini okuyamaz ve oyun üzerine yerleşmez.</p>
  </div>;
}

function ModOrganizer({ notify }) {
  const [items, setItems] = useSavedList(STORAGE.mods);
  const [game, setGame] = useState("");
  const [mod, setMod] = useState("");
  const [notes, setNotes] = useState("");
  function add(event) {
    event.preventDefault();
    if (!game.trim() || !mod.trim()) return;
    setItems([{id:crypto.randomUUID(), game:game.trim(), mod:mod.trim(), notes:notes.trim(), enabled:true}, ...items]);
    setGame(""); setMod(""); setNotes(""); notify("Mod listene kaydedildi.");
  }
  return <div className="work-card">
    <div className="local-warning"><FolderOpen size={17}/> Yerel mod listesi ve not yöneticisi. Dosya indirme, oyun dosyası değiştirme veya çevrimiçi oyunlara müdahale etmez.</div>
    <form className="local-form" onSubmit={add}>
      <div className="form-grid"><label>Oyun adı<input value={game} required onChange={e => setGame(e.target.value)} placeholder="Oyun adı"/></label><label>Mod adı<input value={mod} required onChange={e => setMod(e.target.value)} placeholder="Mod / eklenti"/></label></div>
      <label>Not<textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Sürüm, kurulum notu..."/></label>
      <button className="btn-primary"><Plus size={15}/> Listeye ekle</button>
    </form>
    <div className="list-heading"><b>Mod koleksiyonum</b><span>{items.length} mod</span></div>
    {items.length === 0 ? <div className="empty-state">Henüz mod eklenmedi.</div> : <div className="saved-list">{items.map(item => <div className="saved-item" key={item.id}><div className="saved-device"><FileCode2 size={17}/><div><b>{item.mod}</b><small>{item.game} {item.notes ? " · " + item.notes : ""}</small></div></div><div className="saved-actions"><label className="mini-toggle"><input type="checkbox" checked={item.enabled} onChange={e => setItems(items.map(x => x.id === item.id ? {...x, enabled:e.target.checked} : x))}/> Planlandı</label><button className="icon-action danger" onClick={() => setItems(items.filter(x => x.id !== item.id))} aria-label="Mod kaydını sil"><Trash2 size={16}/></button></div></div>)}</div>}
  </div>;
}

function LocalDataPage({ notify }) {
  const [notes] = useSavedList(STORAGE.notes);
  const [mods] = useSavedList(STORAGE.mods);
  const [crosshair] = useSavedList(STORAGE.crosshair);
  const counts = [
    ["Ağ envanteri", notes.length, STORAGE.notes],
    ["Mod listesi", mods.length, STORAGE.mods]
  ];
  function exportData() {
    const data = { exported_at:new Date().toISOString(), network_notes:readStore(STORAGE.notes, []), mods:readStore(STORAGE.mods, []), crosshair:readStore(STORAGE.crosshair, null) };
    const blob = new Blob([JSON.stringify(data, null, 2)], {type:"application/json"});
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "delux-local-data.json"; link.click(); URL.revokeObjectURL(link.href);
    notify("Yerel veriler dışa aktarıldı.");
  }
  function clearData() {
    if (!window.confirm("Bu tarayıcıda saklanan Delux araç kayıtları silinsin mi?")) return;
    Object.values(STORAGE).forEach(k => localStorage.removeItem(k));
    window.location.reload();
  }
  return <div className="page-heading local-page"><div className="eyebrow">LOCAL STORAGE</div><h1>Yerel <i>kayıtlar</i></h1><p>Bu araçlarda oluşturduğun notlar yalnızca mevcut tarayıcının yerel depolamasında tutulur. Hesap sunucusuna gönderilmez.</p>
    <div className="local-stats">{counts.map(([label,count]) => <div className="local-stat" key={label}><small>{label}</small><b>{count}</b></div>)}<div className="local-stat"><small>Crosshair profili</small><b>{crosshair ? "1" : "0"}</b></div></div>
    <div className="local-actions"><button className="btn-primary" onClick={exportData}><Download size={15}/> JSON yedeği indir</button><button className="btn-secondary danger-text" onClick={clearData}><Trash2 size={15}/> Yerel verileri sil</button></div>
  </div>;
}

function AboutPage({ apiState }) {
  return <div className="about-grid">
    <div className="about-card"><div className="eyebrow">PLATFORM STATUS</div><h2>DELUX HACK TOOLS</h2><p>Bu sürümde altı modül çalışır durumdadır. Web kontrolleri salt okunur GET isteğiyle sınırlıdır; diğer yardımcılar tarayıcıda yerel çalışır.</p><div className="about-status"><span className="live-dot"/>{apiState === "online" ? "Analiz API bağlantısı aktif" : "Analiz API yanıt vermiyor / ücretsiz sunucu uykuya geçmiş olabilir"}</div></div>
    <div className="about-card"><div className="eyebrow">NOT ACTIVE</div><h2>Hesap, VIP ve yönetim</h2><p>Üyelik, ödeme, yönetici girişi, moderasyon kuyruğu ve sunucuya bağlı kullanıcı hesabı bu sürümde etkin değil. Gerçek kimlik doğrulama ve veri tabanı kurulmadan parola veya ödeme bilgisi istenmez.</p><span className="status-pill status-muted">ETKİN DEĞİL · SAHTE GİRİŞ YOK</span></div>
    <div className="about-card"><div className="eyebrow">PRIVACY</div><h2>Veri kullanımı</h2><p>Yerel listeler cihazındaki tarayıcı depolamasında saklanır. Web analiz API'si yalnızca gönderdiğin URL'ye sınırlı GET isteği yapar; sayfa içeriğini indirmez veya kimlik bilgisi istemez.</p></div>
    <div className="about-card"><div className="eyebrow">SAFE USE</div><h2>Yetkili kullanım</h2><p>Web incelemesini yalnızca sahibi olduğun veya açıkça test iznin bulunan sitelerde çalıştır. Bu araç güvenlik denetiminin yerini tutmaz ve bir sitenin güvenli olduğunu garanti etmez.</p></div>
  </div>;
}

function main() { createRoot(document.getElementById("root")).render(<App/>); }
main();
