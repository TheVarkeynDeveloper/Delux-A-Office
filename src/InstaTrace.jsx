import React, { useMemo, useState } from "react";
import {
  Activity, AlertCircle, ArrowUpRight, Camera, Check, CheckCircle2,
  ChevronDown, Clock3, Database, Download, FileText, Fingerprint,
  Globe2, Image, Instagram, Link2, ListChecks, LockKeyhole, Search,
  ShieldCheck, SlidersHorizontal, Sparkles, Users, UserRound, UserPlus
} from "lucide-react";
import "./insta-trace.css";

const PERIODS = [
  { id: "90", title: "0–90 GÜN", detail: "KISA SÜRER", tag: "HIZLI TARAMA" },
  { id: "180", title: "0–180 GÜN", detail: "ORTA KAPSAM", tag: "GENİŞ ARŞİV" },
  { id: "365", title: "0–365 GÜN", detail: "DAHA UZUN SÜREBİLİR", tag: "TAM DÖNEM" }
];

const RESULT_CARDS = [
  { id: "followers", title: "TAKİPÇİ LİSTESİ", description: "Kaynağı bulunan tarihli listeler", icon: Users },
  { id: "following", title: "TAKİP LİSTESİ", description: "Hesabın takip ettiği hesaplar", icon: UserPlus },
  { id: "posts", title: "GÖNDERİLER", description: "Arşivlenmiş herkese açık gönderiler", icon: Image },
  { id: "photos", title: "PROFİL FOTOĞRAFLARI", description: "Tarihli profil görüntüleri", icon: Camera },
  { id: "profile", title: "PROFİL DEĞİŞİMLERİ", description: "Biyografi ve profil anlık görüntüleri", icon: Fingerprint },
  { id: "timeline", title: "ZAMAN ÇİZELGESİ", description: "Kaynak ve tarih bazlı olaylar", icon: Clock3 }
];

const SOURCES = [
  { name: "WAYBACK MACHINE", short: "WB", description: "Önceden kaydedilmiş web sayfaları", url: "https://web.archive.org/" },
  { name: "ARQUIVO.PT", short: "AP", description: "Portekiz web arşivi", url: "https://arquivo.pt/" },
  { name: "COMMON CRAWL", short: "CC", description: "Açık web tarama indeksleri", url: "https://index.commoncrawl.org/" },
  { name: "HESAP VERİ DIŞA AKTARIMI", short: "OWN", description: "Hesap sahibinin sağladığı Instagram arşivi", url: "https://accountscenter.instagram.com/" }
];

function validTarget(mode, value) {
  const input = value.trim();
  if (mode === "username") return /^@?[A-Za-z0-9._]{1,30}$/.test(input);
  return /^https?:\/\/(?:www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?(?:[?#].*)?$/i.test(input);
}

function Switch({ checked, onChange, label }) {
  return <button
    type="button"
    className={"it-switch" + (checked ? " is-on" : "")}
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
  ><span /></button>;
}

export default function InstaTrace({ user, notify }) {
  const [inputMode, setInputMode] = useState("username");
  const [identity, setIdentity] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [periods, setPeriods] = useState({ "90": true, "180": false, "365": false });
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [options, setOptions] = useState({
    archivedPages: true,
    publicPosts: true,
    ownerExport: false,
    compareSnapshots: true,
    includeProfileImages: true
  });
  const [activeTab, setActiveTab] = useState("overview");
  const [formError, setFormError] = useState("");

  const enabledPeriods = useMemo(() => PERIODS.filter(item => periods[item.id]), [periods]);
  const targetValid = validTarget(inputMode, identity);
  const activePeriodLabel = enabledPeriods.map(item => item.title).join(" · ") || "SEÇİLMEDİ";

  const updateOption = (key, value) => setOptions(current => ({ ...current, [key]: value }));

  const preparePreview = () => {
    if (!identity.trim()) {
      setFormError("Kullanıcı adı veya Instagram profil URL'si zorunludur.");
      return;
    }
    if (!targetValid) {
      setFormError(inputMode === "username"
        ? "Geçerli bir Instagram kullanıcı adı gir."
        : "instagram.com alan adını içeren geçerli bir profil URL'si gir.");
      return;
    }
    if (!authorized) {
      setFormError("Devam etmek için hesap sahibi olduğunu veya açık izin aldığını onayla.");
      return;
    }
    if (!enabledPeriods.length) {
      setFormError("En az bir tarih aralığını etkinleştir.");
      return;
    }
    setFormError("");
    notify?.("Arayüz yapılandırması tamamlandı. Gerçek tarama motoru bu aşamada henüz bağlı değil.");
  };

  const togglePeriod = id => {
    setPeriods(current => ({ ...current, [id]: !current[id] }));
  };

  const noDataMessage = activeTab === "overview"
    ? "Henüz sonuç yok. Bu sürüm arayüz aşamasındadır; veri kaynakları ve tarama motoru henüz bağlanmadı."
    : "Bu bölümde henüz doğrulanmış kayıt bulunmuyor. Yalnızca kaynakta gerçekten mevcut olan veriler gösterilecek.";

  const renderTabs = [
    ["overview", "GENEL BAKIŞ"],
    ["followers", "TAKİPÇİLER"],
    ["following", "TAKİP"],
    ["posts", "GÖNDERİLER"],
    ["profile", "PROFİL / TARİHÇE"]
  ];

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
        <div><b>ARAYÜZ HAZIR</b><small>API / TARAMA MOTORU BEKLİYOR</small></div>
      </div>
    </header>

    <section className="it-hero">
      <div className="it-hero-copy">
        <div className="it-kicker"><Sparkles size={13} /> PROFILE HISTORY & ARCHIVE CONSOLE</div>
        <h2>Bir profilin <em>zaman içindeki</em><br />izlerini tek panelde incele.</h2>
        <p>Kullanıcı adı veya profil URL'si ile arşiv kapsamını hazırla. Yalnızca erişilebilir, tarihli ve kaynağı doğrulanabilen kayıtlar raporlanır.</p>
        <div className="it-hero-pills">
          <span><ShieldCheck size={13} /> İZİNLİ KULLANIM</span>
          <span><Database size={13} /> KAYNAK ODAKLI</span>
          <span><Clock3 size={13} /> TARİHSEL KAYIT</span>
        </div>
      </div>
      <div className="it-hero-art" aria-hidden="true">
        <div className="it-orbit it-orbit-one" />
        <div className="it-orbit it-orbit-two" />
        <div className="it-hero-core"><Instagram size={42} /><span /></div>
        <div className="it-art-label it-art-label-top">ARCHIVE / 01</div>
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
          <button type="button" className={inputMode === "username" ? "active" : ""} onClick={() => { setInputMode("username"); setFormError(""); }}>
            <UserRound size={15} /> KULLANICI ADI
          </button>
          <button type="button" className={inputMode === "url" ? "active" : ""} onClick={() => { setInputMode("url"); setFormError(""); }}>
            <Link2 size={15} /> PROFİL URL'Sİ
          </button>
        </div>

        <label className="it-field-label" htmlFor="it-target">{inputMode === "username" ? "INSTAGRAM KULLANICI ADI" : "INSTAGRAM PROFİL BAĞLANTISI"} <b>*</b></label>
        <div className={"it-target-input" + (identity && !targetValid ? " has-error" : "")}>
          {inputMode === "username" ? <Instagram size={18} /> : <Globe2 size={18} />}
          <input
            id="it-target"
            type="text"
            value={identity}
            onChange={event => { setIdentity(event.target.value); setFormError(""); }}
            placeholder={inputMode === "username" ? "@kullaniciadi" : "https://www.instagram.com/kullanici/"}
            autoComplete="off"
            spellCheck="false"
            maxLength={inputMode === "username" ? 31 : 180}
            aria-invalid={Boolean(identity && !targetValid)}
          />
          {identity && targetValid && <CheckCircle2 size={17} className="it-valid-icon" />}
        </div>
        <div className="it-input-hint">
          <span>{targetValid && identity ? "GİRİŞ BİÇİMİ GEÇERLİ" : "Kullanıcı adı veya tam profil bağlantısı gir."}</span>
          <small>{inputMode === "username" ? "Örn. @ornekhesap" : "Yalnızca instagram.com profil URL'si"}</small>
        </div>

        <label className="it-consent">
          <input type="checkbox" checked={authorized} onChange={event => { setAuthorized(event.target.checked); setFormError(""); }} />
          <span className="it-consent-box"><Check size={13} /></span>
          <span><b>Yetki onayı</b><small>Bu hesap bana aittir veya hesap sahibinden bu inceleme için açık izin aldım.</small></span>
        </label>

        <div className="it-divider" />
        <div className="it-panel-heading it-period-heading">
          <div><span className="it-section-index">02 / TIME RANGE</span><h3>TARAMA ARALIĞI</h3></div>
          <span className="it-optional">İSTEĞE BAĞLI</span>
        </div>
        <p className="it-muted-copy">İstediğin tarih pencerelerini aç. Birden fazlasını seçebilirsin.</p>
        <div className="it-period-list">
          {PERIODS.map(item => (
            <div className={"it-period-row" + (periods[item.id] ? " selected" : "")} key={item.id}>
              <div className="it-period-main">
                <span className="it-period-icon"><Clock3 size={16} /></span>
                <span className="it-period-text"><b>{item.title}</b><small>{item.detail}</small></span>
                <span className="it-period-tag">{item.tag}</span>
              </div>
              <Switch checked={Boolean(periods[item.id])} onChange={() => togglePeriod(item.id)} label={item.title + " aralığını aç veya kapat"} />
            </div>
          ))}
        </div>

        <button type="button" className="it-advanced-toggle" onClick={() => setAdvancedOpen(value => !value)} aria-expanded={advancedOpen}>
          <span><SlidersHorizontal size={15} /> GELİŞMİŞ SEÇENEKLER</span><ChevronDown size={16} className={advancedOpen ? "rotated" : ""}/>
        </button>
        {advancedOpen && <div className="it-advanced-options">
          {[
            ["archivedPages", "Arşivlenmiş sayfaları tara", "Web arşivlerinde bulunan kayıtları kontrol et."],
            ["publicPosts", "Arşivlenmiş herkese açık gönderiler", "Yalnızca arşivlenmiş ve erişilebilir sayfa kayıtları."],
            ["ownerExport", "Hesap sahibi veri dışa aktarımı", "Kendi hesabından alınmış veri ZIP dosyası daha sonra eklenebilir."],
            ["compareSnapshots", "Tarihsel görüntüleri karşılaştır", "Yalnızca iki veya daha fazla doğrulanabilir kayıt varsa."],
            ["includeProfileImages", "Profil fotoğrafı anlık görüntüleri", "Arşivde gerçekten bulunan görsellerle sınırlıdır."]
          ].map(([key, title, detail]) => (
            <label className="it-option-row" key={key}>
              <input type="checkbox" checked={options[key]} onChange={event => updateOption(key, event.target.checked)} />
              <span><b>{title}</b><small>{detail}</small></span>
            </label>
          ))}
        </div>}

        {formError && <div className="it-form-error"><AlertCircle size={15} />{formError}</div>}
        <div className="it-submit-row">
          <button type="button" className="it-start-button" onClick={preparePreview}>
            <Search size={17} /> TARAMA AYARLARINI HAZIRLA <ArrowUpRight size={16}/>
          </button>
          <span><LockKeyhole size={12}/> GERÇEK TARAMA SONRAKİ AŞAMADA</span>
        </div>
      </section>

      <aside className="it-panel it-scope-panel">
        <div className="it-panel-heading">
          <div><span className="it-section-index">03 / OVERVIEW</span><h3>İNCELEME ÖZETİ</h3></div>
          <span className="it-preview-tag">UI PREVIEW</span>
        </div>
        <div className="it-target-preview">
          <div className="it-avatar-placeholder"><Instagram size={24}/></div>
          <div className="it-target-preview-copy">
            <b>{identity.trim() ? (inputMode === "username" ? identity.trim().replace(/^@/, "") : "PROFİL URL'Sİ GİRİLDİ") : "HEDEF HESAP BEKLENİYOR"}</b>
            <small>{authorized ? "Yetki onayı verildi" : "Yetki onayı bekleniyor"}</small>
          </div>
          <span className="it-preview-ring"><Activity size={15}/></span>
        </div>
        <div className="it-scope-summary">
          <div><span>SEÇİLEN TARİH ARALIĞI</span><b>{activePeriodLabel}</b></div>
          <div><span>ETKİN TARAMA MODÜLÜ</span><b>{Object.values(options).filter(Boolean).length} / 5</b></div>
          <div><span>VERİ KAYNAĞI DURUMU</span><b className="it-waiting-text">BAĞLANTI BEKLİYOR</b></div>
        </div>
        <div className="it-source-heading"><span>PLANLANAN KAYNAKLAR</span><small>BAĞLANTI DURUMU</small></div>
        <div className="it-source-list">
          {SOURCES.map(source => (
            <a className="it-source-row" key={source.short} href={source.url} target="_blank" rel="noreferrer">
              <span className="it-source-mark">{source.short}</span>
              <span className="it-source-copy"><b>{source.name}</b><small>{source.description}</small></span>
              <span className="it-source-state">BEKLİYOR</span>
              <ArrowUpRight size={13}/>
            </a>
          ))}
        </div>
        <div className="it-scope-note"><ShieldCheck size={17}/><span><b>ŞEFFAF VERİ İLKESİ</b><small>Arşivde bulunmayan takipçi listeleri, gönderiler veya profil görüntüleri üretilemez. Her kayıt kaynak ve tarih bilgisiyle gösterilmelidir.</small></span></div>
      </aside>
    </div>

    <section className="it-panel it-results-panel">
      <div className="it-results-heading">
        <div><span className="it-section-index">04 / RESULTS</span><h3>SONUÇ MERKEZİ</h3><p>Tarama tamamlandığında doğrulanmış kayıtlar bu alanda görüntülenecek.</p></div>
        <div className="it-export-actions">
          <button type="button" className="it-export-button" disabled title="PDF raporu tarama altyapısı bağlandığında kullanılabilir"><Download size={15}/> PDF RAPORU</button>
          <span className="it-export-hint">DIŞA AKTARMA BEKLEMEDE</span>
        </div>
      </div>

      <div className="it-result-cards">
        {RESULT_CARDS.map((item, index) => {
          const Icon = item.icon;
          return <article className="it-result-card" key={item.id}>
            <div className="it-result-card-top"><span className="it-result-icon"><Icon size={17}/></span><small>0{index + 1}</small></div>
            <b>{item.title}</b>
            <strong>—</strong>
            <span className="it-result-description">{item.description}</span>
            <span className="it-result-state"><i/> VERİ BEKLENİYOR</span>
          </article>;
        })}
      </div>

      <div className="it-results-toolbar">
        <div className="it-result-tabs" role="tablist" aria-label="Sonuç bölümleri">
          {renderTabs.map(([id, label]) => <button type="button" role="tab" aria-selected={activeTab === id} className={activeTab === id ? "active" : ""} key={id} onClick={() => setActiveTab(id)}>{label}</button>)}
        </div>
        <div className="it-results-count"><ListChecks size={14}/> 0 DOĞRULANMIŞ KAYIT</div>
      </div>

      <div className="it-empty-results" role="tabpanel">
        <div className="it-empty-symbol"><FileText size={26}/></div>
        <b>{activeTab === "overview" ? "SONUÇLAR HENÜZ OLUŞMADI" : renderTabs.find(item => item[0] === activeTab)?.[1] + " / VERİ BEKLENİYOR"}</b>
        <p>{noDataMessage}</p>
        <span><Database size={13}/> KAYNAK BAĞLANTILARI SONRAKİ GELİŞTİRME AŞAMASINDA EKLENECEK</span>
      </div>
    </section>

    <div className="it-bottom-grid">
      <section className="it-panel it-activity-panel">
        <div className="it-panel-heading"><div><span className="it-section-index">05 / ACTIVITY</span><h3>CANLI İŞLEM AKIŞI</h3></div><span className="it-stream-state"><i/> BEKLEMEDE</span></div>
        <div className="it-terminal">
          <div className="it-terminal-head"><span><i/><i/><i/></span><b>DELUX TRACE / CONSOLE</b><small>UI MODE</small></div>
          <div className="it-terminal-lines">
            <p><b>[SYSTEM]</b> INSTA TRACE arayüzü yüklendi.</p>
            <p><b>[READY]</b> Hedef hesap ve tarih aralığı seçimi hazır.</p>
            <p><b>[WAIT]</b> Gerçek veri kaynakları henüz bağlanmadı.</p>
            <p className="muted"><b>[INFO]</b> Canlı tarama kayıtları bağlantı kurulduğunda burada listelenecek.</p>
            <div className="it-terminal-cursor"><span/> <i/></div>
          </div>
        </div>
      </section>
      <section className="it-panel it-report-panel">
        <div className="it-panel-heading"><div><span className="it-section-index">06 / REPORT</span><h3>RAPOR VE DIŞA AKTARIM</h3></div><FileText size={18}/></div>
        <div className="it-report-option"><span className="it-report-option-icon"><FileText size={17}/></span><span><b>PDF RAPORU</b><small>Özet, kaynaklar ve kayıt tarihleri</small></span><span className="it-coming-soon">SONRA</span></div>
        <div className="it-report-option"><span className="it-report-option-icon"><Database size={17}/></span><span><b>JSON VERİSİ</b><small>Yapılandırılmış arşiv çıktısı</small></span><span className="it-coming-soon">SONRA</span></div>
        <div className="it-report-option"><span className="it-report-option-icon"><Download size={17}/></span><span><b>CSV LİSTESİ</b><small>Uygun kayıtların tablo çıktısı</small></span><span className="it-coming-soon">SONRA</span></div>
        <p className="it-report-footnote"><LockKeyhole size={13}/> Henüz veri toplanmadığı için indirme işlemleri kapalıdır.</p>
      </section>
    </div>

    <footer className="it-footer"><span>DELUX HACK TOOLS <b>·</b> INSTA TRACE</span><span>PUBLIC ARCHIVE METADATA <i/> OWNER-AUTHORIZED DATA</span></footer>
  </section>;
}
