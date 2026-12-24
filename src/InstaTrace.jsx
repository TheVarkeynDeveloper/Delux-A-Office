import React, { useEffect, useMemo, useState } from "react";
import {
  Activity, AlertCircle, ArrowUpRight, Camera, Check, CheckCircle2,
  ChevronDown, Clock3, Database, Download, FileText, Globe2, Image,
  Instagram, Link2, ListChecks, LockKeyhole, Search, ShieldCheck,
  SlidersHorizontal, Sparkles, Users, UserRound, UserPlus, Trash2
} from "lucide-react";
import "./insta-trace.css";

const PERIODS = [
  { id: "90", title: "0–90 GÜN", detail: "SON 3 AY", tag: "KISA ARALIK" },
  { id: "180", title: "0–180 GÜN", detail: "SON 6 AY", tag: "ORTA ARALIK" },
  { id: "365", title: "0–365 GÜN", detail: "SON 12 AY", tag: "GENİŞ ARALIK" }
];

const SOURCES = [
  { id: "wayback", name: "WAYBACK MACHINE", short: "WB", description: "Internet Archive CDX yakalama indeksi", url: "https://web.archive.org/" },
  { id: "arquivo", name: "ARQUIVO.PT", short: "AP", description: "Arşivlenmiş URL sürüm geçmişi", url: "https://arquivo.pt/" },
  { id: "commoncrawl", name: "COMMON CRAWL", short: "CC", description: "Açık web tarama indeksleri", url: "https://index.commoncrawl.org/" }
];

const RESULT_CARDS = [
  { id: "all", title: "ARŞİV YAKALAMALARI", description: "Üç bağımsız arşiv indeksinden bulunan kayıtlar", icon: Database },
  { id: "wayback", title: "WAYBACK KAYITLARI", description: "Internet Archive tarihli yakalamaları", icon: Clock3 },
  { id: "arquivo", title: "ARQUIVO.PT KAYITLARI", description: "Arquivo.pt tarihçe kayıtları", icon: Globe2 },
  { id: "commoncrawl", title: "COMMON CRAWL", description: "Açık web yakalama indeksi", icon: Search },
  { id: "followers", title: "TAKİPÇİ SAYFASI KAYITLARI", description: "Arşivde bulunmuş /followers/ URL yakalamaları", icon: Users },
  { id: "following", title: "TAKİP EDİLEN SAYFASI KAYITLARI", description: "Arşivde bulunmuş /following/ URL yakalamaları", icon: UserPlus }
];

function validTarget(mode, value) {
  const input = value.trim();
  if (mode === "username") return /^@?[A-Za-z0-9._]{1,30}$/.test(input);
  try {
    const parsed = new URL(input);
    return ["instagram.com", "www.instagram.com"].includes(parsed.hostname.toLowerCase())
      && /^\/[A-Za-z0-9._]{1,30}\/?$/.test(parsed.pathname)
      && !parsed.search && !parsed.hash;
  } catch {
    return false;
  }
}

function isRelationshipArchiveCapture(row, kind) {
  try {
    const parts = decodeURIComponent(new URL(row.original_url).pathname)
      .split("/").filter(Boolean).map(part => part.toLowerCase());
    // Match only the exact /{username}/followers/ or /{username}/following/ path.
    const route = parts.slice(1);
    return route.length === 1 && route[0] === kind;
  } catch {
    return false;
  }
}

function Switch({ checked, onChange, label }) {
  return <button type="button" className={"it-switch" + (checked ? " is-on" : "")}
    role="switch" aria-checked={checked} aria-label={label}
    onClick={() => onChange(!checked)}><span /></button>;
}

export default function InstaTrace({ user, notify, apiBase }) {
  const [inputMode, setInputMode] = useState("username");
  const [identity, setIdentity] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [periods, setPeriods] = useState({ "90": true, "180": false, "365": false });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [formError, setFormError] = useState("");
  const [jobs, setJobs] = useState([]);
  const [records, setRecords] = useState([]);
  const [sourceLogs, setSourceLogs] = useState([]);
  const [activeJobId, setActiveJobId] = useState("");
  const [scanBusy, setScanBusy] = useState(false);
  const [apiState, setApiState] = useState("connecting");
  const [apiMessage, setApiMessage] = useState("API bağlantısı kontrol ediliyor.");

  const enabledPeriods = useMemo(() => PERIODS.filter(item => periods[item.id]), [periods]);
  const activeJobIds = useMemo(() => {
    const active = jobs.filter(job => job.status === "queued" || job.status === "running");
    const selected = active.find(job => job.id === activeJobId) || active[active.length - 1];
    return selected ? selected.id : "";
  }, [jobs, activeJobId]);
  const targetValid = validTarget(inputMode, identity);
  const activePeriodLabel = enabledPeriods.map(item => item.title).join(" · ") || "SEÇİLMEDİ";
  const api = (apiBase || "https://deluxhacktools-api.onrender.com").replace(/\/+$/, "");

  const apiRequest = async (path, options = {}) => {
    const response = await fetch(api + path, {
      credentials: "include", cache: "no-store", ...options,
      headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "INSTA TRACE API isteği başarısız.");
    return data;
  };

  const loadWorkspace = async () => {
    try {
      const [sourceData, jobData] = await Promise.all([
        apiRequest("/api/v1/insta-trace/sources"),
        apiRequest("/api/v1/insta-trace/jobs")
      ]);
      setJobs(jobData.jobs || []);
      setApiState("connected");
      setApiMessage("Gerçek arşiv API'si ve veritabanı erişilebilir.");
      if ((sourceData.sources || []).length !== 3) setApiMessage("API bağlı; kaynak yapılandırması kontrol edilmeli.");
    } catch (error) {
      setApiState("error");
      setApiMessage(error.message || "API bağlantısı kurulamadı.");
    }
  };

  useEffect(() => { loadWorkspace(); }, [api]);

  // Jobs live in Postgres, so polling resumes after a refresh or reconnect.
  useEffect(() => {
    if (!activeJobIds) return undefined;
    let cancelled = false;
    const pollActiveJobs = async () => {
      const ids = activeJobIds.split(",").filter(Boolean);
      for (const jobId of ids) {
        if (cancelled) return;
        try {
          const result = await apiRequest("/api/v1/insta-trace/jobs/" + jobId);
          if (cancelled) return;
          setJobs(current => current.map(job => job.id === jobId ? { ...job, ...result.job } : job));
          if (!activeJobId) {
            setActiveJobId(jobId);
            setIdentity(result.job.target_username || "");
            setInputMode("username");
          }
          if (activeJobId === jobId || !activeJobId) {
            setRecords(result.records || []);
            setSourceLogs(result.source_logs || []);
            setApiMessage(
              result.job.status === "queued" ? "Tarama kalıcı kuyruğa alındı."
              : result.job.status === "running" ? "Arşiv kaynakları sorgulanıyor; sonuçlar kaydedildikçe gösteriliyor."
              : result.job.last_error || "Arşiv işi tamamlandı."
            );
          }
        } catch {
          // A brief network wake-up failure does not discard the persisted job.
        }
      }
    };
    pollActiveJobs();
    const timer = window.setInterval(pollActiveJobs, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api, activeJobIds, activeJobId]);

  const startScan = async () => {
    if (!identity.trim()) return setFormError("Kullanıcı adı veya profil URL'si zorunludur.");
    if (!targetValid) return setFormError("Geçerli bir Instagram kullanıcı adı veya tek profil URL'si gir.");
    if (!authorized) return setFormError("Devam etmek için hesap sahibi olduğunu veya açık izin aldığını onayla.");
    if (!enabledPeriods.length) return setFormError("En az bir tarih aralığı seç.");
    if (apiState !== "connected") return setFormError("API bağlantısı hazır değil. Giriş durumunu ve API sağlığını kontrol et.");

    setFormError("");
    setScanBusy(true);
    setRecords([]);
    setSourceLogs([]);
    try {
      const days = Math.max(...enabledPeriods.map(item => Number(item.id)));
      const result = await apiRequest("/api/v1/insta-trace/scans", {
        method: "POST",
        body: JSON.stringify({ target: identity.trim(), days, authorized: true })
      });
      setActiveJobId(result.job.id);
      setJobs(current => [result.job, ...current.filter(job => job.id !== result.job.id)].slice(0, 40));
      setApiMessage(result.notice || "Tarama kalıcı kuyruğa alındı.");
      notify?.("Arşiv taraması kuyruğa alındı; sonuçlar geldikçe otomatik kaydedilecek.");
      // The durable worker may outlive this page. The active-job polling effect
      // continues after refresh; this foreground wait only controls the button.
      let jobFinished = false;
      for (let attempt = 0; attempt < 180; attempt += 1) {
        await new Promise(resolve => window.setTimeout(resolve, 1500));
        let progress;
        try {
          progress = await apiRequest("/api/v1/insta-trace/jobs/" + result.job.id);
        } catch {
          // Keep the durable queue running through a temporary browser/API reconnect.
          continue;
        }
        setRecords(progress.records || []);
        setSourceLogs(progress.source_logs || []);
        setJobs(current => current.map(job => job.id === result.job.id ? { ...job, ...progress.job } : job));
        if (!["queued", "running"].includes(progress.job.status)) {
          jobFinished = true;
          setApiMessage(progress.job.last_error || "Arşiv taraması tamamlandı.");
          notify?.(
            progress.job.status === "complete" ? (progress.job.records_count + " arşiv kaydı bulundu.")
            : progress.job.status === "partial" ? "Tarama kısmen tamamlandı; kaynak loglarını incele."
            : "Tarama tamamlanamadı; loglardan hata nedenini kontrol et."
          );
          break;
        }
        setApiMessage(progress.job.status === "queued"
          ? "Tarama sırada; kalıcı kuyrukta bekliyor."
          : "Kaynaklar taranıyor; bulunan kayıtlar anlık kaydediliyor.");
      }
      if (!jobFinished) {
        setApiMessage("Tarama arka planda devam ediyor. Sayfayı yenilesen de kayıtlı iş kuyruğunda kalır.");
      }
    } catch (error) {
      setFormError(error.message || "Arşiv taraması başlatılamadı.");
      setApiMessage(error.message || "Arşiv API hatası.");
    } finally {
      setScanBusy(false);
    }
  };

  const openSavedJob = async jobId => {
    try {
      const result = await apiRequest("/api/v1/insta-trace/jobs/" + jobId);
      setActiveJobId(jobId);
      setRecords(result.records || []);
      setSourceLogs(result.source_logs || []);
      setIdentity(result.job.target_username || "");
      setInputMode("username");
      setActiveTab("overview");
      notify?.("Kaydedilmiş arşiv işi veritabanından yüklendi.");
    } catch (error) {
      setFormError(error.message);
    }
  };

  const deleteSavedJob = async (event, jobId) => {
    event.stopPropagation();
    try {
      await apiRequest("/api/v1/insta-trace/jobs/" + jobId, { method: "DELETE" });
      setJobs(current => current.filter(job => job.id !== jobId));
      if (activeJobId === jobId) {
        setActiveJobId("");
        setRecords([]);
        setSourceLogs([]);
      }
      notify?.("Arşiv işi ve ona bağlı kayıtlar silindi.");
    } catch (error) {
      setFormError(error.message);
    }
  };

  const downloadExport = async kind => {
    if (!activeJobId) return;
    try {
      const response = await fetch(api + "/api/v1/insta-trace/jobs/" + activeJobId + "/export." + kind, {
        credentials: "include", cache: "no-store"
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "Dışa aktarma başarısız.");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "insta-trace-" + (identity.trim().replace(/^@/, "") || "archive") + "." + kind;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setFormError(error.message);
    }
  };

  const togglePeriod = id => setPeriods(current => ({ ...current, [id]: !current[id] }));
  const logFor = id => sourceLogs.find(log => log.source_id === id);
  const followerTab = activeTab === "followers" || activeTab === "following";
  const relationshipKind = activeTab === "followers" ? "followers" : "following";
  const relationshipRecords = followerTab
    ? records.filter(row => isRelationshipArchiveCapture(row, relationshipKind))
    : [];
  const visibleRecords = followerTab ? relationshipRecords : records.filter(row => {
    if (activeTab === "wayback" || activeTab === "arquivo" || activeTab === "commoncrawl") return row.source_id === activeTab;
    return true;
  });
  const renderTabs = [
    ["overview", "GENEL BAKIŞ"],
    ["wayback", "WAYBACK"],
    ["arquivo", "ARQUIVO.PT"],
    ["commoncrawl", "COMMON CRAWL"],
    ["followers", "TAKİPÇİ SAYFASI"],
    ["following", "TAKİP EDİLEN SAYFASI"]
  ];
  const relationshipSearchRunning = activeJobId && jobs.some(
    job => job.id === activeJobId && ["queued", "running"].includes(job.status)
  );
  const noDataMessage = followerTab
    ? relationshipSearchRunning
      ? "Arşiv sorgusu devam ediyor. /" + relationshipKind + "/ sayfasına ait bir URL yakalaması bulunursa tarih ve kaynak bilgisi burada görünecek."
      : "Arşiv indekslerinde bu profilin /" + relationshipKind + "/ sayfasına ait bir URL yakalaması bulunamadı. Kayıt bulunursa yalnızca yakalama tarihi, kaynak ve arşiv bağlantısı gösterilir; sayfa içindeki kişi adları otomatik çıkarılmaz."
    : records.length
      ? "Bulunan yakalamalar kaynak, tarih ve arşiv bağlantısıyla listeleniyor."
      : "Seçilen tarih aralığında eşleşen arşiv kaydı bulunamadı. Bu, profilin geçmişte hiç içeriği olmadığı anlamına gelmez.";

  return <section className="insta-trace-page">
    <div className="it-ambient it-ambient-a" />
    <div className="it-ambient it-ambient-b" />

    <header className="it-header">
      <div className="it-brand">
        <div className="it-brand-icon"><Instagram size={25} /></div>
        <div>
          <div className="it-overline"><span /> DELUX INTELLIGENCE MODULE</div>
          <h1>INSTA <em>TRACE</em></h1>
          <p>HISTORICAL PROFILE ARCHIVE <b>·</b> PUBLIC-SOURCE WORKSPACE</p>
        </div>
      </div>
      <div className="it-header-status">
        <span className="it-status-dot" />
        <div><b>{apiState === "connected" ? "ARŞİV API BAĞLI" : apiState === "error" ? "API BAĞLANTI HATASI" : "API BAĞLANIYOR"}</b><small>{apiMessage}</small></div>
      </div>
    </header>

    <section className="it-hero">
      <div className="it-hero-copy">
        <div className="it-kicker"><Sparkles size={13} /> PROFILE HISTORY & ARCHIVE CONSOLE</div>
        <h2>Gerçek arşivleri <em>tek yerde</em><br />ara, karşılaştır ve kaydet.</h2>
        <p>Üç herkese açık web arşivinin tarihsel yakalama indekslerini sorgular. Sonuç yoksa sahte kayıt üretmez; bulunan her kayıt kaynağı ve UTC tarihiyle saklanır.</p>
        <div className="it-hero-pills">
          <span><ShieldCheck size={13} /> İZİNLİ KULLANIM</span>
          <span><Database size={13} /> KALICI KAYIT</span>
          <span><Clock3 size={13} /> TARİHSEL METADATA</span>
        </div>
      </div>
      <div className="it-hero-art" aria-hidden="true">
        <div className="it-orbit it-orbit-one" /><div className="it-orbit it-orbit-two" />
        <div className="it-hero-core"><Instagram size={42} /><span /></div>
        <div className="it-art-label it-art-label-top">ARCHIVE / 03</div>
        <div className="it-art-label it-art-label-bottom">TRACE SYSTEM</div>
      </div>
    </section>

    <div className="it-top-grid">
      <section className="it-panel it-config-panel">
        <div className="it-panel-heading">
          <div><span className="it-section-index">01 / TARGET</span><h3>HEDEF HESAP</h3></div>
          <span className="it-required"><i /> ZORUNLU</span>
        </div>
        <div className="it-input-mode" role="group" aria-label="Giriş türü">
          <button type="button" className={inputMode === "username" ? "active" : ""} onClick={() => {setInputMode("username");setFormError("");}}><UserRound size={15}/> KULLANICI ADI</button>
          <button type="button" className={inputMode === "url" ? "active" : ""} onClick={() => {setInputMode("url");setFormError("");}}><Link2 size={15}/> PROFİL URL'Sİ</button>
        </div>
        <label className="it-field-label" htmlFor="it-target">{inputMode === "username" ? "INSTAGRAM KULLANICI ADI" : "INSTAGRAM PROFİL BAĞLANTISI"} <b>*</b></label>
        <div className={"it-target-input" + (identity && !targetValid ? " has-error" : "")}>
          {inputMode === "username" ? <Instagram size={18}/> : <Globe2 size={18}/>}
          <input id="it-target" value={identity} onChange={event => {setIdentity(event.target.value);setFormError("");}}
            placeholder={inputMode === "username" ? "@kullaniciadi" : "https://www.instagram.com/kullanici/"}
            autoComplete="off" spellCheck="false" maxLength={inputMode === "username" ? 31 : 220}/>
          {identity && targetValid && <CheckCircle2 size={17} className="it-valid-icon"/>}
        </div>
        <div className="it-input-hint"><span>{identity && targetValid ? "GİRİŞ BİÇİMİ GEÇERLİ" : "Kullanıcı adı veya tek profil URL'si gir."}</span><small>Yalnızca tek Instagram profil sayfası</small></div>

        <label className="it-consent">
          <input type="checkbox" checked={authorized} onChange={event => {setAuthorized(event.target.checked);setFormError("");}}/>
          <span className="it-consent-box"><Check size={13}/></span>
          <span><b>KULLANIM VE YETKİ ONAYI</b><small>Yalnızca bana ait veya açık izin aldığım hesaplarda işlem yapacağım. Yetkisiz kullanım ve sağladığım verilerden doğan sorumluluk bana aittir. Bu onay yasal yükümlülükleri ortadan kaldırmaz.</small></span>
        </label>
        <div className="it-divider"/>
        <div className="it-panel-heading it-period-heading">
          <div><span className="it-section-index">02 / TIME RANGE</span><h3>TARAMA ARALIĞI</h3></div>
          <span className="it-optional">İSTEĞE BAĞLI</span>
        </div>
        <p className="it-muted-copy">Bir veya daha fazla pencere seç. En geniş seçilen tarih aralığı sorgulanır.</p>
        <div className="it-period-list">
          {PERIODS.map(item => <div className={"it-period-row" + (periods[item.id] ? " selected" : "")} key={item.id}>
            <div className="it-period-main"><span className="it-period-icon"><Clock3 size={16}/></span><span className="it-period-text"><b>{item.title}</b><small>{item.detail}</small></span><span className="it-period-tag">{item.tag}</span></div>
            <Switch checked={Boolean(periods[item.id])} onChange={() => togglePeriod(item.id)} label={item.title + " aralığı"}/>
          </div>)}
        </div>
        <button type="button" className="it-advanced-toggle" onClick={() => setAdvancedOpen(value => !value)} aria-expanded={advancedOpen}>
          <span><SlidersHorizontal size={15}/> KAYNAK VE KAPSAM BİLGİSİ</span><ChevronDown size={16} className={advancedOpen ? "rotated" : ""}/>
        </button>
        {advancedOpen && <div className="it-advanced-options">
          <div className="it-option-row"><CheckCircle2 size={16}/><span><b>Yalnızca gerçek arşiv indeksleri</b><small>Wayback CDX, Arquivo.pt versionHistory ve Common Crawl CDXJ.</small></span></div>
          <div className="it-option-row"><LockKeyhole size={16}/><span><b>İçerik kazıma veya giriş yok</b><small>Instagram'a giriş yapılmaz; yalnızca arşiv servislerinden yakalama metadata'sı alınır.</small></span></div>
          <div className="it-option-row"><Database size={16}/><span><b>Kalıcı ve kullanıcıya özel kayıt</b><small>Arşiv işi, kaynak logları ve yakalama metadata'sı mevcut Postgres veritabanına saklanır.</small></span></div>
        </div>}
        {formError && <div className="it-form-error"><AlertCircle size={15}/>{formError}</div>}
        <div className="it-submit-row">
          <button type="button" className="it-start-button" onClick={startScan} disabled={scanBusy || apiState !== "connected"}>
            <Search size={17}/> {scanBusy ? "ÜÇ ARŞİV KAYNAĞI SORGULANIYOR..." : "GERÇEK ARŞİV TARAMASINI BAŞLAT"} <ArrowUpRight size={16}/>
          </button>
          <span><LockKeyhole size={12}/> KAYITLAR HESABINA ÖZEL SAKLANIR</span>
        </div>
      </section>

      <aside className="it-panel it-scope-panel">
        <div className="it-panel-heading">
          <div><span className="it-section-index">03 / OVERVIEW</span><h3>İNCELEME ÖZETİ</h3></div>
          <span className="it-preview-tag">{apiState === "connected" ? "API ONLINE" : apiState.toUpperCase()}</span>
        </div>
        <div className="it-target-preview">
          <div className="it-avatar-placeholder"><Instagram size={24}/></div>
          <div className="it-target-preview-copy"><b>{identity.trim() ? (inputMode === "username" ? identity.trim().replace(/^@/, "") : "PROFİL URL'Sİ GİRİLDİ") : "HEDEF HESAP BEKLENİYOR"}</b><small>{authorized ? "Yetki onayı verildi" : "Yetki onayı bekleniyor"}</small></div>
          <span className="it-preview-ring"><Activity size={15}/></span>
        </div>
        <div className="it-scope-summary">
          <div><span>SEÇİLEN TARİH ARALIĞI</span><b>{activePeriodLabel}</b></div>
          <div><span>SONUÇ KAYDI</span><b>{records.length} YAKALAMA</b></div>
          <div><span>VERİTABANI DURUMU</span><b className={apiState === "connected" ? "it-waiting-text" : ""}>{apiState === "connected" ? "BAĞLI" : "KONTROL GEREKLİ"}</b></div>
        </div>
        <div className="it-source-heading"><span>GERÇEK ARŞİV KAYNAKLARI</span><small>SORGULAMA DURUMU</small></div>
        <div className="it-source-list">
          {SOURCES.map(source => {
            const log = logFor(source.id);
            const label = !log ? "BEKLİYOR" : log.status === "ok" ? "KAYIT VAR" : log.status === "empty" ? "KAYIT YOK" : "HATA";
            return <a className="it-source-row" key={source.id} href={source.url} target="_blank" rel="noreferrer">
              <span className="it-source-mark">{source.short}</span>
              <span className="it-source-copy"><b>{source.name}</b><small>{log ? log.message : source.description}</small></span>
              <span className="it-source-state">{label}</span><ArrowUpRight size={13}/>
            </a>;
          })}
        </div>
        <div className="it-scope-note"><ShieldCheck size={17}/><span><b>ARŞİV KANITI / VERİ SINIRI</b><small>Profilin herkese açık arşiv indekslerinde bulunmuş /followers/ ve /following/ URL yakalamaları ayrı sekmelerde tarih ve kaynak bağlantısıyla gösterilir. Bu kayıt, sayfa içeriğinin veya kişi listesinin arşivlendiğini garanti etmez; kişi adları çıkarılmaz ve eksik geçmiş üretilmez.</small></span></div>
      </aside>
    </div>

    <section className="it-panel it-results-panel">
      <div className="it-results-heading">
        <div><span className="it-section-index">04 / RESULTS</span><h3>ARŞİV SONUÇ MERKEZİ</h3><p>Veritabanına kaydedilmiş, kaynağı doğrulanabilir yakalama kayıtları.</p></div>
        <div className="it-export-actions"><button type="button" className="it-export-button" disabled={!records.length} onClick={() => window.print()}><Download size={15}/> PDF / YAZDIR</button><span className="it-export-hint">KAYITLAR YÜKLENDİĞİNDE AKTİF</span></div>
      </div>
      <div className="it-result-cards">
        {RESULT_CARDS.map((item, index) => {
          const Icon = item.icon;
          const count = item.id === "all" ? records.length
            : item.id === "followers" || item.id === "following"
              ? records.filter(row => isRelationshipArchiveCapture(row, item.id)).length
              : records.filter(row => row.source_id === item.id).length;
          return <article className="it-result-card" key={item.id}>
            <div className="it-result-card-top"><span className="it-result-icon"><Icon size={17}/></span><small>0{index + 1}</small></div>
            <b>{item.title}</b><strong>{count}</strong><span className="it-result-description">{item.description}</span>
            <span className="it-result-state"><i/> {item.id === "followers" || item.id === "following" ? (activeJobId && jobs.some(job => job.id === activeJobId && ["complete", "partial", "failed"].includes(job.status)) ? (count ? "URL YAKALAMASI BULUNDU" : "EŞLEŞEN YAKALAMA YOK") : activeJobId ? "TARAMA SÜRÜYOR" : "TARAMA BEKLENİYOR") : records.length ? "KAYITLI METADATA" : "KAYIT BEKLENİYOR"}</span>
          </article>;
        })}
      </div>
      <div className="it-results-toolbar">
        <div className="it-result-tabs" role="tablist" aria-label="Arşiv kaynakları">
          {renderTabs.map(([id, label]) => <button type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? "active" : ""} key={id} onClick={() => setActiveTab(id)}>{label}</button>)}
        </div>
        <div className="it-results-count"><ListChecks size={14}/> {visibleRecords.length} KAYIT</div>
      </div>
      {visibleRecords.length ? <div className="it-record-list" role="tabpanel">
        {visibleRecords.map((row, index) => <article className="it-record-row" key={row.source_id + row.captured_at + index}>
          <div className="it-record-date"><b>{new Date(row.captured_at).toLocaleDateString("tr-TR", {timeZone:"UTC"})}</b><small>{new Date(row.captured_at).toLocaleTimeString("tr-TR", {hour:"2-digit",minute:"2-digit",timeZone:"UTC"})} UTC</small></div>
          <div className="it-record-info"><b>{followerTab ? (relationshipKind === "followers" ? "ARŞİVLENMİŞ TAKİPÇİ SAYFASI URL'Sİ" : "ARŞİVLENMİŞ TAKİP EDİLEN SAYFASI URL'Sİ") : (SOURCES.find(source => source.id === row.source_id)?.name || row.source_id)}</b><small>{row.mime_type || "MIME bilinmiyor"} · HTTP {row.status_code || "?"} · {row.content_length || "?"} byte</small><a href={row.archive_url} target="_blank" rel="noreferrer">ARŞİV KAYDINI AÇ <ArrowUpRight size={12}/></a></div>
          <span className="it-record-verified">KAYNAKLI</span>
        </article>)}
      </div> : <div className="it-empty-results" role="tabpanel">
        <div className="it-empty-symbol"><FileText size={26}/></div>
        <b>{followerTab ? (relationshipRecords.length ? "ARŞİVDE SAYFA YAKALAMALARI BULUNDU" : "ARŞİVDE EŞLEŞEN SAYFA YAKALAMASI YOK") : "ARŞİV YAKALAMASI BEKLENİYOR"}</b>
        <p>{noDataMessage}</p>
        <span><Database size={13}/> YALNIZCA KAYNAKTAN GELEN TARİHLİ METADATA KAYDEDİLİR</span>
      </div>}
    </section>

    <div className="it-bottom-grid">
      <section className="it-panel it-activity-panel">
        <div className="it-panel-heading"><div><span className="it-section-index">05 / ACTIVITY</span><h3>GERÇEK İŞLEM LOGLARI</h3></div><span className="it-stream-state"><i/> {sourceLogs.length ? "SON SORGULAMA TAMAMLANDI" : "HAZIR"}</span></div>
        <div className="it-terminal">
          <div className="it-terminal-head"><span><i/><i/><i/></span><b>DELUX TRACE / SOURCE LOG</b><small>LIVE DATA</small></div>
          <div className="it-terminal-lines">
            <p><b>[SYSTEM]</b> Arşiv API durumu: {apiState.toUpperCase()}.</p>
            <p><b>[DATABASE]</b> Bu hesapta {jobs.length} kayıtlı arşiv işi.</p>
            {sourceLogs.length ? sourceLogs.map((log, index) => <p key={log.source_id + index}><b>[{log.status.toUpperCase()}]</b> {SOURCES.find(source => source.id === log.source_id)?.name || log.source_id}: {log.records_found} kayıt · {log.elapsed_ms} ms · {log.message}</p>) : <p><b>[WAIT]</b> Henüz arşiv taraması çalıştırılmadı.</p>}
            <p className="muted"><b>[SCOPE]</b> Yalnızca arşivlenmiş profil URL'leri; kişi listesi ayrıştırılmaz, eksik tarihçe tahmin edilmez.</p>
            <div className="it-terminal-cursor"><span/> <i/></div>
          </div>
        </div>
      </section>

      <section className="it-panel it-report-panel">
        <div className="it-panel-heading"><div><span className="it-section-index">06 / REPORT</span><h3>RAPOR VE DIŞA AKTARIM</h3></div><FileText size={18}/></div>
        <button type="button" className="it-report-option it-report-action" disabled={!activeJobId || !records.length} onClick={() => window.print()}><span className="it-report-option-icon"><FileText size={17}/></span><span><b>PDF / YAZDIR</b><small>Tarayıcıdan PDF olarak kaydet</small></span><span className="it-coming-soon">{records.length ? "HAZIR" : "KAYIT YOK"}</span></button>
        <button type="button" className="it-report-option it-report-action" disabled={!activeJobId} onClick={() => downloadExport("json")}><span className="it-report-option-icon"><Database size={17}/></span><span><b>JSON VERİSİ</b><small>Veritabanındaki arşiv işinin tamamı</small></span><span className="it-coming-soon">İNDİR</span></button>
        <button type="button" className="it-report-option it-report-action" disabled={!activeJobId} onClick={() => downloadExport("csv")}><span className="it-report-option-icon"><Download size={17}/></span><span><b>CSV LİSTESİ</b><small>Kaynak ve tarih bazlı kayıt tablosu</small></span><span className="it-coming-soon">İNDİR</span></button>
        <p className="it-report-footnote"><LockKeyhole size={13}/> İndirmeler sadece giriş yapan hesabın kendi arşiv işlerine erişir.</p>
        <div className="it-saved-jobs"><b>KAYITLI ARŞİV İŞLERİ · {jobs.length}</b>
          {jobs.length ? jobs.slice(0, 8).map(job => <div className="it-saved-job" key={job.id}>
            <button type="button" onClick={() => openSavedJob(job.id)}><span>{job.target_username}</span><small>{new Date(job.created_at).toLocaleString("tr-TR")} · {job.records_count} kayıt · {job.status}</small></button>
            <button type="button" aria-label="Arşiv işini sil" onClick={event => deleteSavedJob(event, job.id)}><Trash2 size={14}/></button>
          </div>) : <small>Henüz kaydedilmiş arşiv işi yok.</small>}
        </div>
      </section>
    </div>

    <footer className="it-footer"><span>DELUX HACK TOOLS <b>·</b> INSTA TRACE</span><span>REAL PUBLIC ARCHIVE METADATA <i/> POSTGRES PERSISTENCE</span></footer>
  </section>;
}
