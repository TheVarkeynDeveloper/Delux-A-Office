import React, { useEffect, useRef, useState } from "react";
import {
  Activity, Bot, BrainCircuit, CheckCircle2, CircleAlert, ClipboardCopy,
  Code2, Cpu, LockKeyhole, Send, ShieldCheck, Sparkles, Square, Wifi
} from "lucide-react";
import "./assistant-workspace.css";

const MODES = {
  delux_ai: {
    title: "DELUX AI",
    eyebrow: "STANDARD ANALYSIS ENGINE",
    badge: "STANDART / ÜCRETSİZ",
    tagline: "VIP AI'dan 20 Kat Yavaştır. Fakat İşlevsiz Değildir.",
    description: "Günlük sorular ve temel-orta seviye kod incelemeleri için ücretsiz kod odaklı model.",
    model: "Flint 1.1 · Free",
    modelDetail: "Kod ajanları ve hata ayıklama için tasarlanmış açık model.",
    tierNote: "20 kat ifadesi hedeflenen ürün farkıdır; gerçek yanıt süresi model ve sağlayıcı yoğunluğuna göre değişir.",
    icon: Bot,
    features: [
      ["Kod inceleme", "Hata bulma ve düzeltme önerileri"],
      ["Günlük destek", "Kısa teknik sorular ve açıklamalar"],
      ["Ücretsiz model", "Yalnızca :free model kimliği"]
    ]
  },
  delux_vip_ai: {
    title: "DELUX VIP AI",
    eyebrow: "ADVANCED REASONING ENGINE",
    badge: "GELİŞMİŞ / ÜCRETSİZ",
    tagline: "Daha Geniş Analiz. Daha Ayrıntılı Kod Raporu.",
    description: "Daha kapsamlı akıl yürütme profiliyle karmaşık kodları, hata nedenlerini ve test senaryolarını ayrıntılı inceler.",
    model: "Nemotron 3 Ultra · Free",
    modelDetail: "Çok adımlı akıl yürütme ve kod ajanları için büyük açık model.",
    tierNote: "En hızlı model veya %100 hatasız sonuç garantisi değildir. Kod çalıştırılmaz; öneriler test edilmelidir.",
    icon: BrainCircuit,
    features: [
      ["Derin analiz", "Kök neden ve kenar durumları"],
      ["Geniş rapor", "Düzeltme, uyumluluk ve test önerileri"],
      ["Ücretsiz model", "Yalnızca :free model kimliği"]
    ]
  }
};

const STARTER = {
  role: "assistant",
  text: "Merhaba! Sorunu anlat veya kodunu paylaş. İstek analiz edilir, güvenlik ve kalite kontrolünden geçirilir. Kodların sunucuda çalıştırılmaz.",
  stages: []
};

export default function AssistantWorkspace({ mode = "delux_ai", user, apiBase, notify }) {
  const config = MODES[mode] || MODES.delux_ai;
  const BrandIcon = config.icon;
  const [status, setStatus] = useState({ loading: true, configured: false, message: "Bağlantı durumu kontrol ediliyor..." });
  const [items, setItems] = useState([STARTER]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    fetch(apiBase + "/api/v1/assistant/status?mode=" + encodeURIComponent(mode), {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "AI durum bilgisi alınamadı.");
      if (alive) setStatus({ loading: false, ...data });
    }).catch(error => {
      if (alive && error?.name !== "AbortError") {
        setStatus({ loading: false, configured: false, message: error?.message || "AI durum bilgisi alınamadı." });
      }
    });
    return () => {
      alive = false;
      controller.abort();
    };
  }, [apiBase, mode]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [items, active]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = async event => {
    event?.preventDefault?.();
    const content = input.trim();
    if (!content || busy) return;
    if (!user) {
      notify?.("AI asistanı için önce giriş yapmalısın.");
      return;
    }
    if (!status.configured) {
      notify?.("Ücretsiz AI sağlayıcısı henüz Render'a bağlanmadı.");
      return;
    }

    const history = items
      .filter(item => item.role === "user" || (item.role === "assistant" && item.final && !item.error && !item.refused))
      .slice(-10)
      .map(item => ({ role: item.role, content: item.text }));
    const nextHistory = [...history, { role: "user", content }];
    setItems(current => [...current, { role: "user", text: content }]);
    setInput("");
    setBusy(true);
    setActive({ stages: [], text: "" });

    const controller = new AbortController();
    abortRef.current = controller;
    const seenStages = [];
    let finalText = "";
    let refused = false;
    let streamError = "";

    try {
      const response = await fetch(apiBase + "/api/v1/assistant/chat", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
        body: JSON.stringify({ mode, messages: nextHistory }),
        signal: controller.signal
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "AI bağlantısı kurulamadı.");
      }
      if (!response.body) throw new Error("Tarayıcı canlı yanıt akışını desteklemiyor.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleFrame = frame => {
        const dataLine = frame.split(/\r?\n/).find(line => line.startsWith("data:"));
        if (!dataLine) return;
        let payload;
        try { payload = JSON.parse(dataLine.slice(5).trim()); }
        catch { return; }

        if (payload.type === "stage") {
          seenStages.push(payload);
          setActive(current => ({
            ...(current || { text: "" }),
            stages: [...(current?.stages || []), payload]
          }));
        } else if (payload.type === "token") {
          finalText += payload.text || "";
          setActive(current => ({ ...(current || { stages: [] }), text: finalText }));
        } else if (payload.type === "refusal") {
          refused = true;
          finalText = payload.message || "Bu isteğe yardımcı olamam.";
          setActive(current => ({ ...(current || { stages: [] }), text: finalText, refused: true }));
        } else if (payload.type === "error") {
          streamError = payload.message || "AI yanıtı alınamadı.";
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
        let boundary;
        while ((boundary = buffer.indexOf("\n\n")) >= 0) {
          handleFrame(buffer.slice(0, boundary));
          buffer = buffer.slice(boundary + 2);
        }
        if (done) break;
      }
      if (buffer.trim()) handleFrame(buffer);

      if (streamError) throw new Error(streamError);
      const answer = finalText.trim();
      if (!answer) throw new Error("Asistan yanıt metni üretmedi. Tekrar deneyebilirsin.");
      setItems(current => [...current, {
        role: "assistant",
        text: answer,
        final: true,
        refused,
        stages: seenStages
      }]);
      setActive(null);
    } catch (error) {
      const message = error?.name === "AbortError" ? "Yanıt durduruldu." : (error?.message || "Beklenmeyen bağlantı hatası.");
      setItems(current => [...current, { role: "assistant", text: message, final: true, error: true, stages: seenStages }]);
      setActive(null);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const stop = () => abortRef.current?.abort();

  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text);
      notify?.("Yanıt panoya kopyalandı.");
    } catch {
      notify?.("Kopyalama başarısız oldu.");
    }
  };

  const ready = !status.loading && status.configured;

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
          <span>DELUX / CORE</span>
        </div>
      </div>

      <div className="ai-status-row">
        <div className={"ai-connection-state " + (ready ? "is-ready" : "is-waiting")}>
          <span className="ai-connection-dot"/>
          <div>
            <b>{status.loading ? "BAĞLANTI KONTROL EDİLİYOR" : ready ? "ÜCRETSİZ MODEL HAZIR" : "MODEL BAĞLANTISI EKSİK"}</b>
            <small>{status.loading ? "Sağlayıcı durumu okunuyor." : ready ? (status.model || config.model) : (status.message || "Render ortam ayarı gerekiyor.")}</small>
          </div>
        </div>
        <div className="ai-provider-chip"><Wifi size={14}/> OPENROUTER FREE</div>
      </div>

      {!ready && !status.loading && (
        <div className="ai-setup-notice">
          <CircleAlert size={19}/>
          <div>
            <b>AI motoru henüz yanıt üretemiyor</b>
            <p>Site sahibinin ücretsiz OpenRouter anahtarını Render API servisinin Environment bölümüne eklemesi gerekiyor. Anahtar tarayıcıya veya GitHub'a konulmaz.</p>
          </div>
        </div>
      )}

      <div className="ai-spec-grid">
        <article className="ai-spec-card">
          <span className="ai-spec-icon"><Cpu size={17}/></span>
          <div><small>MODEL</small><b>{config.model}</b><p>{config.modelDetail}</p></div>
        </article>
        <article className="ai-spec-card">
          <span className="ai-spec-icon"><Code2 size={17}/></span>
          <div><small>ANALİZ PROFİLİ</small><b>{mode === "delux_vip_ai" ? "Geniş kapsamlı inceleme" : "Standart kod inceleme"}</b><p>{mode === "delux_vip_ai" ? "Kök neden, kenar durumları ve test senaryoları." : "Temel hata bulma ve düzeltme önerileri."}</p></div>
        </article>
        <article className="ai-spec-card">
          <span className="ai-spec-icon"><LockKeyhole size={17}/></span>
          <div><small>ÜCRET POLİTİKASI</small><b>Yalnızca ücretsiz model</b><p>Model kimliği :free değilse istek engellenir; ücretli yedek yoktur.</p></div>
        </article>
      </div>

      <p className="ai-tier-note">{config.tierNote}</p>

      <div className="ai-chat-frame">
        <header className="ai-chat-header">
          <div className="ai-chat-brand"><span><BrandIcon size={18}/></span><div><b>{config.title} / CHAT</b><small><Activity size={11}/> {ready ? "MODEL BAĞLI" : "KURULUM BEKLENİYOR"}</small></div></div>
          <span className="ai-chat-session">GÜVENLİ OTURUM</span>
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
              <div className="ai-message-label"><i/> CANLI ANALİZ</div>
              {active.stages?.map((stage, index) => (
                <div className="ai-stage-row" key={index}><i/><div><b>{stage.label || stage.stage}</b>{stage.summary && <small>{stage.summary}</small>}</div></div>
              ))}
              {active.text && <div className="ai-message-text">{active.text}</div>}
              {!active.text && <div className="ai-thinking">Analiz motoru çalışıyor<span>...</span></div>}
            </article>
          )}
        </div>

        <div className="ai-privacy-note"><ShieldCheck size={13}/> Şifre, API anahtarı veya özel kullanıcı verisi gönderme. Sağlayıcı isteği işler; kod sunucuda çalıştırılmaz ve bu özellik tarafından kalıcı kaydedilmez. Canlı web araması bu sürümde bağlı değildir.</div>
        <form className="ai-compose" onSubmit={send}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder={ready ? "Sorunu yaz veya kodunu buraya yapıştır..." : "Ücretsiz model bağlantısı tamamlanınca burada yazabilirsin..."}
            rows={3}
            maxLength={12000}
            disabled={busy || !ready}
            aria-label="Sorunu veya kodunu yaz"
          />
          <div className="ai-compose-bottom">
            <span><Code2 size={13}/> KOD / SORU · {input.length}/12000</span>
            {busy
              ? <button type="button" className="ai-stop-button" onClick={stop}><Square size={13}/> DURDUR</button>
              : <button type="submit" className="ai-send-button" disabled={!input.trim() || !ready}><Send size={14}/> GÖNDER</button>}
          </div>
        </form>
      </div>
    </section>
  );
}
