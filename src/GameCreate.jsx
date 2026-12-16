import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CheckCircle2, Code2,
  Copy, Download, FolderOpen, Gamepad2, Keyboard, Maximize2, Pause, Play, Plus, Terminal,
  RefreshCw, Save, ShieldCheck, Trash2, Trophy, Sparkles, X, Zap
} from "lucide-react";
import "./game-create.css";

const TEMPLATES = [
  { id: "platformer", name: "2D PLATFORMER", kind: "platformer", desc: "Bölümler, zıplama ve keşif", prompt: "Akıcı kontrollere, özgün karakter animasyonlarına, farklı düşmanlara, hareketli platformlara, gizli alanlara, toplanabilir eşyalara, bölüm sonu kapısına ve üç farklı seviyeye sahip bir 2D platform macerası oluştur." },
  { id: "topdown", name: "2D OPEN WORLD", kind: "topdown", desc: "Yukarıdan görünüm, şehir ve görevler", prompt: "Yukarıdan görünümlü 2D açık dünya şehir oyunu oluştur. Yürünebilir sokaklar, binalar, NPC karakterler, görevler, araçlar, para, envanter, mini harita ve keşfedilebilir bölgeler olsun." },
  { id: "rpg", name: "2D RPG QUEST", kind: "custom", desc: "Karakter gelişimi ve görev zinciri", prompt: "Karakter oluşturma, diyaloglar, görev zinciri, envanter, ekipman, seviye ve yetenek sistemi, düşmanlar, boss savaşı ve kaydedilebilir ilerleme içeren kapsamlı bir 2D RPG oyunu oluştur." },
  { id: "racing", name: "2D STREET RACE", kind: "custom", desc: "Araç fiziği ve pist yarışı", prompt: "Yukarıdan görünümlü 2D sokak yarışı oluştur. Direksiyon hissi, hızlanma, fren, nitro, rakip araç yapay zekâsı, tur sistemi, farklı pistler, yarış sıralaması ve araç seçimi olsun." },
  { id: "shooter", name: "2D ARENA", kind: "custom", desc: "Dalgalar, silahlar ve hayatta kalma", prompt: "2D yukarıdan görünümlü arena hayatta kalma oyunu oluştur. Oyuncu hareketi, farklı düşman dalgaları, mermi çarpışmaları, silah yükseltmeleri, can, skor, bölüm ve boss sistemi olsun." },
  { id: "puzzle", name: "2D PUZZLE LAB", kind: "custom", desc: "Mantık, fizik ve bölüm tasarımı", prompt: "Özgün mekaniklere sahip 2D fizik bulmaca oyunu oluştur. Birden fazla bölüm, etkileşimli nesneler, hareketli engeller, bölüm hedefleri, ipucu sistemi ve yıldızlı puanlama olsun." },
  { id: "stealth", name: "2D STEALTH HEIST", kind: "custom", desc: "Gizlilik, güvenlik kameraları ve devriyeler", prompt: "Yukarıdan görünümlü 2D gizlilik ve soygun oyunu oluştur. Görüş konileri olan devriye NPC'leri, güvenlik kameraları, saklanma noktaları, anahtar kartları, alarm seviyesi, kilitli kapılar, ganimet hedefleri, birden fazla kaçış rotası ve puanlı görev sonu olsun. Şiddeti grafikleştirmeden gizlilik ve kaçış mekaniklerine odaklan." },
  { id: "survival", name: "2D SURVIVAL", kind: "custom", desc: "Kaynak toplama, üretim ve barınak", prompt: "2D üstten görünümlü keşif ve hayatta kalma oyunu oluştur. Kaynak toplama, basit üretim tarifleri, envanter, gündüz-gece döngüsü, güvenli kamp kurma, çevresel tehlikeler, görevler, harita bölgeleri ve kaydedilebilir ilerleme olsun." },
  { id: "tower", name: "2D TOWER DEFENSE", kind: "custom", desc: "Kule yerleşimi ve düşman dalgaları", prompt: "Renkli ve akıcı bir 2D kule savunma oyunu oluştur. Harita yolları, farklı özellikte kuleler, yükseltmeler, kaynak ekonomisi, farklı düşman dalgaları, dalga arası hazırlık, bölüm hedefleri ve zorluk artışı olsun. Kule yerleştirme fare ve dokunmatik ekranla çalışsın." },
  { id: "metroidvania", name: "2D METROIDVANIA", kind: "custom", desc: "Keşif, yetenek kilitleri ve bölüm bağlantıları", prompt: "2D metroidvania macerası oluştur. Birbirine bağlı keşif odaları, platform hareketi, başlangıçta kapalı geçitler, yeni yeteneklerle açılan alanlar, kontrol noktaları, koleksiyon eşyaları, özgün düşman davranışları, mini boss ve final hedefi olsun." }
];

const KIND_NAMES = {
  runner: "SONSUZ KOŞU",
  platformer: "PLATFORM MACERASI",
  topdown: "YUKARIDAN GÖRÜNÜM",
  breakout: "BLOK KIRMA",
  slicer: "DİLİMLEME OYUNU",
  custom: "AI ÖZEL OYUN"
};

function createSandboxDocument(source) {
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' https://cdn.jsdelivr.net; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src \'none\'; object-src \'none\'; frame-src \'none\'; form-action \'none\'; base-uri \'none\'; worker-src \'none\'">';
  const bridge = "<script>\n(function () {\n  var allowed = {ArrowLeft:1,ArrowRight:1,ArrowUp:1,ArrowDown:1,\" \":1,w:1,a:1,s:1,d:1,W:1,A:1,S:1,D:1,Enter:1,Escape:1};\n  var held = Object.create(null);\n  function emitKey(key, pressed) {\n    if (!allowed[key]) return;\n    var wasHeld = !!held[key]; held[key] = !!pressed;\n    var code = key === \" \" ? \"Space\" : /^Arrow/.test(key) ? key : /^[a-z]$/i.test(key) ? \"Key\" + key.toUpperCase() : key;\n    var target = document.querySelector(\"canvas\") || document.activeElement || document.body;\n    target.dispatchEvent(new KeyboardEvent(pressed ? \"keydown\" : \"keyup\", {key:key,code:code,bubbles:true,cancelable:true,repeat:!!pressed && wasHeld}));\n  }\n  function visible(element) {\n    if (!element) return false;\n    var rect=element.getBoundingClientRect(), style=window.getComputedStyle(element);\n    return rect.width>0 && rect.height>0 && style.display!==\"none\" && style.visibility!==\"hidden\";\n  }\n  function clickFallback(action) {\n    var patterns={start:/(başla|başlat|oyna|start|play|başlangıç)/i,resume:/(devam|continue|resume|oyna|start|play)/i,restart:/(yeniden|tekrar|restart|retry|again|baştan|sıfırla|reset)/i,pause:/(duraklat|pause)/i};\n    var pattern=patterns[action], selector=\"button,[role='button'],input[type='button'],input[type='submit']\";\n    if(!pattern)return false;\n    var button=Array.from(document.querySelectorAll(selector)).find(function(el){\n      var label=[el.innerText,el.textContent,el.getAttribute(\"aria-label\"),el.getAttribute(\"title\"),el.value].filter(Boolean).join(\" \");\n      return visible(el)&&pattern.test(label);\n    });\n    if(!button)return false;\n    button.click();return true;\n  }\n  function clickCanvas() {\n    var canvas=document.querySelector(\"canvas\");if(!canvas)return false;\n    var rect=canvas.getBoundingClientRect(), init={bubbles:true,cancelable:true,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2,button:0};\n    if(window.PointerEvent){\n      canvas.dispatchEvent(new PointerEvent(\"pointerdown\",Object.assign({pointerId:1,isPrimary:true,pointerType:\"mouse\"},init)));\n      canvas.dispatchEvent(new PointerEvent(\"pointerup\",Object.assign({pointerId:1,isPrimary:true,pointerType:\"mouse\"},init)));\n    }\n    canvas.dispatchEvent(new MouseEvent(\"click\",init));return true;\n  }\n  function reportError(message){parent.postMessage({channel:\"delux-game-lab\",type:\"runtime-error\",message:String(message||\"Oyun kontrolü başlatılamadı.\")},\"*\");}\n  function runControl(action) {\n    var exists=typeof window.DELUX_GAME_CONTROL===\"function\", result;\n    try{if(exists)result=window.DELUX_GAME_CONTROL(action);}\n    catch(error){reportError(error&&error.message||error);return;}\n    if(result===true)return;\n    if(clickFallback(action))return;\n    if(exists&&result!==false)return;\n    if((action===\"start\"||action===\"resume\")&&!exists&&clickCanvas())return;\n    reportError(\"Oyun '\"+action+\"' komutunu desteklemiyor. DELUX_GAME_CONTROL(action) veya uygun oyun düğmesi gerekli.\");\n  }\n  window.addEventListener(\"message\",function(event){\n    if(event.source!==parent)return;\n    var data=event.data||{};if(data.channel!==\"delux-game-lab\")return;\n    if(data.action===\"key\"){emitKey(data.key,!!data.pressed);return;}\n    if([\"start\",\"pause\",\"resume\",\"restart\"].indexOf(data.action)>=0)runControl(data.action);\n  });\n  window.addEventListener(\"blur\",function(){Object.keys(held).forEach(function(key){if(held[key])emitKey(key,false);});});\n  window.addEventListener(\"error\",function(event){reportError(event.message||\"Oyun çalışma hatası\");});\n  window.addEventListener(\"unhandledrejection\",function(event){reportError(event.reason&&event.reason.message||event.reason||\"Oyun çalışma hatası\");});\n})();\n</script>";
  const html = String(source || "").trim();
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, match => match + policy + bridge);
  return '<!doctype html><html><head>' + policy + bridge + '</head><body>' + html + '</body></html>';
}

function requestHeaders() {
  return { "Content-Type": "application/json", "Accept": "application/json" };
}

async function consumeGameStream(response, onProgress, onCode) {
  if (!response.body) throw new Error("Sunucu canlı oyun akışını başlatamadı.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;
  const consumeBlock = (block) => {
    const dataLine = block.split(/\r?\n/).find(line => line.startsWith("data:"));
    if (!dataLine) return;
    let event;
    try { event = JSON.parse(dataLine.slice(5).trim()); }
    catch { throw new Error("Oyun üretim sunucusundan geçersiz yanıt geldi."); }
    if (event.type === "progress") onProgress?.(event);
    else if (event.type === "code" && typeof event.chunk === "string") onCode?.(event.chunk);
    else if (event.type === "result") result = event;
    else if (event.type === "error") throw new Error(event.message || "Oyun oluşturulamadı.");
  };
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || "";
      for (const block of blocks) consumeBlock(block.replace(/\r/g, ""));
      if (done) break;
    }
    if (buffer.trim()) consumeBlock(buffer.replace(/\r/g, ""));
  } catch (error) {
    try { await reader.cancel(); } catch { /* stream already closed */ }
    throw error;
  }
  if (!result?.spec) throw new Error("Oyun üretimi tamamlandı ancak oyun verisi alınamadı.");
  return result;
}

async function apiRequest(url, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 40000);
  let response;
  try {
    response = await fetch(url, {
      credentials: "include",
      cache: "no-store",
      ...options,
      signal: controller.signal
    });
  } catch {
    if (controller.signal.aborted) throw new Error("Oyun servisi yanıt süresini aştı. Biraz sonra tekrar dene.");
    throw new Error("Oyun servisine ulaşılamadı. API bağlantısını kontrol et.");
  } finally {
    window.clearTimeout(timeout);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "İstek tamamlanamadı.");
  return data;
}

export default function GameCreate({ apiBase, notify }) {
  const [boot, setBoot] = useState(1);
  const [bootDone, setBootDone] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [spec, setSpec] = useState(null);
  const [projectId, setProjectId] = useState(null);
  const [projects, setProjects] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("İSTEK ANALİZ EDİLİYOR");
  const [terminalCode, setTerminalCode] = useState("");
  const [aiStatus, setAiStatus] = useState("idle");
  const [aiMessage, setAiMessage] = useState("");
  const [playing, setPlaying] = useState(false);
  const [gameStarted, setGameStarted] = useState(false);
  const [restartToken, setRestartToken] = useState(0);
  const [score, setScore] = useState(0);
  const [gameResult, setGameResult] = useState("");
  const [showProjects, setShowProjects] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const canvasWrap = useRef(null);
  const terminalOutputRef = useRef(null);
  const inputRef = useRef({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      setBoot(value => {
        const next = Math.min(100, value + 7);
        if (next >= 100) {
          window.clearInterval(timer);
          window.setTimeout(() => setBootDone(true), 260);
        }
        return next;
      });
    }, 34);
    return () => window.clearInterval(timer);
  }, []);

  const refreshProjects = async () => {
    try {
      const data = await apiRequest(apiBase + "/api/v1/game-lab/projects");
      setProjects(Array.isArray(data.projects) ? data.projects : []);
    } catch (error) {
      setProjects([]);
      if (error.message !== "Giriş yapmalısın.") console.warn("Game Lab projects:", error.message);
    }
  };

  useEffect(() => { refreshProjects(); }, [apiBase]);

  useEffect(() => {
    const output = terminalOutputRef.current;
    if (output) output.scrollTop = output.scrollHeight;
  }, [terminalCode]);

  const generateGame = async (event) => {
    event?.preventDefault();
    const cleanPrompt = prompt.trim();
    if (cleanPrompt.length < 12) {
      notify("Oyunun fikrini en az 12 karakterle biraz daha ayrıntılı anlat.");
      return;
    }
    setBusy(true);
    setProgress(1);
    setStage("İSTEK ANALİZ EDİLİYOR");
    setAiStatus("checking");
    setAiMessage("İlk üretim isteği gönderildi; AI sağlayıcısının yanıtı bekleniyor.");
    setTerminalCode("");
    setGameResult("");
    setShowSource(false);
    try {
      const response = await fetch(apiBase + "/api/v1/game-lab/generate", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: requestHeaders(),
        body: JSON.stringify({ prompt: cleanPrompt })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "Oyun üretim isteği tamamlanamadı.");
      }
      const data = await consumeGameStream(
        response,
        eventData => {
          setProgress(current => Math.max(current, Math.max(1, Math.min(100, Number(eventData.progress) || 1))));
          setStage(eventData.stage || "2D OYUN OLUŞTURULUYOR");
        },
        chunk => setTerminalCode(current => current + chunk)
      );
      setProgress(100);
      setStage("OYUNUN HAZIR");
      setSpec(data.spec);
      setProjectId(null);
      setScore(0);
      setRestartToken(value => value + 1);
      setPlaying(false);
      setGameStarted(false);
      setAiStatus(data.ai_status || "unknown");
      setAiMessage(data.message || "");
      notify(data.ai_status === "connected" ? "Yapay zekâ özel oyun kodunu üretti." : "Oynanabilir oyun hazır; üretim durumunu kontrol et.");
      window.setTimeout(() => {
        setBusy(false);
        setProgress(0);
      }, 700);
    } catch (error) {
      const message = error.message || "Oyun oluşturulamadı.";
      setGameResult(message);
      if (/AI Gateway is not enabled|credit|quota|billing/i.test(message)) {
        setAiStatus("credits_required");
        setAiMessage("Gerçek AI sağlayıcısının planı veya kredisi isteği engelledi. Render AI sağlayıcı ayarları kontrol edilmeli.");
      } else if (/GAME_AI_API_KEY|AI servis yapılandırması/i.test(message)) {
        setAiStatus("not_configured");
        setAiMessage("Gerçek AI üretimi için Render üzerinde geçerli sağlayıcı API ayarı gerekiyor.");
      } else {
        setAiStatus("error");
        setAiMessage(message);
      }
      notify(message);
      setBusy(false);
      setProgress(0);
    }
  };

  const chooseTemplate = (template) => {
    setPrompt(template.prompt);
    setGameResult("");
    setShowProjects(false);
  };

  const saveProject = async () => {
    if (!spec) return null;
    try {
      const title = (spec.title || "Yeni 2D Oyun").slice(0, 80);
      const data = await apiRequest(apiBase + "/api/v1/game-lab/projects", {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({ id: projectId, title, prompt: prompt.trim(), spec })
      });
      setProjectId(data.project.id);
      await refreshProjects();
      notify("Gerçek 2D kaynak kodları hesabına kaydedildi.");
      return data.project.id;
    } catch (error) {
      notify(error.message || "Proje kaydedilemedi.");
      return null;
    }
  };

  const openProject = (project) => {
    setSpec(project.spec);
    setPrompt(project.prompt || "");
    setProjectId(project.id);
    setShowSource(false);
    setAiStatus("saved");
    setAiMessage("Kayıtlı oyun projen açıldı.");
    setScore(0);
    setGameResult("");
    setRestartToken(value => value + 1);
    setPlaying(false);
    setGameStarted(false);
    setShowProjects(false);
  };

  const copySource = async () => {
    if (!spec?.html) return;
    try {
      await navigator.clipboard.writeText(spec.html);
      notify("Tam oyun HTML kaynak kodu panoya kopyalandı.");
    } catch {
      notify("Tarayıcı pano erişimini engelledi. Kaynak kodunu ZIP olarak indirebilirsin.");
    }
  };

  const deleteProject = async (project) => {
    if (!window.confirm("“" + project.title + "” projesi silinsin mi?")) return;
    try {
      await apiRequest(apiBase + "/api/v1/game-lab/projects/" + encodeURIComponent(project.id), { method: "DELETE" });
      if (projectId === project.id) {
        setProjectId(null);
        setSpec(null);
      }
      await refreshProjects();
      notify("Proje silindi.");
    } catch (error) {
      notify(error.message || "Proje silinemedi.");
    }
  };

  const exportProject = async () => {
    if (!spec) return;
    const savedId = await saveProject();
    if (!savedId) return;
    try {
      const response = await fetch(apiBase + "/api/v1/game-lab/projects/" + encodeURIComponent(savedId) + "/export", {
        credentials: "include",
        cache: "no-store"
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "Proje ZIP paketi oluşturulamadı.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = (spec.title || "delux-2d-game").toLocaleLowerCase("tr-TR").replace(/[^a-z0-9]+/g, "-") + ".zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify("Gerçek oyun kaynak dosyaları ZIP olarak indirildi.");
    } catch (error) {
      notify(error.message || "ZIP dışa aktarma başarısız.");
    }
  };

  const startGame = () => {
    setGameStarted(true);
    setPlaying(true);
  };

  const togglePlayback = () => {
    if (playing) setPlaying(false);
    else startGame();
  };

  const restart = () => {
    setScore(0);
    setGameResult("");
    setGameStarted(true);
    setPlaying(true);
    setRestartToken(value => value + 1);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await canvasWrap.current?.requestFullscreen?.();
      else await document.exitFullscreen?.();
    } catch {
      notify("Tam ekran bu tarayıcıda kullanılamıyor.");
    }
  };

  const setTouchKeys = (keys, pressed) => {
    const generatedFrame = canvasWrap.current?.querySelector("iframe.game-generated-frame");
    keys.forEach(key => {
      inputRef.current[key] = pressed;
      generatedFrame?.contentWindow?.postMessage({
        channel: "delux-game-lab",
        action: "key",
        key,
        pressed
      }, "*");
    });
  };

  if (!bootDone) {
    return (
      <section className="game-boot-screen">
        <div className="game-boot-grid"/>
        <div className="game-boot-orbit game-boot-orbit-a"/>
        <div className="game-boot-orbit game-boot-orbit-b"/>
        <div className="game-boot-core"><Gamepad2 size={42}/><span/></div>
        <div className="game-boot-kicker">DELUX SYSTEMS / INTERACTIVE STUDIO</div>
        <h1>GAME <em>CREATE</em></h1>
        <p>OYUN GELİŞTİRME STÜDYOSU BAŞLATILIYOR</p>
        <div className="game-boot-percent">{boot}<small>%</small></div>
        <div className="game-boot-track"><span style={{ width: boot + "%" }}/></div>
        <div className="game-boot-footer"><span>NATIVE CANVAS 2D</span><span>PROJECT VAULT</span><span>AI PIPELINE</span></div>
      </section>
    );
  }

  return (
    <section className="game-lab">
      <header className="game-lab-hero">
        <div className="game-lab-hero-glow"/>
        <div className="game-lab-hero-copy">
          <div className="game-lab-eyebrow"><span/> DELUX INTERACTIVE / 2D CREATOR DIVISION</div>
          <h1>GAME <em>CREATE</em></h1>
          <p>Fikrini yaz. Oyununu oluştur. Tarayıcıda hemen oyna.</p>
          <div className="game-lab-hero-tags"><span><Sparkles size={13}/> PROMPT TO GAME</span><span><ShieldCheck size={13}/> 2D OYUN MOTORU</span><span><Zap size={13}/> ANINDA ÖNİZLEME</span></div>
        </div>
        <div className="game-lab-hero-emblem"><div><Gamepad2 size={43}/></div><span>DLX / PLAY</span></div>
      </header>

      <div className="game-lab-toolbar">
        <div className="game-lab-toolbar-left"><span className="game-lab-live-dot"/><b>STUDIO ONLINE</b><i/> <span>PROJE ALANI</span></div>
        <div className="game-lab-toolbar-actions">
          <button className="game-lab-ghost-btn" onClick={() => setShowProjects(value => !value)}><FolderOpen size={15}/> PROJELERİM <b>{projects.length}</b></button>
          <span className="game-lab-toolbar-version">2D GAME ENGINE / CANVAS</span>
        </div>
      </div>

      {showProjects && (
        <div className="game-project-drawer">
          <div className="game-project-drawer-head"><div><b>PROJE KASASI</b><small>Yalnızca hesabına ait kayıtlı oyunlar</small></div><button onClick={() => setShowProjects(false)} aria-label="Projeleri kapat"><X size={18}/></button></div>
          {projects.length ? <div className="game-project-list">{projects.map(project => (
            <article className="game-project-row" key={project.id}>
              <div className="game-project-mini"><Gamepad2 size={18}/></div>
              <button className="game-project-open" onClick={() => openProject(project)}><b>{project.title}</b><small>{KIND_NAMES[project.game_type] || "OYUN PROJESİ"} · {new Date(project.updated_at).toLocaleDateString("tr-TR")}</small></button>
              <button className="game-project-delete" onClick={() => deleteProject(project)} aria-label="Projeyi sil"><Trash2 size={15}/></button>
            </article>
          ))}</div> : <div className="game-project-empty"><FolderOpen size={22}/><b>Henüz kayıtlı oyun yok</b><small>İlk oyununu oluşturup KAYDET düğmesine bas.</small></div>}
        </div>
      )}

      <div className="game-lab-layout">
        <aside className="game-builder-panel">
          <div className="game-panel-title"><div className="game-panel-icon"><Sparkles size={18}/></div><div><b>AI GAME BUILDER</b><small>OYUN FİKRİNİ ANLAT</small></div><span className="game-panel-step">01</span></div>
          <form onSubmit={generateGame}>
            <label className="game-field-label" htmlFor="game-prompt">OYUN KOMUTU <span>{prompt.length}/1200</span></label>
            <textarea id="game-prompt" className="game-prompt-input" value={prompt} maxLength={1200} onChange={event => setPrompt(event.target.value)} placeholder="Örnek: Neon ışıklı bir şehirde arabayla dolaştığım, enerji topladığım ve robotlardan kaçtığım bir oyun yap..." />
            <div className="game-prompt-hint"><Sparkles size={13}/> Ne kadar ayrıntı verirsen oyun fikri o kadar netleşir.</div>
            <button className="game-generate-btn" type="submit" disabled={busy}>
              {busy ? <><RefreshCw className="game-spin" size={17}/> OYUN OLUŞTURULUYOR</> : <><Sparkles size={17}/> OYUNUMU OLUŞTUR <ArrowRight size={17}/></>}
            </button>
          </form>

          <div className="game-divider"><span>HIZLI BAŞLANGIÇ ŞABLONLARI</span></div>
          <div className="game-template-grid">
            {TEMPLATES.map((template, index) => (
              <button key={template.id} className={"game-template-card game-template-" + template.id} onClick={() => chooseTemplate(template)}>
                <span className="game-template-number">0{index + 1}</span><b>{template.name}</b><small>{template.desc}</small><i><Plus size={13}/> PROMPTA EKLE</i>
              </button>
            ))}
          </div>

          <div className="game-ai-status-card">
            <span className={"game-ai-status-light " + (aiStatus === "connected" ? "is-connected" : ["not_configured", "credits_required"].includes(aiStatus) ? "is-limited" : "")}/>
            <div><b>{aiStatus === "connected" ? "AI MOTORU BAĞLI" : aiStatus === "credits_required" ? "AI SAĞLAYICI PLANI / KREDİ ENGELİ" : aiStatus === "not_configured" ? "AI API AYARI GEREKLİ" : aiStatus === "saved" ? "KAYITLI PROJE" : aiStatus === "error" ? "AI MOTORU HATA VERDİ" : aiStatus === "checking" ? "AI MOTORU KONTROL EDİLİYOR" : "İLK İSTEK BEKLENİYOR"}</b><small>{aiMessage || "Üretim servisi durum bilgisi ilk oyun isteğinde gösterilir."}</small></div>
          </div>

          {gameResult && <div className="game-error-banner"><AlertCircle size={15}/>{gameResult}</div>}
          <div className="game-builder-foot"><ShieldCheck size={14}/> AI oyun kodları izole sandbox içinde, ağ erişimi kapalı çalışır.</div>
        </aside>

        <main className="game-stage-panel">
          {busy ? (
            <div className="game-generation-screen game-live-terminal">
              <div className="game-terminal-window">
                <div className="game-terminal-titlebar">
                  <div className="game-terminal-lights"><i/><i/><i/></div>
                  <b><Terminal size={13}/> DELUX BUILD TERMINAL</b>
                  <span>LIVE SOURCE STREAM</span>
                </div>
                <div className="game-terminal-command"><span>DELUX</span> <b>~/game-arena</b> $ ai-build --target 2d</div>
                <div className="game-terminal-status"><span className="game-terminal-pulse"/> {stage} <strong>{progress}%</strong></div>
                <div className="game-terminal-output" ref={terminalOutputRef}>
                  <pre>{terminalCode}</pre>
                  {!terminalCode && <div className="game-terminal-wait">AI kaynak kodu akışı bekleniyor…</div>}
                </div>
                <div className="game-terminal-footer">
                  <span><i/> GERÇEK AI KAYNAK KODU</span>
                  <span>NATIVE 2D CANVAS</span>
                  <span>{terminalCode.length.toLocaleString("tr-TR")} KARAKTER</span>
                </div>
              </div>
              <div className="game-generation-progress-label"><span>{stage}</span><b>{progress}%</b></div>
              <div className="game-generation-track"><span style={{ width: progress + "%" }}/></div>
            </div>
          ) : spec ? (
            <>
              <div className="game-stage-header">
                <div><div className="game-stage-overline"><span/> LIVE GAME PREVIEW / {spec.runtime === "generated" ? (spec.engine || "AI CUSTOM BUILD").toUpperCase() : (KIND_NAMES[spec.kind] || "GAME")}</div><h2>{spec.title}</h2><p>{spec.subtitle}</p></div>
                <div className="game-stage-actions">
                  <button title="Yeniden başlat" onClick={restart}><RefreshCw size={16}/></button>
                  <button title={playing ? "Duraklat" : "Oyna"} onClick={togglePlayback}>{playing ? <Pause size={16}/> : <Play size={16}/>}</button>
                  <button title="Gerçek kaynak kodlarını ZIP olarak indir" onClick={exportProject}><Download size={16}/></button>
                  <button title={showSource ? "Kaynak kodunu gizle" : "Kaynak kodunu göster"} onClick={() => setShowSource(value => !value)}><Code2 size={16}/></button>
                  <button title="Tam ekran" onClick={toggleFullscreen}><Maximize2 size={16}/></button>
                </div>
              </div>
              <div className="game-canvas-wrap" ref={canvasWrap}>
                <div className="game-canvas-topline"><span>{spec.world}</span><span><i/> {spec.runtime === "generated" ? "SANDBOX BUILD" : (playing ? "OYUN AKTİF" : "DURAKLATILDI")}</span></div>
                <GameCanvas spec={spec} playing={playing} gameStarted={gameStarted} restartToken={restartToken} inputRef={inputRef} onScore={setScore} onGameOver={(result) => { setGameResult(result); setPlaying(false); }}/>
                {gameResult && !busy && <div className="game-result-overlay"><div><Trophy size={28}/><b>{gameResult}</b><small>SKORUN: {score}</small><button onClick={restart}><RefreshCw size={15}/> YENİDEN OYNA</button></div></div>}
                {!gameStarted && !gameResult && <div className="game-start-overlay"><div><span><Play size={24}/></span><b>OYUNA HAZIR MISIN?</b><small>OYUNU BAŞLATMAK İÇİN DÜĞMEYE BAS</small><button onClick={startGame}><Play size={15}/> OYUNA BAŞLA</button></div></div>}
                {gameStarted && !playing && !gameResult && <div className="game-pause-overlay"><span><Pause size={22}/></span><b>OYUN DURAKLATILDI</b><button onClick={startGame}><Play size={14}/> DEVAM ET</button></div>}
              </div>
              <div className="game-touch-controls">
                <div><span>OYUN KONTROLLERİ</span><small><Keyboard size={12}/> {spec.kind === "slicer" ? "FARE / PARMAKLA KAYDIR" : "KLAVYE / DOKUNMATİK"}</small></div>
                {spec.kind !== "slicer" && <div className="game-touch-pad">
                  <button onPointerDown={() => setTouchKeys(["ArrowLeft"], true)} onPointerUp={() => setTouchKeys(["ArrowLeft"], false)} onPointerLeave={() => setTouchKeys(["ArrowLeft"], false)} onPointerCancel={() => setTouchKeys(["ArrowLeft"], false)} aria-label="Sola git"><ArrowLeft size={17}/></button>
                  <button onPointerDown={() => setTouchKeys(["ArrowUp", " "], true)} onPointerUp={() => setTouchKeys(["ArrowUp", " "], false)} onPointerLeave={() => setTouchKeys(["ArrowUp", " "], false)} onPointerCancel={() => setTouchKeys(["ArrowUp", " "], false)} aria-label="Zıpla veya yukarı git"><ArrowUp size={17}/></button>
                  <button onPointerDown={() => setTouchKeys(["ArrowDown"], true)} onPointerUp={() => setTouchKeys(["ArrowDown"], false)} onPointerLeave={() => setTouchKeys(["ArrowDown"], false)} onPointerCancel={() => setTouchKeys(["ArrowDown"], false)} aria-label="Aşağı git"><ArrowDown size={17}/></button>
                  <button onPointerDown={() => setTouchKeys(["ArrowRight"], true)} onPointerUp={() => setTouchKeys(["ArrowRight"], false)} onPointerLeave={() => setTouchKeys(["ArrowRight"], false)} onPointerCancel={() => setTouchKeys(["ArrowRight"], false)} aria-label="Sağa git"><ArrowRight size={17}/></button>
                </div>}
                <div className="game-score-chip"><Trophy size={14}/><span>SKOR</span><b>{score}</b></div>
              </div>
              <div className="game-stage-footer">
                <div><b>GÖREV</b><span>{spec.mission}</span></div>
                <button className="game-save-btn" onClick={saveProject} disabled={busy}><Save size={15}/>{projectId ? "PROJEYİ GÜNCELLE" : "PROJEYİ KAYDET"}</button>
              </div>
              {showSource && (
                <section className="game-source-panel">
                  <div className="game-source-head">
                    <div><b>GERÇEK OYUN KAYNAK KODU</b><small>{(spec.html || "").length.toLocaleString("tr-TR")} KARAKTER · HTML5 / 2D CANVAS</small></div>
                    <button onClick={copySource}><Copy size={14}/> KODU KOPYALA</button>
                  </div>
                  <pre>{spec.html || "Kaynak kodu bulunamadı."}</pre>
                </section>
              )}
            </>
          ) : (
            <div className="game-empty-stage">
              <div className="game-empty-backdrop"><div/><div/><div/></div>
              <div className="game-empty-mark"><Gamepad2 size={43}/><span/></div>
              <span className="game-empty-kicker">YOUR IDEA / YOUR GAME</span>
              <h2>HAYAL ET.<br/><em>OYUNUNU OLUŞTUR.</em></h2>
              <p>Soldaki alana oyun fikrini yaz veya hazır şablonlardan birini seç. Oynanabilir önizlemen burada açılacak.</p>
              <div className="game-empty-feature-row"><span><Code2 size={15}/> PROMPT BUILDER</span><span><Play size={15}/> BROWSER PLAY</span><span><Save size={15}/> CLOUD SAVE</span></div>
              <div className="game-empty-bottom"><i/> DELUX 2D ENGINE <b>·</b> READY FOR CREATION</div>
            </div>
          )}
        </main>
      </div>
      <footer className="game-lab-footer"><span>DELUX GAME ARENA <b>2D ENGINE</b></span><span>BUILT FOR CREATORS <i>·</i> PLAY SAFE <i>·</i> CREATE MORE</span></footer>
    </section>
  );
}

function GameCanvas({ spec, playing, gameStarted, restartToken, inputRef, onScore, onGameOver }) {
  const canvasRef = useRef(null);
  const iframeRef = useRef(null);
  const controlSentRef = useRef(false);
  const iframeReadyRef = useRef(false);
  const lastRestartTokenRef = useRef(restartToken);
  const playingRef = useRef(playing);
  const onScoreRef = useRef(onScore);
  const onGameOverRef = useRef(onGameOver);

  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { onScoreRef.current = onScore; onGameOverRef.current = onGameOver; }, [onScore, onGameOver]);
  useEffect(() => {
    iframeReadyRef.current = false;
    controlSentRef.current = false;
    lastRestartTokenRef.current = restartToken;
  }, [spec?.html]);

  useEffect(() => {
    if (spec?.runtime !== "generated") return undefined;
    const handleMessage = event => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data || {};
      if (data.channel !== "delux-game-lab") return;
      if (data.type === "score" && Number.isFinite(Number(data.score))) {
        onScoreRef.current?.(Math.max(0, Math.min(1000000, Math.floor(Number(data.score)))));
      } else if (data.type === "gameover") {
        onGameOverRef.current?.(String(data.message || "OYUN BİTTİ").slice(0, 80));
      } else if (data.type === "runtime-error") {
        onGameOverRef.current?.(String(data.message || "OYUN KODUNDA ÇALIŞMA HATASI").slice(0, 100));
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [spec?.runtime]);

  const sendFrameControl = (frameLoaded = false) => {
    if (spec?.runtime !== "generated") return;
    if (frameLoaded) iframeReadyRef.current = true;
    if (!iframeReadyRef.current) return;
    const restartRequested = lastRestartTokenRef.current !== restartToken;
    // Do not send "pause" into an unstarted game: many generated engines are
    // initialized in a menu state and have not created their control loop yet.
    const action = restartRequested
      ? "restart"
      : !gameStarted
        ? null
        : playing
          ? (controlSentRef.current ? "resume" : "start")
          : "pause";
    if (!action) return;
    iframeRef.current?.contentWindow?.postMessage({ channel: "delux-game-lab", action }, "*");
    if (restartRequested) lastRestartTokenRef.current = restartToken;
    if (action !== "pause") controlSentRef.current = true;
  };

  useEffect(() => { sendFrameControl(); }, [playing, gameStarted, spec?.runtime, restartToken]);

  useEffect(() => {
    if (spec?.runtime !== "generated") return undefined;
    const allowed = new Set(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," ","w","a","s","d","W","A","S","D","Enter","Escape"]);
    const held = new Set();
    const send = (key, pressed) => iframeRef.current?.contentWindow?.postMessage({channel:"delux-game-lab",action:"key",key,pressed},"*");
    const editable = target => !!target && (["INPUT","TEXTAREA","SELECT"].includes(target.tagName) || target.isContentEditable);
    const keyDown = event => {
      if (!gameStarted || !playing || editable(event.target) || !allowed.has(event.key)) return;
      if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(event.key)) event.preventDefault();
      if (held.has(event.key)) return;
      held.add(event.key); send(event.key,true);
    };
    const keyUp = event => {if(held.delete(event.key))send(event.key,false);};
    const release = () => {held.forEach(key=>send(key,false));held.clear();};
    window.addEventListener("keydown",keyDown,{passive:false});
    window.addEventListener("keyup",keyUp);
    window.addEventListener("blur",release);
    return () => {
      release();
      window.removeEventListener("keydown",keyDown);
      window.removeEventListener("keyup",keyUp);
      window.removeEventListener("blur",release);
    };
  }, [spec?.runtime,gameStarted,playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !spec) return undefined;
    const W = 960, H = 540, ground = 438;
    const keys = inputRef.current;
    const kind = spec.kind;
    const speed = Number(spec.speed) || 5;
    const player = { x: kind === "platformer" ? 84 : 150, y: kind === "platformer" ? 350 : ground - 48, w: 38, h: 48, vy: 0 };
    let frame = 0, score = 0, ended = false, raf = 0;
    let obstacles = [], coins = [], bricks = [], ball = { x: 480, y: 330, vx: 4, vy: -4 };
    let paddle = { x: 430, y: 470, w: 110, h: 13 };
    let enemy = { x: 730, y: 260, r: 17 };
    let slicerItems = [], sliceParticles = [], slashTrail = [], missedItems = 0, slicerCombo = 0, lastSliceFrame = -100;
    const pointerState = { active: false, x: 0, y: 0, previousX: 0, previousY: 0 };
    const platforms = [{x:0,y:470,w:960,h:70},{x:205,y:380,w:145,h:14},{x:410,y:315,w:140,h:14},{x:635,y:365,w:135,h:14}];
    const setScore = value => {
      score = Math.max(0, Math.floor(value));
      if (frame % 7 === 0) onScoreRef.current(score);
    };
    const rectHit = (a,b) => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y;
    const circleRect = (circle, rect) => {
      const px = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
      const py = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
      const dx = circle.x - px, dy = circle.y - py;
      return dx*dx + dy*dy < circle.r*circle.r;
    };
    const end = message => {
      if (ended) return;
      ended = true;
      onScoreRef.current(score);
      onGameOverRef.current(message);
    };
    const spawnCoin = () => coins.push({x: W + 20, y: 245 + Math.random() * 155, r: 9, got: false});
    if (kind === "breakout") {
      for (let row=0; row<4; row++) for (let col=0; col<9; col++) bricks.push({x:92+col*87,y:92+row*34,w:70,h:19,alive:true,hue:(row+col)%2});
    }
    const drawBackground = () => {
      ctx.fillStyle = spec.background_color || "#090d18";
      ctx.fillRect(0,0,W,H);
      ctx.save();
      ctx.strokeStyle = "rgba(120,170,220,.10)";
      ctx.lineWidth = 1;
      for(let x=0;x<=W;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
      for(let y=0;y<=H;y+=48){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}
      ctx.restore();
      const glow = ctx.createRadialGradient(W*.5,H*.5,30,W*.5,H*.5,490);
      glow.addColorStop(0,"rgba(255,138,38,.08)");
      glow.addColorStop(1,"rgba(0,0,0,0)");
      ctx.fillStyle=glow;ctx.fillRect(0,0,W,H);
    };
    const glowRect = (x,y,w,h,color) => {
      ctx.save();ctx.shadowColor=color;ctx.shadowBlur=22;ctx.fillStyle=color;ctx.fillRect(x,y,w,h);ctx.restore();
    };
    const drawPlayer = () => {
      const color = spec.player_color || "#00e5f5";
      ctx.save();ctx.shadowColor=color;ctx.shadowBlur=26;ctx.fillStyle=color;
      ctx.beginPath();ctx.roundRect(player.x,player.y,player.w,player.h,9);ctx.fill();
      ctx.shadowBlur=0;ctx.fillStyle="#101725";ctx.fillRect(player.x+8,player.y+12,7,5);ctx.fillRect(player.x+23,player.y+12,7,5);
      ctx.fillStyle="#fff";ctx.fillRect(player.x+10,player.y+13,3,2);ctx.fillRect(player.x+25,player.y+13,3,2);
      ctx.fillStyle="rgba(255,255,255,.32)";ctx.fillRect(player.x+6,player.y+4,player.w-12,2);
      ctx.restore();
    };
    const drawHud = () => {
      ctx.save();ctx.fillStyle="#fff";ctx.font="bold 18px Arial";ctx.fillText(spec.title || "DELUX GAME",28,38);
      ctx.fillStyle="rgba(220,230,245,.62)";ctx.font="12px Arial";ctx.fillText(spec.world || "NEON WORLD",30,59);
      ctx.textAlign="right";ctx.fillStyle=spec.accent_color || "#5ce1ff";ctx.font="bold 19px Arial";ctx.fillText("SCORE  "+score, W-30,39);ctx.restore();
    };
    const drawRunner = () => {
      ctx.fillStyle="#121c2e";ctx.fillRect(0,ground,W,H-ground);
      ctx.fillStyle=spec.accent_color || "#5ce1ff";ctx.fillRect(0,ground,W,3);
      for(let x=0;x<W;x+=76){ctx.fillStyle="rgba(255,255,255,.05)";ctx.fillRect((x-frame*speed*.6%(W+76)),ground+25,36,3);}
      for(const ob of obstacles) glowRect(ob.x,ob.y,ob.w,ob.h,"#fb5572");
      for(const coin of coins){if(coin.got)continue;ctx.save();ctx.shadowColor=spec.accent_color;ctx.shadowBlur=18;ctx.fillStyle=spec.accent_color;ctx.beginPath();ctx.arc(coin.x,coin.y,coin.r,0,Math.PI*2);ctx.fill();ctx.restore();}
      drawPlayer();
    };
    const drawPlatformer = () => {
      for(let i=0;i<platforms.length;i++){const p=platforms[i];ctx.fillStyle=i===0?"#17253a":"#26344b";ctx.fillRect(p.x,p.y,p.w,p.h);ctx.fillStyle=spec.accent_color;ctx.fillRect(p.x,p.y,p.w,3);}
      for(const coin of coins){if(coin.got)continue;ctx.save();ctx.shadowColor=spec.accent_color;ctx.shadowBlur=18;ctx.fillStyle=spec.accent_color;ctx.beginPath();ctx.arc(coin.x,coin.y,coin.r,0,Math.PI*2);ctx.fill();ctx.restore();}
      glowRect(850,412,42,58,"#9d7aff");
      ctx.fillStyle="#fff";ctx.font="12px Arial";ctx.fillText("EXIT",852,402);
      drawPlayer();
    };
    const drawTopdown = () => {
      for(let x=20;x<W;x+=150){ctx.fillStyle="rgba(80,120,160,.16)";ctx.fillRect(x,70,80,H-140);}
      for(const coin of coins){if(coin.got)continue;ctx.save();ctx.shadowColor=spec.accent_color;ctx.shadowBlur=19;ctx.fillStyle=spec.accent_color;ctx.beginPath();ctx.arc(coin.x,coin.y,coin.r,0,Math.PI*2);ctx.fill();ctx.restore();}
      ctx.save();ctx.shadowColor="#fb5572";ctx.shadowBlur=22;ctx.fillStyle="#fb5572";ctx.beginPath();ctx.arc(enemy.x,enemy.y,enemy.r,0,Math.PI*2);ctx.fill();ctx.restore();
      drawPlayer();
    };
    const drawBreakout = () => {
      for(const brick of bricks){if(!brick.alive)continue;glowRect(brick.x,brick.y,brick.w,brick.h,brick.hue?"#00e5f5":"#5ce1ff");}
      glowRect(paddle.x,paddle.y,paddle.w,paddle.h,"#00e5f5");
      ctx.save();ctx.shadowColor=spec.accent_color;ctx.shadowBlur=22;ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(ball.x,ball.y,10,0,Math.PI*2);ctx.fill();ctx.restore();
    };
    const drawSlicer = () => {
      const floor = ctx.createLinearGradient(0,390,0,H);
      floor.addColorStop(0,"#26343b");floor.addColorStop(1,"#0c151c");
      ctx.fillStyle=floor;ctx.fillRect(0,390,W,150);
      ctx.strokeStyle="rgba(255,255,255,.07)";ctx.lineWidth=2;
      for(let x=-40;x<W+80;x+=90){ctx.beginPath();ctx.moveTo(x,390);ctx.lineTo(x+55,H);ctx.stroke();}
      const fruitMode = /MEYVE|FRUIT/i.test(spec.world || "");
      for(const item of slicerItems){
        if(item.sliced)continue;
        ctx.save();ctx.translate(item.x,item.y);ctx.rotate(item.rotation);
        ctx.shadowColor=spec.player_color || "#f5b65c";ctx.shadowBlur=22;
        if(fruitMode){
          ctx.fillStyle=item.color || "#fb7185";ctx.beginPath();ctx.arc(0,0,item.radius,0,Math.PI*2);ctx.fill();
          ctx.shadowBlur=0;ctx.strokeStyle="rgba(255,255,255,.55)";ctx.lineWidth=3;ctx.beginPath();ctx.arc(-7,-8,8,.2,2.6);ctx.stroke();
          ctx.fillStyle="#70df83";ctx.fillRect(-2,-item.radius-7,5,12);
        }else{
          ctx.fillStyle="#b9783e";ctx.beginPath();ctx.roundRect(-item.radius*1.35,-item.radius*.72,item.radius*2.7,item.radius*1.44,item.radius*.65);ctx.fill();
          ctx.shadowBlur=0;ctx.strokeStyle="#e8b875";ctx.lineWidth=3;ctx.beginPath();ctx.roundRect(-item.radius*1.22,-item.radius*.62,item.radius*2.44,item.radius*1.24,item.radius*.55);ctx.stroke();
          ctx.strokeStyle="rgba(76,39,19,.65)";ctx.lineWidth=3;
          for(let cut=-1;cut<=1;cut++){ctx.beginPath();ctx.moveTo(cut*13-4,-item.radius*.42);ctx.lineTo(cut*13+5,item.radius*.36);ctx.stroke();}
          ctx.fillStyle="#f2c98e";ctx.fillRect(-item.radius*.65,-2,item.radius*1.3,3);
        }
        ctx.restore();
      }
      ctx.save();ctx.lineCap="round";ctx.lineJoin="round";
      for(const trail of slashTrail){
        ctx.globalAlpha=Math.max(0,trail.life/10);
        ctx.strokeStyle=spec.accent_color || "#8bfbff";ctx.lineWidth=8;ctx.shadowColor=spec.accent_color || "#8bfbff";ctx.shadowBlur=20;
        ctx.beginPath();ctx.moveTo(trail.x1,trail.y1);ctx.lineTo(trail.x2,trail.y2);ctx.stroke();
      }
      ctx.restore();
      for(const particle of sliceParticles){
        ctx.save();ctx.globalAlpha=Math.max(0,particle.life/26);ctx.fillStyle=particle.color;ctx.shadowColor=particle.color;ctx.shadowBlur=12;
        ctx.beginPath();ctx.arc(particle.x,particle.y,particle.size,0,Math.PI*2);ctx.fill();ctx.restore();
      }
      ctx.fillStyle="rgba(6,13,20,.78)";ctx.fillRect(20,78,320,48);
      ctx.fillStyle=spec.accent_color || "#8bfbff";ctx.font="bold 14px Arial";ctx.fillText("KAYDIR VE DİLİMLE",36,98);
      ctx.fillStyle="rgba(230,240,250,.68)";ctx.font="12px Arial";ctx.fillText("Fare veya parmağınla hedeflerin üzerinden geç",36,116);
      ctx.textAlign="right";ctx.fillStyle="#f5c875";ctx.font="bold 14px Arial";ctx.fillText("KAÇAN: "+missedItems+"/5",W-28,78);ctx.fillStyle="#a5f5ff";ctx.fillText("SEVİYE "+(1+Math.floor(score/80))+"  ·  KOMBO x"+Math.max(1,slicerCombo),W-28,102);ctx.textAlign="left";
    };
    const pointToSegmentDistance = (px,py,x1,y1,x2,y2) => {
      const dx=x2-x1,dy=y2-y1,length=dx*dx+dy*dy;
      if(!length)return Math.hypot(px-x1,py-y1);
      const t=Math.max(0,Math.min(1,((px-x1)*dx+(py-y1)*dy)/length));
      return Math.hypot(px-(x1+t*dx),py-(y1+t*dy));
    };
    const canvasPoint = event => {
      const rect=canvas.getBoundingClientRect();
      return {x:(event.clientX-rect.left)*(W/rect.width),y:(event.clientY-rect.top)*(H/rect.height)};
    };
    const handleSliceDown = event => {
      if(kind!=="slicer")return;
      event.preventDefault();
      const point=canvasPoint(event);
      pointerState.active=true;
      pointerState.x=pointerState.previousX=point.x;
      pointerState.y=pointerState.previousY=point.y;
      try{canvas.setPointerCapture(event.pointerId);}catch{}
    };
    const handleSliceMove = event => {
      if(kind!=="slicer"||!pointerState.active)return;
      const point=canvasPoint(event);
      slashTrail.push({x1:pointerState.previousX,y1:pointerState.previousY,x2:point.x,y2:point.y,life:10});
      let slicedAny=false;
      for(const item of slicerItems){
        if(item.sliced)continue;
        if(pointToSegmentDistance(item.x,item.y,pointerState.previousX,pointerState.previousY,point.x,point.y)<item.radius*.9){
          item.sliced=true;
          slicerCombo=frame-lastSliceFrame<24?slicerCombo+1:1;
          lastSliceFrame=frame;
          score+=10+Math.max(0,slicerCombo-1)*5;
          slicedAny=true;
          for(let i=0;i<10;i++){
            const angle=Math.random()*Math.PI*2,force=1+Math.random()*4;
            sliceParticles.push({x:item.x,y:item.y,vx:Math.cos(angle)*force,vy:Math.sin(angle)*force,size:2+Math.random()*3,life:26,color:i%2?(spec.accent_color||"#8bfbff"):"#f4c27a"});
          }
        }
      }
      if(slicedAny)onScoreRef.current(score);
      pointerState.previousX=pointerState.x=point.x;
      pointerState.previousY=pointerState.y=point.y;
    };
    const handleSliceUp = () => {pointerState.active=false;};
    const render = () => {
      drawBackground();
      if(kind==="runner")drawRunner();
      else if(kind==="platformer")drawPlatformer();
      else if(kind==="topdown")drawTopdown();
      else if(kind==="slicer")drawSlicer();
      else drawBreakout();
      drawHud();
      if(!playingRef.current && !ended){
        ctx.fillStyle="rgba(2,5,12,.30)";ctx.fillRect(0,0,W,H);
        ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="bold 22px Arial";ctx.fillText("PAUSED",W/2,H/2);ctx.textAlign="left";
      }
    };
    const updateRunner = () => {
      const onGround = player.y >= ground-player.h-1;
      if((keys[" "] || keys.ArrowUp || keys.w || keys.W) && onGround){player.vy=-14;keys[" "]=false;keys.ArrowUp=false;}
      player.vy+=.72;player.y+=player.vy;
      if(player.y>ground-player.h){player.y=ground-player.h;player.vy=0;}
      if(frame%82===0)obstacles.push({x:W+25,y:ground-39,w:25+Math.random()*15,h:39});
      if(frame%105===0)spawnCoin();
      for(const ob of obstacles){ob.x-=speed+2;if(rectHit(player,ob)){end("OYUN BİTTİ");break;}}
      for(const coin of coins){coin.x-=speed+2;if(!coin.got&&circleRect(coin,player)){coin.got=true;setScore(score+5);}}
      obstacles=obstacles.filter(ob=>ob.x+ob.w>0);coins=coins.filter(c=>c.x>-20&&!c.got);
      if(!ended)setScore(score+.08);
    };
    const updatePlatformer = () => {
      if(keys.ArrowLeft||keys.a||keys.A)player.x-=5;
      if(keys.ArrowRight||keys.d||keys.D)player.x+=5;
      player.x=Math.max(0,Math.min(W-player.w,player.x));
      if((keys[" "]||keys.ArrowUp||keys.w||keys.W)&&Math.abs(player.vy)<.1){player.vy=-14;keys[" "]=false;keys.ArrowUp=false;}
      const previousBottom=player.y+player.h;
      player.vy+=.7;player.y+=player.vy;
      for(const p of platforms){
        if(player.vy>=0&&previousBottom<=p.y+6&&player.y+player.h>=p.y&&player.x+player.w>p.x&&player.x<p.x+p.w){player.y=p.y-player.h;player.vy=0;}
      }
      if(player.y>H){end("SEVİYE TAMAMLANAMADI");}
      if(frame%90===0)coins.push({x:150+Math.random()*620,y:220+Math.random()*130,r:9,got:false});
      for(const coin of coins){if(!coin.got&&circleRect(coin,player)){coin.got=true;setScore(score+10);}}
      coins=coins.filter(c=>!c.got);
      if(player.x>835&&player.y>330){end("BÖLÜM TAMAMLANDI");}
      if(!ended)setScore(score+.04);
    };
    const updateTopdown = () => {
      if(keys.ArrowLeft||keys.a||keys.A)player.x-=5;
      if(keys.ArrowRight||keys.d||keys.D)player.x+=5;
      if(keys.ArrowUp||keys.w||keys.W)player.y-=5;
      if(keys.ArrowDown||keys.s||keys.S)player.y+=5;
      player.x=Math.max(8,Math.min(W-player.w-8,player.x));player.y=Math.max(70,Math.min(H-player.h-18,player.y));
      if(frame%95===0)spawnCoin();
      enemy.x+=Math.sign(player.x-enemy.x)*1.35;enemy.y+=Math.sign(player.y-enemy.y)*1.1;
      for(const coin of coins){if(!coin.got&&circleRect(coin,player)){coin.got=true;setScore(score+8);}}
      coins=coins.filter(c=>!c.got);
      if(Math.hypot(player.x-enemy.x,player.y-enemy.y)<30)end("ROBOT SANA YAKALANDI");
      if(!ended)setScore(score+.03);
    };
    const updateBreakout = () => {
      if(keys.ArrowLeft||keys.a||keys.A)paddle.x-=8;
      if(keys.ArrowRight||keys.d||keys.D)paddle.x+=8;
      paddle.x=Math.max(12,Math.min(W-paddle.w-12,paddle.x));
      ball.x+=ball.vx;ball.y+=ball.vy;
      if(ball.x<10||ball.x>W-10)ball.vx*=-1;
      if(ball.y<70)ball.vy=Math.abs(ball.vy);
      if(ball.y+10>=paddle.y&&ball.y-10<=paddle.y+paddle.h&&ball.x>=paddle.x&&ball.x<=paddle.x+paddle.w&&ball.vy>0){ball.vy=-Math.abs(ball.vy);ball.vx+=(ball.x-(paddle.x+paddle.w/2))*.035;}
      for(const brick of bricks){if(brick.alive&&circleRect(ball,{x:brick.x,y:brick.y,w:brick.w,h:brick.h})){brick.alive=false;ball.vy*=-1;setScore(score+3);break;}}
      if(ball.y>H+20)end("TOPU KAÇIRDIN");
      if(bricks.every(brick=>!brick.alive))end("SEVİYE TAMAMLANDI");
      if(!ended)setScore(score);
    };
    const updateSlicer = () => {
      const level=1+Math.floor(score/80);
      const spawnEvery=Math.max(30,54-level*3);
      if(frame%spawnEvery===0){
        const radius=24+Math.random()*9;
        slicerItems.push({x:110+Math.random()*740,y:H+24,radius,vx:(Math.random()-.5)*3.2,vy:-12-Math.random()*3-Math.min(3,level*.25),rotation:(Math.random()-.5)*.7,spin:(Math.random()-.5)*.08,sliced:false,color:["#fb7185","#facc15","#a3e635","#60a5fa"][Math.floor(Math.random()*4)]});
      }
      for(const item of slicerItems){
        item.x+=item.vx;item.y+=item.vy;item.vy+=.19;item.rotation+=item.spin;
        if(item.y>H+52&&!item.sliced){item.sliced=true;missedItems+=1;}
      }
      slicerItems=slicerItems.filter(item=>!item.sliced);
      for(const particle of sliceParticles){particle.x+=particle.vx;particle.y+=particle.vy;particle.vy+=.12;particle.life-=1;}
      sliceParticles=sliceParticles.filter(particle=>particle.life>0);
      for(const trail of slashTrail)trail.life-=1;
      slashTrail=slashTrail.filter(trail=>trail.life>0);
      if(missedItems>=5)end("DİLİMLEME TURU BİTTİ");
    };
    const update = () => {
      frame++;
      if(kind==="runner")updateRunner();
      else if(kind==="platformer")updatePlatformer();
      else if(kind==="topdown")updateTopdown();
      else if(kind==="slicer")updateSlicer();
      else updateBreakout();
    };
    const keyDown = event => {
      if (event.target && ["INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
      if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(event.key))event.preventDefault();
      keys[event.key]=true;
    };
    const keyUp = event => { keys[event.key]=false; };
    window.addEventListener("keydown",keyDown,{passive:false});
    window.addEventListener("keyup",keyUp);
    canvas.addEventListener("pointerdown",handleSliceDown);
    canvas.addEventListener("pointermove",handleSliceMove);
    canvas.addEventListener("pointerup",handleSliceUp);
    canvas.addEventListener("pointercancel",handleSliceUp);
    const loop = () => {
      if(playingRef.current&&!ended)update();
      render();
      raf=window.requestAnimationFrame(loop);
    };
    render();
    loop();
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown",keyDown);
      window.removeEventListener("keyup",keyUp);
      canvas.removeEventListener("pointerdown",handleSliceDown);
      canvas.removeEventListener("pointermove",handleSliceMove);
      canvas.removeEventListener("pointerup",handleSliceUp);
      canvas.removeEventListener("pointercancel",handleSliceUp);
      for(const key of Object.keys(keys))keys[key]=false;
    };
  }, [spec, restartToken, inputRef]);

  if (spec?.runtime === "generated" && spec.html) {
    return (
      <iframe
        ref={iframeRef}
        className="game-generated-frame"
        title={spec.title || "Delux tarafından oluşturulan oyun"}
        sandbox="allow-scripts allow-pointer-lock"
        allow="fullscreen"
        referrerPolicy="no-referrer"
        tabIndex={0}
        srcDoc={createSandboxDocument(spec.html)}
        onLoad={() => sendFrameControl(true)}
      />
    );
  }
  return <canvas ref={canvasRef} className="game-canvas" width="960" height="540" aria-label="Oynanabilir oyun önizlemesi"/>;
}
