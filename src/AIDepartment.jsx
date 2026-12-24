import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, ArrowRight, ArrowUpRight, Bot, CheckCircle2, ChevronRight, Code2,
  Cpu, Database, FileCode2, Gamepad2, Gauge, Globe2, ImagePlus, Layers3,
  RefreshCw, Search, ShieldCheck, SlidersHorizontal, Sparkles, Terminal, Users, Workflow, X, Zap
} from "lucide-react";
import "./ai-department.css";

const DEFAULT_API_BASE = "https://deluxhacktools-api.onrender.com";

const DEPARTMENTS = [
  { id: "all", label: "Tüm uzmanlar", count: 20 },
  { id: "Yönetim", label: "Yönetim", count: 2 },
  { id: "Yazılım", label: "Yazılım", count: 4 },
  { id: "Araştırma", label: "Araştırma", count: 2 },
  { id: "Tasarım", label: "Tasarım", count: 2 },
  { id: "Oyun", label: "Oyun", count: 2 },
  { id: "Kalite", label: "Kalite", count: 2 },
  { id: "Büyüme", label: "Büyüme", count: 2 },
  { id: "Planlama", label: "Planlama", count: 3 },
  { id: "Hafıza", label: "Hafıza", count: 1 }
];

const AGENTS = [
  { id: "director", name: "Yönetici AI", dept: "Yönetim", role: "Ana koordinatör", icon: Bot, tone: "violet", description: "İsteği analiz eder; hedef, öncelik ve başarı ölçütlerini belirler. Her görevde ilk aşama olarak çalışır.", skills: ["Görev analizi", "Önceliklendirme", "Başarı ölçütleri"], example: "Bir web projesi için kapsam ve iş planı çıkarmak." },
  { id: "orchestrator", name: "Görev Orkestratörü", dept: "Yönetim", role: "İş akışı planı", icon: Workflow, tone: "cyan", description: "Bir görevi bağımlılıklara, iş sırasına ve teslim adımlarına ayıran uygulama planı hazırlar.", skills: ["Görev sıralama", "Bağımlılık analizi", "Teslim planı"], example: "Kodlama, test ve inceleme adımlarını sıralamak." },
  { id: "python", name: "Python Geliştirici", dept: "Yazılım", role: "Python & otomasyon", icon: Terminal, tone: "blue", description: "Python betikleri, otomasyonlar ve backend yardımcıları üzerinde çalışır.", skills: ["Python", "API istemcileri", "Otomasyon"], example: "Bir Python hatasını açıklamak ve düzeltme taslağı hazırlamak." },
  { id: "web", name: "Web Geliştirici", dept: "Yazılım", role: "Web uygulamaları", icon: Globe2, tone: "cyan", description: "Web uygulamalarının mimarisini, sayfa yapısını ve entegrasyonlarını planlar.", skills: ["Web mimarisi", "REST API", "Entegrasyon"], example: "Yeni bir web modülünün teknik planını çıkarmak." },
  { id: "frontend", name: "Frontend Uzmanı", dept: "Yazılım", role: "Arayüz geliştirme", icon: Code2, tone: "blue", description: "React arayüzleri, etkileşimler ve erişilebilir kullanıcı deneyimleri tasarlar.", skills: ["React", "CSS", "Responsive UI"], example: "Mobil uyumlu bir kontrol paneli geliştirmek." },
  { id: "backend", name: "Backend Uzmanı", dept: "Yazılım", role: "Sunucu & API", icon: Database, tone: "violet", description: "API uç noktaları, veri akışları ve sunucu tarafı mantığını tasarlar.", skills: ["FastAPI", "Veri modeli", "Kimlik doğrulama"], example: "Güvenli bir görev kuyruğu API'si tasarlamak." },
  { id: "research", name: "Araştırma Uzmanı", dept: "Araştırma", role: "Kaynak analizi", icon: Search, tone: "cyan", description: "Senin sağladığın metin ve kaynakları inceler; araştırma planı, karşılaştırma ve özet hazırlar. Canlı web taraması yapmaz.", skills: ["Sağlanan kaynakları inceleme", "Karşılaştırma", "Özetleme"], example: "Paylaştığın AI sağlayıcı bilgilerini karşılaştırmak." },
  { id: "factcheck", name: "Kaynak Doğrulama", dept: "Araştırma", role: "Kanıt incelemesi", icon: ShieldCheck, tone: "green", description: "Paylaştığın iddiaları ve kaynakları tutarlılık, tarih ve kanıt bakımından inceler; canlı dış doğrulama yapmaz.", skills: ["Sağlanan kaynakları kontrol", "Tutarlılık", "Belirsizlik analizi"], example: "Paylaştığın bir rapordaki iddiaları kaynak metnine göre kontrol etmek." },
  { id: "ux", name: "UI/UX Tasarımcısı", dept: "Tasarım", role: "Ürün deneyimi", icon: Layers3, tone: "pink", description: "Kullanıcı akışlarını, ekran hiyerarşisini ve tasarım sistemini kurgular.", skills: ["Kullanıcı akışı", "Wireframe", "Tasarım sistemi"], example: "AI komuta merkezinin ekran düzenini planlamak." },
  { id: "visual", name: "Görsel Tasarımcı", dept: "Tasarım", role: "Görsel içerik", icon: ImagePlus, tone: "pink", description: "İkon dili, renk paleti, görsel konsept ve marka tutarlılığı üzerine çalışır.", skills: ["Görsel dil", "Renk sistemi", "Marka tutarlılığı"], example: "Delux AI için ikon ve renk sistemi oluşturmak." },
  { id: "game-dev", name: "Oyun Geliştirici", dept: "Oyun", role: "Oyun programlama", icon: Gamepad2, tone: "orange", description: "Oyun prototipleri, oyun döngüleri ve teknik uygulama planları üretir.", skills: ["2D oyun", "Oyun döngüsü", "Prototipleme"], example: "Tarayıcıda çalışan bir 2D oyun prototipi planlamak." },
  { id: "game-design", name: "Oyun Mekanikleri", dept: "Oyun", role: "Oyun tasarımı", icon: Zap, tone: "orange", description: "Kurallar, ilerleme, denge ve oyuncu etkileşimlerini tasarlar.", skills: ["Oyun kuralları", "İlerleme sistemi", "Denge"], example: "Bir hayatta kalma oyununun ilerleme sistemini tasarlamak." },
  { id: "qa", name: "QA Test Uzmanı", dept: "Kalite", role: "Test planı", icon: CheckCircle2, tone: "green", description: "Test senaryoları, regresyon kontrolleri ve kabul ölçütleri hazırlar; kodu çalıştırmadıkça test sonucu iddia etmez.", skills: ["Test senaryoları", "Regresyon planı", "Kenar durumları"], example: "Yeni giriş ekranı için test kontrol listesi çıkarmak." },
  { id: "review", name: "Güvenlik İnceleme", dept: "Kalite", role: "Savunmacı inceleme", icon: ShieldCheck, tone: "green", description: "Kod ve yapılandırmaları savunmacı bakışla inceler; riskleri ve iyileştirmeleri raporlar.", skills: ["Güvenli kod", "Yetki kontrolü", "Risk raporu"], example: "Bir API tasarımında erişim kontrolü eksiklerini bulmak." },
  { id: "marketing", name: "Pazarlama Stratejisti", dept: "Büyüme", role: "Büyüme planı", icon: Sparkles, tone: "pink", description: "Ürün mesajını, hedef kitleyi ve organik tanıtım planını şekillendirir.", skills: ["Konumlandırma", "İçerik planı", "Kitle analizi"], example: "Delux Hack Tools için organik tanıtım takvimi hazırlamak." },
  { id: "seo", name: "SEO Uzmanı", dept: "Büyüme", role: "Arama görünürlüğü", icon: Globe2, tone: "cyan", description: "Teknik SEO, sayfa başlıkları ve içerik keşfedilebilirliğini iyileştirir.", skills: ["Teknik SEO", "Meta veriler", "İçerik kümeleri"], example: "Yeni AI sayfası için SEO başlıkları ve açıklamaları hazırlamak." },
  { id: "analyst", name: "Veri Analisti", dept: "Planlama", role: "Veri yorumlama", icon: Gauge, tone: "blue", description: "Metrikleri yorumlar, eğilimleri bulur ve ölçülebilir öneriler sunar.", skills: ["Veri analizi", "Metrikler", "Raporlama"], example: "Kullanım verilerinden en çok tercih edilen modülleri bulmak." },
  { id: "planner", name: "Proje Planlayıcı", dept: "Planlama", role: "Yol haritası", icon: Workflow, tone: "violet", description: "İşleri aşamalara böler, öncelikleri ve teslim ölçütlerini tanımlar.", skills: ["Yol haritası", "Önceliklendirme", "Kapsam"], example: "20 uzmanlı sistemin geliştirme yol haritasını hazırlamak." },
  { id: "strategist", name: "Ürün Stratejisti", dept: "Planlama", role: "Ürün kararları", icon: Cpu, tone: "violet", description: "Teknik seçenekleri ürün hedefleri ve kaynak kısıtlarıyla birlikte değerlendirir.", skills: ["Ürün stratejisi", "Maliyet farkındalığı", "Karar notları"], example: "Ücretsiz altyapıda hangi özelliklerin önce yapılacağını seçmek." },
  { id: "memory", name: "Hafıza Yöneticisi", dept: "Hafıza", role: "Görev içi bilgi düzeni", icon: Database, tone: "green", description: "Bu görevde paylaştığın notları sınıflandırır ve özetler; kalıcı hafıza kaydı oluşturmaz.", skills: ["Not sınıflandırma", "Özetleme", "Bağlam düzeni"], example: "Paylaştığın proje kararlarını kısa bir karar kaydına dönüştürmek." }
];

const TEMPLATES = [
  { id: "web", title: "Web projesi tasarla", detail: "Arayüz + teknik plan", icon: Globe2, prompt: "Delux Hack Tools için mobil uyumlu yeni bir web bölümü tasarla. Önce kullanıcı akışını ve ekran bileşenlerini çıkar, ardından teknik uygulama planı hazırla." },
  { id: "code", title: "Kodu incele", detail: "Hata + kalite kontrolü", icon: FileCode2, prompt: "Paylaştığım kodu incele. Hataları, güvenlik risklerini ve performans sorunlarını önem sırasına göre açıkla; güvenli düzeltme önerileri sun." },
  { id: "game", title: "Oyun fikri geliştir", detail: "Mekanik + prototip", icon: Gamepad2, prompt: "Bir 2D oyun fikri geliştir. Ana oyun döngüsünü, ilerleme sistemini, temel ekranları ve ilk oynanabilir prototip kapsamını hazırla." },
  { id: "research", title: "Araştırma raporu", detail: "Verilen kaynakları incele", icon: Search, prompt: "Verdiğim konu için bir araştırma planı hazırla. Paylaştığım kaynak metinlerini karşılaştır, doğrulanabilen bilgileri ayır ve canlı web erişimin yoksa bunu açıkça belirt." }
];



function formatDepartmentApiError(detail) {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    return detail.map(item => {
      const location = Array.isArray(item?.loc)
        ? item.loc.filter(part => part !== "body").join(".")
        : "";
      const message = item?.msg || "İstek doğrulama hatası";
      return (location ? location + ": " : "") + message;
    }).join(" · ");
  }
  return "Sunucu isteği doğrulayamadı. Görev metnini ve seçili uzmanı kontrol et.";
}

function parseDepartmentSseBlock(block) {
  const data = block.split("\n")
    .filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).trimStart())
    .join("\n");
  if (!data) return null;
  try { return JSON.parse(data); } catch { return null; }
}

async function readDepartmentEventStream(response, onEvent) {
  if (!response.body?.getReader) {
    const raw = await response.text();
    raw.split(/\r?\n\r?\n/).forEach(block => {
      const event = parseDepartmentSseBlock(block);
      if (event) onEvent(event);
    });
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const event = parseDepartmentSseBlock(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        if (event) onEvent(event);
        boundary = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const event = parseDepartmentSseBlock(buffer);
      if (event) onEvent(event);
    }
  } finally {
    reader.releaseLock();
  }
}

function AgentCard({ agent, onOpen }) {
  const Icon = agent.icon;
  return (
    <button className={"ai-agent-card tone-" + agent.tone} onClick={onOpen} type="button">
      <div className="ai-agent-card-top">
        <span className="ai-agent-icon"><Icon size={19} /></span>
        <span className="ai-agent-code">DX / {String(AGENTS.indexOf(agent) + 1).padStart(2, "0")}</span>
        <ArrowUpRight size={15} className="ai-agent-open" />
      </div>
      <span className="ai-agent-dept">{agent.dept.toUpperCase()}</span>
      <strong>{agent.name}</strong>
      <p>{agent.description}</p>
      <div className="ai-agent-card-bottom">
        <span>{agent.role}</span>
        <span className="ai-profile-state"><i /> PROFİL HAZIR</span>
      </div>
    </button>
  );
}

export default function AIDepartment({ notify, apiBase = DEFAULT_API_BASE }) {
  const resolvedApiBase = (apiBase || DEFAULT_API_BASE).replace(/\/+$/, "");
  const [activeDepartment, setActiveDepartment] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [assignedAgent, setAssignedAgent] = useState(null);
  const [activeRunAgent, setActiveRunAgent] = useState(null);
  const [task, setTask] = useState("");
  const [prepared, setPrepared] = useState(false);
  const [busy, setBusy] = useState(false);
  const [connection, setConnection] = useState(null);
  const [statusRetry, setStatusRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [liveStages, setLiveStages] = useState([]);
  const [activeBot, setActiveBot] = useState("");
  const [runStatus, setRunStatus] = useState("idle");
  const outputRef = useRef(null);
  const taskAbortRef = useRef(null);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 45_000);
    setConnection(null);

    const checkConnection = async () => {
      try {
        const response = await fetch(resolvedApiBase + "/api/v1/assistant/department-status", {
          credentials: "include",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const detail = typeof data.detail === "string" ? data.detail : "";
          const message = response.status === 401
            ? "Oturum doğrulanamadı. Yeniden giriş yap."
            : response.status === 403
              ? "API isteği reddedildi. Sunucu kaynak/origin ayarını kontrol et."
              : detail || `AI bağlantı durumu alınamadı (${response.status}).`;
          throw new Error(message);
        }
        if (typeof data.configured !== "boolean") {
          throw new Error("AI durum servisi beklenmeyen yanıt döndürdü.");
        }
        if (active) setConnection(data);
      } catch (error) {
        if (!active) return;
        const message = error?.name === "AbortError"
          ? "AI bağlantı kontrolü 45 saniyede tamamlanamadı. Yeniden deneyebilirsin."
          : error instanceof TypeError
            ? "Delux API bağlantısı kurulamadı. API adresini ve CORS ayarını kontrol et."
            : (error?.message || "AI bağlantı kontrolü başarısız oldu.");
        setConnection({ configured: false, inference: false, message });
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    checkConnection();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [resolvedApiBase, statusRetry]);

  useEffect(() => () => taskAbortRef.current?.abort(), []);

  const visibleAgents = useMemo(() => AGENTS.filter((agent) => {
    const departmentMatch = activeDepartment === "all" || agent.dept === activeDepartment;
    const query = search.trim().toLocaleLowerCase("tr-TR");
    const searchMatch = !query || (agent.name + " " + agent.role + " " + agent.description + " " + agent.dept).toLocaleLowerCase("tr-TR").includes(query);
    return departmentMatch && searchMatch;
  }), [activeDepartment, search]);

  const chosenAgent = AGENTS.find((agent) => agent.id === selectedAgent);
  const ChosenAgentIcon = chosenAgent?.icon;
  const displayAgent = runStatus === "idle" ? assignedAgent : activeRunAgent;

  const chooseTemplate = (template) => {
    setTask(template.prompt);
    setAssignedAgent(null);
    setActiveRunAgent(null);
    setResult(null);
    setError("");
    setLiveStages([]);
    setRunStatus("idle");
    setActiveBot("");
    setPrepared(false);
    notify?.(template.title + " şablonu görev alanına eklendi.");
  };

  const prepareDraft = async () => {
    if (!task.trim() || busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    setPrepared(false);
    setLiveStages([]);
    setActiveRunAgent(assignedAgent);
    setActiveBot("Yönetici AI");
    setRunStatus("running");
    const controller = new AbortController();
    taskAbortRef.current = controller;
    try {
      const response = await fetch(resolvedApiBase + "/api/v1/assistant/department-task/stream", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
        body: JSON.stringify({ task: task.trim(), agent_id: assignedAgent?.id || null }),
        signal: controller.signal
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const error = new Error(formatDepartmentApiError(data.detail) || "Görev çalıştırılamadı (" + response.status + ").");
        error.status = response.status;
        throw error;
      }
      let streamError = "";
      let streamErrorStatus = 0;
      let receivedResult = null;
      let streamDone = false;
      await readDepartmentEventStream(response, eventData => {
        if (eventData.type === "meta") {
          setConnection(current => ({
            ...(current || {}),
            model: eventData.model,
            provider: eventData.provider,
            providers: eventData.providers || current?.providers,
          }));
        } else if (eventData.type === "stage") {
          if (eventData.status === "complete") {
            setConnection(current => ({
              ...(current || {}),
              configured: true,
              inference: true,
              model: eventData.model || current?.model,
              provider: eventData.provider || current?.provider,
              message: "Gerçek model yanıtı alındı."
            }));
          } else if (eventData.status === "failed") {
            setConnection(current => ({
              ...(current || {}),
              configured: false,
              inference: false,
              message: "AI görev aşaması başarısız oldu."
            }));
          }
          setLiveStages(current => {
            const index = current.findIndex(stage => stage.stage === eventData.stage);
            const next = {
              stage: eventData.stage,
              name: eventData.name || eventData.bot || "AI Uzmanı",
              label: eventData.label || eventData.name || "AI aşaması",
              status: eventData.status || "started",
              summary: eventData.summary || "",
              model: eventData.model || ""
            };
            if (index < 0) return [...current, next];
            return current.map((stage, stageIndex) => stageIndex === index ? next : stage);
          });
          setActiveBot(eventData.status === "complete" ? "" : (eventData.name || eventData.bot || "AI Uzmanı"));
        } else if (eventData.type === "result") {
          receivedResult = eventData;
          setResult(eventData);
        } else if (eventData.type === "error") {
          streamError = eventData.message || "AI görev akışı başarısız oldu.";
          streamErrorStatus = Number(eventData.status) || 0;
        } else if (eventData.type === "done") {
          streamDone = true;
        }
      });
      if (streamError) {
        const error = new Error(streamError);
        error.status = streamErrorStatus;
        throw error;
      }
      if (!streamDone) throw new Error("AI görev akışı tamamlanmadan bağlantı kesildi.");
      if (!receivedResult?.result) throw new Error("AI son aşamadan yanıt döndürmedi.");
      setResult(receivedResult);
      setPrepared(true);
      setRunStatus("complete");
      setActiveBot("");
      requestAnimationFrame(() => outputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    } catch (e) {
      if (e?.name === "AbortError") {
        setError("Görev kullanıcı tarafından durduruldu.");
        setRunStatus("stopped");
      } else {
        const message = e.message || "Bağlantı kurulamadı.";
        setError(message);
        setRunStatus("error");
        if (!e.status || e.status >= 500) {
          setConnection(current => ({
            ...(current || {}),
            configured: false,
            inference: false,
            message
          }));
        }
      }
      setActiveBot("");
    } finally {
      taskAbortRef.current = null;
      setBusy(false);
    }
  };

  const stopTask = () => taskAbortRef.current?.abort();

  const copyResult = async () => {
    if (!result?.result) return;
    try {
      await navigator.clipboard.writeText(result.result);
      notify?.("Nihai yanıt panoya kopyalandı.");
    } catch {
      notify?.("Kopyalama başarısız oldu.");
    }
  };

  return (
    <div className="ai-dept">
      <section className="ai-dept-hero">
        <div className="ai-dept-hero-copy">
          <div className="ai-dept-eyebrow"><span className="ai-dept-live-dot" /> DELUX INTELLIGENCE / TEAM CONTROL</div>
          <h1>AI <em>Departmanı</em></h1>
          <p>20 uzman profili, tek komuta merkezi. Bir uzman seç; görev akışında yönetici, seçtiğin uzman ve kalite aşaması sırayla çalışsın.</p>
          <div className="ai-dept-hero-actions">
            <button type="button" className="ai-dept-primary-link" onClick={() => document.getElementById("ai-team")?.scrollIntoView({ behavior: "smooth", block: "start" })}><Users size={16} /> Ekibi keşfet <ArrowRight size={15} /></button>
            <span className="ai-dept-setup-note" title={connection?.message || "Oturum ve AI yanıtı kontrol ediliyor."}><i /> {connection === null ? "Gerçek AI yanıtı kontrol ediliyor" : connection.inference === true ? "Gerçek AI yanıt testi başarılı" : connection.message || "AI yanıt testi başarısız"}</span>
          </div>
        </div>
        <div className="ai-orbit-visual" aria-hidden="true">
          <div className="ai-orbit-ring ai-orbit-ring-one" />
          <div className="ai-orbit-ring ai-orbit-ring-two" />
          <div className="ai-orbit-ring ai-orbit-ring-three" />
          <span className="ai-orbit-node node-a"><Code2 size={15} /></span>
          <span className="ai-orbit-node node-b"><Search size={15} /></span>
          <span className="ai-orbit-node node-c"><ImagePlus size={15} /></span>
          <span className="ai-orbit-node node-d"><ShieldCheck size={15} /></span>
          <div className="ai-orbit-core"><Bot size={36} /><b>DELUX</b><small>AI CORE</small></div>
          <span className="ai-orbit-caption">20 SPECIALISTS / 01 CORE</span>
        </div>
        <div className="ai-dept-hero-grid" aria-hidden="true" />
      </section>

      <section className="ai-dept-stats" aria-label="Departman özeti">
        <div className="ai-stat-card"><span className="ai-stat-icon violet"><Users size={17} /></span><div><strong>20</strong><small>UZMAN PROFİLİ</small></div><b>01</b></div>
        <div className="ai-stat-card"><span className="ai-stat-icon cyan"><Layers3 size={17} /></span><div><strong>09</strong><small>UZMANLIK ALANI</small></div><b>02</b></div>
        <div className="ai-stat-card"><span className="ai-stat-icon green"><Activity size={17} /></span><div><strong>{busy ? 1 : 0}</strong><small>GERÇEK AKTİF GÖREV</small></div><b>03</b></div>
        <div className="ai-stat-card ai-stat-connection"><span className="ai-stat-icon orange"><Cpu size={17} /></span><div><strong>{connection === null ? "Kontrol" : connection.configured ? "Hazır" : "Çevrimdışı"}</strong><small>MODEL BAĞLANTISI</small></div><b><i /> {connection === null ? "KONTROL EDİLİYOR" : connection.configured ? "HAZIR" : "OFFLINE"}</b></div>
      </section>

      {connection && !connection.configured && (
        <div className="ai-connection-notice" role="status">
          <div>
            <b>MODEL BAĞLANTISI KURULAMADI</b>
            <span>{connection.message || "AI sağlayıcısı şu anda yanıt vermiyor."}</span>
          </div>
          <button type="button" onClick={() => setStatusRetry(value => value + 1)}>
            <RefreshCw size={14} /> YENİDEN DENE
          </button>
        </div>
      )}

      <section className="ai-task-studio">
        <div className="ai-section-heading">
          <div><span>01 / COMMAND STUDIO</span><h2>Yeni görev</h2><p>Bir hedef yaz veya hazır şablonlardan başlayarak görevini hazırla.</p></div>
          <div className="ai-studio-tag"><Sparkles size={14} /> AKILLI GÖREV TASARIMI</div>
        </div>
        <div className="ai-task-layout">
          <div className="ai-task-compose">
            <label htmlFor="ai-task-input">GÖREV TANIMI</label>
            <textarea id="ai-task-input" maxLength={18000} value={task} onChange={(event) => {
              setTask(event.target.value);
              setPrepared(false);
              if (!busy) {
                setResult(null);
                setError("");
                setLiveStages([]);
                setRunStatus("idle");
                setActiveRunAgent(null);
              }
            }} placeholder="Örn. Delux sitesi için üyelerin kullanabileceği bir AI çalışma alanı tasarla..." />
            {assignedAgent && <div className="ai-assigned-agent"><span><Bot size={13}/> SEÇİLİ UZMAN</span><b>{assignedAgent.name}</b><button type="button" onClick={() => setAssignedAgent(null)} aria-label="Uzman seçimini kaldır"><X size={13}/></button></div>}
            <div className="ai-task-compose-foot">
              <span><ShieldCheck size={14} /> Görev sunucuda üç aşamada çalışır. <small>{task.length.toLocaleString("tr-TR")} / 18.000</small></span>
              {busy
                ? <button type="button" className="ai-task-stop" onClick={stopTask}><X size={14}/> GÖREVİ DURDUR</button>
                : <button type="button" disabled={task.trim().length < 3} onClick={prepareDraft}>GÖREVİ ÇALIŞTIR <ArrowRight size={15} /></button>}
            </div>
            {error && <div className="ai-task-prepared" role="alert">{error}</div>}
          </div>
          <div className="ai-template-area">
            <div className="ai-template-heading"><b>HIZLI ŞABLONLAR</b><span>01—04</span></div>
            <div className="ai-template-grid">
              {TEMPLATES.map((template, index) => {
                const Icon = template.icon;
                return <button type="button" className="ai-template-card" key={template.id} onClick={() => chooseTemplate(template)}>
                  <span className="ai-template-icon"><Icon size={17} /></span>
                  <span><b>{template.title}</b><small>{template.detail}</small></span>
                  <ChevronRight size={15} />
                  <i>0{index + 1}</i>
                </button>;
              })}
            </div>
          </div>
        </div>

        <section className="ai-live-output" ref={outputRef} aria-live="polite" aria-label="Canlı AI görev sonucu">
          <header className="ai-live-output-header">
            <div>
              <span>02 / LIVE AGENT MONITOR</span>
              <h3>Canlı çalışma alanı</h3>
              <p>Çalışan botu, tamamlanan aşamaları ve nihai yanıtı burada görürsün.</p>
            </div>
            <div className={"ai-live-status " + (runStatus === "running" ? "is-running" : runStatus === "complete" ? "is-complete" : runStatus === "error" ? "is-error" : runStatus === "stopped" ? "is-stopped" : "")}>
              <i /> {runStatus === "running" ? "ÇALIŞIYOR" : runStatus === "complete" ? "TAMAMLANDI" : runStatus === "error" ? "HATA" : runStatus === "stopped" ? "DURDURULDU" : "BEKLEMEDE"}
            </div>
          </header>
          <div className="ai-live-output-grid">
            <aside className="ai-live-agent-panel">
              <div className="ai-live-agent-heading"><b>AI EKİBİ</b><small>{connection?.model || "@cf/zai-org/glm-4.7-flash"}</small></div>
              {[
                { id: "director", name: "Yönetici AI", role: "Görev analizi", code: "BOT / 01" },
                { id: "specialist", name: displayAgent?.name || "Genel Uzman AI", role: displayAgent ? "Seçilen uzman profili" : "Genel çözüm üretimi", code: "BOT / 02" },
                { id: "quality", name: "Kalite AI", role: "Son kontrol", code: "BOT / 03" }
              ].map((bot, index) => {
                const stage = liveStages.find(item => item.stage === bot.id);
                const active = stage?.status === "started";
                const complete = stage?.status === "complete";
                return <div className={"ai-live-agent " + (active ? "is-active" : complete ? "is-complete" : "")} key={bot.id}>
                  <span className="ai-live-agent-number">0{index + 1}</span>
                  <span className="ai-live-agent-copy"><b>{bot.name}</b><small>{active ? "Şu anda çalışıyor" : complete ? "Görev tamamlandı" : stage?.status === "failed" ? "Aşama başarısız" : bot.role}</small></span>
                  <span className="ai-live-agent-state">{active ? "AKTİF" : complete ? "OK" : stage?.status === "failed" ? "HATA" : "BEKLİYOR"}</span>
                </div>;
              })}
              <div className="ai-live-current-bot">
                <span>ŞU AN ÇALIŞAN BOT</span>
                <b>{busy ? (activeBot || "AI aşaması hazırlanıyor") : runStatus === "complete" ? "Ekip görevi tamamladı" : "Henüz görev başlamadı"}</b>
              </div>
            </aside>
            <div className="ai-live-answer-panel">
              <div className="ai-live-answer-heading">
                <div><b>YANIT ALANI</b><small>{result?.model || connection?.model || "Workers AI"}</small></div>
                {result?.result && <button type="button" onClick={copyResult}><Code2 size={13} /> KOPYALA</button>}
              </div>
              <div className={"ai-live-answer " + (busy ? "is-working" : "")}>
                {result?.result ? <pre>{result.result}</pre> :
                  error ? <div className="ai-live-placeholder is-error"><b>Görev tamamlanamadı</b><p>{error}</p></div> :
                  busy ? <div className="ai-live-placeholder"><span className="ai-live-spinner" /><b>{activeBot || "AI ekibi"} çalışıyor</b><p>Üç uzman sırayla gerçek model isteği gönderiyor. Her aşama tamamlandığında bu panel güncellenir.</p></div> :
                  <div className="ai-live-placeholder"><Bot size={28} /><b>AI yanıtın burada görünecek</b><p>Bir görev yazıp “Görevi çalıştır” düğmesine bastığında canlı bot durumu ve nihai cevap bu alanda belirecek.</p></div>}
              </div>
              {result?.provider && <div className="ai-live-answer-footer"><span><i /> {result.provider}</span><span>{result.agent?.name || (displayAgent?.name || "GENEL UZMAN")} · {result.free ? "ÜCRETSİZ KOTA" : "ÜCRET OLABİLİR"}</span></div>}
            </div>
          </div>
          {liveStages.length > 0 && <div className="ai-live-stage-log">
            {liveStages.map((stage, index) => <div className={"ai-live-log-row " + (stage.status === "started" ? "is-active" : stage.status === "failed" ? "is-error" : "is-complete")} key={stage.stage}>
              <i /> <b>{stage.label}</b><small>{stage.status === "complete" ? "Tamamlandı" : stage.status === "failed" ? "Başarısız" : "Çalışıyor"}</small>
            </div>)}
          </div>}
        </section>
      </section>

      <section className="ai-team-section" id="ai-team">
        <div className="ai-section-heading ai-team-heading">
          <div><span>02 / SPECIALIST DIRECTORY</span><h2>Uzman ekibini keşfet</h2><p>Bir uzmanı açarak görev alanını, yeteneklerini ve örnek kullanımını görüntüle.</p></div>
          <div className="ai-team-count"><strong>{visibleAgents.length.toString().padStart(2, "0")}</strong><small>/ 20 UZMAN</small></div>
        </div>
        <div className="ai-team-tools">
          <div className="ai-search-box"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Uzman veya yetenek ara..." aria-label="Uzman ara" /></div>
          <div className="ai-filter-label"><SlidersHorizontal size={14} /> DEPARTMAN FİLTRESİ</div>
        </div>
        <div className="ai-department-filters">
          {DEPARTMENTS.map((department) => (
            <button type="button" key={department.id} className={activeDepartment === department.id ? "active" : ""} onClick={() => setActiveDepartment(department.id)}>
              {department.label}<span>{department.count}</span>
            </button>
          ))}
        </div>
        {visibleAgents.length ? (
          <div className="ai-agent-grid">
            {visibleAgents.map((agent) => <AgentCard key={agent.id} agent={agent} onOpen={() => setSelectedAgent(agent.id)} />)}
          </div>
        ) : (
          <div className="ai-empty-state"><Search size={22} /><b>Uzman bulunamadı</b><span>Arama kelimesini veya departman filtresini değiştir.</span></div>
        )}
      </section>

      <section className="ai-system-grid">
        <div className="ai-system-card ai-workflow-card">
          <div className="ai-section-heading compact"><div><span>03 / EXECUTION FLOW</span><h2>Görev nasıl ilerleyecek?</h2></div><Workflow size={20} /></div>
          <div className="ai-flow-steps">
            <div><span className="flow-number">01</span><b>İstek</b><small>Kullanıcı hedefi</small></div>
            <i><ArrowRight size={14} /></i>
            <div><span className="flow-number">02</span><b>Yönetici AI</b><small>Görev dağıtımı</small></div>
            <i><ArrowRight size={14} /></i>
            <div><span className="flow-number">03</span><b>Uzman ekip</b><small>Paralel / sıralı iş</small></div>
            <i><ArrowRight size={14} /></i>
            <div><span className="flow-number">04</span><b>Kontrol</b><small>Sonuç inceleme</small></div>
          </div>
          <div className="ai-flow-foot"><span><i /> TASARIM AKIŞI</span><small>Yönetici, seçilen uzman profili ve kalite aşaması aynı Workers AI modeliyle ayrı görev yönergeleri kullanarak sıralı çalışır.</small></div>
        </div>

        <div className="ai-system-card ai-model-card">
          <div className="ai-section-heading compact"><div><span>04 / SPECIALIST ROUTER</span><h2>Uzman profili yönlendirme</h2></div><Cpu size={20} /></div>
          <p>Görev yönlendiricisi önce Cloudflare Workers AI modelini dener; yapılandırılmış ücretsiz yedek API'lere yalnızca gerektiğinde geçer. 20 uzman profili ayrı eğitilmiş modeller değil, görev talimatlarıdır.</p>
          <div className="ai-model-list">
            {(connection?.providers || [{ id: "cloudflare", name: "Cloudflare Workers AI", configured: true }, { id: "groq", name: "Groq", configured: false }, { id: "gemini", name: "Google Gemini", configured: false }, { id: "openrouter", name: "OpenRouter", configured: false }]).map(provider => (
              <div key={provider.id}>
                <span className="ai-model-icon fast"><Cpu size={16} /></span>
                <span><b>{provider.name}</b><small>{provider.requires_opt_in ? "Anahtar var; ücretli kullanım kilitli" : provider.configured ? "Sunucu tarafında yapılandırıldı" : provider.key_present ? "Etkinleştirme bekleniyor" : "API anahtarı bekleniyor"}</small></span>
                <em>{provider.configured ? "ETKİN" : provider.requires_opt_in ? "KİLİTLİ" : "PASİF"}</em>
              </div>
            ))}
          </div>
          <div className="ai-model-note"><Zap size={14} /> OpenRouter yalnızca ücretsiz model yönlendiricisini kullanır. Groq/Gemini faturalı projelerde ayrıca açık izin olmadan çağrılmaz; tüm API anahtarları Render'da gizli tutulur.</div>
        </div>
      </section>

      <section className="ai-activity-panel">
        <div><span>05 / LIVE ACTIVITY</span><h2>Görev günlüğü</h2><p>Son çalıştırılan görevin aşamaları ve sonuçları burada görünür.</p></div>
        {result?.stages ? <div className="ai-activity-empty">{result.stages.map((s, i) => <details key={i}><summary>{s.name} · Tamamlandı</summary><pre style={{whiteSpace:"pre-wrap", overflowWrap:"anywhere"}}>{s.result}</pre></details>)}</div> : <div className="ai-activity-empty"><Activity size={22} /><b>{busy ? "Görev çalışıyor" : "Henüz görev kaydı yok"}</b></div>}
      </section>

      {chosenAgent && (
        <div className="ai-agent-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAgent(null); }}>
          <section className={"ai-agent-modal tone-" + chosenAgent.tone} role="dialog" aria-modal="true" aria-labelledby="ai-agent-modal-title">
            <button className="ai-modal-close" type="button" onClick={() => setSelectedAgent(null)} aria-label="Uzman detayını kapat"><X size={18} /></button>
            <div className="ai-modal-topline"><span>DELUX AI / SPECIALIST PROFILE</span><b>DX-{String(AGENTS.indexOf(chosenAgent) + 1).padStart(2, "0")}</b></div>
            <span className="ai-modal-icon"><ChosenAgentIcon size={27} /></span>
            <span className="ai-agent-dept">{chosenAgent.dept.toUpperCase()} DEPARTMANI</span>
            <h2 id="ai-agent-modal-title">{chosenAgent.name}</h2>
            <p>{chosenAgent.description}</p>
            <div className="ai-modal-subtitle">UZMANLIK ALANLARI</div>
            <div className="ai-skill-list">{chosenAgent.skills.map((skill) => <span key={skill}><CheckCircle2 size={13} /> {skill}</span>)}</div>
            <div className="ai-example-box"><small>ÖRNEK GÖREV</small><b>{chosenAgent.example}</b></div>
            <div className="ai-modal-footer"><span><i /> UZMAN PROFİLİ</span><small>Seçildiğinde bu uzman görev akışında gerçek model çağrısı alır.</small></div>
            {chosenAgent.id === "director" ? (
              <div className="ai-example-box"><small>ATAMA BİLGİSİ</small><b>Yönetici AI her görevde ilk aşamada zaten çalışır. Uzman aşaması için başka bir profil seçebilirsin.</b></div>
            ) : (
              <button type="button" className="ai-modal-assign" disabled={busy} onClick={() => {
                setAssignedAgent(chosenAgent);
                setSelectedAgent(null);
                document.getElementById("ai-task-input")?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}>BU UZMANLA GÖREV OLUŞTUR <ArrowRight size={14}/></button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
