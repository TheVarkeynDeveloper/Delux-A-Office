import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CheckCircle2, Code2,
  Download, FolderOpen, Gamepad2, Keyboard, Maximize2, Pause, Play, Plus,
  RefreshCw, Save, ShieldCheck, Sparkles, Trash2, Trophy, Sparkles, X, Zap
} from "lucide-react";
import "./game-create.css";

const TEMPLATES = [
  { id: "runner", name: "NEON RUNNER", kind: "runner", desc: "Hızlı refleks, engeller ve skor yarışı", prompt: "Neon ışıklı fütüristik bir şehirde geçen, karakterin zıplayarak engellerden kaçtığı ve enerji küreleri topladığı akıcı bir sonsuz koşu oyunu oluştur." },
  { id: "platformer", name: "CYBER PLATFORM", kind: "platformer", desc: "Platformlar, zıplama ve keşif", prompt: "Robot karakterli, neon ormanda platformların üzerinde ilerlediğim, kristal topladığım ve çıkış portalına ulaştığım bir platform oyunu oluştur." },
  { id: "topdown", name: "NEON ADVENTURE", kind: "topdown", desc: "Keşif, görev ve düşmanlardan kaçış", prompt: "Yukarıdan görünümlü neon bir şehir macerası oluştur. Haritada dolaşıp enerji kristalleri toplayayım ve beni takip eden robotlardan kaçayım." },
  { id: "breakout", name: "BLOCK BREAKER", kind: "breakout", desc: "Klasik blok kırma, modern neon görünüm", prompt: "Uzay temalı neon bir blok kırma oyunu oluştur. Topu hareketli platformla sektirip bütün enerji bloklarını temizleyeyim." }
];

const KIND_NAMES = {
  runner: "SONSUZ KOŞU",
  platformer: "PLATFORM MACERASI",
  topdown: "YUKARIDAN GÖRÜNÜM",
  breakout: "BLOK KIRMA"
};

function requestHeaders() {
  return { "Content-Type": "application/json", "Accept": "application/json" };
}

async function apiRequest(url, options) {
  const response = await fetch(url, { credentials: "include", cache: "no-store", ...options });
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
  const [aiStatus, setAiStatus] = useState("idle");
  const [aiMessage, setAiMessage] = useState("");
  const [playing, setPlaying] = useState(true);
  const [restartToken, setRestartToken] = useState(0);
  const [score, setScore] = useState(0);
  const [gameResult, setGameResult] = useState("");
  const [showProjects, setShowProjects] = useState(false);
  const canvasWrap = useRef(null);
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
    if (!busy) return undefined;
    const timer = window.setInterval(() => {
      setProgress(value => {
        const next = Math.min(93, value + (value < 35 ? 4 : value < 72 ? 2 : 1));
        if (next < 35) setStage("OYUN TASARIMI HAZIRLANIYOR");
        else if (next < 70) setStage("OYUN MEKANİKLERİ OLUŞTURULUYOR");
        else setStage("ÖNİZLEME MOTORU HAZIRLANIYOR");
        return next;
      });
    }, 170);
    return () => window.clearInterval(timer);
  }, [busy]);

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
    setGameResult("");
    try {
      const data = await apiRequest(apiBase + "/api/v1/game-lab/generate", {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({ prompt: cleanPrompt })
      });
      setProgress(100);
      setStage("OYUNUN HAZIR");
      setSpec(data.spec);
      setProjectId(null);
      setScore(0);
      setRestartToken(value => value + 1);
      setPlaying(true);
      setAiStatus(data.ai_status || "unknown");
      setAiMessage(data.message || "");
      notify(data.ai_status === "connected" ? "Yapay zekâ oyun taslağını oluşturdu." : "Oynanabilir oyun taslağı hazır.");
    } catch (error) {
      setGameResult(error.message || "Oyun oluşturulamadı.");
      notify(error.message || "Oyun oluşturulamadı.");
    } finally {
      window.setTimeout(() => {
        setBusy(false);
        setProgress(0);
      }, 420);
    }
  };

  const chooseTemplate = (template) => {
    setPrompt(template.prompt);
    setGameResult("");
    setShowProjects(false);
  };

  const saveProject = async () => {
    if (!spec) return;
    try {
      const title = (spec.title || "Yeni Oyun").slice(0, 80);
      const data = await apiRequest(apiBase + "/api/v1/game-lab/projects", {
        method: "POST",
        headers: requestHeaders(),
        body: JSON.stringify({ id: projectId, title, prompt: prompt.trim(), spec })
      });
      setProjectId(data.project.id);
      await refreshProjects();
      notify("Oyun projen hesabına kaydedildi.");
    } catch (error) {
      notify(error.message || "Proje kaydedilemedi.");
    }
  };

  const openProject = (project) => {
    setSpec(project.spec);
    setPrompt(project.prompt || "");
    setProjectId(project.id);
    setAiStatus("saved");
    setAiMessage("Kayıtlı oyun projen açıldı.");
    setScore(0);
    setGameResult("");
    setRestartToken(value => value + 1);
    setPlaying(true);
    setShowProjects(false);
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

  const exportProject = () => {
    if (!spec) return;
    const bundle = {
      app: "DELUX GAME LAB",
      version: 1,
      exported_at: new Date().toISOString(),
      prompt,
      game: spec
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = (spec.title || "delux-game").toLocaleLowerCase("tr-TR").replace(/[^a-z0-9]+/g, "-") + ".json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const restart = () => {
    setScore(0);
    setGameResult("");
    setRestartToken(value => value + 1);
    setPlaying(true);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) await canvasWrap.current?.requestFullscreen?.();
      else await document.exitFullscreen?.();
    } catch {
      notify("Tam ekran bu tarayıcıda kullanılamıyor.");
    }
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
        <div className="game-boot-footer"><span>CANVAS ENGINE</span><span>PROJECT VAULT</span><span>AI PIPELINE</span></div>
      </section>
    );
  }

  return (
    <section className="game-lab">
      <header className="game-lab-hero">
        <div className="game-lab-hero-glow"/>
        <div className="game-lab-hero-copy">
          <div className="game-lab-eyebrow"><span/> DELUX INTERACTIVE / CREATOR DIVISION</div>
          <h1>GAME <em>CREATE</em></h1>
          <p>Fikrini yaz. Oyununu oluştur. Tarayıcıda hemen oyna.</p>
          <div className="game-lab-hero-tags"><span><Sparkles size={13}/> PROMPT TO GAME</span><span><ShieldCheck size={13}/> GÜVENLİ OYUN MOTORU</span><span><Zap size={13}/> ANINDA ÖNİZLEME</span></div>
        </div>
        <div className="game-lab-hero-emblem"><div><Gamepad2 size={43}/></div><span>DLX / PLAY</span></div>
      </header>

      <div className="game-lab-toolbar">
        <div className="game-lab-toolbar-left"><span className="game-lab-live-dot"/><b>STUDIO ONLINE</b><i/> <span>PROJE ALANI</span></div>
        <div className="game-lab-toolbar-actions">
          <button className="game-lab-ghost-btn" onClick={() => setShowProjects(value => !value)}><FolderOpen size={15}/> PROJELERİM <b>{projects.length}</b></button>
          <span className="game-lab-toolbar-version">GAME ENGINE / V1</span>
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
            <span className={"game-ai-status-light " + (aiStatus === "connected" ? "is-connected" : aiStatus === "not_configured" ? "is-limited" : "")}/>
            <div><b>{aiStatus === "connected" ? "AI MOTORU BAĞLI" : aiStatus === "not_configured" ? "OYUN MOTORU HAZIR" : aiStatus === "saved" ? "KAYITLI PROJE" : "AI MOTORU BEKLEMEDE"}</b><small>{aiMessage || "Üretim servisi durum bilgisi ilk oyun isteğinde gösterilir."}</small></div>
          </div>

          {gameResult && <div className="game-error-banner"><AlertCircle size={15}/>{gameResult}</div>}
          <div className="game-builder-foot"><ShieldCheck size={14}/> Oyunlar güvenli, sabit Canvas motorunda çalışır. Harici kod yürütülmez.</div>
        </aside>

        <main className="game-stage-panel">
          {busy ? (
            <div className="game-generation-screen">
              <div className="game-generation-rings"><div/><div/><div/><Gamepad2 size={36}/></div>
              <span className="game-generation-kicker">DELUX CREATION CORE</span>
              <h2>OYUNUN <em>HAZIRLANIYOR</em></h2>
              <p>Oyun fikri işleniyor, mekanikler kuruluyor ve oynanabilir sahne hazırlanıyor.</p>
              <div className="game-generation-progress-label"><span>{stage}</span><b>{progress}%</b></div>
              <div className="game-generation-track"><span style={{ width: progress + "%" }}/></div>
              <div className="game-generation-steps"><span className={progress >= 15 ? "done" : ""}>ANALİZ</span><i/><span className={progress >= 48 ? "done" : ""}>TASARIM</span><i/><span className={progress >= 80 ? "done" : ""}>BUILD</span></div>
            </div>
          ) : spec ? (
            <>
              <div className="game-stage-header">
                <div><div className="game-stage-overline"><span/> LIVE GAME PREVIEW / {KIND_NAMES[spec.kind] || "GAME"}</div><h2>{spec.title}</h2><p>{spec.subtitle}</p></div>
                <div className="game-stage-actions">
                  <button title="Yeniden başlat" onClick={restart}><RefreshCw size={16}/></button>
                  <button title={playing ? "Duraklat" : "Oyna"} onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={16}/> : <Play size={16}/>}</button>
                  <button title="JSON olarak dışa aktar" onClick={exportProject}><Download size={16}/></button>
                  <button title="Tam ekran" onClick={toggleFullscreen}><Maximize2 size={16}/></button>
                </div>
              </div>
              <div className="game-canvas-wrap" ref={canvasWrap}>
                <div className="game-canvas-topline"><span>{spec.world}</span><span><i/> {playing ? "OYUN AKTİF" : "DURAKLATILDI"}</span></div>
                <GameCanvas spec={spec} playing={playing} restartToken={restartToken} inputRef={inputRef} onScore={setScore} onGameOver={(result) => { setGameResult(result); setPlaying(false); }}/>
                {gameResult && !busy && <div className="game-result-overlay"><div><Trophy size={28}/><b>{gameResult}</b><small>SKORUN: {score}</small><button onClick={restart}><RefreshCw size={15}/> YENİDEN OYNA</button></div></div>}
                {!playing && !gameResult && <div className="game-pause-overlay"><span><Pause size={22}/></span><b>OYUN DURAKLATILDI</b><button onClick={() => setPlaying(true)}><Play size={14}/> DEVAM ET</button></div>}
              </div>
              <div className="game-touch-controls">
                <div><span>OYUN KONTROLLERİ</span><small><Keyboard size={12}/> KLAVYE / DOKUNMATİK</small></div>
                <div className="game-touch-pad">
                  <button onPointerDown={() => { inputRef.current.ArrowLeft = true; }} onPointerUp={() => { inputRef.current.ArrowLeft = false; }} onPointerLeave={() => { inputRef.current.ArrowLeft = false; }} aria-label="Sola git"><ArrowLeft size={17}/></button>
                  <button onPointerDown={() => { inputRef.current.ArrowUp = true; inputRef.current[" "] = true; }} onPointerUp={() => { inputRef.current.ArrowUp = false; inputRef.current[" "] = false; }} onPointerLeave={() => { inputRef.current.ArrowUp = false; inputRef.current[" "] = false; }} aria-label="Zıpla veya yukarı git"><ArrowUp size={17}/></button>
                  <button onPointerDown={() => { inputRef.current.ArrowDown = true; }} onPointerUp={() => { inputRef.current.ArrowDown = false; }} onPointerLeave={() => { inputRef.current.ArrowDown = false; }} aria-label="Aşağı git"><ArrowDown size={17}/></button>
                  <button onPointerDown={() => { inputRef.current.ArrowRight = true; }} onPointerUp={() => { inputRef.current.ArrowRight = false; }} onPointerLeave={() => { inputRef.current.ArrowRight = false; }} aria-label="Sağa git"><ArrowRight size={17}/></button>
                </div>
                <div className="game-score-chip"><Trophy size={14}/><span>SKOR</span><b>{score}</b></div>
              </div>
              <div className="game-stage-footer">
                <div><b>GÖREV</b><span>{spec.mission}</span></div>
                <button className="game-save-btn" onClick={saveProject} disabled={busy}><Save size={15}/>{projectId ? "PROJEYİ GÜNCELLE" : "PROJEYİ KAYDET"}</button>
              </div>
            </>
          ) : (
            <div className="game-empty-stage">
              <div className="game-empty-backdrop"><div/><div/><div/></div>
              <div className="game-empty-mark"><Gamepad2 size={43}/><span/></div>
              <span className="game-empty-kicker">YOUR IDEA / YOUR GAME</span>
              <h2>HAYAL ET.<br/><em>OYUNUNU OLUŞTUR.</em></h2>
              <p>Soldaki alana oyun fikrini yaz veya hazır şablonlardan birini seç. Oynanabilir önizlemen burada açılacak.</p>
              <div className="game-empty-feature-row"><span><Code2 size={15}/> PROMPT BUILDER</span><span><Play size={15}/> BROWSER PLAY</span><span><Save size={15}/> CLOUD SAVE</span></div>
              <div className="game-empty-bottom"><i/> DELUX GAME ENGINE <b>·</b> READY FOR CREATION</div>
            </div>
          )}
        </main>
      </div>
      <footer className="game-lab-footer"><span>DELUX GAME LAB <b>V1.0</b></span><span>BUILT FOR CREATORS <i>·</i> PLAY SAFE <i>·</i> CREATE MORE</span></footer>
    </section>
  );
}

function GameCanvas({ spec, playing, restartToken, inputRef, onScore, onGameOver }) {
  const canvasRef = useRef(null);
  const playingRef = useRef(playing);
  const onScoreRef = useRef(onScore);
  const onGameOverRef = useRef(onGameOver);

  useEffect(() => { playingRef.current = playing; }, [playing]);
  useEffect(() => { onScoreRef.current = onScore; onGameOverRef.current = onGameOver; }, [onScore, onGameOver]);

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
      const color = spec.player_color || "#ff8a26";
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
      for(const brick of bricks){if(!brick.alive)continue;glowRect(brick.x,brick.y,brick.w,brick.h,brick.hue?"#ff8a26":"#5ce1ff");}
      glowRect(paddle.x,paddle.y,paddle.w,paddle.h,"#ff8a26");
      ctx.save();ctx.shadowColor=spec.accent_color;ctx.shadowBlur=22;ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(ball.x,ball.y,10,0,Math.PI*2);ctx.fill();ctx.restore();
    };
    const render = () => {
      drawBackground();
      if(kind==="runner")drawRunner();
      else if(kind==="platformer")drawPlatformer();
      else if(kind==="topdown")drawTopdown();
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
    const update = () => {
      frame++;
      if(kind==="runner")updateRunner();
      else if(kind==="platformer")updatePlatformer();
      else if(kind==="topdown")updateTopdown();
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
      for(const key of Object.keys(keys))keys[key]=false;
    };
  }, [spec, restartToken, inputRef]);

  return <canvas ref={canvasRef} className="game-canvas" width="960" height="540" aria-label="Oynanabilir oyun önizlemesi"/>;
}
