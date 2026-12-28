import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bot, Activity, AlertCircle, Database, ArrowLeft, ArrowRight, ArrowUpRight, Bell, Check, CheckCircle2, ChevronRight,
  CircleHelp, Clipboard, Code2, Cpu, Crosshair, Crown, Download, ExternalLink, FileCode2, FolderOpen, Instagram,
  Gamepad2, Gauge, Globe2, HardDrive, ImagePlus, LayoutDashboard, LockKeyhole, MapPin, Menu, Moon, Sun, MessageSquareText, Network, Paperclip, Plus, Send, ShoppingBag, Upload,
  RefreshCw, RotateCcw, Search, Shield, ShieldCheck, SlidersHorizontal, Terminal, Ticket, Trash2, UserRound, Users, Flag, DoorOpen, Volume2, VolumeX, Mic, MicOff, Headphones, Clock3, Settings2, Wrench, X, Zap, Film
} from "lucide-react";
import "./style.css";
import "./posthog.js";
import "./ai-department.css";
const AIDepartment = React.lazy(() => import("./AIDepartment.jsx"));
const AssistantWorkspace = React.lazy(() => import("./AssistantWorkspace.jsx"));
const GameCreate = React.lazy(() => import("./GameCreate.jsx"));
const TelegramControl = React.lazy(() => import("./TelegramControl.jsx"));
const ProxyOperations = React.lazy(() => import("./ProxyOperations.jsx"));
const InstaTrace = React.lazy(() => import("./InstaTrace.jsx"));
const TextureStudio = React.lazy(() => import("./TextureStudio.jsx"));
const LogoLab = React.lazy(() => import("./LogoLab.jsx"));
const WatchParty = React.lazy(() => import("./WatchPartyV2.jsx"));

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "https://deluxhacktools-api.onrender.com").replace(/\/+$/, "");
const STORAGE = {
  notes: "dht.network.notes.v1",
  mods: "dht.mods.v1",
  crosshair: "dht.crosshair.v1"
};

const TOOLS = [
  { id: "sentinel", name: "HIRA SENTINEL", category: "Güvenlik", type: "ONLINE", icon: ShieldCheck, description: "Yetkili olduğun web sitelerinde GET tabanlı, pasif güvenlik başlığı ve TLS kontrolü." },
  { id: "headers", name: "HTTP Header Inspector", category: "Güvenlik", type: "ONLINE", icon: Globe2, description: "HTTP yanıt durumunu, güvenlik başlıklarını ve yönlendirme bilgisini incele." },
  { id: "network", name: "Local Network Notes", category: "Ağ", type: "LOCAL", icon: Network, description: "Kendi ağındaki cihazları manuel olarak envantere kaydet. Ağ taraması yapmaz." },
  { id: "ddos", name: "DDOS TOOL", category: "Ağ", type: "LOCAL", icon: Activity, description: "Hizmet engelleme saldırılarının etkisini yerel örnek verilerle tanı. Gerçek ağ trafiği oluşturmaz." },
  { id: "ip-intelligence", name: "IP INTELLIGENCE", category: "Ağ", type: "ONLINE", icon: Globe2, description: "Kendi genel IP adresini, yaklaşık konumunu ve sağlayıcı/ağ bilgilerini gerçek zamanlı görüntüle." },
  { id: "site-audit", name: "SITE SECURITY AUDITOR", category: "Güvenlik", type: "ONLINE", icon: ShieldCheck, description: "Yetkili web sitelerinde DNS, TLS, HTTP başlıkları, WAF ve CAPTCHA işaretlerini pasif olarak analiz et." },
  { id: "fps", name: "FPS Overlay Demo", category: "Oyun", type: "LOCAL", icon: Gauge, description: "Tarayıcı içindeki FPS göstergesini canlı önizle ve görünümünü ayarla." },
  { id: "crosshair", name: "Crosshair Studio", category: "Oyun", type: "LOCAL", icon: Crosshair, description: "Nişangâh tasarla, renk ve ölçüleri ayarla, PNG olarak dışa aktar." },
  { id: "mods", name: "Mod Organizer", category: "Oyun", type: "LOCAL", icon: FolderOpen, description: "Tek oyunculu oyun modlarını yerel bir listede düzenle ve not tut." },
  { id: "python-analyzer", name: "PYTHON CODE ANALYZER", category: "Kod", type: "ONLINE", icon: FileCode2, description: "PY dosyalarını AST ve Pyflakes ile analiz et; hataları satır/sütun bazında, düzeltme önerileri ve kalite puanıyla görüntüle." },
  { id: "username-search", name: "KULLANICI ADI ARA", category: "Araştırma", type: "ONLINE", icon: Search, description: "Seçili platformlarda herkese açık profil bağlantılarını gerçek HTTP kontrolleriyle araştır; özel iletişim bilgilerini toplamaz." }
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

function readAppRoute() {
  const hash = window.location.hash || "";
  if (!hash.startsWith("#/")) return { page: "home", selected: "" };
  const [rawPage, rawQuery = ""] = hash.slice(2).split("?");
  let page = "home";
  try { page = decodeURIComponent(rawPage || "home"); } catch { page = "home"; }
  const params = new URLSearchParams(rawQuery);
  const requestedTool = page === "tools" ? params.get("tool") || "" : "";
  const selected = TOOLS.some(tool => tool.id === requestedTool) ? requestedTool : "";
  // VPN is temporarily hidden; old bookmarks safely return to the dashboard.
  if (page === "vpn") return { page: "home", selected: "" };
  // Keep valid section slugs routeable so new workspace pages inherit refresh/back/forward.
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(page)) return { page: "home", selected: "" };
  return { page, selected };
}

function buildAppRoute(page, selected = "") {
  const route = encodeURIComponent(page || "home");
  return page === "tools" && selected
    ? "#/tools?tool=" + encodeURIComponent(selected)
    : "#/" + route;
}

function ThemeToggle({ theme, onToggle, floating = false }) {
  const isDark = theme === "dark";
  return <button
    type="button"
    className={"theme-toggle" + (floating ? " theme-toggle-floating" : "")}
    onClick={onToggle}
    aria-label={isDark ? "Aydınlık moda geç" : "Karanlık moda geç"}
    title={isDark ? "Aydınlık moda geç" : "Karanlık moda geç"}
    aria-pressed={!isDark}
  >
    <span className="theme-toggle-icon">{isDark ? <Sun size={16}/> : <Moon size={16}/>}</span>
    <span className="theme-toggle-label">{isDark ? "AYDINLIK MOD" : "KARANLIK MOD"}</span>
  </button>;
}

function SectionLoading({ page, selected }) {
  return <WorkspaceLoading page={page} selected={selected} progress={88}/>;
}

const PAGE_LOADING_META = {
  home: { label: "ANA SAYFA", title: "ANA SAYFAYA BAĞLANILIYOR", description: "Kontrol merkezi ve genel durum bilgileri hazırlanıyor.", tone: "violet" },
  store: { label: "VIP MAĞAZA", title: "VIP MAĞAZAYA BAĞLANILIYOR", description: "Üyelik seçenekleri ve mağaza içerikleri hazırlanıyor.", tone: "gold" },
  "vip-features": { label: "VIP ÖZELLİKLERİ", title: "VIP ALANINA BAĞLANILIYOR", description: "Üyelik ayrıcalıkları ve özel araçlar hazırlanıyor.", tone: "gold" },
  "telegram-bots": { label: "TG BOT OLUŞTUR", title: "TG BOT PANELİ AÇILIYOR", description: "Bot bağlantıları ve yönetim araçları hazırlanıyor.", tone: "turquoise" },
  "proxy-operations": { label: "PROXY İŞLEMLERİ", title: "PROXY MERKEZİ AÇILIYOR", description: "Proxy durumları ve bağlantı bilgileri hazırlanıyor.", tone: "orange" },
  "insta-trace": { label: "INSTA TRACE", title: "INSTA TRACE ARAYÜZÜ AÇILIYOR", description: "Tarihsel profil arşivi çalışma alanı hazırlanıyor.", tone: "red" },
  "game-create": { label: "OYUN GELİŞTİRME", title: "OYUN ALANINA BAĞLANILIYOR", description: "Oyun geliştirme araçları hazırlanıyor.", tone: "blue" },
  "anonymous-chat": { label: "ANONİM SOHBET", title: "ANONİM SOHBETE BAĞLANILIYOR", description: "Güvenli bağlantı kuruluyor, canlı sohbet akışı hazırlanıyor.", tone: "orange" },
  "tools-platform": { label: "TOOL MERKEZİ", title: "TOOL MERKEZİ AÇILIYOR", description: "Araç listesi ve çalışma panelleri hazırlanıyor.", tone: "green" },
  "termux-tools": { label: "TERMUX ARAÇLARI", title: "TERMUX ARAÇLARI HAZIRLANIYOR", description: "Termux araçları ve çalışma alanı hazırlanıyor.", tone: "green" },
  "python-tools": { label: "PYTHON ARAÇLARI", title: "PYTHON ARAÇLARI HAZIRLANIYOR", description: "Python araçları ve kod çalışma alanı hazırlanıyor.", tone: "turquoise" },
  "delux-ai": { label: "DELUX AI", title: "DELUX AI AÇILIYOR", description: "Standart ücretsiz kod analiz motoru hazırlanıyor.", tone: "blue" },
  "delux-vip-ai": { label: "DELUX VIP AI", title: "DELUX VIP AI AÇILIYOR", description: "Gelişmiş ücretsiz kod analiz motoru hazırlanıyor.", tone: "violet" },
  "ai-department": { label: "AI DEPARTMANI", title: "AI DEPARTMANI AÇILIYOR", description: "Uzman profilleri ve görev komuta merkezi hazırlanıyor.", tone: "violet" },
  "texture-studio": { label: "MINECRAFT TEXTURE STUDIO", title: "TEXTURE LAB AÇILIYOR", description: "Minecraft kaynak paketi editörü hazırlanıyor.", tone: "green" },
  "logo-lab": { label: "DELUX LOGO LAB", title: "LOGO STUDIO AÇILIYOR", description: "Vektör tasarım çalışma alanı hazırlanıyor.", tone: "violet" },
  "mc-server": { label: "MC SERVER", title: "MC SERVER ALANI AÇILIYOR", description: "Minecraft sunucu yönetimi için gerekli alan hazırlanıyor.", tone: "green" },
  "mc-server-cheats": { label: "MC SERVER ARAÇLARI", title: "MC SERVER ARAÇLARI YÜKLENİYOR", description: "Minecraft sunucu araçları hazırlanıyor.", tone: "green" },
  "steam-games": { label: "STEAM GAMES", title: "STEAM GAMES ALANI AÇILIYOR", description: "Steam oyun içerikleri ve araçları hazırlanıyor.", tone: "blue" },
  "steam-cheats": { label: "STEAM OYUN ARAÇLARI", title: "STEAM ARAÇLARI YÜKLENİYOR", description: "Steam oyun araçları hazırlanıyor.", tone: "blue" },
  "epic-games": { label: "EPIC GAMES", title: "EPIC GAMES ALANI AÇILIYOR", description: "Epic Games içerikleri ve araçları hazırlanıyor.", tone: "violet" },
  "epic-cheats": { label: "EPIC OYUN ARAÇLARI", title: "EPIC ARAÇLARI YÜKLENİYOR", description: "Epic Games araçları hazırlanıyor.", tone: "violet" },
  "rockstar-games": { label: "ROCKSTAR GAMES", title: "ROCKSTAR ALANI AÇILIYOR", description: "Rockstar Games içerikleri hazırlanıyor.", tone: "red" },
  "rockstar-cheats": { label: "ROCKSTAR ARAÇLARI", title: "ROCKSTAR ARAÇLARI YÜKLENİYOR", description: "Rockstar oyun araçları hazırlanıyor.", tone: "red" },
  "other-games": { label: "DİĞER OYUNLAR", title: "DİĞER OYUNLAR AÇILIYOR", description: "Diğer oyunlar için çalışma alanı hazırlanıyor.", tone: "violet" },
  "other-games-cheats": { label: "DİĞER OYUN ARAÇLARI", title: "OYUN ARAÇLARI YÜKLENİYOR", description: "Seçilen oyun araçları hazırlanıyor.", tone: "violet" },
  tools: { label: "ARAÇ MERKEZİ", title: "SEÇİLEN ARAÇ AÇILIYOR", description: "Seçtiğin aracın ekranı ve bileşenleri hazırlanıyor.", tone: "green" },
  support: { label: "DESTEK MERKEZİ", title: "DESTEK MERKEZİ AÇILIYOR", description: "Destek kayıtları ve mesaj alanı hazırlanıyor.", tone: "blue" },
  local: { label: "YEREL KAYITLAR", title: "YEREL KAYITLAR AÇILIYOR", description: "Cihazında saklanan kayıtlar hazırlanıyor.", tone: "green" },
  database: { label: "VERİ TABANI", title: "VERİ TABANI AÇILIYOR", description: "Veri yönetimi alanı hazırlanıyor.", tone: "blue" },
  about: { label: "SİSTEM BİLGİSİ", title: "SİSTEM BİLGİLERİ AÇILIYOR", description: "Delux sistem bilgileri hazırlanıyor.", tone: "violet" },
  admin: { label: "KULLANICI YÖNETİMİ", title: "YÖNETİM PANELİ AÇILIYOR", description: "Kullanıcı yönetim araçları hazırlanıyor.", tone: "red" },
  developer: { label: "GELİŞTİRİCİ ALANI", title: "GELİŞTİRİCİ ALANI AÇILIYOR", description: "Geliştirici araçları hazırlanıyor.", tone: "turquoise" }
};

function WorkspaceLoading({ page, selected, progress }) {
  const meta = PAGE_LOADING_META[page] || {
    label: "ÇALIŞMA ALANI",
    title: "ÇALIŞMA ALANI AÇILIYOR",
    description: "Seçtiğin bölümün içerikleri ve araçları hazırlanıyor.",
    tone: "violet"
  };
  const tool = selected ? TOOLS.find(item => item.id === selected) : null;
  const loadingTitle = tool ? tool.name + " AÇILIYOR" : meta.title;
  const description = tool ? "Araç ekranı ve gerekli bileşenler hazırlanıyor." : meta.description;
  const words = loadingTitle.split(" ");
  const emphasis = words.pop();
  const heading = words.join(" ");
  const stage = progress < 30
    ? "MODÜL BAŞLATILIYOR"
    : progress < 65
      ? "BİLEŞENLER HAZIRLANIYOR"
      : progress < 100
        ? "İÇERİKLER EŞİTLENİYOR"
        : "YÜKLEME TAMAMLANDI";

  return <div className={"workspace-loading tone-" + meta.tone} role="status" aria-live="polite">
    <div className="workspace-loader-grid"/>
    <div className="workspace-loader-card">
      <div className="workspace-loader-top">
        <span>DELUX <b>·</b> {meta.label}</span>
        <i><b/> SİSTEM AÇILIYOR</i>
      </div>
      <div className="workspace-loader-core">
        <span className="workspace-loader-orbit orbit-a"/>
        <span className="workspace-loader-orbit orbit-b"/>
        <span className="workspace-loader-symbol"><Zap size={31}/><i/></span>
      </div>
      <div className="workspace-loader-overline">DELUX ÇALIŞMA ALANI</div>
      <h2>{heading}<br/><em>{emphasis}</em></h2>
      <p>{description}</p>
      <div className="workspace-loader-progress-label"><span>YÜKLEME DURUMU</span><b>{progress}%</b></div>
      <div className="workspace-loader-track"><span style={{width: progress + "%"}}/></div>
      <div className="workspace-loader-status"><i/> {stage}</div>
      <div className="workspace-loader-points"><span/><span/><span/></div>
      <div className="workspace-loader-bottom">DELUX HACK TOOLS <b>·</b> MODÜL YÜKLENİYOR</div>
    </div>
  </div>;
}

function App() {
  const [initialRoute] = useState(() => readAppRoute());
  const [page, setPageState] = useState(initialRoute.page);
  const [selected, setSelectedState] = useState(initialRoute.selected);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceProgress, setWorkspaceProgress] = useState(1);
  const routeInitialized = useRef(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Tümü");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [apiState, setApiState] = useState("checking");
  const [toast, setToast] = useState("");
  const [portal, setPortal] = useState("welcome");
  const [accessType, setAccessType] = useState(null);
  const [user, setUser] = useState(null);
  const [authState, setAuthState] = useState("restoring");
  const [authRetryToken, setAuthRetryToken] = useState(0);
  const [bootProgress, setBootProgress] = useState(1);
  const [bootMinimumPassed, setBootMinimumPassed] = useState(false);
  const [bootReveal, setBootReveal] = useState(false);
  const [supportUnread, setSupportUnread] = useState(0);
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("dht.theme.v1") === "light" ? "light" : "dark"; }
    catch { return "dark"; }
  });
  const toggleTheme = () => setTheme(current => current === "dark" ? "light" : "dark");

  useEffect(() => {
    if (!routeInitialized.current) {
      routeInitialized.current = true;
      return undefined;
    }
    // Anonim sohbet zaten kendi özel Türkçe bağlantı ekranını gösterir.
    if (page === "anonymous-chat") {
      setWorkspaceLoading(false);
      return undefined;
    }
    setWorkspaceLoading(true);
    setWorkspaceProgress(1);
    let finishTimer;
    const timer = window.setInterval(() => {
      setWorkspaceProgress(current => {
        const next = Math.min(100, current + (current < 35 ? 9 : current < 75 ? 6 : 3));
        if (next >= 100) {
          window.clearInterval(timer);
          finishTimer = window.setTimeout(() => setWorkspaceLoading(false), 260);
        }
        return next;
      });
    }, 100);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(finishTimer);
    };
  }, [page, selected]);

  const navigatePage = (nextPage, nextSelected = "") => {
    const requestedPage = String(nextPage || "home");
    const targetPage = requestedPage === "vpn" ? "home" : requestedPage;
    const targetSelected = targetPage === "tools" && TOOLS.some(tool => tool.id === nextSelected) ? nextSelected : "";
    setPageState(targetPage);
    setSelectedState(targetSelected);
    const nextHash = buildAppRoute(targetPage, targetSelected);
    if (window.location.hash !== nextHash) {
      window.history.pushState({ page: targetPage, selected: targetSelected }, "", nextHash);
    }
  };
  const setPage = (nextPage) => navigatePage(nextPage, nextPage === "tools" ? selected : "");
  const setSelected = (nextSelected) => {
    const targetSelected = typeof nextSelected === "function" ? nextSelected(selected) : nextSelected;
    setSelectedState(targetSelected || "");
    if (page === "tools") {
      const nextHash = buildAppRoute("tools", targetSelected || "");
      if (window.location.hash !== nextHash) {
        window.history.pushState({ page: "tools", selected: targetSelected || "" }, "", nextHash);
      }
    }
  };

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute("content", theme === "dark" ? "#08060c" : "#f7f8fa");
    try { localStorage.setItem("dht.theme.v1", theme); } catch { /* storage may be unavailable */ }
  }, [theme]);

  useEffect(() => {
    const syncRouteFromLocation = () => {
      const route = readAppRoute();
      setPageState(route.page);
      setSelectedState(route.selected);
    };
    window.addEventListener("popstate", syncRouteFromLocation);
    window.addEventListener("hashchange", syncRouteFromLocation);
    return () => {
      window.removeEventListener("popstate", syncRouteFromLocation);
      window.removeEventListener("hashchange", syncRouteFromLocation);
    };
  }, []);

  const chooseAccess = (entry) => {
    if (portal !== "welcome") return;
    // Session restoration runs in the background; it must never block the
    // visitor from opening the login/register form on a cold API start.
    setAccessType(entry);
    setPortal("transition");
    window.setTimeout(() => setPortal("login"), 820);
  };

  useEffect(() => {
    const minimumTimer = window.setTimeout(() => setBootMinimumPassed(true), 550);
    return () => window.clearTimeout(minimumTimer);
  }, []);

  useEffect(() => {
    const progressTimer = window.setInterval(() => {
      setBootProgress(current => Math.min(100, current + 14));
    }, 90);
    const revealTimer = window.setTimeout(() => {
      setBootProgress(100);
      setBootReveal(true);
    }, 720);
    return () => {
      window.clearInterval(progressTimer);
      window.clearTimeout(revealTimer);
    };
  }, []);

  useEffect(() => {
    if (authState !== "restoring") setBootProgress(100);
  }, [authState]);

  useEffect(() => {
    let alive = true;
    let activeController = null;
    let retryTimer = null;
    const restoreSession = async () => {
      let lastError = null;
      const maxAttempts = 7;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        if (!alive) return;
        const controller = new AbortController();
        activeController = controller;
        const timeout = window.setTimeout(() => controller.abort(), 15000);
        try {
          const response = await fetch(API_BASE + "/api/v1/auth/me", {
            credentials: "include",
            cache: "no-store",
            headers: { "Accept": "application/json" },
            signal: controller.signal
          });
          const data = await response.json().catch(() => ({}));
          if (response.ok || response.status === 401 || response.status === 403) {
            if (alive) setApiState("online");
          }
          if (response.ok && data?.authenticated && data?.user) {
            if (alive) {
              if (data.user.id) window.posthog?.identify(String(data.user.id), { role: data.user.role });
              setUser(data.user);
              setPortal("open");
              setAuthState("authenticated");
            }
            return;
          }
          if (response.status === 401 || response.status === 403) {
            if (alive) setAuthState("unauthenticated");
            return;
          }
          lastError = new Error(data.detail || `Oturum servisi yanıt vermedi (${response.status}).`);
        } catch (error) {
          lastError = error;
        } finally {
          window.clearTimeout(timeout);
          if (activeController === controller) activeController = null;
        }
        if (attempt < maxAttempts - 1 && alive) {
          await new Promise(resolve => {
            retryTimer = window.setTimeout(resolve, 3000);
          });
          retryTimer = null;
        }
      }
      if (alive) setAuthState("unavailable");
      if (lastError) console.warn("Session restore unavailable after retries:", lastError.message);
    };
    setAuthState("restoring");
    restoreSession();
    return () => {
      alive = false;
      window.clearTimeout(retryTimer);
      activeController?.abort();
    };
  }, [authRetryToken]);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    let activeController = null;
    let retryTimer = null;
    let failedChecks = 0;
    const checkApi = async () => {
      if (!alive || inFlight) return;
      inFlight = true;
      activeController = new AbortController();
      const timeout = window.setTimeout(() => activeController?.abort(), 25000);
      try {
        const response = await fetch(API_BASE + "/health", {
          method: "GET", cache: "no-store", signal: activeController.signal
        });
        if (!response.ok) throw new Error("API unavailable");
        failedChecks = 0;
        if (alive) setApiState("online");
      } catch {
        failedChecks += 1;
        if (alive) setApiState(failedChecks >= 6 ? "offline" : "checking");
      } finally {
        window.clearTimeout(timeout);
        activeController = null;
        inFlight = false;
        if (alive) retryTimer = window.setTimeout(checkApi, failedChecks ? 10000 : 30000);
      }
    };
    // The session check already wakes the API on first visit; avoid a duplicate
    // cold-start request during the initial page load.
    retryTimer = window.setTimeout(checkApi, 30000);
    return () => {
      alive = false;
      window.clearTimeout(retryTimer);
      activeController?.abort();
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(""), 2600);
    return () => window.clearTimeout(id);
  }, [toast]);


  useEffect(() => {
    const canManage = ["admin", "developer"].includes(user?.role);
    if (!canManage) {
      setSupportUnread(0);
      return undefined;
    }
    let active = true;
    const refreshUnread = async () => {
      try {
        const response = await fetch(API_BASE + "/api/v1/support/notifications/unread-count", {
          credentials: "include", cache: "no-store"
        });
        if (!response.ok) throw new Error("Bildirim sayısı alınamadı.");
        const data = await response.json();
        if (active) setSupportUnread(Number(data.unread) || 0);
      } catch {
        // Keep the last known badge value through a temporary API reconnect.
      }
    };
    refreshUnread();
    const timer = window.setInterval(refreshUnread, 18000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user?.role, page]);

  const visibleTools = useMemo(() => TOOLS.filter((tool) => {
    const matchCategory = category === "Tümü" || tool.category === category;
    const q = search.trim().toLocaleLowerCase("tr-TR");
    return matchCategory && (!q || (tool.name + " " + tool.description).toLocaleLowerCase("tr-TR").includes(q));
  }), [search, category]);

  const openTool = (id) => { navigatePage("tools", id); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const canViewLocal = !["member", "vip"].includes(user?.role);
  const canManageSupport = ["admin", "developer"].includes(user?.role);
  const nav = [
    ["home", "Ana Sayfa", LayoutDashboard],
    ["anonymous-chat", "ANONİM SOHBET", MessageSquareText],
    ["game-create", "GAME CREATE", Gamepad2],
    ["texture-studio", "MINECRAFT TEXTURE STUDIO", ImagePlus],
    ["tools-platform", "TOOLLAR", Wrench],
    ["termux-tools", "TERMUX TOOLLARI", Terminal],
    ["python-tools", "PYTHON TOOLLARI", Code2],
    ["ai-department", "AI DEPARTMANI", Cpu],
    ["logo-lab", "DELUX LOGO LAB", ImagePlus],
    ["telegram-bots", "TG BOT OLUŞTUR", Bot],
    ["proxy-operations", "PROXY İŞLEMLERİ", Network],
    ["insta-trace", "INSTA TRACE", Instagram],
    ["mc-server", "MC SERVER", Gamepad2],
    ["mc-server-cheats", "MC SERVER HİLELERİ", Crosshair],
    ["steam-games", "STEAM GAMES", Gamepad2],
    ["steam-cheats", "STEAM HİLELERİ", Crosshair],
    ["epic-games", "EPIC GAMES", Gamepad2],
    ["epic-cheats", "EPIC GAME HİLELERİ", Crosshair],
    ["rockstar-games", "ROCKSTAR GAMES", Gamepad2],
    ["rockstar-cheats", "ROCKSTAR HİLELERİ", Crosshair],
    ["other-games", "OTHER GAMES", Gamepad2],
    ["other-games-cheats", "OTHER GAMES HİLELERİ", Crosshair],
    ["support", canManageSupport ? "DESTEK TALEPLERİ" : "DESTEK TALEBİ", canManageSupport ? Ticket : MessageSquareText],
    ["store", "MAĞAZA", ShoppingBag],
    ["vip-features", "VIP ÖZELLİKLERİ", Crown],
    ...(canViewLocal ? [["local", "Yerel Kayıtlar", HardDrive]] : []),
    ...(user?.role === "admin" ? [["admin", "Kullanıcı Yönetimi", ShieldCheck]] : []),
    ...(user?.role === "developer" ? [["developer", "Geliştirici Alanı", Code2]] : [])
  ];

  if (window.location.pathname === "/anonim-sohbet" || new URLSearchParams(window.location.search).get("public-chat") === "1") return <main className="public-anon-shell"><ThemeToggle theme={theme} onToggle={toggleTheme} floating/><AnonymousChatEntry user={null} notify={setToast}/></main>;

  if (!bootMinimumPassed || !bootReveal) {
    return <><BootScreen progress={bootProgress} authState={authState} apiState={apiState}/><ThemeToggle theme={theme} onToggle={toggleTheme} floating/></>;
  }
  if (authState === "unavailable") {
    return <main className="session-restore"><ThemeToggle theme={theme} onToggle={toggleTheme} floating/><div className="session-restore-card"><span className="session-restore-alert"><Shield size={22}/></span><b>OTURUM KONTROLÜ YAPILAMADI</b><small>Sunucuya ulaşılamadı. Oturumun silinmedi.</small><button className="session-retry" onClick={() => setAuthRetryToken(value => value + 1)}>YENİDEN DENE <RefreshCw size={15}/></button></div></main>;
  }

  if (portal !== "open") {
    return <><EntryGate
      screen={portal}
      access={accessType}
      authPending={authState === "restoring"}
      onSelect={chooseAccess}
      onBack={() => { setPortal("welcome"); setAccessType(null); }}
      onAuthenticated={(signedInUser) => { setUser(signedInUser); setPortal("open"); setAuthState("authenticated"); }}
    /><ThemeToggle theme={theme} onToggle={toggleTheme} floating/></>;
  }

  return <div className="shell">
    <aside className={"sidebar " + (mobileOpen ? "sidebar-open" : "")}>
      <div className="brand">
        <div className="brand-mark"><Terminal size={22} /></div>
        <div className="brand-copy"><b><span>DELUX</span><em>HACK TOOLS</em></b><small><i/> DIGITAL OPERATIONS / 2026</small></div>
        <button className="close-mobile" onClick={() => setMobileOpen(false)} aria-label="Menüyü kapat"><X size={18}/></button>
      </div>
      <div className="sidebar-status"><span className="live-dot"/> SİTE DURUMU</div>
      <div className="nav-caption">ÇALIŞMA ALANI</div>
      {nav.map(([id, label, Icon]) => {
        const navTone = ({
          home: "nav-home-blue ",
          "anonymous-chat": "nav-anonymous-orange ",
          "game-create": "nav-game-create ",
          "proxy-operations": "nav-proxy-operations ",
          "insta-trace": "nav-insta-trace ",
          "delux-ai": "nav-delux-ai ",
          "delux-vip-ai": "nav-delux-vip-ai ",
          "ai-department": "nav-ai-department ",
          vpn: "nav-vpn ",
          "telegram-bots": "nav-tg-bots ",
          "vip-features": "nav-vip-hub ",
          support: "nav-support-green ",
          store: "nav-store-gold "
        })[id] || (
          ["tools-platform", "mc-server", "steam-games", "epic-games", "rockstar-games", "other-games"].includes(id) ? "nav-game-hub " :
          id.startsWith("vip-") ? "nav-sub-link nav-vip-link " :
          ["mc-server-cheats", "steam-cheats", "epic-cheats", "rockstar-cheats", "other-games-cheats", "termux-tools", "python-tools"].includes(id) ? "nav-sub-link nav-green-muted " : ""
        );
        return <React.Fragment key={id}>
          <button className={"nav-link " + navTone + ((page === id || (page === "tools" && id === "tools-platform")) ? "nav-active" : "")} onClick={() => { navigatePage(id); setMobileOpen(false); }}>
            <Icon size={17}/><span>{label}</span>{id === "support" && supportUnread > 0 && <i className="nav-unread">{supportUnread > 99 ? "99+" : supportUnread}</i>}<ChevronRight size={14}/>
          </button>
        </React.Fragment>;
      })}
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
            <i/> {apiState === "online" ? "ANALİZ API ÇEVRİMİÇİ" : apiState === "checking" ? "API UYANDIRILIYOR" : "ANALİZ API ERİŞİLEMİYOR"}
          </span>
          {user && <span className="signed-user">{user.username} <i className={"role-chip role-" + user.role}>{({member:"ÜYE",vip:"VIP",admin:"YÖNETİCİ",developer:"DEVELOPER"})[user.role] || user.role}</i></span>}
          <button className="logout-mini" onClick={async () => {
            await fetch(API_BASE + "/api/v1/auth/logout", { method:"POST", credentials:"include" }).catch(()=>{});
            window.posthog?.reset();
            setUser(null); setPortal("welcome"); setAccessType(null); setAuthState("unauthenticated");
          }}>ÇIKIŞ</button>
          <span className="avatar"><ShieldCheck size={16}/></span>
          <ThemeToggle theme={theme} onToggle={toggleTheme}/>
        </div>
      </header>

      <section className={"page-content" + (page === "store" ? " page-content-store" : "")} aria-busy={workspaceLoading}>
        {workspaceLoading && page !== "anonymous-chat" && <WorkspaceLoading page={page} selected={selected} progress={workspaceProgress}/>} 
        {page === "anonymous-chat" && <AnonymousChatEntry user={user} notify={setToast}/>}
        {page === "delux-ai" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><AssistantWorkspace mode="delux_ai" user={user} apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "delux-vip-ai" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><AssistantWorkspace mode="delux_vip_ai" user={user} apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "ai-department" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><AIDepartment apiBase={API_BASE} notify={setToast}/></React.Suspense>} 
        {page === "texture-studio" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><TextureStudio user={user} notify={setToast}/></React.Suspense>}
        {page === "logo-lab" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><LogoLab user={user} apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "game-create" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><GameCreate apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "telegram-bots" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><TelegramControl apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "insta-trace" && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><InstaTrace user={user} apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "home" && <HomePage apiState={apiState} openTool={openTool} setPage={setPage} canViewLocal={canViewLocal} navItems={nav}/> }
        {page === "tools" && <ToolsPage tools={visibleTools} search={search} setSearch={setSearch} category={category} setCategory={setCategory} selected={selected} setSelected={setSelected} notify={setToast}/>}
        {page === "local" && canViewLocal && <LocalDataPage notify={setToast}/>}
        {page === "database" && <DatabasePage notify={setToast}/>}
        {page === "about" && <AboutPage apiState={apiState}/>}
        {page === "support" && <SupportCenter user={user} notify={setToast} onUnreadChange={setSupportUnread}/>}
        {((WORKSPACE_SECTIONS[page] && page !== "support") || page.startsWith("vip-")) && <React.Suspense fallback={workspaceLoading ? null : <SectionLoading page={page} selected={selected}/>}><WorkspaceSectionPage page={page} openTool={openTool} setPage={setPage} user={user} apiBase={API_BASE} notify={setToast}/></React.Suspense>}
        {page === "admin" && user?.role === "admin" && <AdminPage user={user}/>}
        {page === "developer" && user?.role === "developer" && <DeveloperPage apiState={apiState}/>}
      </section>

      <footer className="footer"><span>© 2026 DELUX HACK TOOLS</span><span>READ-ONLY SECURITY CHECKS <i>·</i> LOCAL-FIRST UTILITIES</span></footer>
    </main>

    {toast && <div className="toast"><CheckCircle2 size={16}/>{toast}</div>}
  </div>;
}



function AnonymousChatEntry({ user, notify }) {
  const [progress, setProgress] = useState(1);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let finishTimer;
    const timer = window.setInterval(() => {
      setProgress(current => {
        const next = Math.min(100, current + (current < 35 ? 3 : current < 75 ? 2 : 1));
        if (next >= 100) {
          window.clearInterval(timer);
          finishTimer = window.setTimeout(() => setReady(true), 260);
        }
        return next;
      });
    }, 32);
    return () => { window.clearInterval(timer); window.clearTimeout(finishTimer); };
  }, []);
  if (ready) return <AnonymousChatHub user={user} notify={notify}/>;
  return <section className="anon-connect-screen">
    <div className="anon-connect-grid"/>
    <div className="anon-connect-card">
      <div className="anon-connect-symbol"><MessageSquareText size={34}/><span/></div>
      <div className="anon-connect-overline">DELUX COMMUNITY <i/> GLOBAL NODE</div>
      <h2>ANONİM SOHBETE<br/><em>BAĞLANILIYOR</em></h2>
      <p>Güvenli bağlantı kuruluyor, canlı sohbet akışı hazırlanıyor.</p>
      <div className="anon-connect-progress-head"><span>BAĞLANTI DURUMU</span><b>{progress}%</b></div>
      <div className="anon-connect-track"><span style={{width: progress + "%"}}/></div>
      <div className="anon-connect-status"><i/> {progress < 30 ? "SUNUCU BULUNUYOR" : progress < 65 ? "ŞİFRELİ BAĞLANTI KURULUYOR" : progress < 100 ? "SOHBET AKIŞI SENKRONİZE EDİLİYOR" : "BAĞLANTI TAMAMLANDI"}</div>
      <div className="anon-connect-points"><span/> <span/> <span/></div>
    </div>
    <div className="anon-connect-footer">DELUX HACK TOOLS <b>·</b> ANONYMOUS NETWORK</div>
  </section>;
}



function HackerAvatar() {
  return <svg className="anon-hacker-art" viewBox="0 0 64 64" role="img" aria-label="Anonim hacker profili">
    <path d="M8 59c1-12 8-19 17-22h14c9 3 16 10 17 22Z" fill="#101218" stroke="#ff8730" strokeWidth="1.5"/>
    <path d="M13 37C10 15 19 5 32 5s22 10 19 32l-7 13H20Z" fill="#1b1e27" stroke="#ff9b45" strokeWidth="1.7"/>
    <path d="M19 26c0-12 5-18 13-18s13 6 13 18v12l-7 10H26l-7-10Z" fill="#30333d"/>
    <path d="M18 27h28v11H18Z" fill="#090b10"/>
    <path d="m21 31 8 2-8 2Zm22 0-8 2 8 2Z" fill="#ffae59"/>
    <path d="M25 43h14l-3 7h-8Z" fill="#11141a" stroke="#777d89" strokeWidth="1"/>
    <path d="M13 48 7 57m44-9 6 9M22 16l-5 8m25-8 5 8" stroke="#ff8730" strokeWidth="1.2" opacity=".8"/>
    <path d="M29 54h6m-10 3h14" stroke="#ff9b45" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>;
}

function AnonymousLaunchScreen({ mode, onComplete }) {
  const [progress, setProgress] = useState(1);
  useEffect(() => {
    let finishTimer;
    const timer = window.setInterval(() => {
      setProgress(current => {
        const next = Math.min(100, current + 1);
        if (next >= 100) {
          window.clearInterval(timer);
          finishTimer = window.setTimeout(onComplete, 320);
        }
        return next;
      });
    }, 19);
    return () => { window.clearInterval(timer); window.clearTimeout(finishTimer); };
  }, [mode, onComplete]);
  const isVoice = mode === "voice";
  const isCinema = mode === "cinema";
  const stage = progress < 22 ? (isCinema ? "SİNEMA ODASI HAZIRLANIYOR" : "ANONİM OTURUM OLUŞTURULUYOR") :
    progress < 46 ? "GÜVENLİ AĞ DÜĞÜMLERİ BULUNUYOR" :
    progress < 70 ? (isVoice ? "SES KANALLARI HAZIRLANIYOR" : isCinema ? "SENKRON OYNATMA KANALI HAZIRLANIYOR" : "CANLI MESAJ AKIŞI SENKRONİZE EDİLİYOR") :
    progress < 94 ? (isVoice ? "LIVE AUDIO BAĞLANTISI KURULUYOR" : isCinema ? "3D SİNEMA SALONU OLUŞTURULUYOR" : "ŞİFRELİ MESAJ KANALI AÇILIYOR") :
    "SON KONTROLLER TAMAMLANIYOR";
  return <section className={"anon-launch-screen " + (isVoice ? "anon-launch-voice" : isCinema ? "anon-launch-cinema" : "anon-launch-text")} aria-live="polite">
    <div className="anon-launch-grid"/>
    <div className="anon-launch-top"><span><i/> {isCinema ? "DELUX COMMUNITY CINEMA" : "DELUX ANONYMOUS NETWORK"}</span><b>NODE / {isVoice ? "VOICE" : isCinema ? "CINEMA" : "TEXT"}</b></div>
    <div className="anon-launch-main">
      <div className="anon-launch-emblem">
        <span className="anon-launch-ring anon-launch-ring-one"/>
        <span className="anon-launch-ring anon-launch-ring-two"/>
        <span className="anon-launch-avatar"><HackerAvatar/></span>
        <i className="anon-launch-orbit-dot"/>
      </div>
      <div className="anon-launch-kicker">IDENTITY MASKED <i/> ENCRYPTED SESSION</div>
      <h2>{isCinema ? <>DELUX <em>WATCH PARTY</em></> : <>ANONİM <em>{isVoice ? "SES AĞI" : "MESAJ AĞI"}</em></>}</h2>
      <p>{isVoice ? "Ses odaları güvenli bağlantı için hazırlanıyor." : isCinema ? "Davet kodlu sinema odan ve senkron yayın kanalı hazırlanıyor." : "Canlı mesaj ağı senkronize ediliyor. Anonim oturumun hazırlanıyor."}</p>
      <div className="anon-launch-progress-head"><span>{stage}</span><b>{progress}%</b></div>
      <div className="anon-launch-track"><span style={{width:progress + "%"}}/></div>
      <div className="anon-launch-status"><i/>{progress === 100 ? "BAĞLANTI HAZIR" : "DELUX CORE / INITIALIZING"}</div>
      <div className="anon-launch-packets"><span/><span/><span/><span/><span/><span/><span/></div>
    </div>
    <div className="anon-launch-bottom"><span>{isCinema ? "PRIVATE WATCH ROOM" : "YOUR IDENTITY IS HIDDEN"}</span><b>DELUX <i>HACK TOOLS</i></b><span>{isVoice ? "REALTIME AUDIO" : isCinema ? "SYNC CINEMA" : "GLOBAL TEXT STREAM"}</span></div>
  </section>;
}

function AnonymousChatHub({ user, notify }) {
  const [mode, setMode] = useState("choose");
  const [launchMode, setLaunchMode] = useState("text");
  const openMode = next => { setLaunchMode(next); setMode("launch"); };
  const finishLaunch = () => setMode(launchMode);
  return <section className="anon-page anon-hub">
    <div className="anon-hero"><div className="anon-hero-orb"/><div className="anon-kicker"><span className="anon-live-dot"/> DELUX COMMUNITY / LIVE NETWORK</div>
      <h1>ANONİM <em>SOHBET</em></h1><p>Mesajla veya mikrofonla katıl. Sohbet sırasında gerçek kimliğin diğer katılımcılara gösterilmez.</p>
      <div className="anon-stats"><span>● CANLI TOPLULUK</span><span>GÜVENLİ OTURUM</span><span>MODERASYON AKTİF</span></div>
    </div>
    {mode === "choose" ? <div className="anon-mode-grid">
      <button className="anon-mode-card anon-mode-text" onClick={()=>openMode("text")}><span className="anon-mode-icon"><MessageSquareText size={30}/></span><span className="anon-mode-kicker">GLOBAL TEXT NETWORK</span><b>ANONİM MESAJ SOHBETİ</b><small>Canlı ortak mesaj akışına katıl. Mesaj kuralları ve gönderim aralığı korunur.</small><i>SOHBETE GİR <ArrowUpRight size={16}/></i></button>
      <button className="anon-mode-card anon-mode-voice" onClick={()=>openMode("voice")}><span className="anon-mode-icon"><Volume2 size={30}/></span><span className="anon-mode-kicker">LIVE AUDIO ROOMS</span><b>ANONİM SESLİ SOHBET</b><small>2, 3 veya 4 kişilik ses odası seç. Mikrofon izni yalnızca katılınca istenir.</small><i>SESLİ ODALARI AÇ <ArrowUpRight size={16}/></i></button>
      <button className="anon-mode-card anon-mode-cinema" onClick={()=>openMode("cinema")}><span className="anon-mode-icon"><Film size={30}/></span><span className="anon-mode-kicker">DELUX COMMUNITY CINEMA</span><b>DELUX WATCH PARTY</b><small>Davet kodlu sinema odası kur. Film seçme isteği gönder, birlikte onaylayın, senkron izle ve 3D salonda buluş.</small><i>SİNEMAYA GİR <ArrowUpRight size={16}/></i></button>
    </div> : mode === "launch" ? <AnonymousLaunchScreen mode={launchMode} onComplete={finishLaunch}/> : <div className="anon-subview-head"><button onClick={()=>setMode("choose")}><ArrowLeft size={15}/> SOHBET SEÇİMİNE DÖN</button><span>{mode==="voice"?"DELUX VOICE ROOMS":mode==="cinema"?"DELUX WATCH PARTY":"DELUX TEXT NETWORK"}</span></div>}
    {mode === "text" && <AnonymousChatPage user={user} notify={notify}/>}
    {mode === "voice" && <AnonymousVoicePage user={user}/>}
    {mode === "cinema" && <React.Suspense fallback={<SectionLoading page="anonymous-chat" selected="DELUX WATCH PARTY"/>}><WatchParty user={user} apiBase={API_BASE} notify={notify} onExit={()=>setMode("choose")}/></React.Suspense>}
  </section>;
}

function AnonymousVoicePage({ user }) {
  const [capacity, setCapacity] = useState(2);
  const [rooms, setRooms] = useState([]);
  const [session, setSession] = useState(null);
  const [liveRoom, setLiveRoom] = useState(null);
  const [members, setMembers] = useState([]);
  const [micOn, setMicOn] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [connectionState, setConnectionState] = useState("disconnected");
  const [micLevel, setMicLevel] = useState(0);
  const [speakerVolume, setSpeakerVolume] = useState(82);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [devicePanelOpen, setDevicePanelOpen] = useState(false);
  const [audioInputs, setAudioInputs] = useState([]);
  const [audioOutputs, setAudioOutputs] = useState([]);
  const [selectedInput, setSelectedInput] = useState("");
  const [selectedOutput, setSelectedOutput] = useState("");
  const audioRef = useRef(null);
  const roomRef = useRef(null);
  const roomsRequestRef = useRef(false);
  const audioElementsRef = useRef(new Set());
  const audioContextRef = useRef(null);
  const animationFrameRef = useRef(0);
  const joinedAtRef = useRef(0);
  const refreshRooms = async () => {
    if (roomsRequestRef.current) return;
    roomsRequestRef.current = true;
    try {
      const response = await fetch(API_BASE + "/api/v1/anonymous-voice/rooms", {credentials:"include",cache:"no-store"});
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Oda listesi alınamadı.");
      setRooms(data.rooms || []);
    } catch(e) {
      setError(e.message || "Ses odalarına ulaşılamadı.");
    } finally {
      roomsRequestRef.current = false;
    }
  };
  useEffect(() => { refreshRooms(); const t=window.setInterval(refreshRooms,8000); return ()=>window.clearInterval(t); }, []);

  const stopMicMeter = (resetState = true) => {
    if (animationFrameRef.current) window.cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = 0;
    if (resetState) setMicLevel(0);
    const context = audioContextRef.current;
    audioContextRef.current = null;
    if (context && context.state !== "closed") context.close().catch(() => {});
  };

  // The meter reads the actual microphone track published to LiveKit; it does not generate sample data.
  const startMicMeter = async room => {
    stopMicMeter();
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType || typeof MediaStream === "undefined") return;
    const { Track } = await import("livekit-client");
    const publication = room.localParticipant.getTrackPublication(Track.Source.Microphone);
    const mediaTrack = publication?.track?.mediaStreamTrack;
    if (!mediaTrack || mediaTrack.readyState !== "live") return;
    const context = new AudioContextType();
    audioContextRef.current = context;
    try { await context.resume(); } catch {}
    const source = context.createMediaStreamSource(new MediaStream([mediaTrack]));
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.82;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let lastPaint = 0;
    const sample = timestamp => {
      if (audioContextRef.current !== context || context.state === "closed") return;
      analyser.getByteTimeDomainData(samples);
      let energy = 0;
      for (let index = 0; index < samples.length; index++) {
        const value = (samples[index] - 128) / 128;
        energy += value * value;
      }
      const rms = Math.sqrt(energy / samples.length);
      const level = Math.min(100, Math.round(rms * 320));
      if (timestamp - lastPaint >= 55) {
        setMicLevel(level);
        lastPaint = timestamp;
      }
      animationFrameRef.current = window.requestAnimationFrame(sample);
    };
    animationFrameRef.current = window.requestAnimationFrame(sample);
  };

  const refreshAudioDevices = async room => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter(device => device.kind === "audioinput");
      const outputs = devices.filter(device => device.kind === "audiooutput");
      setAudioInputs(inputs);
      setAudioOutputs(outputs);
      setSelectedInput(current => inputs.some(device => device.deviceId === current)
        ? current : (room?.getActiveDevice?.("audioinput") || inputs[0]?.deviceId || ""));
      setSelectedOutput(current => outputs.some(device => device.deviceId === current)
        ? current : (room?.getActiveDevice?.("audiooutput") || outputs[0]?.deviceId || ""));
    } catch {
      setError("Ses aygıtları listelenemedi. Tarayıcı izinlerini kontrol et.");
    }
  };

  const switchAudioDevice = async (kind, deviceId) => {
    if (!liveRoom || !deviceId) return;
    try {
      const switched = await liveRoom.switchActiveDevice(kind, deviceId);
      if (switched === false) throw new Error("Tarayıcı bu ses aygıtına geçişi desteklemiyor.");
      if (kind === "audioinput") {
        setSelectedInput(deviceId);
        if (micOn) await startMicMeter(liveRoom);
      } else {
        setSelectedOutput(deviceId);
      }
      setError("");
    } catch (e) {
      setError(e.message || "Ses aygıtı değiştirilemedi.");
    }
  };

  useEffect(() => {
    if (!session || !liveRoom) return undefined;
    const refresh = () => refreshAudioDevices(liveRoom);
    refresh();
    const mediaDevices = navigator.mediaDevices;
    mediaDevices?.addEventListener?.("devicechange", refresh);
    return () => mediaDevices?.removeEventListener?.("devicechange", refresh);
  }, [session, liveRoom]);

  useEffect(() => {
    if (!session) return undefined;
    const updateDuration = () => setElapsedSeconds(Math.max(0, Math.floor((Date.now() - joinedAtRef.current) / 1000)));
    updateDuration();
    const timer = window.setInterval(updateDuration, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  useEffect(() => {
    const volume = speakerMuted ? 0 : speakerVolume / 100;
    audioElementsRef.current.forEach(element => { element.volume = volume; });
  }, [speakerMuted, speakerVolume]);

  const syncMembers = (room, activeSpeakers) => {
    if (!room) return;
    const speaking = new Set((activeSpeakers || room.activeSpeakers || []).map(participant => participant.identity));
    const local = room.localParticipant;
    const all = [
      {identity:local.identity,name:"Anonim",local:true,speaking:speaking.has(local.identity)},
      ...Array.from(room.remoteParticipants.values()).map(participant => ({
        identity:participant.identity,name:"Anonim",local:false,speaking:speaking.has(participant.identity)
      }))
    ];
    setMembers(all);
  };
  const joinRoom = async () => {
    if (connecting || session) return;
    setConnecting(true); setError("");
    let room;
    try {
      const response=await fetch(API_BASE+"/api/v1/anonymous-voice/rooms/join",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({capacity})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(data.detail||"Odaya katılınamadı.");
      const { Room, RoomEvent } = await import("livekit-client");
      room=new Room({adaptiveStream:true,dynacast:false});
      room.on(RoomEvent.ParticipantConnected,()=>syncMembers(room));
      room.on(RoomEvent.ParticipantDisconnected,()=>syncMembers(room));
      room.on(RoomEvent.ActiveSpeakersChanged,(speakers)=>syncMembers(room,speakers));
      room.on(RoomEvent.ConnectionStateChanged,state=>setConnectionState(String(state).toLowerCase()));
      room.on(RoomEvent.Reconnecting,()=>setConnectionState("reconnecting"));
      room.on(RoomEvent.Reconnected,()=>setConnectionState("connected"));
      room.on(RoomEvent.AudioPlaybackStatusChanged,playing=>setAudioPlaybackBlocked(!playing));
      room.on(RoomEvent.TrackSubscribed,track=>{
        const element=track.attach();
        element.autoplay=true;
        element.setAttribute("playsinline","");
        element.volume=speakerMuted?0:speakerVolume/100;
        audioElementsRef.current.add(element);
        audioRef.current?.appendChild(element);
      });
      room.on(RoomEvent.TrackUnsubscribed,track=>track.detach().forEach(element=>{
        audioElementsRef.current.delete(element);
        element.remove();
      }));
      room.on(RoomEvent.Disconnected,()=>{
        setLiveRoom(null);
        setMembers([]);
        setMicOn(false);
        setConnectionState("disconnected");
        setAudioPlaybackBlocked(false);
        stopMicMeter();
      });
      roomRef.current=room;
      await room.connect(data.url,data.token);
      await room.localParticipant.setMicrophoneEnabled(true);
      joinedAtRef.current=Date.now();
      setElapsedSeconds(0);
      setConnectionState("connected");
      setSession({roomId:data.room_id,identity:data.identity,alias:data.alias,capacity:data.capacity});
      setMicOn(true);
      setLiveRoom(room);
      syncMembers(room);
      await startMicMeter(room);
      refreshRooms();
    } catch(e) {
      if(room){try{await room.disconnect();}catch{}}
      roomRef.current=null;
      setError(e.message||"Ses bağlantısı kurulamadı.");
    } finally { setConnecting(false); }
  };
  const leaveRoom = async () => {
    const current=session;
    const room=roomRef.current;
    roomRef.current=null;setSession(null);setLiveRoom(null);setMembers([]);setMicOn(false);
    setConnectionState("disconnected");setAudioPlaybackBlocked(false);setElapsedSeconds(0);
    stopMicMeter();
    audioElementsRef.current.forEach(element=>{try{element.pause();}catch{} element.remove();});
    audioElementsRef.current.clear();
    if(room){try{await room.localParticipant.setMicrophoneEnabled(false);await room.disconnect();}catch{}}
    if(current){await fetch(API_BASE+"/api/v1/anonymous-voice/rooms/leave",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({room_id:current.roomId,identity:current.identity})}).catch(()=>{});}
    refreshRooms();
  };
  useEffect(()=>{
    if(!session) return undefined;
    const heartbeat=()=>fetch(API_BASE+"/api/v1/anonymous-voice/rooms/heartbeat",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({room_id:session.roomId,identity:session.identity})}).catch(()=>{});
    heartbeat();const t=window.setInterval(heartbeat,15000);
    return ()=>window.clearInterval(t);
  },[session]);
  useEffect(()=>()=> {
    const room=roomRef.current;
    if(room) room.disconnect();
    stopMicMeter(false);
    audioElementsRef.current.forEach(element=>element.remove());
    audioElementsRef.current.clear();
  },[]);
  const toggleMic=async()=>{
    if(!liveRoom)return;
    try{
      const next=!micOn;
      await liveRoom.localParticipant.setMicrophoneEnabled(next);
      setMicOn(next);
      if(next) await startMicMeter(liveRoom);
      else stopMicMeter();
      setMembers(current=>current.map(member=>member.local?{...member,speaking:false}:member));
    }catch(e){setError("Mikrofon değiştirilemedi. Tarayıcı izinlerini kontrol et.");}
  };
  const toggleSpeaker=()=>setSpeakerMuted(value=>!value);
  const enableRoomAudio=async()=>{
    if(!liveRoom)return;
    try{await liveRoom.startAudio();setAudioPlaybackBlocked(false);setError("");}
    catch{setError("Ses oynatılamadı. Tarayıcı sekme ve site ses izinlerini kontrol et.");}
  };
  const report=async target=>{
    const reason=window.prompt("Bu katılımcıyı neden bildiriyorsun? (Kişisel bilgi, taciz, uygunsuz davranış vb.)");
    if(!reason||!session)return;
    try{
      const r=await fetch(API_BASE+"/api/v1/anonymous-voice/rooms/report",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({room_id:session.roomId,target_identity:target,reason})});
      const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.detail||"Bildirim gönderilemedi.");setError("Bildirim moderasyon ekibine iletildi.");
    }catch(e){setError(e.message);}
  };
  return <div className="voice-workspace">
    {!session ? <>
      <div className="voice-intro"><div><span className="voice-kicker">REALTIME WEBRTC AUDIO</span><h2>SESLİ <em>ODALAR</em></h2><p>Oda kapasitesini seç, uygun odaya katıl. Ses aktarımı LiveKit üzerinden yapılır.</p></div><span className="voice-online"><i/> LIVEKIT AĞI</span></div>
      <div className="voice-capacity-grid">{[2,3,4].map(size=><button key={size} className={"voice-capacity "+(capacity===size?"selected":"")} onClick={()=>setCapacity(size)}><Users size={20}/><b>{size} KİŞİ</b><small>{size===2?"İkili sohbet":size===3?"Üçlü sohbet":"Dörtlü sohbet"}</small><span>{rooms.filter(r=>r.capacity===size).reduce((n,r)=>n+r.occupancy,0)} / {rooms.filter(r=>r.capacity===size).length*size} KOLTUK</span></button>)}</div>
      <div className="voice-join-panel"><div><b>{capacity} KİŞİLİK ODA</b><small>Uygun oda varsa katılırsın; yoksa yeni oda açılır. Dolu odaya giriş engellenir.</small></div><button onClick={joinRoom} disabled={connecting}>{connecting?<><RefreshCw className="spin" size={15}/> BAĞLANIYOR</>:<>ODAYA KATIL <ArrowUpRight size={16}/></>}</button></div>
      <div className="voice-safety-note"><ShieldCheck size={16}/><span>Anonim takma ad kullanılır; güvenlik ve kötüye kullanım incelemesi için platform hesabı sunucuda tutulur. Ses kaydı yapılmaz. Rahatsız edici davranışları bildir.</span></div>
    </> : <div className="voice-live-panel">
      <div className="voice-live-top">
        <span className={"voice-connection-state "+connectionState}><i/>{
          connectionState==="connected"?"BAĞLANTI AKTİF":
          connectionState==="reconnecting"?"YENİDEN BAĞLANIYOR":"BAĞLANTI KESİLDİ"
        }</span>
        <b>ANONİM ODA</b>
        <small><Users size={13}/> {members.length}/{session.capacity}</small>
        <small><Clock3 size={13}/> {String(Math.floor(elapsedSeconds/60)).padStart(2,"0")}:{String(elapsedSeconds%60).padStart(2,"0")}</small>
      </div>
      <div className="voice-orbit" aria-label={"Mikrofon seviyesi "+micLevel+" yüzde"}>
        <div className="voice-orbit-ring is-reactive" style={{"--mic-scale":(1+micLevel/220).toFixed(3),"--mic-opacity":(0.48+micLevel/200).toFixed(3)}}/>
        <div className="voice-orbit-ring voice-orbit-ring-secondary is-reactive" style={{"--mic-scale":(1+micLevel/360).toFixed(3),"--mic-opacity":(0.28+micLevel/250).toFixed(3)}}/>
        <div className="voice-orbit-core" style={{transform:"scale("+(1+micLevel/500)+")"}}>
          {micOn?<Mic size={31}/>:<MicOff size={31}/>}
          <small>{micOn?"LIVE MIC INPUT":"MIC MUTED"}</small>
        </div>
      </div>
      <div className="voice-mic-meter">
        <div className="voice-mic-meter-top"><span>GERÇEK MİKROFON SİNYALİ</span><b>{micOn?micLevel+"%":"KAPALI"}</b></div>
        <div className="voice-meter-track"><span style={{width:(micOn?micLevel:0)+"%"}}/></div>
      </div>
      <div className="voice-member-summary"><span><Users size={14}/> ODADAKİ KATILIMCILAR</span><b>{members.length} / {session.capacity}</b></div>
      <div className="voice-member-list">{members.map(member=><div key={member.identity} className={"voice-member "+(member.local?"is-local ":"")+(member.speaking?"is-speaking":"")}>
        <span className="voice-member-avatar"><HackerAvatar/></span>
        <b>ANONİM</b>
        {member.speaking&&<span className="voice-speaking-tag">KONUŞUYOR</span>}
        {!member.local&&<button onClick={()=>report(member.identity)} title="Katılımcıyı bildir" aria-label="Katılımcıyı bildir"><Flag size={14}/></button>}
      </div>)}</div>
      <div className="voice-controls">
        <button className={micOn?"voice-mic-on":"voice-mic-off"} onClick={toggleMic} aria-pressed={micOn}>
          {micOn?<Mic size={19}/>:<MicOff size={19}/>} {micOn?"MİKROFONU KAPAT":"MİKROFONU AÇ"}
        </button>
        <button className="voice-leave" onClick={leaveRoom}><DoorOpen size={18}/> ODADAN AYRIL</button>
      </div>
      <div className="voice-audio-tools">
        <div className="voice-audio-tools-head">
          <div><Headphones size={17}/><span><b>HOPARLÖR KONTROLÜ</b><small>Diğer katılımcıların ses çıkışı</small></span></div>
          <button onClick={toggleSpeaker} aria-pressed={speakerMuted} className={speakerMuted?"is-muted":""}>
            {speakerMuted?<VolumeX size={16}/>:<Volume2 size={16}/>} {speakerMuted?"HOPARLÖRÜ AÇ":"HOPARLÖRÜ SUSTUR"}
          </button>
        </div>
        <label className="voice-volume-row"><span>SES SEVİYESİ</span><input aria-label="Hoparlör ses seviyesi" type="range" min="0" max="100" value={speakerVolume} onChange={event=>setSpeakerVolume(Number(event.target.value))}/><b>{speakerMuted?0:speakerVolume}%</b></label>
        <button className="voice-device-toggle" onClick={()=>setDevicePanelOpen(value=>!value)} aria-expanded={devicePanelOpen}>
          <Settings2 size={15}/> SES AYGITLARINI {devicePanelOpen?"GİZLE":"YÖNET"}
        </button>
        {devicePanelOpen&&<div className="voice-device-grid">
          <label><span>MİKROFON GİRİŞİ</span><select value={selectedInput} onChange={event=>switchAudioDevice("audioinput",event.target.value)} disabled={!audioInputs.length}>
            {audioInputs.map((device,index)=><option key={device.deviceId||index} value={device.deviceId}>{device.label||"Mikrofon "+(index+1)}</option>)}
          </select></label>
          <label><span>SES ÇIKIŞI</span><select value={selectedOutput} onChange={event=>switchAudioDevice("audiooutput",event.target.value)} disabled={!audioOutputs.length}>
            {audioOutputs.map((device,index)=><option key={device.deviceId||index} value={device.deviceId}>{device.label||"Hoparlör "+(index+1)}</option>)}
          </select></label>
        </div>}
      </div>
      {audioPlaybackBlocked&&<button className="voice-audio-unlock" onClick={enableRoomAudio}><Volume2 size={16}/> SES OYNATIMINI ETKİNLEŞTİR</button>}
    </div>}
    <div ref={audioRef} className="voice-audio-mount" aria-hidden="true"/>
    {error&&<div className="voice-error"><AlertCircle size={15}/>{error}</div>}
  </div>;
}

function AnonymousChatPage({ user, notify }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [wait, setWait] = useState(0);
  const [error, setError] = useState("");
  const [adminMode, setAdminMode] = useState(false);
  const [logs, setLogs] = useState([]);
  const [reports, setReports] = useState([]);
  const [audit, setAudit] = useState([]);
  const listRef = useRef(null);
  const sendLockRef = useRef(false);
  const canModerate = ["admin", "developer"].includes(user?.role);
  const wordCount = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  useEffect(() => {
    let alive = true;
    let timer;
    let latest = 0;
    const refresh = async (initial = false) => {
      try {
        const response = await fetch(API_BASE + "/api/v1/anonymous-chat/messages?after=" + (initial ? 0 : latest) + "&limit=80", { credentials:"include", cache:"no-store" });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "Sohbet yüklenemedi.");
        if (!alive) return;
        const incoming = data.messages || [];
        if (initial) setMessages(incoming);
        else if (incoming.length) setMessages(old => { const byId = new Map(old.map(item => [String(item.id), item])); incoming.forEach(item => byId.set(String(item.id), item)); return [...byId.values()].sort((a,b) => Number(a.id)-Number(b.id)).slice(-250); });
        if (incoming.length) latest = Math.max(latest, ...incoming.map(m => Number(m.id)));
        setError("");
      } catch (e) { if (alive) setError(e.message || "Bağlantı kurulamadı."); }
      finally { if (alive) { setLoading(false); timer = window.setTimeout(() => refresh(false), 2500); } }
    };
    refresh(true);
    return () => { alive = false; window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!wait) return undefined;
    const t = window.setInterval(() => setWait(v => Math.max(0, v - 1)), 1000);
    return () => window.clearInterval(t);
  }, [wait]);

  useEffect(() => {
    if (!adminMode || !canModerate) return;
    let alive = true;
    Promise.all([
      fetch(API_BASE + "/api/v1/anonymous-chat/admin/logs?limit=150", { credentials:"include", cache:"no-store" }),
      fetch(API_BASE + "/api/v1/anonymous-chat/admin/reports?limit=150", { credentials:"include", cache:"no-store" }),
      fetch(API_BASE + "/api/v1/anonymous-chat/admin/audit?limit=150", { credentials:"include", cache:"no-store" })
    ]).then(async responses => {
      const data = await Promise.all(responses.map(async r => { const d=await r.json().catch(()=>({})); if(!r.ok) throw new Error(d.detail || "Yönetim kayıtları alınamadı."); return d; }));
      if(alive){setLogs(data[0].logs||[]);setReports(data[1].reports||[]);setAudit(data[2].audit||[]);}
    }).catch(e => { if(alive) setError(e.message); });
    return () => { alive = false; };
  }, [adminMode, canModerate]);

  useEffect(() => { if (!adminMode && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages, adminMode]);

  const send = async () => {
    if (!draft.trim() || sendLockRef.current || sending || wait) return;
    sendLockRef.current = true;
    setSending(true); setError("");
    try {
      const response = await fetch(API_BASE + "/api/v1/anonymous-chat/messages", {
        method:"POST", credentials:"include", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({message:draft.trim()})
      });
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Mesaj gönderilemedi.");
      setMessages(old => { const byId = new Map(old.map(item => [String(item.id), item])); byId.set(String(data.message.id), data.message); return [...byId.values()].sort((a,b) => Number(a.id)-Number(b.id)).slice(-250); });
      setDraft(""); setWait(10);
    } catch(e) { setError(e.message || "Mesaj gönderilemedi."); }
    finally { sendLockRef.current = false; setSending(false); }
  };
  const remove = async id => {
    if (!window.confirm("Bu mesajı herkesten kaldırmak istiyor musun?")) return;
    try {
      const r=await fetch(API_BASE + "/api/v1/anonymous-chat/admin/messages/" + id,{method:"DELETE",credentials:"include"});
      const d=await r.json().catch(()=>({}));
      if(!r.ok) throw new Error(d.detail || "Silinemedi.");
      setLogs(old=>old.map(x=>x.id===id?{...x,deleted_at:new Date().toISOString()}:x));
      setMessages(old=>old.filter(x=>x.id!==id));
    } catch(e){setError(e.message);}
  };
  return <section className="anon-page">
    <div className="anon-hero"><div className="anon-hero-orb"/><div className="anon-kicker"><span className="anon-live-dot"/> DELUX COMMUNITY / CANLI YAYIN</div>
      <h1>ANONİM <em>SOHBET</em></h1><p>Dünyanın her yerinden tek bir ortak sohbet. Kimliğin diğer kullanıcılara görünmez.</p>
      <div className="anon-stats"><span><b>●</b> CANLI AKIŞ</span><span>200 KELİME SINIRI</span><span>10 SN GÖNDERİM ARALIĞI</span><span>KALICI MESAJLAR</span></div>
    </div>
    <div className="anon-panel">
      <div className="anon-panel-head"><div><span className="anon-pulse"/> <b>{adminMode ? "YÖNETİCİ KAYIT MERKEZİ" : "GLOBAL SOHBET AKIŞI"}</b><small>{adminMode ? "Gönderen hesap bilgileri yalnızca yetkililere açıktır." : "Yeni mesajlar otomatik olarak eklenir."}</small></div>
        {canModerate && <button className="anon-admin-toggle" onClick={()=>setAdminMode(v=>!v)}>{adminMode?"SOHBETE DÖN":"YÖNETİCİ KAYITLARI"}</button>}
      </div>
      {adminMode ? <div className="anon-admin-content">
        <div className="anon-admin-summary"><span>MESAJ: {logs.length}</span><span>ŞİKÂYET: {reports.length}</span><span>İŞLEM KAYDI: {audit.length}</span></div>
        <h3>MESAJ KAYITLARI</h3>
        <div className="anon-log-list">{logs.map(item=><article className="anon-log-row" key={item.id}><div><b>{item.sender_username}</b><small>Hesap: {item.sender_user_id} · {new Date(item.created_at).toLocaleString("tr-TR")} · Şikâyet: {item.report_count||0}</small><p>{item.message}</p></div><button onClick={()=>remove(item.id)} disabled={!!item.deleted_at}>{item.deleted_at?"KALDIRILDI":"MESAJI KALDIR"}</button></article>)}</div>
        <h3>ŞİKÂYETLER</h3>
        <div className="anon-log-list">{reports.map(item=><article className="anon-log-row" key={item.id}><div><b>{item.sender_username} · Mesaj #{item.message_id}</b><small>Şikâyet eden: {item.reporter_username} · {new Date(item.created_at).toLocaleString("tr-TR")}</small><p>{item.reason} — “{item.message}”</p></div></article>)}</div>
        <h3>YÖNETİCİ İŞLEM GEÇMİŞİ</h3>
        <div className="anon-log-list">{audit.map(item=><article className="anon-log-row" key={item.id}><div><b>{item.actor_username} · {item.action}</b><small>Hedef hesap: {item.target_user_id||"—"} · Mesaj #{item.message_id||"—"} · {new Date(item.created_at).toLocaleString("tr-TR")}</small><p>{item.details}</p></div></article>)}</div>
      </div> :
      <div className="anon-message-list" ref={listRef}>
        {loading && <div className="anon-empty">SOHBET YÜKLENİYOR...</div>}
        {!loading && !messages.length && <div className="anon-empty">İLK MESAJI SEN BAŞLAT.</div>}
        {messages.map(item=><article className="anon-message" key={item.id}><div className="anon-avatar"><HackerAvatar/></div><div className="anon-message-body"><div className="anon-message-meta"><b>ANONİM</b><time>{new Date(item.created_at).toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"})}</time></div><p>{item.message}</p><button className="anon-report" onClick={async()=>{const reason=window.prompt("Bu mesajı neden şikâyet ediyorsun?");if(!reason||!reason.trim())return;try{const r=await fetch(API_BASE+"/api/v1/anonymous-chat/messages/"+item.id+"/report",{method:"POST",credentials:"include",headers:{"Content-Type":"application/json"},body:JSON.stringify({reason:reason.trim()})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.detail||"Şikâyet gönderilemedi.");notify("Şikâyetin yönetime iletildi.");}catch(e){setError(e.message);}}}>ŞİKÂYET ET</button></div></article>)}
      </div>}
      {!adminMode && user && <div className="anon-composer"><div className="anon-rules"><span>REKLAM / LİNK / KOD YASAK</span><span>{wordCount}/200 KELİME</span></div><textarea value={draft} onChange={e=>setDraft(e.target.value)} maxLength={4000} placeholder="Düşünceni yaz... (en fazla 200 kelime)" rows={3} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}}}/><div className="anon-compose-bottom"><small>Gönderdiğin mesaj herkese açık olarak yayınlanır.</small><button onClick={send} disabled={sending||wait>0||!draft.trim()||wordCount>200}>{sending?"GÖNDERİLİYOR":wait?wait+" SN BEKLE": "MESAJI YAYINLA"} <Send size={15}/></button></div></div>}
      {!adminMode && !user && <div className="anon-public-note">ŞU ANDA SADECE CANLI AKIŞI İZLİYORSUN · MESAJ YAZMAK İÇİN DELUX HESABINLA GİRİŞ YAP.</div>}
      {error && <div className="anon-error">{error}</div>}
    </div>
    <div className="anon-footnote"><ShieldCheck size={16}/> Mesajlar kalıcıdır. Kullanıcı adları diğer katılımcılara gösterilmez; yönetim kayıtları yetki kontrolüyle korunur.</div>
  </section>;
}


const ACCESS_OPTIONS = [
  {
    id: "member", title: "ÜYE GİRİŞİ", subtitle: "Standart hesap",
    description: "Delux platformunun temel araçlarına ve kişisel çalışma alanına eriş.",
    label: "COMMUNITY", icon: UserRound, accent: "green"
  },
  {
    id: "vip", title: "VIP GİRİŞİ", subtitle: "Özel üyelik",
    description: "VIP üyeler için ayrılmış özel alan ve ayrıcalıklı içerik bölümü.",
    label: "EXCLUSIVE", icon: Crown, accent: "yellow"
  },
  {
    id: "admin", title: "ADMIN GİRİŞİ", subtitle: "Platform yönetimi",
    description: "İçerik, talepler ve platform yönetimi için yetkili erişim alanı.",
    label: "ADMIN CONTROL", icon: ShieldCheck, accent: "red"
  },
  {
    id: "developer", title: "DEVELOPER GİRİŞİ", subtitle: "Geliştirici alanı",
    description: "Araç geliştirme ve teknik yönetim için ayrılmış çalışma alanı.",
    label: "DEVELOPER CORE", icon: Code2, accent: "rainbow"
  }
];

function BootScreen({ progress, authState, apiState }) {
  const sessionLabel = authState === "restoring" ? "OTURUM DOĞRULANIYOR" : "OTURUM HAZIR";
  const apiLabel = apiState === "online" ? "ÇEVRİMİÇİ" : apiState === "offline" ? "ERİŞİLEMİYOR" : "KONTROL EDİLİYOR";
  return <main className="delux-boot-screen">
    <div className="boot-grid-glow"/><div className="boot-scanline"/>
    <section className="boot-console-card">
      <div className="boot-console-top"><span>DELUX CORE <i> / BOOT SEQUENCE</i></span><span className="boot-live"><b/> SECURE STARTUP</span></div>
      <div className="boot-brand-block">
        <div className="boot-brand-emblem"><Terminal size={29}/><span/></div>
        <div className="boot-brand-name">DELUX <b>HACK TOOLS</b></div>
        <small>DEFENSIVE TOOLKIT · INITIALIZING</small>
      </div>
      <div className="boot-progress-heading"><span>PLATFORM INITIALIZATION</span><strong>{progress}%</strong></div>
      <div className="boot-progress-track"><span style={{width: progress + "%"}}/></div>
      <div className="boot-stage-list">
        <div className="boot-stage is-ready"><Check size={14}/><span>ARAYÜZ BİLEŞENLERİ</span><b>HAZIR</b></div>
        <div className={"boot-stage " + (authState === "restoring" ? "is-active" : "is-ready")}><span className="boot-stage-dot"/><span>GÜVENLİ OTURUM</span><b>{sessionLabel}</b></div>
        <div className={"boot-stage " + (apiState === "online" ? "is-ready" : "is-active")}><span className="boot-stage-dot"/><span>ANALİZ API</span><b>{apiLabel}</b></div>
      </div>
      <div className="boot-console-bottom"><span>ESTABLISHING SECURE WORKSPACE</span><span> DHT / 2026</span></div>
    </section>
  </main>;
}

function EntryGate({ screen, access, authPending = false, onSelect, onBack, onAuthenticated }) {
  const [clock, setClock] = useState(() => new Date());
  const [sitePing, setSitePing] = useState(null);
  const [mode, setMode] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [introProgress, setIntroProgress] = useState(1);
  const [introDone, setIntroDone] = useState(false);
  const [ambientOn, setAmbientOn] = useState(false);
  const ambientRef = useRef(null);

  const toggleAmbient = () => {
    if (ambientRef.current) {
      ambientRef.current.context.close().catch(() => {});
      ambientRef.current = null;
      setAmbientOn(false);
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const context = new AudioCtx();
      const master = context.createGain();
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 520;
      master.gain.value = 0.035;
      filter.connect(master);
      master.connect(context.destination);
      const voices = [
        { frequency: 110, gain: 0.20, detune: -4 },
        { frequency: 164.81, gain: 0.13, detune: 3 },
        { frequency: 220, gain: 0.07, detune: 0 },
        { frequency: 55, gain: 0.12, detune: 0 }
      ];
      const oscillators = voices.map(voice => {
        const oscillator = context.createOscillator();
        const level = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = voice.frequency;
        oscillator.detune.value = voice.detune;
        level.gain.value = voice.gain;
        oscillator.connect(level);
        level.connect(filter);
        oscillator.start();
        return oscillator;
      });
      ambientRef.current = { context, oscillators };
      setAmbientOn(true);
    } catch { setAmbientOn(false); }
  };

  useEffect(() => () => {
    if (ambientRef.current) ambientRef.current.context.close().catch(() => {});
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let value = 1;
    const timer = window.setInterval(() => {
      value = Math.min(100, value + 4);
      setIntroProgress(value);
      if (value >= 100) {
        window.clearInterval(timer);
        window.setTimeout(() => setIntroDone(true), 420);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setMode("login");
    setError("");
    setUsername("");
    setPassword("");
    setPrivacyAccepted(false);
  }, [access?.id]);

  useEffect(() => {
    let active = true;
    const measure = async () => {
      const started = performance.now();
      try {
        const response = await fetch(window.location.origin + "/?ping=" + Date.now(), { method: "HEAD", cache: "no-store" });
        if (!response.ok) throw new Error("Ping failed");
        if (active) setSitePing(Math.round(performance.now() - started));
      } catch {
        if (active) setSitePing(null);
      }
    };
    measure();
    const timer = window.setInterval(measure, 60000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const chosen = ACCESS_OPTIONS.find(option => option.id === access?.id) || ACCESS_OPTIONS[0];
  const ChosenIcon = chosen.icon;

  const submitCredentials = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const endpoint = mode === "register" ? "/register" : "/login";
      const body = mode === "register"
        ? { username, password, privacy_acknowledged: privacyAccepted, privacy_notice_version: "2026-12-09-v1" }
        : { username, password, access_type: chosen.id };
      const response = await fetch(API_BASE + "/api/v1/auth" + endpoint, {
        method: "POST", credentials: "include",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify(body)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || `Sunucu isteği reddetti (${response.status}).`);
      if (!data.user) throw new Error("Giriş yanıtı geçersiz.");

      // Verify the browser stored and sends the HttpOnly session cookie before
      // opening the dashboard; otherwise F5 can immediately return to login.
      const sessionResponse = await fetch(API_BASE + "/api/v1/auth/me", {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: {"Accept": "application/json"}
      });
      const sessionData = await sessionResponse.json().catch(() => ({}));
      if (!sessionResponse.ok || sessionData?.authenticated !== true || !sessionData?.user) {
        if (sessionResponse.status === 401) {
          throw new Error("Giriş kabul edildi ancak oturum çerezi tarayıcıda doğrulanamadı. Çerez ayarlarını kontrol edip tekrar dene.");
        }
        throw new Error(sessionData.detail || `Oturum doğrulanamadı (${sessionResponse.status}). Tekrar dene.`);
      }
      if (sessionData.user.id) window.posthog?.identify(String(sessionData.user.id), { role: sessionData.user.role });
      window.posthog?.capture(mode === "register" ? "delux_signup_completed" : "delux_login_completed", {
        auth_method: "username_password"
      });
      onAuthenticated(sessionData.user);
    } catch (e) {
      setError(e.message);
    } finally { setBusy(false); }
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
      <span className="entry-system-online entry-online-left"><i className="entry-live-dot"/> SYSTEM ONLINE</span>
      <div className="entry-top-right">
        <span className="entry-clock">{clock.toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</span>
        <span className="entry-ping">PING <b>{sitePing === null ? "—" : sitePing + " ms"}</b></span>\n        <button type="button" className={"entry-audio-toggle" + (ambientOn ? " is-playing" : "")} onClick={toggleAmbient} aria-label={ambientOn ? "Arka plan sesini kapat" : "Arka plan sesini aç"}>{ambientOn ? <Volume2 size={15}/> : <VolumeX size={15}/>}<span>{ambientOn ? "AMBIENT AÇIK" : "AMBIENT SESİ AÇ"}</span></button>
      </div>
    </header>

    {screen === "welcome" || screen === "transition" ? <section className={"entry-content " + (screen === "transition" ? "entry-is-transitioning" : "")}>
      <div className="entry-heading">
        <div className="entry-kicker"><span/> AUTHENTICATION GATE <span/></div>
        <h1 aria-label="GİRİŞ KAPISINI SEÇ">
          <span className="entry-trace-word">{[..."GİRİŞ"].map((letter,index)=><span className="entry-trace-letter" style={{"--trace-index":index}} key={"a"+index}>{letter}</span>)}<span className="entry-trace-space" aria-hidden="true">{"\u00a0"}</span>
          {[..."KAPISINI"].map((letter,index)=><span className="entry-trace-letter" style={{"--trace-index":index+5}} key={"b"+index}>{letter}</span>)}</span>
          <br/><em className="entry-trace-word">{[..."SEÇ"].map((letter,index)=><span className="entry-trace-letter" style={{"--trace-index":index+13}} key={"c"+index}>{letter}</span>)}<span className="entry-trace-period">.</span></em>
        </h1>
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
            <span className="entry-card-orbit entry-card-orbit-one"/><span className="entry-card-orbit entry-card-orbit-two"/>
            <div className="entry-option-top"><span className="entry-option-index">0{index+1}</span><span className="entry-option-label">{option.label}</span></div>
            <div className="entry-option-icon"><Icon size={27}/><span/></div>
            <div className="entry-option-copy"><small>{option.subtitle}</small><b>{option.title}</b><p>{option.description}</p></div>
            <div className="entry-option-bottom"><span>ACCESS PORTAL</span><span className="entry-option-arrow"><ArrowUpRight size={18}/></span></div>
            <div className="entry-option-shine"/>
          </button>;
        })}
      </div>
      <div className="entry-footer-note"><LockKeyhole size={14}/> {authPending ? "GÜVENLİ OTURUM DOĞRULANIYOR" : "ŞİFRELİ ERİŞİM ARAYÜZÜ"} <span/> {authPending ? "GİRİŞ SEÇENEKLERİ HAZIRLANIYOR" : "FOUR ACCESS LEVELS"} <span/> DELUX CORE</div>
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
          <>
            <div className="entry-kicker"><span/> SECURE AUTHENTICATION</div>
            <h2>{mode === "register" ? "HESAP OLUŞTUR" : chosen.title}</h2>
            <p className="entry-login-subtitle">{chosen.description}</p>
            <form onSubmit={submitCredentials} className="auth-form">
              <label>KULLANICI ADI<div><UserRound size={16}/><input required minLength={3} maxLength={24} autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Kullanıcı adın"/></div></label>
              <label>PAROLA<div><LockKeyhole size={16}/><input required minLength={mode==="register"?12:1} maxLength={128} type="password" autoComplete={mode==="register"?"new-password":"current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder={mode==="register"?"En az 12 karakter":"Parolan"}/></div></label>
              {mode === "register" && <div className="privacy-consent-panel">
                <div className="privacy-consent-title">GİZLİLİK VE VERİ GÜVENLİĞİ ÖN BİLGİLENDİRMESİ</div>
                <p>Hesap güvenliği ve kötüye kullanımı önlemek için genel IP adresiniz, giriş zamanı, tarayıcı, işletim sistemi, cihaz türü/modeli, başarılı ve başarısız giriş denemeleri ile oturum süresi kaydedilir. IP adresinden IPWho.is hizmeti aracılığıyla yaklaşık şehir, bölge, ülke, internet sağlayıcısı ve saat dilimi bilgisi sorgulanabilir; bu bilgiler kesin konum değildir. IP ve güvenlik kayıtları en fazla 30 gün tutulur. IPWho.is'e IP adresi iletilir. Kesin GPS veya ev adresi alınmaz.</p>
                <label className="privacy-consent-check"><input type="checkbox" required checked={privacyAccepted} onChange={e=>setPrivacyAccepted(e.target.checked)}/><span>Ön bilgilendirmeyi okudum ve kayıt öncesinde bu konuda bilgilendirildim.</span></label>
              </div>}
              {error && <div className="auth-error">{error}</div>}
              <button className="entry-login-submit auth-submit" disabled={busy}>
                {busy ? "İŞLENİYOR..." : mode==="register" ? "HESAP OLUŞTUR" : "GÜVENLİ GİRİŞ YAP"} <ArrowUpRight size={16}/>
              </button>
            </form>
            {chosen.id === "member" && <div className="auth-switch">
              {mode === "login" ? <>Hesabın yok mu? <button onClick={()=>{setMode("register");setError("");}}>Üye ol</button></> : <>Zaten hesabın var mı? <button onClick={()=>{setMode("login");setError("");}}>Giriş yap</button></>}
            </div>}
            {chosen.id !== "member" && <div className="auth-switch">Bu erişim seviyesi yalnızca yetkili hesaplara açıktır.</div>}
          </>
          <div className="entry-login-bottom"><span>Hesap güvenliği · Argon2 + Oturum koruması</span><span>DELUX AUTH CORE</span></div>
        </div>
      </div>
    </section>}

    <footer className="entry-bottom">
      <span>© 2026 DELUX HACK TOOLS</span>
      <span>BLACK / CRIMSON / ULTRAVIOLET</span>
      <span>SECURE ACCESS ENVIRONMENT <i/></span>
    </footer>
    {!introDone && <div className="entry-boot-overlay" role="status" aria-live="polite">
      <div className="entry-boot-card">
        <div className="entry-boot-orbit entry-boot-orbit-a"/>
        <div className="entry-boot-orbit entry-boot-orbit-b"/>
        <div className="entry-boot-logo"><Terminal size={30}/></div>
        <div className="entry-boot-kicker"><i/> DELUX SYSTEM INITIALIZATION <i/></div>
        <h2>DELUX <em>HACK TOOLS</em></h2>
        <p>GÜVENLİ ERİŞİM ARAYÜZÜ BAŞLATILIYOR</p>
        <div className="entry-boot-progress-head"><span>BOOT SEQUENCE</span><b>{introProgress}%</b></div>
        <div className="entry-boot-track"><span style={{width: introProgress + "%"}}/></div>
        <div className="entry-boot-status"><span><i/> CORE MODULES</span><b>{introProgress < 34 ? "INITIALIZING" : introProgress < 68 ? "SYNCHRONIZING" : introProgress < 100 ? "FINALIZING" : "READY"}</b></div>
        <div className="entry-boot-spectrum"/>
      </div>
    </div>}
  </main>;
}


function OwnerFeatureDeck({users,activity,audit,stats,onRefresh}) {
 const [now,setNow]=useState(new Date()),[auto,setAuto]=useState(false),[notice,setNotice]=useState("");
 useEffect(()=>{const t=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(t);},[]);
 useEffect(()=>{if(!auto)return;const t=setInterval(onRefresh,10000);return()=>clearInterval(t);},[auto,onRefresh]);
 const count=role=>users.filter(u=>u.role===role).length;
 const active=users.filter(u=>u.is_active!==false).length;
 const recent=users.filter(u=>Date.now()-new Date(u.created_at).getTime()<604800000).length;
 const failed=activity.filter(x=>!x.success).length;
 const successful=activity.filter(x=>x.success).length;
 const events24=activity.filter(x=>Date.now()-new Date(x.created_at).getTime()<86400000).length;
 const cards=[
 ["01","CANLI SAAT",now.toLocaleTimeString("tr-TR"),now.toLocaleDateString("tr-TR")],
 ["02","VERİTABANI",stats?.database==="online"?"ONLINE":"BİLİNMİYOR","API yanıtı"],
 ["03","TOPLAM HESAP",users.length,"Yüklenen kullanıcı kayıtları"],
 ["04","AKTİF HESAP",active,"Hesap durumu aktif"],
 ["05","ASKIDAKİ HESAP",users.length-active,"Hesap durumu askıda"],
 ["06","ÜYE ROLÜ",count("member"),"Mevcut üye sayısı"],
 ["07","VIP ROLÜ",count("vip"),"Mevcut VIP sayısı"],
 ["08","ADMIN ROLÜ",count("admin"),"Mevcut admin sayısı"],
 ["09","DEVELOPER ROLÜ",count("developer"),"Mevcut developer sayısı"],
 ["10","SON 7 GÜN KAYIT",recent,"Yüklenen kayıtların tarihinden"],
 ["11","SON 24 SAAT OLAY",events24,"Son 100 giriş/kayıt olayından"],
 ["12","BAŞARILI OLAY",successful,"Son 100 giriş/kayıt olayından"],
 ["13","BAŞARISIZ OLAY",failed,"Son 100 giriş/kayıt olayından"],
 ["14","DENETİM KAYDI",audit.length,"Son 200 yönetici işlemi"],
 ["15","DUYURU MERKEZİ","AKTİF","Duyuru sekmesine bağlı"],
 ["16","KULLANICI RAPORU","HAZIR","CSV dışa aktarma kısayolu"],
 ["17","GİRİŞ RAPORU","HAZIR","CSV dışa aktarma kısayolu"],
 ["18","DENETİM RAPORU","HAZIR","CSV dışa aktarma kısayolu"],
 ["19","OTOMATİK YENİLEME",auto?"AÇIK":"KAPALI","30 saniyelik senkron"],
 ["20","HIZLI SENKRON","HAZIR","Verileri şimdi yenile"]
 ];
 const download=(name,rows)=>{const csv=rows.map(r=>r.map(v=>String(v??"").replaceAll("; ",", ")).join(";")).join("\n");const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);};
 return <section className="owner-feature-deck"><div className="owner-deck-head"><div><span>DELUX / TACTICAL CONSOLE</span><h2>OWNER SYSTEMS <i>· 20 LIVE MODULES</i></h2></div><b><i/> SECURE SESSION</b></div><div className="owner-feature-grid">{cards.map(([id,label,value,note])=><article className="owner-feature-card" key={id}><small>{id} / {label}</small><strong>{value}</strong><span>{note}</span></article>)}</div><div className="owner-deck-shortcuts"><button onClick={()=>download("delux-users.csv",[["username","role","active","created_at"],...users.map(x=>[x.username,x.role,x.is_active,x.created_at])])}>KULLANICI CSV İNDİR</button><button onClick={()=>download("delux-auth-events.csv",[["username","action","success","created_at"],...activity.map(x=>[x.username,x.action,x.success,x.created_at])])}>GİRİŞ CSV İNDİR</button><button onClick={()=>download("delux-admin-audit.csv",[["actor","action","target","created_at"],...audit.map(x=>[x.actor,x.action,x.target_username,x.created_at])])}>DENETİM CSV İNDİR</button><button onClick={()=>setAuto(v=>!v)}>{auto?"OTOMATİĞİ KAPAT":"OTOMATİĞİ AÇ"}</button><button onClick={onRefresh}>ŞİMDİ YENİLE</button><span>{notice}</span></div></section>;
}

function AdminPage({user}) {
 const [tab,T]=useState("overview"),[data,D]=useState({users:[],activity:[],announcements:[],audit:[]}),[stats,S]=useState(null),[maintenance,M]=useState(false),[title,H]=useState(""),[body,B]=useState(""),[error,E]=useState(""),[busy,Q]=useState(false),[selected,U]=useState(null),[details,V]=useState(null),[query,F]=useState("");
 const api=async(p,o={})=>{const r=await fetch(API_BASE+p,{credentials:"include",cache:"no-store",...o,headers:{"Accept":"application/json",...(o.body?{"Content-Type":"application/json"}:{})}});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.detail||"İşlem başarısız");return j;};
 const load=async(silent=false)=>{if(!silent)Q(true);E("");try{const [u,v,a,n,g,z]=await Promise.all(["/users","/overview","/activity","/announcements","/settings","/audit"].map(x=>api("/api/v1/auth/admin"+x)));D({users:u.users||[],activity:a.items||[],announcements:n.items||[],audit:z.items||[]});S(v);M(g.maintenance);}catch(x){E(x.message);}finally{if(!silent)Q(false);}};
 useEffect(()=>{load();const timer=window.setInterval(()=>{load(true);},15000);return()=>window.clearInterval(timer);},[]);
 const showDetails=async x=>{U(x);V(null);try{V(await api("/api/v1/auth/admin/users/"+x.id+"/details"));}catch(e){E(e.message);}};
 const changeRole=async(x,role)=>{try{await api("/api/v1/auth/admin/users/"+x.id+"/role",{method:"PATCH",body:JSON.stringify({role})});await load();}catch(e){E(e.message);}};
 const toggleUser=async x=>{try{await api("/api/v1/auth/admin/users/"+x.id+"/status",{method:"PATCH",body:JSON.stringify({is_active:!x.is_active})});await load();}catch(e){E(e.message);}};
 const publish=async e=>{e.preventDefault();try{await api("/api/v1/auth/admin/announcements",{method:"POST",body:JSON.stringify({title,body})});H("");B("");await load();}catch(x){E(x.message);}};
 const toggle=async()=>{try{const r=await api("/api/v1/auth/admin/settings/maintenance",{method:"PUT",body:JSON.stringify({enabled:!maintenance})});M(r.maintenance);await load();}catch(x){E(x.message);}};
 const filtered=data.users.filter(x=>x.username.toLowerCase().includes(query.toLowerCase()));
 const tabs=[["overview","Genel Bakış"],["users","Kullanıcılar"],["activity","Giriş Geçmişi"],["audit","Yönetici Kayıtları"],["announcements","Duyurular"],["security","Güvenlik"],["settings","Site Kontrolü"]];
 return <div className="admin-page"><div className="admin-boot-overlay"><div className="admin-boot-logo">DELUX<span> OWNER CORE</span></div><div className="admin-boot-track"><i/></div><small>ENCRYPTED SESSION / INITIALIZING</small></div><div className="page-heading admin-hero"><div className="eyebrow"><span className="admin-live-pulse"/> DELUX CORE / ROOT ACCESS / OWNER CONTROL</div><h1>OWNER <i>COMMAND CENTER</i></h1><p>{user.username} · YETKİLİ OTURUM / ADMIN</p></div>
 <section className="admin-summary"><div><small>TOPLAM HESAP</small><strong>{stats?.users_total??"—"}</strong></div><div><small>AKTİF</small><strong>{stats?.users_active??"—"}</strong></div><div><small>YENİ / 24 SAAT</small><strong>{stats?.users_new_24h??"—"}</strong></div><div><small>BAŞARISIZ GİRİŞ</small><strong>{stats?.failed_logins_24h??"—"}</strong></div><button className="admin-refresh" onClick={load}>↻ YENİLE</button></section>
 <nav className="admin-control-tabs">{tabs.map(([id,label])=><button key={id} className={tab===id?"active":""} onClick={()=>T(id)}>{label}</button>)}</nav>{error&&<div className="admin-message admin-error">{error}</div>}
 {busy?<div className="admin-empty">Yükleniyor…</div>:<>
 {tab==="overview"&&<><OwnerFeatureDeck users={data.users} activity={data.activity} audit={data.audit} stats={stats} onRefresh={load}/><div className="admin-module-grid"><article className="admin-module-card"><small>VERİTABANI</small><b>{stats?.database||"—"}</b></article><article className="admin-module-card"><small>OWNER HESABI</small><b>KORUMALI</b><span>Owner rolü ve hesabı korunur.</span></article><article className="admin-module-card"><small>DESTEK</small><b>DESTEK MERKEZİ</b><span>Destek talepleri mevcut destek modülünde yönetilir.</span></article><article className="admin-module-card"><small>YÖNETİCİ DENETİMİ</small><b>{data.audit.length} KAYIT</b><span>Rol, hesap ve ayar değişiklikleri izlenir.</span></article></div></>}
 {tab==="users"&&<section className="admin-table-wrap"><div className="admin-table-head"><b>KULLANICI / ROL / ERİŞİM</b><span>{filtered.length} / {data.users.length}</span></div><input value={query} onChange={e=>F(e.target.value)} placeholder="Kullanıcı adı ara…" style={{width:"100%",margin:"10px 0",padding:"12px",borderRadius:10}}/>{filtered.map(x=><div className="admin-user-row" key={x.id}><div className="admin-user-info"><span className="admin-user-icon">◉</span><div><b>{x.username}</b><small>{x.is_active===false?"ASKIDA":"AKTİF"} · {new Date(x.created_at).toLocaleDateString("tr-TR")}</small></div></div><div className="admin-role-actions"><select value={x.role} disabled={x.username==="owner"} onChange={ev=>changeRole(x,ev.target.value)}><option value="member">Üye</option><option value="vip">VIP</option><option value="admin">Admin</option><option value="developer">Developer</option></select><button onClick={()=>showDetails(x)}>DETAY</button><button disabled={x.username==="owner"} onClick={()=>toggleUser(x)}>{x.is_active===false?"ETKİNLEŞTİR":"ASKIYA AL"}</button></div></div>)}
 {selected&&<div className="admin-module-card" style={{marginTop:16}}><div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><b>HESAP DETAYI · {selected.username}</b><button onClick={()=>{U(null);V(null);}}>KAPAT</button></div>{!details?<p>Güvenlik kayıtları yükleniyor…</p>:<><div className="admin-module-grid">
 <article className="admin-module-card"><small>HESAP / ROL</small><b>{details.user.role.toUpperCase()}</b><span>{details.user.is_active?"AKTİF":"ASKIDA"} · {new Date(details.user.created_at).toLocaleString("tr-TR")}</span></article>
 <article className="admin-module-card"><small>E-POSTA</small><b>{details.user.email||"KAYITLI DEĞİL"}</b><span>Hesapta kayıtlı e-posta adresi.</span></article>
 <article className="admin-module-card"><small>SON BAŞARILI GİRİŞ</small><b>{details.user.last_login?new Date(details.user.last_login).toLocaleString("tr-TR"):"KAYIT YOK"}</b></article>
 <article className="admin-module-card"><small>BAŞARISIZ GİRİŞ / 30 GÜN</small><b>{details.user.failed_login_attempts_30d??0}</b></article>
 <article className="admin-module-card"><small>GİZLİLİK BİLGİLENDİRMESİ</small><b>{details.user.privacy_notice_version||"ESKİ HESAP / KAYIT YOK"}</b><span>{details.user.privacy_accepted_at?new Date(details.user.privacy_accepted_at).toLocaleString("tr-TR"):"Onay zamanı kaydedilmemiş"}</span></article>
 <article className="admin-module-card"><small>SON KAYIT KONUMU</small><b>{details.sessions?.[0]?.city||details.sessions?.[0]?.country||"VERİ YOK"}</b><span>{details.sessions?.[0]?.region||"Bölge yok"} · {details.sessions?.[0]?.isp||"ISP yok"}</span></article>
 </div>
 <div className="admin-table-head"><b>SON GÜVENLİK OLAYLARI</b><span>{details.security_events.length}</span></div>
 {details.security_events.map((ev,i)=><div className="admin-log-row" key={i}><b>{ev.action} · {ev.browser}</b><span>{ev.operating_system} / {ev.device_type} · {ev.device_model}</span><i className={ev.success?"log-ok":"log-fail"}>{ev.success?"BAŞARILI":"BAŞARISIZ"}</i><small>IP: {ev.ip_address||"ALINAMADI"} · Konum: {[ev.city,ev.region,ev.country].filter(Boolean).join(", ")||"BİLGİ YOK"} · ISP: {ev.isp||"BİLGİ YOK"}</small><small>{new Date(ev.created_at).toLocaleString("tr-TR")}</small></div>)}
 <div className="admin-table-head"><b>OTURUM GEÇMİŞİ</b><span>{details.sessions?.length||0}</span></div>
 {(details.sessions||[]).map((x,i)=><div className="admin-log-row" key={i}><b>{x.browser} · {x.device_type}</b><span>{x.operating_system} · {x.device_model}</span><i className={x.ended_at?"log-ok":"log-fail"}>{x.ended_at?"SONLANDI":"AÇIK / SÜRESİ DOLABİLİR"}</i><small>IP: {x.ip_address||"ALINAMADI"} · Konum: {[x.city,x.region,x.country].filter(Boolean).join(", ")||"BİLGİ YOK"} · ISP: {x.isp||"BİLGİ YOK"}</small><small>{new Date(x.started_at).toLocaleString("tr-TR")} · Süre: {Math.floor(x.duration_seconds/60)} dk</small></div>)}
 <p className="admin-footnote">{details.ip_note}</p><p className="admin-footnote">Parola ve doğrulama sırları yönetici ekranına gönderilmez.</p></>}</div>}</section>}
 {tab==="activity"&&<section className="admin-table-wrap"><div className="admin-table-head"><b>SON GİRİŞ / KAYIT DENEMELERİ</b><span>{data.activity.length}</span></div>{data.activity.map((x,i)=><div className="admin-log-row" key={i}><b>{x.username}</b><span>{x.action}</span><i className={x.success?"log-ok":"log-fail"}>{x.success?"BAŞARILI":"BAŞARISIZ"}</i><small>{new Date(x.created_at).toLocaleString("tr-TR")}</small></div>)}</section>}
 {tab==="audit"&&<section className="admin-table-wrap"><div className="admin-table-head"><b>OWNER / YÖNETİCİ İŞLEM DENETİMİ</b><span>{data.audit.length}</span></div>{data.audit.map((x,i)=><div className="admin-log-row" key={i}><b>{x.actor}</b><span>{x.action}{x.target_username?" · "+x.target_username:""}</span><small>{JSON.stringify(x.details||{})}</small><small>{new Date(x.created_at).toLocaleString("tr-TR")}</small></div>)}</section>}
 {tab==="announcements"&&<section className="admin-table-wrap"><div className="admin-table-head"><b>DUYURU KAYITLARI</b></div><form className="admin-announcement-form" onSubmit={publish}><input value={title} onChange={x=>H(x.target.value)} placeholder="Başlık" maxLength={120} required/><textarea value={body} onChange={x=>B(x.target.value)} placeholder="Duyuru metni" maxLength={2000} required/><button>DUYURU KAYDET</button><small>Bu sürüm duyuruları panelde saklar; site geneline yayınlamaz.</small></form>{data.announcements.map(x=><div className="admin-announcement-row" key={x.id}><b>{x.title}</b><p>{x.body}</p><button onClick={async()=>{try{await api("/api/v1/auth/admin/announcements/"+x.id,{method:"DELETE"});await load();}catch(e){E(e.message);}}}>SİL</button></div>)}</section>}
 {tab==="security"&&<div className="admin-module-grid"><article className="admin-module-card"><small>BAŞARISIZ GİRİŞ / 24 SAAT</small><b>{stats?.failed_logins_24h??0}</b></article><article className="admin-module-card"><small>IP / KONUM KAYDI</small><b>30 GÜN</b><span>Gerçek IP ve IPWho.is kaynaklı yaklaşık konum; kesin GPS değil.</span></article><article className="admin-module-card"><small>OTURUM</small><b>HTTP-ONLY</b><span>Oturum çerezi tarayıcı betiklerine kapalıdır.</span></article><article className="admin-module-card"><small>PAROLA</small><b>HASH</b><span>Parolalar okunabilir biçimde saklanmaz veya gösterilmez.</span></article></div>}
 {tab==="settings"&&<section className="admin-module-card"><small>BAKIM MODU AYARI</small><b>{maintenance?"AÇIK":"KAPALI"}</b><p>Bu değer veritabanına kaydedilen bir ayardır; mevcut sürümde ziyaretçi trafiğini durdurmaz.</p><button onClick={toggle}>{maintenance?"BAKIM AYARINI KAPAT":"BAKIM AYARINI AÇ"}</button></section>}
 </>}<p className="admin-footnote">Owner işlemleri sunucu tarafında doğrulanır. IP adresi Render/Cloudflare CF-Connecting-IP başlığından alınır; IP konumu yaklaşık tahmindir ve VPN/mobil ağ nedeniyle farklı görünebilir. IPWho.is sorgusu başarısızsa konum alanları boş kalır.</p></div>;
}
function DeveloperPage({ apiState }) {
  return <div className="developer-page">
    <div className="page-heading"><div className="eyebrow">DELUX CORE / DEVELOPER</div><h1>Geliştirici <i>Alanı</i></h1><p>Canlı platform durumuna ve teknik modüllere eriş.</p></div>
    <div className="developer-grid">
      <div className="developer-card"><small>ANALİZ API</small><b>{apiState === "online" ? "ONLINE" : apiState === "checking" ? "CHECKING" : "OFFLINE"}</b><span>Canlı sağlık kontrolü</span></div>
      <div className="developer-card"><small>FRONTEND</small><b>VITE / REACT</b><span>Web istemcisi</span></div>
      <div className="developer-card"><small>BACKEND</small><b>FASTAPI</b><span>Kimlik ve güvenlik API'si</span></div>
      <div className="developer-card"><small>DATA LAYER</small><b>NEON POSTGRES</b><span>Kalıcı hesap veritabanı</span></div>
    </div>
  </div>;
}

function HomePage({ apiState, openTool, setPage, canViewLocal, navItems = [] }) {
  const apiLabel = apiState === "online" ? "ÇEVRİMİÇİ" : apiState === "checking" ? "KONTROL EDİLİYOR" : "UYKUDA";
  return <div className="home-dashboard">
    <section className="home-welcome">
      <div>
        <div className="eyebrow"><span className="live-dot"/> DELUX / KİŞİSEL ÇALIŞMA ALANI</div>
        <h1>Kontrol <i>Merkezi</i></h1>
        <p>İhtiyacın olan araçlara tek noktadan, sade ve hızlı eriş.</p>
      </div>
      <div className={"home-status-card " + (apiState === "online" ? "is-online" : apiState === "offline" ? "is-offline" : "")}>
        <span className="home-status-top"><i/> ANALİZ API</span>
        <strong>{apiLabel}</strong>
        <small>{apiState === "online" ? "Sunucu yanıt veriyor" : apiState === "checking" ? "Sunucu uyandırılıyor; ilk yanıt gecikebilir" : "3 kontrolde yanıt alınamadı"}</small>
      </div>
    </section>

    <div className="home-section-heading home-nav-heading">
      <div><div className="eyebrow">PLATFORM / NAVIGATION</div><h2>Çalışma alanların</h2><p>Sol menüdeki bütün bölümlere buradan tek dokunuşla ulaş.</p></div>
      <span className="home-nav-count">{navItems.filter(([id]) => id !== "home").length} BÖLÜM</span>
    </div>
    <div className="home-nav-grid">
      {navItems.filter(([id]) => id !== "home").map(([id, label, Icon], index) => (
        <button className="home-nav-card" key={id} onClick={() => { setPage(id); window.scrollTo({top:0,behavior:"smooth"}); }}>
          <span className="home-nav-index">{String(index + 1).padStart(2,"0")}</span>
          <span className="home-nav-icon"><Icon size={19}/></span>
          <b>{label}</b>
          <small>{id.includes("cheats") ? "OYUN / TEK OYUNCULU" : id.includes("tools") || id.includes("termux") || id.includes("python") ? "ARAÇLAR VE YARDIMCILAR" : id === "support" ? "DESTEK VE TALEPLER" : id === "database" ? "KİŞİSEL DOSYA ALANI" : id === "store" ? "ÜYELİK VE MAĞAZA" : "ÇALIŞMA ALANI"}</small>
          <span className="home-nav-open"><ArrowUpRight size={15}/></span>
        </button>
      ))}
    </div>
    <div className="home-footnote"><Shield size={15}/><span>Yalnızca izinli güvenlik kontrolleri. Yerel araç verileri bu tarayıcıda saklanır.</span></div>
  </div>;
}

function Metric({ icon: Icon, label, value, note }) {
  return <div className="metric-card"><div className="metric-label"><Icon size={16}/>{label}</div><strong>{value}</strong><small>{note}</small></div>;
}
function ToolCard({ tool, onClick, className = "" }) {
  const Icon = tool.icon;
  return <button className={"tool-card " + className} onClick={onClick}>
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
    {selected === "ddos" && <TrafficAwarenessDemo/>}
    {selected === "ip-intelligence" && <IpIntelligence notify={notify}/>}
    {selected === "site-audit" && <SiteSecurityAudit notify={notify}/>}
    {selected === "fps" && <FpsDemo/>}
    {selected === "crosshair" && <CrosshairStudio notify={notify}/>}
    {selected === "mods" && <ModOrganizer notify={notify}/>}
    {selected === "username-search" && <UsernameSearch/>}
    {selected === "python-analyzer" && <PythonCodeAnalyzer notify={notify}/>}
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


function SiteAvailabilityMonitor() {
  const [services, setServices] = useState([
    { id: "site", label: "WEB SİTESİ", target: window.location.host, state: "checking", status: null, pingMs: null, note: "İlk kontrol bekleniyor." },
    { id: "api", label: "API + VERİTABANI", target: new URL(API_BASE).host, state: "checking", status: null, pingMs: null, note: "İlk kontrol bekleniyor." }
  ]);
  const [checking, setChecking] = useState(true);
  const [lastCheck, setLastCheck] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    let inFlight = false;

    const probe = async (service) => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 8000);
      const startedAt = performance.now();
      try {
        const response = await fetch(service.url, {
          method: "GET",
          mode: "cors",
          credentials: "omit",
          cache: "no-store",
          redirect: "follow",
          headers: { "Accept": service.id === "api" ? "application/json" : "text/html" },
          signal: controller.signal
        });
        const pingMs = Math.round((performance.now() - startedAt) * 10) / 10;
        const status = response.status;
        if (response.body) {
          try { await response.body.cancel(); } catch { /* response timing is already captured */ }
        }
        return {
          id: service.id,
          label: service.label,
          target: service.target,
          state: response.ok ? "online" : "degraded",
          status,
          pingMs,
          note: response.ok
            ? "Gerçek HTTP yanıtı alındı."
            : status === 503 && service.id === "api"
              ? "API erişilebilir; sağlık kontrolü/veritabanı hazır değil."
              : "Sunucu yanıt verdi ancak başarılı HTTP durumu dönmedi."
        };
      } catch (error) {
        return {
          id: service.id,
          label: service.label,
          target: service.target,
          state: "offline",
          status: null,
          pingMs: null,
          note: error?.name === "AbortError"
            ? "8 saniye içinde yanıt alınamadı."
            : "Yanıt alınamadı; ağ, CORS veya servis erişimi kontrol edilmeli."
        };
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    const check = async () => {
      if (inFlight) return;
      inFlight = true;
      if (active) setChecking(true);
      const targets = [
        { id: "site", label: "WEB SİTESİ", target: window.location.host, url: window.location.origin + "/" },
        { id: "api", label: "API + VERİTABANI", target: new URL(API_BASE).host + "/health", url: API_BASE + "/health" }
      ];
      const results = await Promise.all(targets.map(probe));
      if (active) {
        setServices(results);
        setLastCheck(new Date());
        setChecking(false);
      }
      inFlight = false;
    };

    void check();
    const intervalId = window.setInterval(check, 30000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [refreshKey]);

  return <section className="site-monitor-panel" aria-label="Canlı site ve API durumu">
    <div className="site-monitor-head">
      <div>
        <small>LIVE SERVICE WATCH / REAL HTTP CHECK</small>
        <h3>Site &amp; API <i>canlı durumu</i></h3>
        <p>Durum ve yanıt süresi doğrudan tarayıcından ölçülür.</p>
      </div>
      <button type="button" className="site-monitor-refresh" onClick={() => setRefreshKey(value => value + 1)} disabled={checking}>
        <RefreshCw size={14} className={checking ? "spin" : ""}/> {checking ? "KONTROL EDİLİYOR" : "YENİDEN KONTROL ET"}
      </button>
    </div>

    <div className="site-monitor-grid">
      {services.map(service => <article className={"site-monitor-card state-" + service.state} key={service.id}>
        <div className="site-monitor-card-top">
          <span>{service.label}</span>
          <b className={"site-monitor-state state-" + service.state}><i/>{service.state === "online" ? "ONLINE" : service.state === "degraded" ? "DEGRADED" : service.state === "offline" ? "YANIT YOK" : "KONTROL"}</b>
        </div>
        <strong className="site-monitor-ping">{service.pingMs === null ? "—" : service.pingMs.toFixed(1)}<small>{service.pingMs === null ? "" : " ms"}</small></strong>
        <div className="site-monitor-meta"><span>HTTP</span><b>{service.status ?? "—"}</b></div>
        <div className="site-monitor-target">{service.target}</div>
        <p>{service.note}</p>
      </article>)}
    </div>

    <div className="site-monitor-footer">
      <span><i className={checking ? "is-checking" : ""}/>{checking ? "Kontrol yapılıyor" : "Otomatik kontrol aktif · 30 sn"}</span>
      <span>Son kontrol: <b>{lastCheck ? lastCheck.toLocaleTimeString("tr-TR") : "—"}</b></span>
    </div>
    <p className="site-monitor-note">Ping değeri ICMP ping değil; tarayıcından gerçek HTTP isteğinin yanıt süresidir. API kontrolü /health üzerinden veritabanı hazır olma durumunu da denetler. “Yanıt yok” ağ veya CORS kaynaklı da olabilir; tek başına kesin çökme kanıtı değildir.</p>
  </section>;
}


function SiteSecurityAudit({ notify }) {
  const [url, setUrl] = useState("https://example.com");
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [events, setEvents] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function runAudit(event) {
    event.preventDefault();
    setError("");
    setResult(null);
    setEvents([]);
    setProgress(0);
    setStage("Tarama isteği hazırlanıyor.");
    if (!authorized) {
      setError("Devam etmek için hedef üzerinde açıkça test iznin olduğunu onaylamalısın.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(API_BASE + "/api/v1/site-audit", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Accept": "application/x-ndjson" },
        body: JSON.stringify({ url: url.trim(), authorized: true }),
        cache: "no-store"
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.detail || "Güvenlik denetimi başlatılamadı.");
      }
      if (!response.body) throw new Error("Sunucu canlı ilerleme akışını desteklemiyor.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let reportReceived = false;

      const processLine = (line) => {
        if (!line.trim()) return;
        const item = JSON.parse(line);
        if (item.type === "progress") {
          setProgress(Number(item.percent) || 0);
          setStage(item.stage || "Kontrol sürüyor.");
          setEvents(current => [...current.slice(-5), item.stage || "Kontrol adımı tamamlandı."]);
        } else if (item.type === "result") {
          setResult(item.data);
          reportReceived = true;
        } else if (item.type === "error") {
          throw new Error(item.message || "Tarama sırasında hata oluştu.");
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) processLine(line);
        if (done) break;
      }
      if (buffer.trim()) processLine(buffer);
      if (!reportReceived) throw new Error("Sunucudan tamamlanmış tarama raporu alınamadı.");
      notify("Site Security Auditor raporu hazır.");
    } catch (err) {
      setError(err.message || "Tarama sırasında API bağlantısı kesildi.");
    } finally {
      setBusy(false);
    }
  }

  const riskLabel = result?.risk_level === "HIGH" ? "YÜKSEK" :
    result?.risk_level === "MEDIUM" ? "ORTA" :
    result?.risk_level === "LOW" ? "DÜŞÜK" : "BELİRGİN BULGU YOK";

  return <section className="site-audit-shell">
    <div className="site-audit-top">
      <div className="site-audit-emblem"><ShieldCheck size={23}/><i/></div>
      <div className="site-audit-heading">
        <div className="eyebrow">DELUX / PASSIVE WEB SECURITY</div>
        <h2>SITE <i>SECURITY AUDITOR</i></h2>
        <p>Yetkili olduğun alan adını dışarıdan görünen güvenlik yapılandırmaları açısından incele.</p>
      </div>
      <span className="site-audit-live"><i/> GET ONLY</span>
    </div>

    <SiteAvailabilityMonitor />

    <form className="site-audit-form" onSubmit={runAudit}>
      <label htmlFor="site-audit-url">İNCELENECEK WEB SİTESİ</label>
      <div className="site-audit-input"><Globe2 size={17}/><input id="site-audit-url" type="url" required value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com"/></div>
      <label className="site-audit-permission"><input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)}/><span>Bu alan adı bana ait veya site sahibinden açık test izni aldım.</span></label>
      <button className="site-audit-start" disabled={busy || !authorized}>
        {busy ? <><RefreshCw size={16} className="spin"/> ANALİZ SÜRÜYOR</> : <>GÜVENLİK ANALİZİNİ BAŞLAT <ArrowUpRight size={16}/></>}
      </button>
    </form>

    {busy && <div className="site-audit-progress-panel" aria-live="polite">
      <div className="site-audit-progress-head"><div><small>LIVE SCAN PROCESS</small><b>{stage}</b></div><strong>{progress}%</strong></div>
      <div className="site-audit-progress-track"><span style={{width: progress + "%"}}/></div>
      <div className="site-audit-log">
        {events.map((item, index) => <div key={index}><i/>{item}</div>)}
      </div>
      <p>Yüzde, sunucudan tamamlanan gerçek kontrol adımlarına göre güncellenir.</p>
    </div>}

    {error && <div className="site-audit-error"><AlertCircle size={16}/>{error}</div>}

    {result && <div className="site-audit-report">
      <div className="site-audit-report-head">
        <div><div className="eyebrow">AUDIT REPORT / {new Date(result.checked_at).toLocaleString("tr-TR")}</div><h3>Analiz <i>tamamlandı</i></h3><p>{result.target}</p></div>
        <span className={"site-audit-risk risk-" + result.risk_level.toLowerCase()}>{riskLabel}</span>
      </div>

      <div className="site-audit-metrics">
        <div><small>HTTP DURUMU</small><strong>{result.status_code || "—"}</strong><span>{result.final_url}</span></div>
        <div><small>BAŞLIK SKORU</small><strong>{result.header_score}/100</strong><span>Kontrol edilen 6 temel güvenlik başlığı</span></div>
        <div><small>BULGU SAYISI</small><strong>{result.findings.length}</strong><span>{result.finding_counts.high} yüksek · {result.finding_counts.medium} orta · {result.finding_counts.low} düşük</span></div>
        <div><small>DNS ADRESİ</small><strong>{result.dns.length}</strong><span>{result.dns.map(item => item.type).join(" / ") || "Kayıt yok"}</span></div>
      </div>

      <div className="site-audit-signal-grid">
        <article>
          <div className="site-audit-signal-icon"><Shield size={17}/></div>
          <small>WAF / CDN İŞARETİ</small>
          <b>{result.signals.waf.name}</b>
          <p>{result.signals.waf.evidence.length ? result.signals.waf.evidence.join(" · ") : "İncelenen yanıtta belirgin imza görülmedi."}</p>
        </article>
        <article>
          <div className="site-audit-signal-icon"><CheckCircle2 size={17}/></div>
          <small>CLOUDFLARE</small>
          <b>{result.signals.cloudflare.detected ? "İŞARET TESPİT EDİLDİ" : "TESPİT EDİLEMEDİ"}</b>
          <p>{result.signals.cloudflare.confidence} güven seviyesi · {result.signals.cloudflare.evidence.join(" · ") || "Görünür Cloudflare imzası bulunmadı."}</p>
        </article>
        <article>
          <div className="site-audit-signal-icon"><AlertCircle size={17}/></div>
          <small>CAPTCHA WIDGET</small>
          <b>{result.signals.captcha.detected ? result.signals.captcha.providers.join(", ") : "HTML'DE BULUNAMADI"}</b>
          <p>{result.signals.captcha.scope} Bu kontrol sunucu tarafında zorunlu CAPTCHA uygulandığını kanıtlamaz.</p>
        </article>
      </div>

      <div className="site-audit-section-head"><div><small>TECHNICAL REVIEW</small><h4>Kontrol sonuçları</h4></div><span>{result.checks.length} KONTROL</span></div>
      <div className="site-audit-checks">
        {result.checks.map(item => <article key={item.name} className={"site-audit-check status-" + item.status}>
          <span className="site-audit-check-mark">{item.status === "pass" ? <Check size={15}/> : item.status === "warning" ? <AlertCircle size={15}/> : <CircleHelp size={15}/>}</span>
          <div><b>{item.name}</b><p>{item.detail}</p><small>ÖNERİ: {item.recommendation}</small></div>
          <em>{item.status === "pass" ? "OK" : item.status === "warning" ? "İNCELE" : item.status === "not_applicable" ? "N/A" : "BİLGİ"}</em>
        </article>)}
      </div>

      <div className="site-audit-detail-grid">
        <article><div className="site-audit-section-head"><div><small>DNS LOOKUP</small><h4>Çözümlenen adresler</h4></div></div>
          {result.dns.length ? result.dns.map(item => <div className="site-audit-dns" key={item.type + item.address}><span>{item.type}</span><b>{item.address}</b></div>) : <p className="site-audit-muted">DNS adresi bulunamadı.</p>}
        </article>
        <article><div className="site-audit-section-head"><div><small>TRANSPORT SECURITY</small><h4>TLS bağlantısı</h4></div></div>
          {result.tls ? <><div className="site-audit-dns"><span>PROTOKOL</span><b>{result.tls.version || "Bilinmiyor"}</b></div><div className="site-audit-dns"><span>ŞİFRELEME</span><b>{result.tls.cipher || "Bilinmiyor"}</b></div><div className="site-audit-dns"><span>SERTİFİKA</span><b>{result.tls.expires || "Bitiş tarihi alınamadı"}</b></div></> : <p className="site-audit-muted">TLS bilgisi alınamadı veya HTTPS kullanılmıyor.</p>}
        </article>
      </div>

      <details className="site-audit-raw"><summary>Görünen HTTP başlıklarını göster</summary><pre>{JSON.stringify(result.headers, null, 2)}</pre></details>
      <div className="site-audit-footnote"><ShieldCheck size={15}/><p>Bu sonuç, oturum açmadan alınan tek sayfalık GET yanıtına dayanır. Alt sayfalar, giriş sonrası alanlar, sunucu kodu ve veritabanı test edilmedi. Cloudflare/CAPTCHA bulunamaması kullanılmadıkları anlamına kesin olarak gelmez. Bu rapor tam kapsamlı sızma testi değildir.</p></div>
    </div>}
  </section>;
}

function IpIntelligence({ notify }) {
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [checkedAt, setCheckedAt] = useState(null);
  const [deviceLocation, setDeviceLocation] = useState(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [placeData, setPlaceData] = useState(null);
  const [placeBusy, setPlaceBusy] = useState(false);
  const [placeError, setPlaceError] = useState("");

  async function lookupOwnIp(force = false) {
    setBusy(true);
    setError("");
    const cacheKey = "dht.ipintel.api.v2";
    try {
      if (!force) {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
        if (cached?.data?.ip && Date.now() - cached.savedAt < 10 * 60 * 1000) {
          setData(cached.data);
          setCheckedAt(new Date(cached.savedAt));
          setBusy(false);
          notify("Son 10 dakika içindeki IP sonucu kullanıldı.");
          return;
        }
      }
    } catch {
      // Session storage is optional; continue with a live request.
    }

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      // The Delux API proxies provider requests server-side to avoid browser VPN/CORS failures.
      const response = await fetch(API_BASE + "/api/v1/network/ip", {
        method: "GET",
        credentials: "include",
        headers: { "Accept": "application/json" },
        cache: "no-store",
        signal: controller.signal
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || `IP servisi yanıt vermedi (${response.status}).`);
      if (!result.ip) throw new Error("IP bilgisi sağlayıcıdan alınamadı.");
      const now = Date.now();
      setData(result);
      setCheckedAt(new Date(now));
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ data: result, savedAt: now })); } catch {
        // Private browsing or storage restrictions may disable session storage.
      }
      notify("Genel IP ve ağ bilgileri canlı kaynaktan alındı.");
    } catch (err) {
      setError(err.name === "AbortError" ? "İstek zaman aşımına uğradı. Tekrar deneyebilirsin." : (err.message || "IP servisine bağlanılamadı."));
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  async function copyIp() {
    if (!data?.ip) return;
    try {
      await navigator.clipboard.writeText(data.ip);
      notify("IP adresi panoya kopyalandı.");
    } catch {
      setError("Tarayıcı panoya kopyalamaya izin vermedi. IP adresini seçerek kopyalayabilirsin.");
    }
  }

  async function resolvePlaceName(coords) {
    setPlaceBusy(true);
    setPlaceError("");
    try {
      const query = new URLSearchParams({
        lat: String(coords.latitude),
        lon: String(coords.longitude)
      });
      const response = await fetch(API_BASE + "/api/v1/network/reverse-location?" + query.toString(), {
        method: "GET",
        credentials: "include",
        headers: { "Accept": "application/json" },
        cache: "no-store"
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || "GPS konumunun yer adı çözümlenemedi.");
      setPlaceData(result);
    } catch (err) {
      setPlaceError(err.message || "Yer bilgisi alınamadı; koordinatlar yine de kullanılabilir.");
    } finally {
      setPlaceBusy(false);
    }
  }

  function getPreciseLocation() {
    setLocationError("");
    setPlaceError("");
    setPlaceData(null);
    if (!navigator.geolocation) {
      setLocationError("Bu tarayıcı cihaz konumu özelliğini desteklemiyor.");
      return;
    }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      position => {
        const coords = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          altitude: position.coords.altitude,
          timestamp: position.timestamp
        };
        setDeviceLocation(coords);
        setLocationBusy(false);
        notify("Tarayıcının cihaz konumu alındı.");
        resolvePlaceName(coords);
      },
      geoError => {
        const messages = {
          1: "Konum izni verilmedi. Tarayıcı ayarlarından izin verip tekrar deneyebilirsin.",
          2: "Cihaz konumu şu anda belirlenemedi.",
          3: "Konum isteği zaman aşımına uğradı."
        };
        setLocationError(messages[geoError.code] || "Konum alınamadı.");
        setLocationBusy(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  }

  const countryFlag = data?.country_code
    ? String.fromCodePoint(...data.country_code.toUpperCase().split("").map(char => char.charCodeAt(0) + 127397))
    : "🌐";
  const rows = data ? [
    ["IP sürümü", data.ip?.includes(":") ? "IPv6" : "IPv4"],
    ["Kıta", data.continent_code],
    ["Ülke", data.country],
    ["Ülke kodu", data.country_code],
    ["Bölge / eyalet", data.region],
    ["IP veri tabanı şehri (tahmini)", data.city],
    ["IP konum doğruluk yarıçapı (tahmini)", data.accuracy != null ? data.accuracy + " km" : null],
    ["IP enlemi (tahmini)", data.latitude],
    ["IP boylamı (tahmini)", data.longitude],
    ["İnternet sağlayıcısı", data.connection?.isp],
    ["Ağ organizasyonu", data.connection?.org],
    ["ASN", data.connection?.asn != null ? (String(data.connection.asn).startsWith("AS") ? data.connection.asn : "AS" + data.connection.asn) : null],
    ["Sağlayıcı alan adı", data.connection?.domain],
    ["Saat dilimi", data.timezone?.id],
    ["UTC farkı", data.timezone?.utc],
    ["Yerel saat", data.timezone?.current_time],
    ["Para birimi", data.currency?.name],
    ["Para birimi kodu", data.currency?.code],
    ["VPN işareti", data.security?.vpn == null ? null : (data.security.vpn ? "Evet" : "Hayır")],
    ["Proxy işareti", data.security?.proxy == null ? null : (data.security.proxy ? "Evet" : "Hayır")],
    ["Tor işareti", data.security?.tor == null ? null : (data.security.tor ? "Evet" : "Hayır")],
    ["Hosting ağı", data.security?.hosting == null ? null : (data.security.hosting ? "Evet" : "Hayır")]
  ].filter(([, value]) => value !== null && value !== undefined && value !== "") : [];

  const networkInfo = typeof navigator !== "undefined"
    ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection)
    : null;
  const browserRows = networkInfo ? [
    ["Tarayıcı bağlantı türü", networkInfo.effectiveType],
    ["Tarayıcı tahmini downlink", typeof networkInfo.downlink === "number" ? networkInfo.downlink + " Mbps" : null],
    ["Tarayıcı tahmini RTT", typeof networkInfo.rtt === "number" ? networkInfo.rtt + " ms" : null],
    ["Veri tasarrufu", networkInfo.saveData == null ? null : (networkInfo.saveData ? "Açık" : "Kapalı")]
  ].filter(([, value]) => value !== null && value !== undefined && value !== "") : [];

  return <div className="work-card ip-lookup-shell">
    <div className="ip-lookup-header">
      <div className="ip-lookup-emblem"><Globe2 size={25}/><span/></div>
      <div className="ip-lookup-heading">
        <div className="eyebrow">DELUX NETWORK INTELLIGENCE / LIVE LOOKUP</div>
        <h2>IP <i>Intelligence</i></h2>
        <p>Genel IP, ağ organizasyonu, tahmini konum ve bağlantı ölçümleri.</p>
      </div>
      <span className="ip-live-chip"><i/> LIVE API</span>
    </div>

    <div className="ip-lookup-action">
      <div>
        <b>Genel IP ve ağ bilgileri</b>
        <p>Delux API, IPWho.is ve GeoJS kaynaklarından bağlantı bilgilerini alır. Sonuçlar bu tarayıcıda 10 dakika önbelleğe alınır.</p>
      </div>
      <button className="btn-primary ip-lookup-button" onClick={() => lookupOwnIp(Boolean(data))} disabled={busy}>
        {busy ? <><RefreshCw className="spin" size={16}/> BİLGİLER ALINIYOR</> : <><Globe2 size={16}/> {data ? "IP BİLGİLERİNİ YENİLE" : "IP ADRESİMİ ÖĞREN"}</>}
      </button>
    </div>

    {busy && <div className="ip-loading"><span/><b>CANLI IP KAYNAĞINA BAĞLANILIYOR</b><small>Genel IP ve ağ meta verileri sorgulanıyor</small></div>}
    {error && <div className="ip-error"><AlertCircle size={16}/><span>{error}</span></div>}

    {data && <>
      <section className="ip-address-hero">
        <div className="ip-address-orbit"/>
        <div className="ip-address-copy">
          <span>YOUR PUBLIC IP ADDRESS</span>
          <strong>{data.ip}</strong>
          <small>{countryFlag} {data.country || "Ülke bilgisi yok"} · {data.ip?.includes(":") ? "IPv6" : "IPv4"}</small>
        </div>
        <button className="ip-copy-button" onClick={copyIp}><Clipboard size={15}/> IP'Yİ KOPYALA</button>
      </section>

      <div className="ip-location-strip">
        <div className="ip-location-icon"><Globe2 size={18}/></div>
        <div><small>{placeData ? "CİHAZ KONUMUNA GÖRE YER BİLGİSİ" : "IP TABANLI YAKLAŞIK KONUM"}</small><b>{placeData ? [placeData.district, placeData.city, placeData.region, placeData.country].filter((value, index, array) => value && array.indexOf(value) === index).join(" · ") : [data.city, data.region, data.country].filter(Boolean).join(" · ") || "Konum bilgisi sağlanmadı"}</b></div>
        <span>{countryFlag}</span>
      </div>

      <section className="ip-device-location">
        <div className="ip-device-location-copy">
          <div className="eyebrow">OPTIONAL / BROWSER LOCATION PERMISSION</div>
          <b>Cihaz konumu (tarayıcı izniyle)</b>
          <p>IP şehri tahminidir. Bu düğmeyle tarayıcı konum izni açılır. Onayından sonra koordinatların şehir/ilçe eşleştirmesi için Delux API üzerinden OpenStreetMap'e iletilir; sokak ve kapı numarası sorgulanmaz.</p>
        </div>
        <button className="ip-location-button" onClick={getPreciseLocation} disabled={locationBusy}>
          {locationBusy ? <><RefreshCw className="spin" size={14}/> KONUM ALINIYOR</> : <><MapPin size={14}/> CİHAZ KONUMUMU AL</>}
        </button>
        {locationError && <div className="ip-location-error">{locationError}</div>}
        {placeBusy && <div className="ip-location-error">GPS koordinatına en yakın yer bilgisi sorgulanıyor…</div>}
        {placeError && <div className="ip-location-error">{placeError}</div>}
        {deviceLocation && <div className="ip-device-location-result">
          <div><small>CİHAZ KOORDİNATI</small><b>{deviceLocation.latitude.toFixed(6)}, {deviceLocation.longitude.toFixed(6)}</b></div>
          <div><small>TARAYICI DOĞRULUK YARIÇAPI</small><b>±{Math.round(deviceLocation.accuracy)} metre</b></div>
          {deviceLocation.altitude != null && <div><small>YÜKSEKLİK</small><b>{Math.round(deviceLocation.altitude)} metre</b></div>}
          {placeData && <>
            <div><small>YER / İLÇE EŞLEŞMESİ</small><b>{[placeData.district, placeData.city, placeData.region, placeData.country].filter((value, index, array) => value && array.indexOf(value) === index).join(" · ") || "Harita yer adı bulunamadı"}</b></div>
            <div className="ip-osm-attribution">{placeData.location_precision}. <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{placeData.attribution}</a></div>
          </>}
          <a href={`https://www.openstreetmap.org/?mlat=${deviceLocation.latitude}&mlon=${deviceLocation.longitude}#map=16/${deviceLocation.latitude}/${deviceLocation.longitude}`} target="_blank" rel="noreferrer">HARİTADA GÖSTER <ArrowUpRight size={13}/></a>
        </div>}
      </section>

      <div className="ip-info-heading"><div><span className="eyebrow">NETWORK / GEO / ASN / TIMEZONE</span><h3>Genel IP detayları</h3></div><span>{rows.length} VERİ ALANI</span></div>
      <div className="ip-info-grid">
        {rows.map(([label, value]) => <div className="ip-info-item" key={label}><small>{label}</small><b>{String(value)}</b></div>)}
      </div>

      {browserRows.length > 0 && <>
        <div className="ip-info-heading"><div><span className="eyebrow">BROWSER NETWORK INFORMATION</span><h3>Tarayıcı bağlantı ipuçları</h3></div></div>
        <div className="ip-info-grid">
          {browserRows.map(([label, value]) => <div className="ip-info-item" key={label}><small>{label}</small><b>{String(value)}</b></div>)}
        </div>
        <p className="ip-speed-footnote">Bu alanlar tarayıcının yaklaşık bağlantı ipuçlarıdır; gerçek hız ölçümü aşağıdaki testle yapılır.</p>
      </>}

      <details className="ip-raw-data">
        <summary>HAM GEO API YANITINI GÖSTER <ArrowRight size={13}/></summary>
        <pre>{JSON.stringify(data, null, 2)}</pre>
      </details>
      <div className="ip-result-footer"><CheckCircle2 size={15}/><span>Kaynak: {data.sources?.join(" + ") || "Delux IP API"} · {checkedAt?.toLocaleString("tr-TR")}</span></div>
    </>}

    <NetworkSpeedTest/>

    <div className="ip-privacy-note"><ShieldCheck size={15}/><p>Genel IP ve yaklaşık şehir/ağ bilgisi Delux API üzerinden IPWho.is ve GeoJS kaynaklarından sorgulanır. Cihaz konumu yalnızca sen tıkladığında ve tarayıcı izni verdiğinde alınır; şehir/ilçe eşleştirmesi için koordinatlar Delux API ve OpenStreetMap Nominatim'e iletilir. Koordinatlar Delux hesabına veya veritabanına kaydedilmez. MAC adresi ve özel ağ IP'si web tarayıcısından güvenilir biçimde okunamaz. Hız testi gerçek veri aktarımıyla Delux sunucusuna olan bağlantıyı ölçer; en yakın ISS test noktasıyla aynı sonuç olmak zorunda değildir.</p></div>
  </div>;
}

function NetworkSpeedTest() {
  const [running, setRunning] = useState(false);
  const [stage, setStage] = useState("HAZIR");
  const [result, setResult] = useState(null);
  const [warning, setWarning] = useState("");

  const mbps = (bytes, milliseconds) => milliseconds > 0 ? (bytes * 8 / (milliseconds / 1000) / 1e6) : 0;
  const makePayload = size => {
    const payload = new Uint8Array(size);
    if (window.crypto?.getRandomValues) {
      for (let offset = 0; offset < size; offset += 65536) {
        window.crypto.getRandomValues(payload.subarray(offset, Math.min(offset + 65536, size)));
      }
    } else {
      for (let i = 0; i < size; i += 1) payload[i] = Math.floor(Math.random() * 256);
    }
    return payload;
  };

  async function timedFetch(url, options = {}) {
    const started = performance.now();
    const response = await fetch(url, {
      cache: "no-store",
      credentials: "include",
      ...options
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.detail || `Delux hız API'si yanıt vermedi (${response.status}).`);
    }
    return { response, elapsed: performance.now() - started };
  }

  async function startSpeedTest() {
    if (running) return;
    setResult(null);
    setWarning("");
    setStage("API BAĞLANTISI KONTROL EDİLİYOR");
    setRunning(true);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 75000);
    try {
      const pingSamples = [];
      for (let i = 0; i < 4; i += 1) {
        setStage(`PING ÖLÇÜLÜYOR · ${i + 1}/4`);
        const { elapsed } = await timedFetch(API_BASE + "/api/v1/network/ping?run=" + Date.now() + "-" + i, {
          method: "GET",
          signal: controller.signal
        });
        pingSamples.push(elapsed);
      }

      const downloadBytes = 4 * 1024 * 1024;
      const uploadBytes = 2 * 1024 * 1024;
      let totalDownloadBytes = 0;
      let totalDownloadMs = 0;
      for (let i = 0; i < 2; i += 1) {
        setStage(`DOWNLOAD ÖLÇÜLÜYOR · ${i + 1}/2`);
        const started = performance.now();
        const response = await fetch(
          API_BASE + "/api/v1/network/speed/download?size=" + downloadBytes + "&run=" + Date.now() + "-" + i,
          { method: "GET", credentials: "include", cache: "no-store", signal: controller.signal }
        );
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.detail || `İndirme testi başarısız (${response.status}).`);
        }
        const data = await response.arrayBuffer();
        totalDownloadBytes += data.byteLength;
        totalDownloadMs += performance.now() - started;
      }

      let totalUploadBytes = 0;
      let totalUploadMs = 0;
      for (let i = 0; i < 2; i += 1) {
        setStage(`UPLOAD ÖLÇÜLÜYOR · ${i + 1}/2`);
        const payload = makePayload(uploadBytes);
        const started = performance.now();
        const response = await fetch(API_BASE + "/api/v1/network/speed/upload?run=" + Date.now() + "-" + i, {
          method: "POST",
          credentials: "include",
          cache: "no-store",
          headers: { "Content-Type": "application/octet-stream" },
          body: payload,
          signal: controller.signal
        });
        const elapsed = performance.now() - started;
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.detail || `Yükleme testi başarısız (${response.status}).`);
        const accepted = Number(body.received_bytes);
        if (!accepted || accepted !== payload.byteLength) throw new Error("Yükleme verisi sunucuya eksiksiz ulaşmadı.");
        totalUploadBytes += accepted;
        totalUploadMs += elapsed;
      }

      const sortedPing = [...pingSamples].sort((a,b) => a-b);
      const ping = (sortedPing[1] + sortedPing[2]) / 2;
      const jitter = pingSamples.slice(1).reduce((sum, value, index) => sum + Math.abs(value - pingSamples[index]), 0) / Math.max(1, pingSamples.length - 1);
      setResult({
        download: mbps(totalDownloadBytes, totalDownloadMs),
        upload: mbps(totalUploadBytes, totalUploadMs),
        latency: ping,
        jitter,
        loadedDownloadLatency: null,
        loadedUploadLatency: null,
        bytes: totalDownloadBytes + totalUploadBytes,
        duration: totalDownloadMs + totalUploadMs + pingSamples.reduce((a,b) => a+b,0),
        server: "Delux API / Render"
      });
      setStage("TEST TAMAMLANDI");
    } catch (err) {
      setWarning(err.name === "AbortError"
        ? "Test zaman aşımına uğradı. Bağlantı veya VPN testi engelliyor olabilir."
        : (err.message || "Hız testi tamamlanamadı."));
      setStage("TEST BAŞARISIZ");
    } finally {
      window.clearTimeout(timeout);
      setRunning(false);
    }
  }

  const speed = value => value == null ? "—" : value.toFixed(2) + " Mbps";
  const latency = value => value == null ? "—" : value.toFixed(1) + " ms";
  const volume = bytes => !bytes ? "—" : (bytes / 1e6).toFixed(1) + " MB";

  return <section className="ip-speedtest">
    <div className="ip-speedtest-heading">
      <div><span className="eyebrow">DELUX API / REAL TRANSFER TEST</span><h3>İnternet hız testi</h3><p>Delux API düğümüne gerçek indirme ve yükleme trafiği gönderir.</p></div>
      <span className={"ip-speedtest-status " + (running ? "is-testing" : result ? "is-done" : "")}><i/>{running ? "TEST ÇALIŞIYOR" : result ? "TAMAMLANDI" : "BEKLEMEDE"}</span>
    </div>
    <div className="ip-speedtest-action">
      <p>Test başına yaklaşık 12.6 MB veri aktarılır: 8.4 MB indirme ve 4.2 MB yükleme. Sonuç, cihazın Delux sunucusuna olan bağlantısını ölçer; genel ISS hattı için yaklaşık göstergedir.</p>
      <button className="ip-speedtest-button" onClick={startSpeedTest} disabled={running}>
        {running ? <><RefreshCw className="spin" size={14}/> {stage}</> : <><Activity size={15}/> {result ? "YENİDEN TEST ET" : "HIZ TESTİNİ BAŞLAT"}</>}
      </button>
    </div>
    {running && <div className="ip-speedtest-progress"><span className="ip-speedtest-pulse"/><b>{stage}</b><div><i/></div></div>}
    {warning && <div className="ip-speedtest-warning"><AlertCircle size={14}/>{warning}</div>}
    {result && <div className="ip-speedtest-results">
      <div className="ip-speed-metric ip-speed-download"><Download size={17}/><small>DOWNLOAD</small><strong>{speed(result.download)}</strong></div>
      <div className="ip-speed-metric ip-speed-upload"><Upload size={17}/><small>UPLOAD</small><strong>{speed(result.upload)}</strong></div>
      <div className="ip-speed-metric"><Activity size={17}/><small>API PING</small><strong>{latency(result.latency)}</strong></div>
      <div className="ip-speed-metric"><Activity size={17}/><small>JITTER</small><strong>{latency(result.jitter)}</strong></div>
      <div className="ip-speed-extra"><span>Aktarılan veri <b>{volume(result.bytes)}</b></span><span>Test süresi <b>{(result.duration / 1000).toFixed(1)} sn</b></span><span>Ölçüm noktası <b>{result.server}</b></span></div>
    </div>}
    <p className="ip-speed-disclosure"><ShieldCheck size={14}/> Test yalnızca sen başlattığında çalışır. Yükleme verisi sunucuda kaydedilmez; hız testi sonucu bu oturumda görüntülenir.</p>
  </section>;
}


function TrafficAwarenessDemo() {
  const [step, setStep] = useState(0);
  const scenarios = [
    { label: "NORMAL KULLANIM", queue: "DENGELİ", protection: "İZLEME AÇIK", width: "28%", description: "Örnek sistem akışı dengeli. Bu ekranda yalnızca temsili değerler gösterilir." },
    { label: "YOĞUNLUK ALGILANDI", queue: "ARTIYOR", protection: "KONTROL BEKLİYOR", width: "88%", description: "Temsili yoğunluk artışı gösteriliyor. Gerçek bir hedefe istek gönderilmez." },
    { label: "KORUMA SENARYOSU", queue: "DENGELENİYOR", protection: "SINIRLAMA DEMOSU", width: "36%", description: "Eğitim amaçlı koruma aşaması. Gerçek ağ trafiği veya saldırı işlemi yoktur." }
  ];
  const scenario = scenarios[step];
  return <div className="work-card traffic-demo">
    <div className="work-intro">
      <div className="work-icon"><ShieldCheck size={20}/></div>
      <div><b>Yerel trafik farkındalık demosu</b><p>DDoS etkisini ve temel koruma kavramlarını örnek ekran üzerinden incele. Simülasyon yalnızca bu sayfada çalışır.</p></div>
    </div>
    <div className="traffic-demo-stats">
      <div><small>SENARYO</small><strong>{step + 1}/3</strong></div>
      <div><small>GERÇEK AĞ İSTEĞİ</small><strong>0</strong></div>
      <div><small>KORUMA DURUMU</small><strong>{scenario.protection}</strong></div>
    </div>
    <div className="traffic-demo-panel">
      <div className="traffic-demo-panel-head"><span>{scenario.label}</span><b>{scenario.queue}</b></div>
      <div className="traffic-demo-meter"><span style={{width: scenario.width}}/></div>
      <p>{scenario.description}</p>
    </div>
    <button className="btn-primary traffic-demo-button" onClick={() => setStep(value => (value + 1) % scenarios.length)}>
      SENARYOYU İLERLET <ArrowRight size={15}/>
    </button>
    <p className="traffic-demo-note"><Shield size={14}/> Tamamen yerel görsel demo. Ağ taraması, paket gönderimi veya hedefe trafik üretimi yapılmaz.</p>
  </div>;
}

function useSavedList(key) {
  const [items, setItems] = useState(() => {
    const stored = readStore(key, []);
    if (key === STORAGE.crosshair) {
      return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : null;
    }
    return Array.isArray(stored) ? stored : [];
  });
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
  const defaults = { color: "#a6ff6b", size: 34, gap: 7, thickness: 3, outline: true };
  const stored = readStore(STORAGE.crosshair, null);
  const saved = stored && typeof stored === "object" && !Array.isArray(stored) ? { ...defaults, ...stored } : defaults;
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
    const link = document.createElement("a"); link.download = "delux-crosshair.png";
    const exportUrl = canvas.toDataURL("image/png"); link.href = exportUrl; link.click();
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
    if (!enabled) { setFps(0); return undefined; }
    let frame = 0;
    let start = performance.now();
    let raf = 0;
    const tick = (now) => {
      frame++;
      if (now - start >= 600) {
        setFps(Math.round(frame * 1000 / (now - start)));
        frame = 0;
        start = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [enabled]);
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
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "delux-local-data.json"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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


function DatabasePage({ notify }) {
  const [files, setFiles] = useState([]);
  const [used, setUsed] = useState(0);
  const [limit, setLimit] = useState(50 * 1024 * 1024);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const formatBytes = (value) => {
    const n = Number(value) || 0;
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / (1024 * 1024)).toFixed(2) + " MB";
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(API_BASE + "/api/v1/database/files", { credentials:"include", cache:"no-store" })
      .then(async response => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || "DATABASE dosyaları alınamadı.");
        if (active) {
          setFiles(data.files || []);
          setUsed(Number(data.used_bytes) || 0);
          setLimit(Number(data.limit_bytes) || 50 * 1024 * 1024);
          setError("");
        }
      })
      .catch(err => { if (active) setError(err.message || "Veritabanına ulaşılamadı."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  const upload = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    setUploading(true);
    setError("");
    try {
      for (const file of selected) {
        if (file.size > 4 * 1024 * 1024) throw new Error(file.name + ": dosya başına sınır 4 MB.");
        const form = new FormData();
        form.append("file", file);
        const response = await fetch(API_BASE + "/api/v1/database/files", {
          method:"POST", credentials:"include", body:form
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.detail || file.name + " yüklenemedi.");
      }
      notify(selected.length + " dosya DATABASE alanına kaydedildi.");
      setRefreshKey(value => value + 1);
    } catch (err) {
      setError(err.message || "Dosya yüklenemedi.");
      setRefreshKey(value => value + 1);
    } finally { setUploading(false); }
  };

  const download = async (file) => {
    try {
      const response = await fetch(API_BASE + "/api/v1/database/files/" + encodeURIComponent(file.id) + "/download", { credentials:"include", cache:"no-store" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "Dosya indirilemedi.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = file.filename; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) { setError(err.message || "İndirme başarısız."); }
  };

  const remove = async (file) => {
    if (!window.confirm(file.filename + " kalıcı olarak silinsin mi?")) return;
    try {
      const response = await fetch(API_BASE + "/api/v1/database/files/" + encodeURIComponent(file.id), {
        method:"DELETE", credentials:"include"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Dosya silinemedi.");
      notify("Dosya silindi.");
      setRefreshKey(value => value + 1);
    } catch (err) { setError(err.message || "Silme başarısız."); }
  };

  return <div className="database-page">
    <div className="page-heading">
      <div className="eyebrow">DELUX CORE / PRIVATE FILE VAULT</div>
      <h1>DATABASE <i>DEPOSU</i></h1>
      <p>Dosyalarını hesabına özel, kalıcı veritabanı alanında sakla. Yüklenen dosyalar çalıştırılmaz; yalnızca saklanır ve indirilir.</p>
    </div>
    <section className="database-storage">
      <div><span className="database-kicker">KİŞİSEL DEPOLAMA</span><b>{formatBytes(used)} <small>/ {formatBytes(limit)}</small></b></div>
      <div className="database-track"><span style={{width:Math.min(100, limit ? used / limit * 100 : 0) + "%"}}/></div>
      <small>Dosya başına en fazla 4 MB · Hesap başına toplam 50 MB · Yalnızca hesabın erişebilir</small>
    </section>
    <label className={"database-upload " + (uploading ? "is-uploading" : "")}>
      <Upload size={23}/>
      <b>{uploading ? "DOSYALAR YÜKLENİYOR..." : "DOSYALARINI BURAYA EKLE"}</b>
      <span>Bir veya birden fazla dosya seç · Kod, metin, arşiv ve görsel dosyaları</span>
      <input type="file" multiple disabled={uploading} onChange={upload}/>
    </label>
    {error && <div className="database-error"><AlertCircle size={15}/>{error}</div>}
    <div className="database-list-head"><div><span className="database-kicker">PERSISTENT STORAGE</span><h2>Dosyalarım <small>{files.length}</small></h2></div><button className="database-refresh" onClick={()=>setRefreshKey(v=>v+1)} disabled={loading}><RefreshCw size={14}/> YENİLE</button></div>
    {loading ? <div className="database-empty">Dosyalar yükleniyor…</div> : files.length ? <div className="database-file-list">
      {files.map(file=><article className="database-file" key={file.id}>
        <span className="database-file-icon"><FileCode2 size={18}/></span>
        <div className="database-file-info"><b>{file.filename}</b><small>{formatBytes(file.size_bytes)} · {new Date(file.created_at).toLocaleString("tr-TR")} · SHA-256: {file.sha256.slice(0,16)}…</small></div>
        <div className="database-file-actions"><button onClick={()=>download(file)} title="İndir"><Download size={15}/></button><button className="is-danger" onClick={()=>remove(file)} title="Sil"><Trash2 size={15}/></button></div>
      </article>)}
    </div> : <div className="database-empty"><Database size={25}/><b>Henüz dosya yok</b><span>İlk dosyanı yukarıdan yükleyebilirsin.</span></div>}
    <p className="database-footnote"><ShieldCheck size={14}/> Dosyalar kullanıcı hesabına göre ayrılır. İndirmeler oturum doğrulaması ister ve dosyalar güvenlik için ekranda çalıştırılmaz.</p>
  </div>;
}

function AboutPage({ apiState }) {
  return <div className="about-grid">
    <div className="about-card"><div className="eyebrow">PLATFORM STATUS</div><h2>DELUX HACK TOOLS</h2><p>Bu sürümde altı modül çalışır durumdadır. Web kontrolleri salt okunur GET isteğiyle sınırlıdır; diğer yardımcılar tarayıcıda yerel çalışır.</p><div className="about-status"><span className="live-dot"/>{apiState === "online" ? "Analiz API bağlantısı aktif" : "Analiz API yanıt vermiyor / ücretsiz sunucu uykuya geçmiş olabilir"}</div></div>
    <div className="about-card"><div className="eyebrow">ACCOUNT ACCESS</div><h2>Üyelik ve güvenli giriş</h2><p>Üye kaydı ve rol bazlı giriş API üzerinden çalışır. VIP, Admin ve Developer hesapları yalnızca önceden yetkilendirilmiş hesaplarla giriş yapabilir. Rol panelleri ve yönetim araçları ayrı geliştirme aşamasındadır.</p><span className="status-pill">KAYIT / GİRİŞ ETKİN</span></div>
    <div className="about-card"><div className="eyebrow">PRIVACY</div><h2>Veri kullanımı</h2><p>Yerel listeler cihazındaki tarayıcı depolamasında saklanır. Web analiz API'si yalnızca gönderdiğin URL'ye sınırlı GET isteği yapar; sayfa içeriğini indirmez veya kimlik bilgisi istemez.</p></div>
    <div className="about-card"><div className="eyebrow">SAFE USE</div><h2>Yetkili kullanım</h2><p>Web incelemesini yalnızca sahibi olduğun veya açıkça test iznin bulunan sitelerde çalıştır. Bu araç güvenlik denetiminin yerini tutmaz ve bir sitenin güvenli olduğunu garanti etmez.</p></div>
  </div>;
}



const SUPPORT_STATUS = {
  open: "Açık", in_progress: "İnceleniyor", waiting_user: "Yanıt bekleniyor",
  resolved: "Çözüldü", closed: "Kapatıldı"
};
const SUPPORT_PRIORITY = { low: "Düşük", normal: "Normal", high: "Yüksek", urgent: "Acil" };
const SUPPORT_CATEGORY = {
  account: "Hesap", access: "Giriş / erişim", technical: "Teknik sorun",
  suggestion: "Öneri", other: "Diğer"
};
function supportDate(value) {
  return value ? new Date(value).toLocaleString("tr-TR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" }) : "";
}

function SupportMessageForm({ onSubmit, submitting, ticketMode = false }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("technical");
  const [priority, setPriority] = useState("normal");
  const [message, setMessage] = useState("");
  const [files, setFiles] = useState([]);
  const [localError, setLocalError] = useState("");
  const [previews, setPreviews] = useState([]);

  useEffect(() => {
    const next = files.map(file => ({ name:file.name, url:URL.createObjectURL(file) }));
    setPreviews(next);
    return () => next.forEach(item => URL.revokeObjectURL(item.url));
  }, [files]);

  const chooseFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    if (selected.length > 3) {
      setLocalError("Bir mesajda en fazla 3 görsel ekleyebilirsin.");
      event.target.value = "";
      return;
    }
    if (selected.some(file => !["image/jpeg","image/png","image/webp"].includes(file.type))) {
      setLocalError("Yalnızca JPG, PNG veya WebP görselleri kabul edilir.");
      event.target.value = "";
      return;
    }
    if (selected.some(file => file.size > 2 * 1024 * 1024) || selected.reduce((sum,file)=>sum+file.size,0) > 5 * 1024 * 1024) {
      setLocalError("Her görsel en fazla 2 MB, toplam yükleme en fazla 5 MB olabilir.");
      event.target.value = "";
      return;
    }
    setLocalError("");
    setFiles(selected);
  };

  const submit = async (event) => {
    event.preventDefault();
    setLocalError("");
    const formElement = event.currentTarget;
    if (ticketMode && subject.trim().length < 5) {
      setLocalError("Konu başlığını en az 5 karakter yaz.");
      return;
    }
    if (message.trim().length < 10) {
      setLocalError("Mesajını en az 10 karakter olacak şekilde yaz.");
      return;
    }
    const form = new FormData();
    form.append("message", message.trim());
    if (ticketMode) {
      form.append("subject", subject.trim());
      form.append("category", category);
      form.append("priority", priority);
    }
    files.forEach(file => form.append("attachments", file));
    const success = await onSubmit(form);
    if (success) {
      setSubject("");
      setMessage("");
      setFiles([]);
      setLocalError("");
      const input = formElement.querySelector('input[type="file"]');
      if (input) input.value = "";
    }
  };

  return <form className={"support-compose " + (ticketMode ? "support-compose-ticket" : "support-compose-reply")} onSubmit={submit}>
    {ticketMode && <div className="support-form-hero">
      <div className="support-form-hero-icon"><Ticket size={21}/></div>
      <div><span>DELUX SUPPORT / NEW CASE</span><b>Yeni destek talebi oluştur</b><small>Konuyu seç, detayları paylaş; talebini takip edebileceğin özel bir kayıt açılsın.</small></div>
      <div className="support-form-hero-mark">DHT<span>01</span></div>
    </div>}
    {ticketMode && <div className="support-form-steps" aria-label="Talep oluşturma adımları">
      <span className="is-active"><i>01</i><b>KONU</b></span><span className="support-step-line"/>
      <span><i>02</i><b>AÇIKLAMA</b></span><span className="support-step-line"/>
      <span><i>03</i><b>GÖNDER</b></span>
    </div>}
    {ticketMode && <div className="support-form-fields">
      <label className="support-field support-subject-field"><span className="support-field-caption">TALEP BAŞLIĞI</span>
        <input value={subject} maxLength={120} onChange={event=>setSubject(event.target.value)} placeholder="Sorununu birkaç kelimeyle özetle..." />
      </label>
      <div className="support-field-grid">
        <label className="support-field"><span className="support-field-caption">KONU KATEGORİSİ</span>
          <select value={category} onChange={event=>setCategory(event.target.value)}>
            <option value="account">Hesap</option><option value="access">Giriş / erişim</option>
            <option value="technical">Teknik sorun</option><option value="suggestion">Öneri</option><option value="other">Diğer</option>
          </select>
        </label>
        <label className="support-field"><span className="support-field-caption">ÖNCELİK SEVİYESİ</span>
          <select value={priority} onChange={event=>setPriority(event.target.value)}>
            <option value="low">Düşük</option><option value="normal">Normal</option><option value="high">Yüksek</option>
          </select>
        </label>
      </div>
    </div>}
    <label className="support-field support-message-field"><span className="support-field-caption">{ticketMode ? "TALEP AÇIKLAMASI" : "YANITIN"}</span>
      <textarea value={message} maxLength={5000} onChange={event=>setMessage(event.target.value)} placeholder={ticketMode ? "Yaşadığın sorunu, gördüğün hata mesajını ve denediğin adımları ayrıntılı biçimde anlat..." : "Yanıtını buraya yaz..."} rows={ticketMode ? 7 : 4}/>
      <small className="support-char-count">{message.length}/5000</small>
    </label>
    <div className="support-upload-row">
      <label className="support-upload-button"><ImagePlus size={16}/> Görsel ekle
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={chooseFiles}/>
      </label>
      <span>JPG / PNG / WebP · Her biri 2 MB · En fazla 3 görsel</span>
    </div>
    {previews.length > 0 && <div className="support-preview-grid">{previews.map(item=><div className="support-preview" key={item.url}><img src={item.url} alt={item.name}/><small>{item.name}</small></div>)}</div>}
    {localError && <div className="support-inline-error"><AlertCircle size={15}/>{localError}</div>}
    <div className="support-compose-footer">
      <small><ShieldCheck size={13}/>{ticketMode ? "Talebin hesabına özel olarak kaydedilir." : "Şifre veya doğrulama kodu paylaşma."}</small>
      <button className="btn-primary" disabled={submitting}><Send size={15}/>{submitting ? "GÖNDERİLİYOR..." : ticketMode ? "DESTEK TALEBİNİ GÖNDER" : "YANITI GÖNDER"} <ArrowUpRight size={14}/></button>
    </div>
  </form>;
}

function SupportAttachmentImage({ file }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let objectUrl = "";
    fetch(API_BASE + "/api/v1/support/attachments/" + encodeURIComponent(file.id), {
      credentials:"include", cache:"no-store"
    }).then(response => {
      if (!response.ok) throw new Error("Görsel yüklenemedi.");
      return response.blob();
    }).then(blob => {
      if (!blob.type.startsWith("image/")) throw new Error("Dosya görsel değil.");
      objectUrl = URL.createObjectURL(blob);
      if (active) setSrc(objectUrl);
      else URL.revokeObjectURL(objectUrl);
    }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file.id]);
  if (failed) return <span className="support-image-failed">Görsel açılamadı</span>;
  return src ? <img src={src} alt={file.filename}/> : <span className="support-image-loading">Görsel yükleniyor…</span>;
}

function SupportTeamPanel() {
  const members = [
    { name:"Mira", role:"Topluluk Moderatörü", initials:"MI", status:"online", label:"AKTİF" },
    { name:"Kuzey", role:"Destek Moderatörü", initials:"KZ", status:"online", label:"AKTİF" },
    { name:"Atlas", role:"Teknik Moderatör", initials:"AT", status:"offline", label:"ÇEVRİMDIŞI" }
  ];
  return <section className="support-team-panel">
    <div className="support-team-header">
      <div><span className="support-team-kicker">DELUX / COMMUNITY CARE</span><h2>Moderasyon <i>Ekibi</i></h2><p>Destek alanında görev alan ekip profilleri.</p></div>
      <span className="support-team-demo"><i/> DEMO DURUMU</span>
    </div>
    <div className="support-team-grid">
      {members.map(member=><article className={"support-team-member is-" + member.status} key={member.name}>
        <div className="support-team-avatar"><span>{member.initials}</span><i/></div>
        <div className="support-team-info"><b>{member.name}</b><small>{member.role}</small></div>
        <span className="support-team-presence"><i/>{member.label}</span>
      </article>)}
    </div>
    <div className="support-team-foot"><ShieldCheck size={13}/> Bu üç profil ve çevrimiçi göstergeleri örnek arayüz verisidir; gerçek personel veya canlı durum bilgisi değildir.</div>
  </section>;
}

function TicketLaunchIntro() {
  const [progress, setProgress] = useState(1);
  const [stage, setStage] = useState("DESTEK MODÜLÜ BAŞLATILIYOR");
  useEffect(() => {
    const startedAt = Date.now();
    const stages = [
      [1, "DESTEK MODÜLÜ BAŞLATILIYOR"],
      [24, "GÜVENLİ FORM BİLEŞENLERİ YÜKLENİYOR"],
      [51, "TALEP ALANLARI HAZIRLANIYOR"],
      [78, "ARAYÜZ ANİMASYONLARI AKTİF"],
      [100, "TALEP PANELİ HAZIR"]
    ];
    const timer = window.setInterval(() => {
      const next = Math.min(100, Math.round(1 + ((Date.now() - startedAt) / 1650) * 99));
      setProgress(next);
      const currentStage = [...stages].reverse().find(([limit]) => next >= limit);
      if (currentStage) setStage(currentStage[1]);
      if (next >= 100) window.clearInterval(timer);
    }, 28);
    return () => window.clearInterval(timer);
  }, []);
  return <div className="ticket-launch-screen" role="status" aria-live="polite">
    <div className="ticket-launch-grid"/>
    <div className="ticket-launch-orbit launch-orbit-a"/><div className="ticket-launch-orbit launch-orbit-b"/>
    <div className="ticket-launch-emblem"><Ticket size={29}/><i/></div>
    <span className="ticket-launch-kicker">DELUX CORE / SUPPORT INITIALIZATION</span>
    <h3>DESTEK <i>PORTALI</i></h3>
    <p>Güvenli talep oluşturma alanı hazırlanıyor.</p>
    <div className="ticket-launch-progress-head"><span>{stage}</span><b>{progress}%</b></div>
    <div className="ticket-launch-track"><span style={{width:progress+"%"}}/></div>
    <div className="ticket-launch-logs">
      <span><i/> FORM MODÜLÜ</span>
      <span><i/> DOSYA EKLERİ</span>
      <span><i/> GÜVENLİ OTURUM</span>
    </div>
    <small className="ticket-launch-foot">UI BOOT SEQUENCE · ARAYÜZ HAZIRLIĞI</small>
  </div>;
}

function SupportCenter({ user, notify, onUnreadChange }) {
  const isOperator = ["admin", "developer"].includes(user?.role);
  const [tickets, setTickets] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [view, setView] = useState("list");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(0);
  const [ticketBooting, setTicketBooting] = useState(false);
  const openNewTicket = () => {
    setSelectedId("");
    setDetail(null);
    setView("new");
    setTicketBooting(true);
  };

  useEffect(() => {
    if (!ticketBooting) return undefined;
    const timer = window.setTimeout(() => setTicketBooting(false), 1900);
    return () => window.clearTimeout(timer);
  }, [ticketBooting]);

  const refreshNotifications = async () => {
    if (!isOperator) return;
    try {
      const [countResponse, listResponse] = await Promise.all([
        fetch(API_BASE + "/api/v1/support/notifications/unread-count", { credentials:"include", cache:"no-store" }),
        fetch(API_BASE + "/api/v1/support/notifications", { credentials:"include", cache:"no-store" })
      ]);
      if (!countResponse.ok || !listResponse.ok) throw new Error("Bildirimler alınamadı.");
      const countData = await countResponse.json();
      const listData = await listResponse.json();
      setUnread(Number(countData.unread) || 0);
      onUnreadChange(Number(countData.unread) || 0);
      setNotifications(listData.notifications || []);
    } catch {
      // Keep the last known notifications during a temporary network interruption.
    }
  };

  const loadTickets = async () => {
    setLoading(true);
    setError("");
    try {
      const url = isOperator
        ? API_BASE + "/api/v1/support/admin/tickets?status_filter=" + encodeURIComponent(statusFilter === "all" ? "" : statusFilter) + "&search=" + encodeURIComponent(search)
        : API_BASE + "/api/v1/support/tickets";
      const response = await fetch(url, { credentials:"include", cache:"no-store" });
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Talepler yüklenemedi.");
      setTickets(data.tickets || []);
      if (selectedId && !(data.tickets || []).some(ticket => ticket.id === selectedId)) {
        setSelectedId("");
        setDetail(null);
      }
    } catch (err) {
      setError(err.message || "Destek sunucusuna ulaşılamadı.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
    refreshNotifications();
    const timer = window.setInterval(() => { loadTickets(); refreshNotifications(); }, 20000);
    return () => window.clearInterval(timer);
  }, [isOperator, statusFilter, search]);

  const openTicket = async (ticketId) => {
    setSelectedId(ticketId);
    setView("detail");
    setDetail(null);
    setDetailLoading(true);
    setError("");
    try {
      const response = await fetch(API_BASE + "/api/v1/support/tickets/" + encodeURIComponent(ticketId), {
        credentials:"include", cache:"no-store"
      });
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Talep detayı açılamadı.");
      setDetail(data);
      await refreshNotifications();
      loadTickets();
    } catch (err) {
      setError(err.message || "Talep detayı alınamadı.");
    } finally {
      setDetailLoading(false);
    }
  };

  const createTicket = async (form) => {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(API_BASE + "/api/v1/support/tickets", {
        method:"POST", credentials:"include", body:form
      });
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Talep gönderilemedi.");
      notify("Destek talebin #" + data.ticket.ticket_number + " oluşturuldu.");
      await loadTickets();
      setView("detail");
      await openTicket(data.ticket.id);
      return true;
    } catch (err) {
      setError(err.message || "Talep gönderilemedi.");
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const sendReply = async (form) => {
    if (!selectedId) return false;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(API_BASE + "/api/v1/support/tickets/" + encodeURIComponent(selectedId) + "/messages", {
        method:"POST", credentials:"include", body:form
      });
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Yanıt gönderilemedi.");
      await openTicket(selectedId);
      await loadTickets();
      notify("Yanıtın gönderildi.");
      return true;
    } catch (err) {
      setError(err.message || "Yanıt gönderilemedi.");
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const updateTicket = async (patch) => {
    if (!isOperator || !selectedId) return;
    setUpdating(true);
    setError("");
    try {
      const response = await fetch(API_BASE + "/api/v1/support/admin/tickets/" + encodeURIComponent(selectedId), {
        method:"PATCH", credentials:"include",
        headers:{"Content-Type":"application/json"}, body:JSON.stringify(patch)
      });
      const data = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(data.detail || "Talep güncellenemedi.");
      await openTicket(selectedId);
      await loadTickets();
      notify("Talep bilgileri güncellendi.");
    } catch (err) {
      setError(err.message || "Talep güncellenemedi.");
    } finally {
      setUpdating(false);
    }
  };

  const markAllRead = async () => {
    try {
      const response = await fetch(API_BASE + "/api/v1/support/notifications/read-all", {
        method:"POST", credentials:"include"
      });
      if (!response.ok) throw new Error("Bildirimler güncellenemedi.");
      await refreshNotifications();
    } catch (err) {
      setError(err.message || "Bildirimler güncellenemedi.");
    }
  };

  const activeTicket = detail?.ticket;
  return <div className="support-page">
    <div className="page-heading support-heading">
      <div className="eyebrow">{isOperator ? "DELUX CORE / SUPPORT DESK" : "DELUX / MEMBER CARE"}</div>
      <h1>Destek <i>{isOperator ? "Talepleri" : "Merkezi"}</i></h1>
      <p>{isOperator ? "Gelen talepleri incele, yanıtla ve durumlarını yönet." : "Sorununu bize ilet; yanıtları ve talep durumunu buradan takip et."}</p>
    </div>
    <SupportTeamPanel/>
    {error && <div className="support-error"><AlertCircle size={16}/>{error}</div>}
    {isOperator && <section className="support-notification-panel">
      <div className="support-section-head">
        <div><span className="eyebrow">LIVE INBOX</span><h2>Bildirimler <b>{unread}</b></h2></div>
        <button className="support-quiet-button" onClick={markAllRead} disabled={unread===0}>TÜMÜNÜ OKUNDU İŞARETLE</button>
      </div>
      {notifications.length ? <div className="support-notification-list">
        {notifications.slice(0,5).map(item=><button key={item.id} className={"support-notification " + (!item.read_at ? "is-unread" : "")} onClick={()=>openTicket(item.ticket_id)}>
          <span className="support-notification-dot"/><span className="support-notification-copy"><b>{item.title}</b><small>{item.body}</small></span><time>{supportDate(item.created_at)}</time>
        </button>)}
      </div> : <p className="support-muted">Yeni bildirim bulunmuyor.</p>}
    </section>}
    <div className="support-toolbar">
      <div><span className="support-toolbar-kicker">{isOperator ? "OPERATOR PANEL" : "YOUR REQUESTS"}</span><h2>{isOperator ? "Talep kutusu" : "Taleplerim"} <small>{tickets.length}</small></h2></div>
      <div className="support-toolbar-actions">
        {isOperator && <><select value={statusFilter} onChange={event=>setStatusFilter(event.target.value)} aria-label="Talep durumu filtresi">
          <option value="all">Tüm durumlar</option><option value="open">Açık</option><option value="in_progress">İnceleniyor</option><option value="waiting_user">Yanıt bekliyor</option><option value="resolved">Çözüldü</option><option value="closed">Kapatıldı</option>
        </select><input className="support-search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Konu / kullanıcı ara..."/></>}
        <button className="btn-primary support-new-button" onClick={openNewTicket}><Plus size={15}/>YENİ TALEP</button>
      </div>
    </div>
    <div className="support-workspace">
      <aside className="support-ticket-list">
        <div className="support-list-head"><b>{isOperator ? "GELEN TALEPLER" : "TALEP GEÇMİŞİ"}</b><button onClick={()=>{loadTickets();refreshNotifications();}} title="Yenile"><RefreshCw size={14}/></button></div>
        {loading ? <div className="support-list-empty">Talepler yükleniyor…</div> : tickets.length ? tickets.map(ticket=><button key={ticket.id} className={"support-ticket-item " + (selectedId===ticket.id ? "is-selected" : "")} onClick={()=>openTicket(ticket.id)}>
          <span className={"support-status-dot status-" + ticket.status}/><span className="support-ticket-copy">
            <b>#{ticket.ticket_number} · {ticket.subject}</b>
            <small>{isOperator ? ticket.requester + " · " : ""}{ticket.last_message || "Henüz mesaj yok"}</small>
            <em>{SUPPORT_STATUS[ticket.status] || ticket.status} · {supportDate(ticket.last_message_at || ticket.updated_at)}</em>
          </span>
          {isOperator && Number(ticket.unread_count)>0 && <i className="support-item-unread">{ticket.unread_count}</i>}
        </button>) : <div className="support-list-empty">{isOperator ? "Bu filtrede talep yok." : "Henüz destek talebin yok."}</div>}
      </aside>
      <main className={"support-thread-panel " + (view === "new" ? "support-new-ticket-panel" : "")}>
        {view === "new" ? ticketBooting ? <TicketLaunchIntro/> : <>
          <div className="support-thread-heading support-new-thread-heading"><span className="support-thread-icon"><Ticket size={20}/></span><div><b>Yeni destek talebi</b><small>Talebin kayıt altına alınacak ve destek ekibine bildirilecek.</small></div><span className="support-form-ready"><i/> HAZIR</span></div>
          <SupportMessageForm ticketMode submitting={submitting} onSubmit={createTicket}/>
        </> : activeTicket && view === "detail" ? <>
          <div className="support-thread-heading">
            <span className="support-thread-icon"><MessageSquareText size={20}/></span>
            <div><b>#{activeTicket.ticket_number} · {activeTicket.subject}</b><small>{activeTicket.requester} · {SUPPORT_CATEGORY[activeTicket.category] || activeTicket.category} · {supportDate(activeTicket.created_at)}</small></div>
            <span className={"support-status-pill status-" + activeTicket.status}>{SUPPORT_STATUS[activeTicket.status]}</span>
          </div>
          {isOperator && <div className="support-admin-controls">
            <label>Durum<select value={activeTicket.status} disabled={updating} onChange={event=>updateTicket({status:event.target.value})}>
              {Object.entries(SUPPORT_STATUS).map(([value,label])=><option value={value} key={value}>{label}</option>)}
            </select></label>
            <label>Öncelik<select value={activeTicket.priority} disabled={updating} onChange={event=>updateTicket({priority:event.target.value})}>
              {Object.entries(SUPPORT_PRIORITY).map(([value,label])=><option value={value} key={value}>{label}</option>)}
            </select></label>
            <span className={"support-priority priority-" + activeTicket.priority}>{SUPPORT_PRIORITY[activeTicket.priority]}</span>
          </div>}
          <div className="support-messages">
            {detailLoading ? <div className="support-list-empty">Konuşma yükleniyor…</div> : (detail.messages || []).map(item=><article className={"support-message " + (item.is_staff ? "from-staff" : "from-user")} key={item.id}>
              <div className="support-message-meta"><b>{item.sender}</b><span>{item.is_staff ? "DESTEK EKİBİ" : "ÜYE"} · {supportDate(item.created_at)}</span></div>
              <p>{item.body}</p>
              {item.attachments?.length > 0 && <div className="support-attachment-grid">{item.attachments.map(file=><div className="support-attachment-file" key={file.id} title={file.filename}>
                <SupportAttachmentImage file={file}/>
                <small><Paperclip size={12}/>{file.filename}</small>
              </div>)}</div>}
            </article>)}
          </div>
          {activeTicket.status === "closed" && !isOperator ? <div className="support-closed-note">Bu talep kapatılmış. Yeni bir konu için yeni talep oluşturabilirsin.</div> : <SupportMessageForm submitting={submitting} onSubmit={sendReply}/>}
        </> : detailLoading ? <div className="support-placeholder"><span className="session-restore-orb"/><b>TALEP AÇILIYOR</b></div> : <div className="support-placeholder"><span className="support-placeholder-icon"><Ticket size={25}/></span><b>Bir talep seç</b><p>Detayları, mesajları ve eklenen görselleri görmek için soldan bir talep aç veya yeni talep oluştur.</p></div>}
      </main>
    </div>
    <p className="support-privacy"><ShieldCheck size={14}/> Talepler yalnızca ilgili kullanıcı ve yetkili destek ekibi tarafından görüntülenebilir. Görseller özel olarak saklanır.</p>
  </div>;
}

const WORKSPACE_SECTIONS = {
  "proxy-operations": {
    eyebrow: "DELUX NETWORK / PROXY CENTER",
    title: "PROXY İŞLEMLERİ",
    description: "Proxy bağlantılarını ve kendi ağ yapılandırmanı güvenli biçimde yönetebileceğin alan.",
    status: "PROXY YÖNETİM ALANI",
    message: "Bu bölüm için proxy bağlantı profilleri, durum kontrolü ve güvenli yapılandırma araçları hazırlanıyor. Şu anda etkin bir proxy bağlantısı veya trafik yönlendirme servisi bağlı değil."
  },
  "mc-server": {
    eyebrow: "MINECRAFT / SERVER CENTER",
    title: "MC SERVER",
    description: "Minecraft Java ve Bedrock sunucuları için araç alanı.",
    status: "MINECRAFT ARAÇLARI HAZIRLANIYOR",
    message: "Bu kategoriye sunucu erişilebilirlik kontrolü, sürüm ve oyuncu durumu gibi herkese açık kontroller eklenecek. Henüz aktif bir kontrol aracı yok."
  },
  "steam-games": {
    eyebrow: "STEAM / GAME CENTER",
    title: "STEAM GAMES",
    description: "Steam oyunları ve herkese açık oyun/profil bilgileri için araç alanı.",
    status: "STEAM ARAÇLARI HAZIRLANIYOR",
    message: "Bu kategoriye oyun bilgisi, mağaza verileri ve herkese açık profil istatistikleri eklenecek. Hesap parolası isteyen bir araç sunulmayacak."
  },
  "epic-games": {
    eyebrow: "EPIC GAMES / CENTER",
    title: "EPIC GAMES",
    description: "Epic Games kataloğu ve oyun servisleri için araç alanı.",
    status: "EPIC GAMES ARAÇLARI HAZIRLANIYOR",
    message: "Bu kategoriye oyun kataloğu, servis durumu ve herkese açık oyun bilgileri eklenecek. Henüz aktif bir entegrasyon yok."
  },
  "rockstar-games": {
    eyebrow: "ROCKSTAR / GAME CENTER",
    title: "ROCKSTAR GAMES",
    description: "Rockstar Games oyunları için araç alanı.",
    status: "ROCKSTAR ARAÇLARI HAZIRLANIYOR",
    message: "Bu kategoriye GTA ve diğer Rockstar oyunları için güvenli, herkese açık bilgi araçları eklenecek. Henüz aktif bir araç yok."
  },
  "rockstar-cheats": {
    eyebrow: "ROCKSTAR / STORY MODE MOD LAB",
    title: "ROCKSTAR HİLELERİ",
    description: "Rockstar oyunlarında tek oyunculu ve çevrimdışı modlama yardımcıları.",
    cards: [
      { title: "Mod Organizer", description: "Desteklenen Story Mode modlarını yerel listende düzenle ve notlarını sakla.", icon: FolderOpen, tool: "mods" },
      { title: "FPS Overlay Demo", description: "Tarayıcı tabanlı performans göstergesini önizle.", icon: Gauge, tool: "fps" }
    ],
    status: "YALNIZCA STORY MODE / OFFLINE",
    message: "Bu alan tek oyunculu kullanım içindir. GTA Online ve diğer çevrimiçi oturumlarda haksız avantaj, mod menüsü veya koruma atlatma aracı içermez."
  },
  "other-games": {
    eyebrow: "GAME CENTER",
    title: "OTHER GAMES",
    description: "Bu alan için henüz onaylanmış bir araç bulunmuyor.",
    cards: []
  },
  "other-games-cheats": {
    eyebrow: "GAME CENTER / OFFLINE MOD LAB",
    title: "OTHER GAMES HİLELERİ",
    description: "Diğer oyunların tek oyunculu ve çevrimdışı modlama yardımcıları.",
    cards: [
      { title: "Mod Organizer", description: "Tek oyunculu oyun modlarını yerel olarak listele ve düzenle.", icon: FolderOpen, tool: "mods" },
      { title: "Crosshair Studio", description: "Oyun dışı nişangâh tasarımını oluştur ve dışa aktar.", icon: Crosshair, tool: "crosshair" },
      { title: "FPS Overlay Demo", description: "Tarayıcı içi FPS göstergesini önizle.", icon: Gauge, tool: "fps" }
    ],
    status: "KULLANIM KAPSAMI",
    message: "Araçlar tek oyunculu / çevrimdışı kullanım içindir. Çevrimiçi maçlarda haksız avantaj veya anti-cheat atlatma işlevi bulunmaz."
  },
  "mc-server-cheats": {
    eyebrow: "MINECRAFT / SERVER ADMIN LAB",
    title: "MC SERVER HİLELERİ",
    description: "Kendi Minecraft sunucun için yönetim, test ve izinli eklenti araçları.",
    status: "SUNUCU SAHİBİ / YETKİLİ YÖNETİCİ",
    message: "Bu alan kendi sunucunda kullanabileceğin yönetim ve test yardımcıları için ayrıldı. Başka sunuculara müdahale eden, oyuncu hesaplarını hedefleyen veya korumaları aşan araçlar bulunmaz."
  },
  "steam-cheats": {
    eyebrow: "STEAM / OFFLINE MOD LAB",
    title: "STEAM HİLELERİ",
    description: "Steam oyunlarında tek oyunculu ve çevrimdışı modlama yardımcıları.",
    cards: [
      { title: "Mod Organizer", description: "Tek oyunculu oyun modlarını yerel listende düzenle ve notlarını sakla.", icon: FolderOpen, tool: "mods" },
      { title: "FPS Overlay Demo", description: "Tarayıcı tabanlı FPS göstergesini önizle ve ayarla.", icon: Gauge, tool: "fps" }
    ],
    status: "KULLANIM KAPSAMI",
    message: "Yardımcılar çevrimdışı / tek oyunculu kullanım içindir. Çok oyunculu maçlarda haksız avantaj, anti-cheat atlatma veya hesap güvenliğini aşma araçları sunulmaz."
  },
  "epic-cheats": {
    eyebrow: "EPIC GAMES / OFFLINE MOD LAB",
    title: "EPIC GAME HİLELERİ",
    description: "Epic Games kütüphanendeki desteklenen tek oyunculu oyunlar için modlama alanı.",
    cards: [
      { title: "Mod Organizer", description: "Tek oyunculu modlarını yerel olarak listele ve düzenle.", icon: FolderOpen, tool: "mods" },
      { title: "Crosshair Studio", description: "Oyun dışı nişangâh tasarımını oluştur ve dışa aktar.", icon: Crosshair, tool: "crosshair" }
    ],
    status: "KULLANIM KAPSAMI",
    message: "Bu bölüm çevrimdışı ve tek oyunculu modlama yardımcılarına ayrılmıştır. Çevrimiçi oyunlarda hile, koruma atlatma veya diğer oyunculara müdahale araçları içermez."
  },
  "tools-platform": {
    eyebrow: "DELUX / TOOL ENVIRONMENT",
    title: "TOOLLAR",
    description: "Termux ve Python çalışma alanları. İhtiyacın olan ortamı seçerek araçlarına geç.",
    cards: [
      { title: "TERMUX TOOLLARI", description: "Android üzerinde Termux ile kullanılacak komut satırı ve sistem yardımcıları.", icon: Terminal, page: "termux-tools" },
      { title: "PYTHON TOOLLARI", description: "Python tabanlı scriptler, otomasyonlar ve geliştirme yardımcıları.", icon: Code2, page: "python-tools" }
    ]
  },
  "python-tools": {
    eyebrow: "PYTHON / TOOLKIT",
    title: "Python Toolları",
    description: "Python tabanlı yardımcı araçların kategorisi.",
    tools: ["python-analyzer", "username-search"]
  },
  "termux-tools": {
    eyebrow: "TERMUX / TOOLKIT",
    title: "Termux Toolları",
    description: "Android üzerinde Termux ile kullanılacak yardımcı araçların kategorisi.",
    tools: ["ip-intelligence"]
  },
  support: {
    eyebrow: "HELP DESK",
    title: "Destek Talebi",
    description: "Hesap ve platform sorunları için destek alanı.",
    status: "TALEP SİSTEMİ BAĞLANMADI",
    message: "Destek taleplerini güvenli biçimde kaydeden bir API henüz bağlı değil; bu nedenle burada gönderim aktif değil."
  },
  store: {
    eyebrow: "DELUX STORE / VIP MEMBERSHIP",
    title: "VIP Mağaza",
    description: "Delux VIP üyelik ayrıcalıklarını keşfet ve üyelik hakkında bilgi al."
  }
};

const VIP_SECTION_CONFIG = {
  "vip-tools-platform": { title:"VIP TOOLLAR", description:"Delux platformunun özel araç kategorisi." },
  "vip-termux-tools": { title:"VIP TERMUX TOOLLARI", description:"Termux için VIP üyeliğe ayrılmış özel yardımcılar." },
  "vip-python-tools": { title:"VIP PYTHON TOOLLARI", description:"Python için VIP üyeliğe ayrılmış özel yardımcılar." },
  "vip-mc-server": { title:"VIP MC SERVER", description:"Minecraft sunucu sahipleri için VIP yönetim ve yardımcı araç alanı." },
  "vip-mc-server-cheats": { title:"VIP MC SERVER HİLELERİ", description:"Yalnızca kendi sunucunda ve izinli kullanım için ayrılmış özel yardımcılar." },
  "vip-steam-games": { title:"VIP STEAM GAMES", description:"Steam oyunları için VIP bilgi ve yardımcı araç alanı." },
  "vip-steam-cheats": { title:"VIP STEAM HİLELERİ", description:"Tek oyunculu ve çevrimdışı modlama yardımcıları için VIP alanı." },
  "vip-epic-games": { title:"VIP EPIC GAMES", description:"Epic Games oyunları için VIP bilgi ve yardımcı araç alanı." },
  "vip-epic-cheats": { title:"VIP EPIC GAME HİLELERİ", description:"Tek oyunculu ve çevrimdışı modlama yardımcıları için VIP alanı." },
  "vip-rockstar-games": { title:"VIP ROCKSTAR GAMES", description:"Rockstar oyunları için VIP bilgi ve yardımcı araç alanı." },
  "vip-rockstar-cheats": { title:"VIP ROCKSTAR HİLELERİ", description:"Tek oyunculu ve çevrimdışı modlama yardımcıları için VIP alanı." },
  "vip-other-games": { title:"VIP OTHER GAMES", description:"Diğer oyunlar için ayrılmış VIP yardımcı araç alanı." },
  "vip-other-games-cheats": { title:"VIP OTHER GAMES HİLELERİ", description:"Tek oyunculu ve çevrimdışı modlama yardımcıları için VIP alanı." }
};

function Storefront() {
  const [expanded, setExpanded] = useState(false);
  const telegramUrl = "https://t.me/HackingForMee";
  const benefits = [
    { icon:Crown, title:"VIP Üyelik Rozeti", detail:"Hesap seviyesinde VIP rozeti." },
    { icon:Wrench, title:"VIP İçerik Alanı", detail:"VIP üyeler için ayrılmış platform içerikleri." },
    { icon:Zap, title:"Yeni Özellik Duyuruları", detail:"VIP alanıyla ilgili yeniliklerden haberdar ol." },
    { icon:MessageSquareText, title:"Üyelik Bilgilendirmesi", detail:"Paket kapsamını doğrudan sor." }
  ];

  if (!expanded) return <div className="store-tool-shell">
    <div className="work-card store-overview-card">
      <div className="work-intro">
        <div className="work-icon store-intro-icon"><Crown size={20}/></div>
        <div><b>DELUX VIP ÜYELİK MERKEZİ</b><p>Özel üyelik alanını açmak için aşağıdaki VIP kartını seç. Paket detayları ve iletişim ekranı bir sonraki adımda görüntülenir.</p></div>
      </div>
      <div className="store-overview-stats">
        <div><small>ÜYELİK TÜRÜ</small><strong>EXCLUSIVE</strong></div>
        <div><small>ERİŞİM</small><strong>VIP ALANI</strong></div>
        <div><small>İLETİŞİM</small><strong>TELEGRAM</strong></div>
      </div>
      <div className="store-entry-stage">
        <div className="store-stage-kicker"><span/> MEMBERSHIP SELECT <span/></div>
        <button className="entry-option accent-yellow store-vip-choice" onClick={() => setExpanded(true)}>
          <span className="entry-card-orbit entry-card-orbit-one"/><span className="entry-card-orbit entry-card-orbit-two"/>
          <div className="entry-option-top"><span className="entry-option-index">01 / DELUX</span><span className="entry-option-label">EXCLUSIVE</span></div>
          <div className="entry-option-icon"><Crown size={28}/><span/></div>
          <div className="entry-option-copy"><small>ÖZEL ÜYELİK PAKETİ</small><b>VIP ÜYELİK</b><p>VIP ayrıcalıklarını görüntüle, üyelik koşullarını incele ve doğrudan iletişime geç.</p></div>
          <div className="entry-option-bottom"><span>VIP PORTAL'I AÇ</span><span className="entry-option-arrow"><ArrowUpRight size={18}/></span></div>
          <div className="entry-option-shine"/>
        </button>
        <p className="store-stage-hint"><LockKeyhole size={13}/> Kartı seçtiğinde VIP üyelik arayüzü açılır.</p>
      </div>
      <p className="store-tool-note"><ShieldCheck size={14}/> Bu ekran üyelik bilgilendirmesi içindir. Burada kart veya ödeme bilgisi istenmez.</p>
    </div>
  </div>;

  return <div className="store-tool-shell">
    <button className="back-link store-back-link" onClick={() => setExpanded(false)}><ArrowLeft size={15}/> VIP kartına dön</button>
    <div className="work-card store-detail-card">
      <div className="store-detail-hero">
        <div className="store-detail-art">
          <div className="store-detail-orbit orbit-one"/><div className="store-detail-orbit orbit-two"/>
          <div className="store-detail-crown"><Crown size={39}/></div>
          <span>DELUX MEMBER ACCESS</span><b>VIP</b><small>EXCLUSIVE LEVEL</small>
        </div>
        <div className="store-detail-copy">
          <span className="store-detail-kicker"><i/> DELUX / PREMIUM MEMBERSHIP</span>
          <h2>VIP <em>ACCESS</em></h2>
          <p>Delux platformunda özel üyelik seviyesini keşfet. Paket kapsamı, üyelik süresi ve fiyat bilgisi Telegram üzerinden paylaşılır.</p>
          <div className="store-detail-tags"><span><Crown size={12}/> EXCLUSIVE</span><span><ShieldCheck size={12}/> MEMBER AREA</span></div>
        </div>
      </div>
      <div className="store-detail-divider"><span>VIP BENEFITS</span><i/></div>
      <div className="store-detail-benefits">
        {benefits.map(({icon:Icon,title,detail},index)=><article key={title}>
          <span className="store-benefit-number">0{index+1}</span>
          <div className="store-benefit-mark"><Icon size={17}/></div>
          <div><b>{title}</b><small>{detail}</small></div>
        </article>)}
      </div>
      <div className="store-detail-contact">
        <div className="store-contact-copy"><span>DIRECT CONTACT / TELEGRAM</span><b>VIP üyelik hakkında bilgi al.</b><small>@HackingForMee</small></div>
        <a href={telegramUrl} target="_blank" rel="noopener noreferrer"><Send size={16}/> TELEGRAM'I AÇ <ArrowUpRight size={15}/></a>
      </div>
      <p className="store-tool-note"><ShieldCheck size={14}/> Şifre, giriş kodu veya kart bilgisi paylaşma. Ödeme koşulları ve üyelik detaylarını görüşme sırasında netleştir.</p>
    </div>
  </div>;
}



function PythonCodeAnalyzer({ notify }) {
  const [filename, setFilename] = useState("script.py");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState("all");
  const [dragging, setDragging] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);
  const [activeCorrectionIndex, setActiveCorrectionIndex] = useState(0);
  const [typedCorrection, setTypedCorrection] = useState("");
  const inputRef = useRef(null);
  const sourceLines = source.split("\n");
  const findings = result?.findings || [];
  const visibleFindings = findings.filter(item => filter === "all" || item.severity === filter);
  const correctionSteps = findings.map(item => ({
    ...item,
    displayText: item.fix_example || item.suggestion || "Bu bulgu için otomatik kod örneği üretilemedi; açıklamadaki adımları uygula."
  }));
  const activeCorrection = correctionSteps[activeCorrectionIndex] || null;

  useEffect(() => {
    if (!showCorrections || !activeCorrection) return undefined;
    setTypedCorrection("");
    let position = 0;
    const fullText = activeCorrection.displayText;
    const timer = window.setInterval(() => {
      position = Math.min(position + 3, fullText.length);
      setTypedCorrection(fullText.slice(0, position));
      if (position >= fullText.length) window.clearInterval(timer);
    }, 12);
    return () => window.clearInterval(timer);
  }, [showCorrections, activeCorrectionIndex, result]);

  async function loadPythonFile(file) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".py")) {
      setError("Yalnızca .py uzantılı Python dosyaları destekleniyor.");
      return;
    }
    if (file.size > 300 * 1024) {
      setError("Dosya boyutu 300 KB sınırını aşıyor.");
      return;
    }
    try {
      const text = await file.text();
      setFilename(file.name);
      setSource(text.replace(/^\uFEFF/, ""));
      setResult(null);
      setError("");
      setFilter("all");
    } catch {
      setError("Dosya okunamadı. UTF-8 kodlamalı bir .py dosyası seç.");
    }
  }

  async function analyze(event) {
    event?.preventDefault?.();
    if (!source.trim()) {
      setError("Önce bir .py dosyası yükle veya kodu editöre yapıştır.");
      return;
    }
    if (!filename.toLowerCase().endsWith(".py")) {
      setError("Dosya adı .py uzantılı olmalı.");
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    setFilter("all");
    try {
      const response = await fetch(API_BASE + "/api/v1/python/analyze", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ filename, source })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.detail || "Python analizi tamamlanamadı.");
      setResult(body);
      notify("Python kod analizi tamamlandı.");
    } catch (err) {
      setError(err?.message || "Analiz servisine ulaşılamadı.");
    } finally {
      setBusy(false);
    }
  }

  const score = Number(result?.score ?? 0);
  const scoreTone = score >= 8 ? "good" : score >= 5 ? "medium" : "bad";

  return <div className="python-analyzer-shell">
    <div className="python-analyzer-hero">
      <div className="python-analyzer-hero-copy">
        <span className="python-analyzer-kicker"><span className="python-analyzer-live-dot"/> STATIC ANALYSIS ENGINE / PYTHON</span>
        <h2>Kodunun <i>röntgenini</i> çek.</h2>
        <p>Python dosyanı yükle. Sözdizimi, isim/import hataları, hata yönetimi, güvenlik riskleri ve kod kalitesi gerçek analiz motorlarıyla incelensin.</p>
        <div className="python-analyzer-engine-tags"><span>PYTHON AST</span><span>PYFLAKES</span><span>QUALITY RULES</span></div>
      </div>
      <div className="python-analyzer-orb"><div className="python-analyzer-orb-core"><FileCode2 size={38}/></div><span className="orbit orbit-one"/><span className="orbit orbit-two"/></div>
    </div>

    <div className="python-analyzer-workspace">
      <div className="python-analyzer-panel">
        <div className="python-analyzer-panel-heading">
          <div><span className="python-analyzer-step">01 / SOURCE INPUT</span><h3>Python kaynak kodu</h3></div>
          <span className="python-analyzer-filetype">.PY ONLY</span>
        </div>
        <input ref={inputRef} type="file" accept=".py,text/x-python" hidden onChange={event => loadPythonFile(event.target.files?.[0])}/>
        <div
          className={"python-dropzone " + (dragging ? "is-dragging" : "")}
          onDragOver={event => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={event => { event.preventDefault(); setDragging(false); loadPythonFile(event.dataTransfer.files?.[0]); }}
          onClick={() => inputRef.current?.click()}
          role="button" tabIndex={0}
          onKeyDown={event => { if (event.key === "Enter" || event.key === " ") inputRef.current?.click(); }}
        >
          <span className="python-dropzone-icon"><Upload size={21}/></span>
          <b>.py dosyanı buraya bırak</b>
          <small>veya dosyalarını seç · en fazla 1 MB</small>
          <span className="python-dropzone-action">DOSYA SEÇ <ArrowUpRight size={13}/></span>
        </div>
        <div className="python-file-meta"><FileCode2 size={15}/><span>{filename}</span><small>{new Blob([source]).size.toLocaleString("tr-TR")} bayt</small></div>
        <label className="python-editor-label" htmlFor="python-source-editor">KOD EDİTÖRÜ <span>Dosya seçebilir veya kodu doğrudan yapıştırabilirsin.</span></label>
        <textarea
          id="python-source-editor"
          className="python-source-editor"
          spellCheck="false"
          value={source}
          onChange={event => { setSource(event.target.value); setResult(null); }}
          placeholder={"# Python kodunu buraya yapıştır\n\ndef main():\n    print('Merhaba Delux')\n\nif __name__ == '__main__':\n    main()"}
          rows={15}
        />
        <div className="python-editor-footer"><span>{sourceLines.length} SATIR · UTF-8</span><span>KOD ÇALIŞTIRILMAZ</span></div>
        {error && <div className="python-analyzer-error"><AlertCircle size={16}/>{error}</div>}
        <button className="python-analyze-button" onClick={analyze} disabled={busy || !source.trim()}>
          {busy ? <><RefreshCw size={17} className="spin"/> AST + PYFLAKES ANALİZİ ÇALIŞIYOR...</> : <><Zap size={17}/> DERİN KOD ANALİZİNİ BAŞLAT <ArrowUpRight size={16}/></>}
        </button>
        {busy && <div className="python-analysis-running"><span className="python-running-bar"/><small>Kaynak ayrıştırılıyor · isimler ve importlar kontrol ediliyor · kalite kuralları çalıştırılıyor</small></div>}
        <p className="python-analyzer-privacy"><ShieldCheck size={14}/> Kod dosyası diske kaydedilmez ve çalıştırılmaz. Yalnızca statik analiz için işlenir.</p>
      </div>

      <aside className="python-analyzer-side">
        <div className="python-side-card">
          <span className="python-analyzer-step">ANALYSIS MODULES</span>
          <h3>Kontrol kapsamı</h3>
          {[
            ["Sözdizimi", "Parantez, girinti ve Python parser kontrolü"],
            ["Derleyici kontrolü", "Kod çalıştırılmadan Python derleme doğrulaması"],
            ["İsim / import", "Tanımsız isim, kullanılmayan import ve değişken"],
            ["Hata yönetimi", "Geniş veya sessiz exception blokları"],
            ["Güvenlik", "eval/exec, shell=True, pickle ve olası sabit sırlar"],
            ["Kod kalitesi", "Karmaşıklık, uzun fonksiyon ve biçim"]
          ].map(([title, detail], index) => <div className="python-module-row" key={title}><span>0{index + 1}</span><div><b>{title}</b><small>{detail}</small></div><CheckCircle2 size={15}/></div>)}
        </div>
        <div className="python-side-note"><Activity size={17}/><div><b>Çalıştırmasız analiz</b><p>Dosya içindeki hiçbir Python komutu çalıştırılmaz. Sonuçlar AST, Pyflakes ve ek statik kurallardan üretilir.</p></div></div>
      </aside>
    </div>

    {result && <section className="python-results">
      <div className="python-results-heading"><div><span className="python-analyzer-step">02 / ANALYSIS REPORT</span><h3>Analiz raporu <small>{result.filename}</small></h3></div><span className="python-report-engine">STATIC ANALYSIS COMPLETE</span></div>
      <div className="python-score-layout">
        <div className={"python-score-card score-" + scoreTone}>
          <span>KOD KALİTESİ</span>
          <strong>{score.toFixed(1)}<small>/10</small></strong>
          <div className="python-score-track"><i style={{ width: (score * 10) + "%" }}/></div>
          <b>{result.grade}</b>
          <small>{result.summary}</small>
        </div>
        <div className="python-metric-grid">
          <div className="python-metric"><span>HATALAR</span><b className="metric-error">{result.metrics.errors}</b><small>Çalışmayı bozabilecek</small></div>
          <div className="python-metric"><span>UYARILAR</span><b className="metric-warning">{result.metrics.warnings}</b><small>Düzeltilmesi önerilir</small></div>
          <div className="python-metric"><span>İYİLEŞTİRME</span><b>{result.metrics.info}</b><small>Kalite notları</small></div>
          <div className="python-metric"><span>KOD SATIRI</span><b>{result.metrics.code_lines}</b><small>Toplam {result.metrics.lines} satır</small></div>
          <div className="python-metric"><span>FONKSİYON</span><b>{result.metrics.functions}</b><small>{result.metrics.classes} sınıf</small></div>
          <div className="python-metric"><span>IMPORT</span><b>{result.metrics.imports}</b><small>{result.metrics.complexity_hotspots} karmaşık fonksiyon</small></div>
        </div>
      </div>
      <div className="python-correction-launch">
        <div><span className="python-analyzer-step">03 / FIX WALKTHROUGH</span><b>Kodun doğru yazılışını adım adım gör</b><small>Bulunan her bulgu için çözüm önerisi ve mevcutsa örnek kod, canlı yazım efektiyle gösterilir. Kaynak dosyan otomatik değiştirilmez.</small></div>
        <button onClick={() => { setShowCorrections(value => !value); setActiveCorrectionIndex(0); }} disabled={!correctionSteps.length}>
          <Code2 size={16}/>{showCorrections ? "REHBERİ KAPAT" : "KODUN DOĞRUSUNU GÖR"}<ArrowUpRight size={14}/>
        </button>
      </div>
      {showCorrections && <div className="python-correction-panel">
        {activeCorrection ? <>
          <div className="python-correction-top"><div><span className="python-analyzer-step">DÜZELTME {activeCorrectionIndex + 1} / {correctionSteps.length}</span><b>{activeCorrection.code} · Satır {activeCorrection.line}</b></div><span className={"python-finding-severity " + (activeCorrection.severity === "error" ? "finding-error" : activeCorrection.severity === "warning" ? "finding-warning" : "finding-info")}>{activeCorrection.severity === "error" ? "HATA" : activeCorrection.severity === "warning" ? "UYARI" : "NOT"}</span></div>
          <p>{activeCorrection.message}</p>
          <div className="python-correction-terminal"><div><i/><i/><i/><span>DELUX / FIX PREVIEW</span></div><pre>{typedCorrection}<span className="python-type-caret">▋</span></pre></div>
          <small className="python-correction-hint">{activeCorrection.fix_example ? "Örnek düzeltme kalıbı — kendi değişken ve fonksiyon adlarına uyarlamalısın." : "Bu bulgu için kesin kod dönüşümü güvenle çıkarılamadı; yukarıda uygulanacak düzeltme adımı gösteriliyor."}</small>
          <div className="python-correction-nav"><button disabled={activeCorrectionIndex === 0} onClick={() => setActiveCorrectionIndex(index => Math.max(0, index - 1))}>← ÖNCEKİ</button><span>{activeCorrectionIndex + 1} / {correctionSteps.length}</span><button disabled={activeCorrectionIndex >= correctionSteps.length - 1} onClick={() => setActiveCorrectionIndex(index => Math.min(correctionSteps.length - 1, index + 1))}>SONRAKİ →</button></div>
        </> : <div className="python-correction-empty"><CheckCircle2 size={22}/><b>Harika! Düzeltilecek bulgu bulunmadı.</b><span>Statik analizde hata, uyarı veya iyileştirme notu tespit edilmedi.</span></div>}
      </div>}
      <div className="python-findings-heading"><div><h4>Tespit edilen bulgular</h4><small>{findings.length} kayıt · satır ve sütun konumları</small></div>
        <div className="python-finding-filters">
          {[["all","Tümü",findings.length],["error","Hata",result.metrics.errors],["warning","Uyarı",result.metrics.warnings],["info","Not",result.metrics.info]].map(([key,label,count]) =>
            <button key={key} className={filter === key ? "active" : ""} onClick={() => setFilter(key)}>{label} <span>{count}</span></button>
          )}
        </div>
      </div>
      {visibleFindings.length ? <div className="python-finding-list">
        {visibleFindings.map((item,index) => {
          const codeLine = sourceLines[Math.max(0, Number(item.line || 1) - 1)] || "";
          return <article className={"python-finding finding-" + item.severity} key={item.code + "-" + item.line + "-" + item.column + "-" + index}>
            <div className="python-finding-top"><span className="python-finding-severity">{item.severity === "error" ? "HATA" : item.severity === "warning" ? "UYARI" : "NOT"}</span><code>{item.code}</code><span className="python-finding-location">SATIR {item.line} : SÜTUN {item.column}</span></div>
            <b>{item.message}</b>
            {codeLine && <pre className="python-finding-code"><span>{String(item.line).padStart(3,"0")}</span>{codeLine}</pre>}
            <div className="python-finding-fix"><CheckCircle2 size={15}/><div><b>NASIL DÜZELTİLİR?</b><p>{item.suggestion}</p></div></div>
            {item.fix_example && <div className="python-finding-example"><div><b>ÖRNEK DÜZELTME KALIBI</b><small>Bu örnek genel bir kalıptır; kendi değişken ve fonksiyon adlarına uyarlamalısın.</small></div><pre>{item.fix_example}</pre></div>}
          </article>;
        })}
      </div> : <div className="python-empty-findings"><CheckCircle2 size={20}/><b>Bu filtrede bulgu yok.</b><span>Seçili önem seviyesinde tespit bulunmadı.</span></div>}
      <div className="python-report-foot"><ShieldCheck size={14}/>{result.execution} Motor: {result.engine}.</div>
    </section>}
  </div>;
}


function UsernameSearch() {
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const abortRef = useRef(null);

  async function startScan(event) {
    event.preventDefault();
    const cleanUsername = username.trim().replace(/^@/, "");
    if (!/^[A-Za-z0-9._-]{2,30}$/.test(cleanUsername)) {
      setError("Kullanıcı adı 2–30 karakter olmalı; harf, rakam, nokta, alt çizgi veya tire kullan.");
      return;
    }

    setError("");
    setItems([]);
    setSummary(null);
    setFilter("all");
    setProgress(1);
    setStage("Tarama hazırlanıyor...");
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch(API_BASE + "/api/v1/username-search", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "Accept": "application/x-ndjson" },
        body: JSON.stringify({ username: cleanUsername }),
        signal: controller.signal
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.detail || "Tarama başlatılamadı.");
      }
      if (!response.body) throw new Error("Sunucu akış yanıtı vermedi.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleLine = (line) => {
        if (!line.trim()) return;
        const eventData = JSON.parse(line);
        if (eventData.type === "progress") {
          const percent = Number(eventData.percent);
          setProgress(Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0);
          setStage(String(eventData.stage || "Platformlar kontrol ediliyor...").slice(0, 120));
        } else if (eventData.type === "item") {
          const raw = eventData.data || {};
          const allowedStates = ["possible", "not_found", "blocked", "unknown", "error"];
          let safeUrl = "";
          try {
            const parsed = new URL(String(raw.url || ""));
            if (parsed.protocol === "https:" || parsed.protocol === "http:") safeUrl = parsed.href;
          } catch { /* invalid profile links are not rendered */ }

          const safeItem = {
            platform: String(raw.platform || "Platform").slice(0, 48),
            detail: String(raw.detail || "Herkese açık profil bağlantısı kontrol edildi.").slice(0, 180),
            state: allowedStates.includes(raw.state) ? raw.state : "unknown",
            status: String(raw.status || "").slice(0, 24),
            url: safeUrl
          };
          setItems(current => [...current, safeItem]);
        } else if (eventData.type === "result") {
          const raw = eventData.data || {};
          setSummary({
            note: String(raw.note || "Kontroller tamamlandı. Sonuçlar yalnızca herkese açık profil adreslerinin yanıtlarına dayanır.").slice(0, 320)
          });
          setProgress(100);
          setStage("Tarama tamamlandı.");
        } else if (eventData.type === "error") {
          throw new Error(String(eventData.message || "Tarama sırasında hata oluştu."));
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) handleLine(line);
      }
      buffer += decoder.decode();
      if (buffer.trim()) handleLine(buffer);
    } catch (err) {
      if (err?.name === "AbortError") setError("Tarama durduruldu.");
      else setError(err?.message || "API bağlantısı kurulamadı.");
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  }

  const stopScan = () => abortRef.current?.abort();
  const resetSearch = () => {
    if (busy) stopScan();
    setUsername("");
    setItems([]);
    setSummary(null);
    setError("");
    setProgress(0);
    setStage("");
    setFilter("all");
  };

  const stateLabel = state => ({
    possible: "OLASI PROFİL",
    not_found: "BULUNAMADI",
    blocked: "ERİŞİM KISITLI",
    unknown: "DOĞRULANAMADI",
    error: "HATA"
  }[state] || "BİLİNMİYOR");

  const counts = {
    possible: items.filter(item => item.state === "possible").length,
    not_found: items.filter(item => item.state === "not_found").length,
    blocked: items.filter(item => item.state === "blocked").length,
    uncertain: items.filter(item => ["unknown", "error"].includes(item.state)).length
  };

  const filters = [
    { id: "all", label: "TÜMÜ", count: items.length },
    { id: "possible", label: "OLASI PROFİLLER", count: counts.possible },
    { id: "not_found", label: "BULUNAMAYAN", count: counts.not_found },
    { id: "blocked", label: "ERİŞİM KISITLI", count: counts.blocked },
    { id: "uncertain", label: "BELİRSİZ / HATA", count: counts.uncertain }
  ];

  const visibleItems = items.filter(item =>
    filter === "all" ||
    (filter === "uncertain" ? ["unknown", "error"].includes(item.state) : item.state === filter)
  );

  return <div className="work-card username-scan-card username-redesign">
    <div className="username-hero">
      <div className="username-hero-orb"><Search size={25}/></div>
      <div className="username-hero-copy">
        <span className="username-kicker">DELUX INTELLIGENCE / PUBLIC SEARCH</span>
        <h2>PROFİL <em>KEŞİF</em></h2>
        <p>Kullanıcı adının seçili platformlardaki herkese açık profil bağlantılarını kontrol et.</p>
      </div>
      <span className="username-live-tag"><ShieldCheck size={13}/> PUBLIC ONLY</span>
    </div>

    <form className="username-search-form" onSubmit={startScan}>
      <div className="username-form-heading">
        <label htmlFor="username-scan-input">KULLANICI ADI</label>
        <span>50 PLATFORM KONTROLÜ</span>
      </div>
      <div className="username-input-wrap">
        <span className="username-at">@</span>
        <input
          id="username-scan-input"
          required
          minLength={2}
          maxLength={30}
          pattern="[A-Za-z0-9._-]+"
          autoComplete="off"
          spellCheck="false"
          value={username}
          onChange={event => setUsername(event.target.value.replace(/^@/, ""))}
          placeholder="kullanici_adi"
          disabled={busy}
        />
        <button type="submit" disabled={busy || username.trim().replace(/^@/, "").length < 2}>
          {busy ? <><RefreshCw className="spin" size={15}/> TARAMA SÜRÜYOR</> : <>PROFİLLERİ ARA <ArrowUpRight size={15}/></>}
        </button>
        {busy && <button type="button" className="username-stop-button" onClick={stopScan}>DURDUR</button>}
      </div>
      <div className="username-form-meta">
        <small>{username.replace(/^@/, "").length}/30 karakter</small>
        <button type="button" onClick={resetSearch} disabled={busy && !abortRef.current}>ARAMAYI TEMİZLE <RotateCcw size={12}/></button>
      </div>
      <div className="username-scope-note">
        <ShieldCheck size={15}/>
        <span>Yalnızca herkese açık profil adresleri kontrol edilir. E-posta, telefon, özel hesap veya gizli iletişim bilgileri aranmaz.</span>
      </div>
    </form>

    {(busy || items.length > 0 || summary) && <div className="username-progress">
      <div className="username-progress-head">
        <b><i className={busy ? "username-pulse" : ""}/> {busy ? "CANLI TARAMA" : "TARAMA DURUMU"}</b>
        <strong>{progress}%</strong>
      </div>
      <div className="username-progress-track"><span style={{ width: progress + "%" }}/></div>
      <div className="username-progress-meta">
        <small>{stage || "Platformlar kontrol ediliyor..."}</small>
        <small>{items.length} / 50 sonuç</small>
      </div>
    </div>}

    {error && <div className="error-box"><AlertCircle size={15}/>{error}</div>}

    {!busy && !items.length && !summary && !error && <div className="username-empty-start">
      <div><Globe2 size={20}/></div>
      <b>Profil araması hazır</b>
      <small>Yukarıya bir kullanıcı adı yaz. Sonuçlar geldikçe platform platform listelenecek.</small>
    </div>}

    {(items.length > 0 || summary) && <div className="username-dashboard">
      <div className="username-section-title">
        <div><span>SCAN OVERVIEW</span><b>Tarama Özeti</b></div>
        <small>{summary ? "TAMAMLANDI" : "DEVAM EDİYOR"}</small>
      </div>
      <div className="username-summary-grid">
        <button type="button" className={filter === "possible" ? "active" : ""} onClick={() => setFilter("possible")}>
          <b>{counts.possible}</b><small>Olası profiller</small><i>URL yanıt verdi</i>
        </button>
        <button type="button" className={filter === "not_found" ? "active" : ""} onClick={() => setFilter("not_found")}>
          <b>{counts.not_found}</b><small>Bulunamadı</small><i>Profil işareti yok</i>
        </button>
        <button type="button" className={filter === "blocked" ? "active" : ""} onClick={() => setFilter("blocked")}>
          <b>{counts.blocked}</b><small>Erişim kısıtlı</small><i>Platform engeli</i>
        </button>
        <button type="button" className={filter === "uncertain" ? "active" : ""} onClick={() => setFilter("uncertain")}>
          <b>{counts.uncertain}</b><small>Belirsiz / hata</small><i>Kesin sonuç yok</i>
        </button>
      </div>

      <div className="username-filter-bar">
        <div className="username-section-title">
          <div><span>RESULT EXPLORER</span><b>Platform Sonuçları</b></div>
          <small>{visibleItems.length} SONUÇ</small>
        </div>
        <div className="username-filter-tabs">
          {filters.map(option => <button
            type="button"
            key={option.id}
            className={filter === option.id ? "active" : ""}
            onClick={() => setFilter(option.id)}
          >{option.label}<span>{option.count}</span></button>)}
        </div>
      </div>

      <div className="username-results">
        {visibleItems.length ? visibleItems.map(item => <div className="username-result-row" key={item.platform}>
          <div className="username-platform-mark"><Globe2 size={17}/></div>
          <div className="username-platform-info">
            <b>{item.platform}</b>
            <small>{item.detail}</small>
            {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer">HERKESE AÇIK PROFİLİ AÇ <ArrowUpRight size={12}/></a>}
          </div>
          <span className={"username-state username-state-" + item.state}>
            {stateLabel(item.state)}{item.status ? " · " + item.status : ""}
          </span>
        </div>) : <div className="username-empty-filter">
          <Search size={19}/><b>Bu filtrede sonuç yok</b><small>Başka bir sonuç kategorisi seçebilirsin.</small>
        </div>}
      </div>
    </div>}

    {summary && <div className="username-disclaimer">
      <b>SONUÇ NOTU</b>
      {summary.note} “Olası profil” etiketi kesin hesap doğrulaması veya hesap sahipliği anlamına gelmez.
    </div>}
  </div>;
}

function VipFeaturesPage({ setPage, user }) {
  const canViewVip = ["vip", "admin", "developer"].includes(user?.role);
  const groups = [
    { title: "PLATFORM ARAÇLARI", ids: ["vip-tools-platform", "vip-termux-tools", "vip-python-tools"] },
    { title: "MINECRAFT", ids: ["vip-mc-server", "vip-mc-server-cheats"] },
    { title: "STEAM", ids: ["vip-steam-games", "vip-steam-cheats"] },
    { title: "EPIC GAMES", ids: ["vip-epic-games", "vip-epic-cheats"] },
    { title: "ROCKSTAR", ids: ["vip-rockstar-games", "vip-rockstar-cheats"] },
    { title: "DİĞER OYUNLAR", ids: ["vip-other-games", "vip-other-games-cheats"] }
  ];

  const getIcon = id => id.includes("termux") ? Terminal
    : id.includes("python") ? Code2
    : id.includes("cheats") ? Crosshair
    : id.includes("tools") ? Wrench
    : Gamepad2;

  return <div className="vip-features-page">
    <div className="page-heading">
      <div className="eyebrow">DELUX EXCLUSIVE / MEMBERSHIP CENTER</div>
      <h1>VIP <i>ÖZELLİKLERİ</i></h1>
      <p>VIP alanlarını tek ekranda keşfet. Kategoriyi seçerek kapsamını ve erişim durumunu görüntüle.</p>
    </div>
    <div className="vip-feature-overview">
      <div className="vip-feature-overview-icon"><Crown size={22}/></div>
      <div><b>DELUX VIP MERKEZİ</b><small>6 kategori · 13 özel alan</small></div>
      <span className={canViewVip ? "is-unlocked" : "is-locked"}>
        {canViewVip ? <><Check size={13}/> VIP ERİŞİMİ AKTİF</> : <><LockKeyhole size={13}/> ÜYELİK GEREKLİ</>}
      </span>
    </div>
    <div className="vip-feature-groups">
      {groups.map(group => <section className="vip-feature-group" key={group.title}>
        <div className="vip-feature-group-heading"><span>{group.title}</span><small>{group.ids.length} ALAN</small></div>
        <div className="vip-feature-grid">
          {group.ids.map(id => {
            const feature = VIP_SECTION_CONFIG[id];
            const Icon = getIcon(id);
            return <button type="button" className="vip-feature-card" key={id} onClick={() => setPage(id)}>
              <span className="vip-feature-card-icon"><Icon size={19}/></span>
              <span className="vip-feature-card-copy"><b>{feature.title}</b><small>{feature.description}</small></span>
              <span className={"vip-feature-card-state " + (canViewVip ? "is-unlocked" : "is-locked")}>
                {canViewVip ? <Check size={13}/> : <LockKeyhole size={13}/>}
              </span>
              <span className="vip-feature-card-open">İNCELE <ArrowUpRight size={13}/></span>
            </button>;
          })}
        </div>
      </section>)}
    </div>
  </div>;
}

function ProxyOperationsPage({ apiBase, notify }) {
  return <ProxyOperations apiBase={apiBase} notify={notify}/>;
}

function WorkspaceSectionPage({ page, openTool, setPage, user, notify, apiBase }) {
  if (page === "proxy-operations") return <ProxyOperationsPage apiBase={apiBase} notify={notify}/>;
  if (page === "vip-features") return <VipFeaturesPage setPage={setPage} user={user}/>;
  const vipSection = VIP_SECTION_CONFIG[page];
  const section = vipSection
    ? { eyebrow:"DELUX EXCLUSIVE / VIP AREA", title:vipSection.title, description:vipSection.description }
    : WORKSPACE_SECTIONS[page];
  const canViewVip = ["vip", "admin", "developer"].includes(user?.role);
  if (!section) return null;
  return <div className={"workspace-section-page workspace-section-" + page}>
    <div className="page-heading">
      <div className="eyebrow">{section.eyebrow}</div>
      <h1>{section.title}</h1>
      <p>{section.description}</p>
    </div>
    {vipSection ? (canViewVip
      ? <section className="vip-content-card">
          <div className="vip-content-emblem"><Crown size={25}/></div>
          <span className="vip-content-kicker">VIP ACCESS VERIFIED</span>
          <h2>Özel alan açıldı</h2>
          <p>Bu VIP kategorisi hesabın için açık. Bu bölüme henüz özel bir araç eklenmedi; VIP araçları tanımlandığında burada listelenecek.</p>
          <span className="vip-access-status"><Check size={14}/> VIP ERİŞİMİ AKTİF</span>
        </section>
      : <section className="vip-lock-card">
          <div className="vip-lock-emblem"><LockKeyhole size={26}/></div>
          <span className="vip-lock-kicker">DELUX EXCLUSIVE</span>
          <h2>Bu bölüm VIP üyeliğe özel</h2>
          <p>Menü herkes tarafından görülebilir. Ancak bu sayfanın içerikleri yalnızca VIP üyeler ve yetkili yöneticiler tarafından açılabilir.</p>
          <div className="vip-lock-foot"><span><Crown size={15}/> VIP ACCESS REQUIRED</span><button onClick={() => setPage("store")}>VIP ÜYELİĞİ İNCELE <ArrowUpRight size={14}/></button></div>
        </section>)
      : <>
        {page === "store" && <Storefront/>}
        {section.cards?.length > 0 && <div className="workspace-section-grid">
          {section.cards.map(card => {
            const Icon = card.icon;
            return <article className="workspace-section-card" key={card.tool || card.page || card.title}>
              <span className="workspace-section-icon"><Icon size={19}/></span>
              <h2>{card.title}</h2>
              <p>{card.description}</p>
              <button onClick={() => card.page ? setPage(card.page) : openTool(card.tool)}>{card.page ? "BÖLÜME GİT" : "ARACI AÇ"} <ArrowUpRight size={15}/></button>
            </article>;
          })}
        </div>}
        {section.tools?.length > 0 && <div className="tool-grid workspace-tools-grid">
          {section.tools.map(toolId => {
            const tool = TOOLS.find(item => item.id === toolId);
            return tool ? <ToolCard key={tool.id} tool={tool} className={toolId === "username-search" ? "username-search-tool-card" : (toolId === "python-analyzer" ? "python-analyzer-tool-card" : "")} onClick={() => openTool(tool.id)}/> : null;
          })}
        </div>}
        {section.status && <div className="workspace-section-empty">
          <span>{section.status}</span>
          <p>{section.message}</p>
        </div>}
      </>}
  </div>;
}

function main() { createRoot(document.getElementById("root")).render(<App/>); }
main();
