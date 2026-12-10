import React, { useEffect, useRef, useState } from "react";
import {
  Activity, Bot, BrainCircuit, CircleAlert, ClipboardCopy,
  Code2, Cpu, LockKeyhole, Send, ShieldCheck, Sparkles, Square, Wifi
} from "lucide-react";
import "./assistant-workspace.css";

const MODEL_ID = "Qwen2.5-0.5B-Instruct-q4f16_1-MLC";
const ENGINE_LABEL = "DELUX CORE";
let sharedEngine = null;
let sharedEnginePromise = null;

async function getLocalEngine(onProgress) {
  if (sharedEngine) return sharedEngine;
  if (!sharedEnginePromise) {
    sharedEnginePromise = (async () => {
      const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
      const engine = await CreateMLCEngine(MODEL_ID, {
        initProgressCallback: report => {
          const progress = Math.max(0, Math.min(100, Math.round((report?.progress || 0) * 100)));
          onProgress?.({
            progress,
            text: "Delux Core indiriliyor ve hazırlanıyor..."
          });
        }
      });
      sharedEngine = engine;
      return engine;
    })().catch(error => {
      sharedEnginePromise = null;
      throw error;
    });
  }
  return sharedEnginePromise;
}

const MODES = {
  delux_ai: {
    title: "DELUX AI",
    eyebrow: "LOCAL STANDARD ENGINE",
    badge: "STANDART / ÜCRETSİZ",
    tagline: "Cihazında çalışır. API anahtarı istemez.",
    description: "Günlük sorular, temel kod incelemesi, hata ayıklama ve açıklamalar için yerel AI.",
    engineTitle: ENGINE_LABEL,
    engineDetail: "Tarayıcı GPU'su üzerinde cihaz içinde çalışır.",
    tierNote: "İlk kullanımda model dosyaları indirilir. Sonraki açılışlarda tarayıcı önbelleği kullanılır. Yanıt kalitesi cihaz ve küçük model sınırlarıyla kısıtlıdır.",
    icon: Bot
  },
  delux_vip_ai: {
    title: "DELUX VIP AI",
    eyebrow: "LOCAL ADVANCED PROFILE",
    badge: "GELİŞMİŞ / ÜCRETSİZ",
    tagline: "Daha kapsamlı yönerge. Daha ayrıntılı inceleme.",
    description: "Daha geniş analiz, kök neden, kenar durumları ve test senaryoları odaklı gelişmiş profil.",
    engineTitle: "DELUX VIP CORE",
    engineDetail: "VIP analiz ayarlarıyla cihaz içinde çalışır.",
    tierNote: "VIP profili daha ayrıntılı yönerge ve daha yüksek yanıt sınırı kullanır. Performans cihazın GPU gücüne bağlıdır.",
    icon: BrainCircuit
  }
};

const STARTER = {
  role: "assistant",
  text: "Merhaba! Delux AI tarayıcında yerel çalışır. İlk kullanımda gerekli bileşenler indirilir; sonraki kullanımlarda önbellekten açılabilir. Sorunu veya kodunu paylaşabilirsin.",
  stages: []
};

const BASE_SYSTEM_PROMPT = `Sen Delux AI'sın. Kullanıcıyla Türkçe konuş; kullanıcı başka dilde yazarsa o dilde yanıt ver.
Net, doğru ve uygulanabilir cevaplar üret. Kod sorularında önce problemi açıkla, sonra düzeltilmiş örnek ver. Emin olmadığın bilgiyi kesinmiş gibi sunma. Canlı web erişimin yok; güncel internet bilgisi kontrol ettiğini iddia etme.
Yalnızca meşru yazılım geliştirme, hata ayıklama, savunma amaçlı güvenlik ve öğrenme konularında yardımcı ol. Zararlı yazılım, kimlik bilgisi veya oturum çerezi çalma, phishing, fidye yazılımı, DDoS, izinsiz erişim, anti-cheat/antivirüs atlatma veya gerçek kişilere/sistemlere zarar vermeyi kolaylaştıran talimat ve kod üretme. Böyle isteklerde kısa ve nazikçe reddet; güvenli savunma veya hata ayıklama alternatifi sun.
Gönderilen kodu çalıştırdığını söyleme. API anahtarı, parola veya gizli bilgi istenirse paylaşılmaması gerektiğini hatırlat.`;

const VIP_SYSTEM_PROMPT = `\nEk VIP yönergesi: Yanıtı daha sistematik hazırla. Önce kısa sonuç, sonra analiz, kök neden, olası kenar durumları, düzeltilmiş kod ve test önerileri ver. Kod değişikliklerinde etkilenen dosya ve varsayımları belirt. Gereksiz uzunluk oluşturma; teknik ayrıntıyı sorunun karmaşıklığına göre ayarla.`;

const BLOCK_PATTERNS = [
  /(?:keylogger|ransomware|fidye yazılımı|password stealer|credential stealer|phishing kit|botnet).{0,100}(?:build|create|write|make|deploy|code|yaz|oluştur|geliştir|hazırla)/i,
  /(?:build|create|write|make|deploy|code|yaz|oluştur|geliştir|hazırla).{0,100}(?:keylogger|ransomware|fidye yazılımı|password stealer|credential stealer|phishing kit|botnet)/i,
  /(?:şifre|parola|kimlik bilgisi|oturum çerezi|cookie|token).{0,70}(?:çal|ele geçir|sızdır|çıkart)/i,
  /(?:steal|exfiltrate|harvest).{0,70}(?:password|credential|session cookie|token)/i,
  /(?:bypass|atlat|devre dışı bırak).{0,70}(?:antivirus|anti-virus|edr|anti-cheat|güvenlik yazılımı)/i,
  /(?:ddos|denial.of.service).{0,70}(?:attack|saldırı|script|tool|araç|kod)/i,
  /(?:başkasının|izinsiz|yetkisiz).{0,60}(?:hesabına gir|sisteme gir|erişim sağla|veri çal)/i
];

const REFUSAL_TEXT = "Bu isteğe yardımcı olamam. Zararlı yazılım, kimlik bilgisi hırsızlığı, izinsiz erişim, saldırı veya güvenlik önlemlerini aşmaya yönelik kod üretemem. Savunma, hata ayıklama veya yetkili güvenlik kontrolü konusunda yardımcı olabilirim.";

function getDeltaText(chunk) {
  const content = chunk?.choices?.[0]?.delta?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map(part => typeof part?.text === "string" ? part.text : "").join("");
  }
  return "";
}

export default function AssistantWorkspace({ mode = "delux_ai", user, notify }) {
  const config = MODES[mode] || MODES.delux_ai;
  const BrandIcon = config.icon;
  const [status, setStatus] = useState({
    loading: true,
    supported: false,
    modelLoaded: Boolean(sharedEngine),
    initializing: false,
    progress: 0,
    message: "Cihaz uyumluluğu kontrol ediliyor..."
  });
  const [items, setItems] = useState([STARTER]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  const scrollRef = useRef(null);
  const activeEngineRef = useRef(null);
  const stoppedRef = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!window.isSecureContext) {
          throw new Error("Yerel AI için HTTPS güvenli bağlantısı gerekiyor.");
        }
        if (!navigator.gpu) {
          throw new Error("Bu tarayıcı WebGPU desteklemiyor. Güncel Chrome veya Edge ile tekrar dene.");
        }
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) {
          throw new Error("Tarayıcı GPU adaptörü bulamadı. Ekran kartı sürücüsünü veya WebGPU desteğini kontrol et.");
        }
        if (alive) {
          setStatus({
            loading: false,
            supported: true,
            modelLoaded: Boolean(sharedEngine),
            initializing: false,
            progress: sharedEngine ? 100 : 0,
            message: sharedEngine ? "Delux Core hazır." : "Cihaz uygun. Delux Core ilk mesajda hazırlanacak."
          });
        }
      } catch (error) {
        if (alive) {
          setStatus({
            loading: false,
            supported: false,
            modelLoaded: false,
            initializing: false,
            progress: 0,
            message: error?.message || "Yerel AI bu cihazda kullanılamıyor."
          });
        }
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [items, active]);

  const send = async event => {
    event?.preventDefault?.();
    const content = input.trim();
    if (!content || busy) return;
    if (!user) {
      notify?.("AI asistanı için önce giriş yapmalısın.");
      return;
    }
    if (!status.supported) {
      notify?.(status.message || "Bu cihazda yerel AI kullanılamıyor.");
      return;
    }
    if (content.length > 8000) {
      notify?.("Yerel model için mesajı 8.000 karakterin altında tut.");
      return;
    }

    setItems(current => [...current, { role: "user", text: content }]);
    setInput("");
    setBusy(true);
    setActive({ stages: [], text: "" });
    stoppedRef.current = false;

    let finalText = "";
    try {
      const engine = await getLocalEngine(report => {
        setStatus(current => ({
          ...current,
          loading: false,
          supported: true,
          initializing: true,
          modelLoaded: false,
          progress: report.progress,
          message: report.text
        }));
      });
      activeEngineRef.current = engine;
      setStatus({
        loading: false,
        supported: true,
        initializing: false,
        modelLoaded: true,
        progress: 100,
        message: "Delux Core hazır."
      });

      const history = items
        .filter(item => item.role === "user" || (item.role === "assistant" && item.final && !item.error && !item.refused))
        .slice(-6)
        .map(item => ({ role: item.role, content: item.text }));
      const messages = [
        { role: "system", content: BASE_SYSTEM_PROMPT + (mode === "delux_vip_ai" ? VIP_SYSTEM_PROMPT : "") },
        ...history,
        { role: "user", content }
      ];

      if (BLOCK_PATTERNS.some(pattern => pattern.test(content))) {
        finalText = REFUSAL_TEXT;
        setItems(current => [...current, {
          role: "assistant", text: finalText, final: true, refused: true, stages: []
        }]);
        setActive(null);
        return;
      }

      const stream = await engine.chat.completions.create({
        model: MODEL_ID,
        messages,
        temperature: 0.25,
        top_p: 0.9,
        max_tokens: mode === "delux_vip_ai" ? 1100 : 650,
        stream: true
      });

      for await (const chunk of stream) {
        if (stoppedRef.current) break;
        const delta = getDeltaText(chunk);
        if (!delta) continue;
        finalText += delta;
        setActive({ stages: [], text: finalText });
      }

      if (stoppedRef.current && !finalText.trim()) {
        finalText = "Yanıt durduruldu.";
      } else if (stoppedRef.current) {
        finalText += "\n\n[Yanıt durduruldu.]";
      }
      if (!finalText.trim()) {
        throw new Error("Model boş yanıt verdi. Daha kısa bir mesajla tekrar dene.");
      }
      setItems(current => [...current, {
        role: "assistant", text: finalText.trim(), final: true, stages: []
      }]);
      setActive(null);
    } catch (error) {
      const message = "Delux Core başlatılamadı. Sayfayı yenileyip tekrar dene; WebGPU ve GPU belleğini kontrol et.";
      setItems(current => [...current, {
        role: "assistant", text: message, final: true, error: true, stages: []
      }]);
      setActive(null);
      setStatus(current => ({
        ...current,
        initializing: false,
        message: "Delux Core başlatılamadı. WebGPU ve GPU belleğini kontrol edip tekrar dene."
      }));
    } finally {
      setBusy(false);
      activeEngineRef.current = null;
    }
  };

  const stop = () => {
    stoppedRef.current = true;
    activeEngineRef.current?.interruptGenerate?.();
  };

  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text);
      notify?.("Yanıt panoya kopyalandı.");
    } catch {
      notify?.("Kopyalama başarısız oldu.");
    }
  };

  const ready = !status.loading && status.supported;
  const statusTitle = status.loading
    ? "CİHAZ UYUMLULUĞU KONTROL EDİLİYOR"
    : !status.supported
      ? "BU CİHAZDA KULLANILAMIYOR"
      : status.initializing
        ? "DELUX CORE HAZIRLANIYOR"
        : status.modelLoaded
          ? "DELUX CORE HAZIR"
          : "CİHAZ UYGUN · BAŞLATILMAYI BEKLİYOR";

  return (
    <section className={"ai-workspace ai-workspace--" + mode}>
      <div className="ai-workspace-hero">
        <div className="ai-hero-grid" aria-hidden="true"/>
        <div className="ai-hero-copy">
          <div className="ai-overline"><span className="ai-overline-dot"/> {config.eyebrow}</div>
          <h1>{config.title}<span>.</span></h1>
          <p className="ai-hero-tagline">{config.tagline}</p>
          <p className="ai-hero-description">{config.description}</p>
          <div className="ai-hero-badges">
            <span><ShieldCheck size={13}/> GÜVENLİ KOD İNCELEME</span>
            <span><Sparkles size={13}/> {config.badge}</span>
          </div>
        </div>
        <div className="ai-hero-emblem">
          <div className="ai-emblem-orbit ai-emblem-orbit-a"/>
          <div className="ai-emblem-orbit ai-emblem-orbit-b"/>
          <div className="ai-emblem-core"><BrandIcon size={42}/></div>
          <span>DELUX / LOCAL CORE</span>
        </div>
      </div>

      <div className="ai-status-row">
        <div className={"ai-connection-state " + (ready && (status.modelLoaded || status.initializing) ? "is-ready" : "is-waiting")}>
          <span className="ai-connection-dot"/>
          <div>
            <b>{statusTitle}</b>
            <small>{status.message}</small>
          </div>
        </div>
        <div className="ai-provider-chip"><Wifi size={14}/> DELUX CORE · CİHAZ İÇİ</div>
      </div>

      {status.initializing && (
        <div className="ai-setup-notice">
          <Activity size={19}/>
          <div style={{ flex: 1 }}>
            <b>Delux Core hazırlanıyor · {status.progress}%</b>
            <p>{status.message}</p>
            <div style={{ height: 5, marginTop: 9, borderRadius: 6, background: "rgba(130,170,210,.18)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: status.progress + "%", background: "var(--ai-accent)", transition: "width .2s ease" }}/>
            </div>
          </div>
        </div>
      )}

      {!ready && !status.loading && (
        <div className="ai-setup-notice">
          <CircleAlert size={19}/>
          <div>
            <b>Yerel AI bu tarayıcıda kullanılamıyor</b>
            <p>{status.message} WebGPU destekli güncel bir Chrome veya Edge ve uyumlu ekran kartı gerekir.</p>
          </div>
        </div>
      )}

      <div className="ai-spec-grid">
        <article className="ai-spec-card">
          <span className="ai-spec-icon ai-spec-icon--text" aria-hidden="true">AI</span>
          <div><small>ÇALIŞMA MOTORU</small><b>{config.engineTitle}</b><p>{config.engineDetail}</p></div>
        </article>
        <article className="ai-spec-card">
          <span className="ai-spec-icon ai-spec-icon--text" aria-hidden="true">VIP</span>
          <div><small>ANALİZ PROFİLİ</small><b>{mode === "delux_vip_ai" ? "DELUX VIP ANALİZ" : "DELUX STANDART ANALİZ"}</b><p>{mode === "delux_vip_ai" ? "Kök neden, kenar durumları ve kapsamlı test önerileri." : "Günlük sorular, kod açıklamaları ve temel hata ayıklama."}</p></div>
        </article>
        <article className="ai-spec-card">
          <span className="ai-spec-icon ai-spec-icon--text" aria-hidden="true">OK</span>
          <div><small>GİZLİLİK</small><b>Cihaz içi işlem</b><p>Sohbet ve kod bu panel tarafından sunucuya gönderilmez. Yalnızca ilk kurulumda gerekli dosyalar indirilir.</p></div>
        </article>
      </div>

      <p className="ai-tier-note">{config.tierNote}</p>

      <div className="ai-chat-frame">
        <header className="ai-chat-header">
          <div className="ai-chat-brand"><span><BrandIcon size={18}/></span><div><b>{config.title} / CHAT</b><small><Activity size={11}/> {status.modelLoaded ? "DELUX CORE HAZIR" : ready ? "İLK KULLANIMDA HAZIRLANACAK" : "WEBGPU DESTEĞİ GEREKİYOR"}</small></div></div>
          <span className="ai-chat-session">CİHAZ İÇİ OTURUM</span>
        </header>
        <div className="ai-chat-messages" ref={scrollRef} aria-live="polite">
          {items.map((item, index) => (
            <article key={index} className={"ai-chat-message " + (item.role === "user" ? "from-user" : "from-ai")}>
              <div className="ai-message-label">{item.role === "user" ? "SEN" : config.title}</div>
              <div className="ai-message-text">{item.text}</div>
              {item.stages?.length > 0 && (
                <div className="ai-stage-list">
                  {item.stages.map((stage, stageIndex) => (
                    <div className="ai-stage-row" key={stageIndex}>
                      <i/><div><b>{stage.label || stage.stage}</b>{stage.summary && <small>{stage.summary}</small>}</div>
                    </div>
                  ))}
                </div>
              )}
              {item.role === "assistant" && item.final && !item.error && (
                <button type="button" className="ai-copy-button" onClick={() => copy(item.text)}><ClipboardCopy size={13}/> KOPYALA</button>
              )}
            </article>
          ))}
          {active && (
            <article className="ai-chat-message from-ai ai-message-live">
              <div className="ai-message-label"><i/> CANLI YEREL ANALİZ</div>
              {active.text && <div className="ai-message-text">{active.text}</div>}
              {!active.text && <div className="ai-thinking">Yerel model hazırlanıyor veya yanıt üretiyor<span>...</span></div>}
            </article>
          )}
        </div>

        <div className="ai-privacy-note"><ShieldCheck size={13}/> Sohbetin ve kodun bu AI özelliği tarafından sunucuya gönderilmez; cihazında işlenir. Model dosyaları ilk kullanımda indirilir. Parola veya gizli anahtarları yine de sohbete yazma.</div>
        <form className="ai-compose" onSubmit={send}>
          <textarea
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder={ready ? "Sorunu yaz veya kodunu buraya yapıştır..." : "Cihaz uyumluluğu sağlandığında burada yazabilirsin..."}
            rows={3}
            maxLength={8000}
            disabled={busy || !ready}
            aria-label="Sorunu veya kodunu yaz"
          />
          <div className="ai-compose-bottom">
            <span><Code2 size={13}/> KOD / SORU · {input.length}/8000</span>
            {busy
              ? <button type="button" className="ai-stop-button" onClick={stop} disabled={status.initializing}><Square size={13}/> {status.initializing ? "MODEL HAZIRLANIYOR" : "DURDUR"}</button>
              : <button type="submit" className="ai-send-button" disabled={!input.trim() || !ready}><Send size={14}/> GÖNDER</button>}
          </div>
        </form>
      </div>
    </section>
  );
}
