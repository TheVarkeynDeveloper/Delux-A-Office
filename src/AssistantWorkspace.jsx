import React, { useEffect, useRef, useState } from "react";
import {
  Activity, Bot, BrainCircuit, CircleAlert, ClipboardCopy,
  Code2, Send, ShieldCheck, Sparkles, Square, Wifi
} from "lucide-react";
import "./assistant-workspace.css";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "https://deluxhacktools-api.onrender.com").replace(/\/+$/, "");

const MODES = {
  delux_ai: {
    title: "DELUX AI",
    eyebrow: "CLOUD ASSISTANT",
    badge: "STANDART",
    tagline: "GPU gerektirmeyen, sunucu üzerinden çalışan AI.",
    description: "Günlük sorular, kod incelemesi, hata ayıklama ve açıklamalar için Delux AI.",
    engineTitle: "DELUX CORE",
    engineDetail: "Delux sunucusu üzerinden güvenli bağlantı.",
    tierNote: "İşlem sunucu tarafında yapılır. Cihazında WebGPU veya özel ekran kartı gerekmez. İnternet bağlantısı gerekir.",
    icon: Bot
  },
  delux_vip_ai: {
    title: "DELUX VIP AI",
    eyebrow: "ADVANCED CLOUD PROFILE",
    badge: "VIP ANALİZ",
    tagline: "Daha kapsamlı inceleme ve ayrıntılı yanıt profili.",
    description: "Kök neden, kenar durumları, düzeltmeler ve test önerileri odaklı gelişmiş analiz.",
    engineTitle: "DELUX VIP CORE",
    engineDetail: "VIP analiz profiliyle sunucu üzerinden çalışır.",
    tierNote: "VIP profili daha ayrıntılı yanıt yönergesi kullanır. Ayrı bir model veya sınırsız hizmet garantisi değildir.",
    icon: BrainCircuit
  }
};

const STARTER = {
  role: "assistant",
  text: "Merhaba! Delux AI artık cihazının ekran kartını kullanmadan, sunucu üzerinden çalışır. Sorunu veya kodunu paylaşabilirsin. Parola ve API anahtarı gibi gizli bilgileri gönderme.",
  stages: []
};

function parseSseBlock(block) {
  const data = block
    .split("\n")
    .filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).trimStart())
    .join("\n");
  if (!data) return null;
  try { return JSON.parse(data); } catch { return null; }
}

async function readEventStream(response, onEvent, signal) {
  if (!response.body?.getReader) {
    const text = await response.text();
    text.split(/\r?\n\r?\n/).forEach(block => {
      const event = parseSseBlock(block);
      if (event) onEvent(event);
    });
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let boundary = buffer.indexOf("\n\n");
      while (boundary >= 0) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseSseBlock(block);
        if (event) onEvent(event);
        boundary = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      const event = parseSseBlock(buffer);
      if (event) onEvent(event);
    }
  } finally {
    reader.releaseLock();
  }
}

function buildMessages(items, latest) {
  const list = [
    ...items
      .filter(item => item.role === "user" || (item.role === "assistant" && item.final && !item.error))
      .map(item => ({ role: item.role, content: item.text })),
    { role: "user", content: latest }
  ].slice(-12);

  let total = list.reduce((sum, item) => sum + item.content.length, 0);
  while (list.length > 1 && total > 21000) {
    total -= list.shift().content.length;
  }
  return list;
}

export default function AssistantWorkspace({ mode = "delux_ai", user, notify }) {
  const config = MODES[mode] || MODES.delux_ai;
  const BrandIcon = config.icon;
  const [status, setStatus] = useState({
    loading: true,
    ready: false,
    message: "Delux sunucusuna bağlanılıyor..."
  });
  const [items, setItems] = useState([STARTER]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  const scrollRef = useRef(null);
  const requestRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    setStatus({ loading: true, ready: false, message: "Delux sunucusuna bağlanılıyor..." });

    (async () => {
      try {
        const response = await fetch(
          API_BASE + "/api/v1/assistant/status?mode=" + encodeURIComponent(mode),
          {
            credentials: "include",
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal: controller.signal
          }
        );
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          const message = response.status === 401
            ? "Oturum doğrulanamadı. Hesabından çıkış yapıp tekrar giriş yap."
            : "Delux AI sunucu durumu alınamadı.";
          throw new Error(message);
        }
        if (data.configured === true) {
          setStatus({
            loading: false,
            ready: true,
            message: data.message || "Ücretsiz Workers AI motoru sunucuda hazır.",
            model: data.model || "@cf/zai-org/glm-4.7-flash",
            provider: data.provider || "Cloudflare Workers AI",
            freeDailyNeurons: data.free_daily_neurons || 10000
          });
        } else {
          setStatus({
            loading: false,
            ready: false,
            message: data.message || "Ücretsiz AI motoru şu anda hazır değil.",
            model: data.model || "@cf/zai-org/glm-4.7-flash",
            provider: data.provider || "Cloudflare Workers AI"
          });
        }
      } catch (error) {
        if (error.name === "AbortError") return;
        setStatus({
          loading: false,
          ready: false,
          message: error.message || "Delux AI sunucusuna ulaşılamadı. Biraz sonra tekrar dene."
        });
      }
    })();

    return () => controller.abort();
  }, [mode, user]);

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
    if (!status.ready) {
      notify?.(status.message || "Delux AI sunucu bağlantısı hazır değil.");
      return;
    }
    if (content.length > 8000) {
      notify?.("Mesajı 8.000 karakterin altında tut.");
      return;
    }

    const messages = buildMessages(items, content);
    if (messages.some(message => message.content.length > 12000)) {
      notify?.("Mesaj uzunluğu sınırı aşıldı.");
      return;
    }

    setItems(current => [...current, { role: "user", text: content }]);
    setInput("");
    setBusy(true);
    setActive({ stages: [], text: "" });

    const controller = new AbortController();
    requestRef.current = controller;
    let finalText = "";
    let refused = false;
    let streamError = "";

    try {
      const response = await fetch(API_BASE + "/api/v1/assistant/chat", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          Accept: "text/event-stream",
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ mode, messages }),
        signal: controller.signal
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        const detail = typeof data.detail === "string" ? data.detail : "";
        if (response.status === 401) {
          throw new Error("Oturum süresi dolmuş. Yeniden giriş yap.");
        }
        throw new Error(detail || "Delux AI isteği başarısız oldu. (" + response.status + ")");
      }

      const stages = [];
      await readEventStream(response, eventData => {
        if (eventData.type === "meta") {
          setStatus(current => ({
            ...current,
            model: eventData.model || current.model,
            provider: eventData.provider || current.provider
          }));
        } else if (eventData.type === "stage") {
          const index = stages.findIndex(stage => stage.stage === eventData.stage);
          const stage = {
            stage: eventData.stage,
            label: eventData.label || "Analiz",
            bot: eventData.bot || eventData.name || eventData.label || "AI uzmanı",
            model: eventData.model || status.model || "",
            summary: eventData.summary || "",
            status: eventData.status || "started"
          };
          if (index >= 0) stages[index] = stage;
          else stages.push(stage);
          setActive({ stages: [...stages], text: finalText });
        } else if (eventData.type === "token") {
          finalText += eventData.text || "";
          setActive({ stages: [...stages], text: finalText });
        } else if (eventData.type === "refusal") {
          refused = true;
          finalText = eventData.message || "Bu isteğe güvenlik nedeniyle yardımcı olamam.";
        } else if (eventData.type === "error") {
          streamError = eventData.message || "Delux AI yanıt üretemedi.";
        }
      }, controller.signal);

      if (streamError) throw new Error(streamError);
      if (finalText.trim()) {
        setItems(current => [...current, {
          role: "assistant",
          text: finalText.trim(),
          final: true,
          refused,
          stages: [...stages]
        }]);
      } else {
        throw new Error("Delux AI boş yanıt verdi. Tekrar deneyebilirsin.");
      }
      setActive(null);
    } catch (error) {
      const wasAborted = error?.name === "AbortError";
      const message = wasAborted
        ? (finalText.trim() ? finalText.trim() + "\n\n[Yanıt durduruldu.]" : "Yanıt durduruldu.")
        : (error?.message || "Delux AI şu anda yanıt veremiyor.");
      setItems(current => [...current, {
        role: "assistant",
        text: message,
        final: true,
        error: !wasAborted,
        stages: []
      }]);
      setActive(null);
      if (!wasAborted) notify?.(message);
    } finally {
      requestRef.current = null;
      setBusy(false);
    }
  };

  const stop = () => requestRef.current?.abort();

  const copy = async text => {
    try {
      await navigator.clipboard.writeText(text);
      notify?.("Yanıt panoya kopyalandı.");
    } catch {
      notify?.("Kopyalama başarısız oldu.");
    }
  };

  const statusTitle = status.loading
    ? "DELUX SUNUCUSUNA BAĞLANILIYOR"
    : status.ready
      ? "ÜCRETSİZ AI MOTORU HAZIR"
      : "SUNUCU AI BAĞLANTISI BEKLENİYOR";
  const liveStage = active?.stages?.find(stage => stage.status === "started");
  const activeBotName = liveStage?.bot || liveStage?.label || "AI ekibi";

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
          <span>DELUX / CLOUD CORE</span>
        </div>
      </div>

      <div className="ai-status-row">
        <div className={"ai-connection-state " + (status.ready ? "is-ready" : "is-waiting")}>
          <span className="ai-connection-dot"/>
          <div>
            <b>{statusTitle}</b>
            <small>{status.message}</small>
          </div>
        </div>
        <div className="ai-provider-chip"><Wifi size={14}/> DELUX CORE · SUNUCU</div>
      </div>

      {!status.loading && !status.ready && (
        <div className="ai-setup-notice">
          <CircleAlert size={19}/>
          <div>
            <b>AI sağlayıcısı hazır değil</b>
            <p>{status.message}</p>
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
          <div><small>GİZLİLİK</small><b>Sunucu üzerinden işlem</b><p>Yanıt üretmek için mesajlar Delux sunucusu üzerinden AI sağlayıcısına iletilir. Sohbet geçmişi bu özellikte kalıcı tutulmaz.</p></div>
        </article>
      </div>

      <p className="ai-tier-note">{config.tierNote}</p>

      <div className="ai-chat-frame">
        <header className="ai-chat-header">
          <div className="ai-chat-brand"><span><BrandIcon size={18}/></span><div><b>{config.title} / CHAT</b><small><Activity size={11}/> {status.ready ? "DELUX CORE HAZIR" : "SUNUCU BAĞLANTISI GEREKİYOR"}</small></div></div>
          <span className="ai-chat-session">{status.model || "CLOUD AI"} · ÜCRETSİZ</span>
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
              <div className="ai-live-agent-banner"><span className="ai-live-agent-pulse" /> ŞU AN ÇALIŞAN BOT: <b>{activeBotName}</b></div>
              {active.stages?.length > 0 && (
                <div className="ai-stage-list">
                  {active.stages.map((stage, stageIndex) => (
                    <div className="ai-stage-row" key={stageIndex}>
                      <i/><div><b>{stage.label || stage.stage}</b>{stage.summary && <small>{stage.summary}</small>}</div>
                    </div>
                  ))}
                </div>
              )}
              {active.text && <div className="ai-message-text">{active.text}</div>}
              {!active.text && <div className="ai-thinking">Delux Core yanıt hazırlıyor<span>...</span></div>}
            </article>
          )}
        </div>

        <div className="ai-privacy-note"><ShieldCheck size={13}/> GPU/WebGPU gerekmez. Mesajların yanıt oluşturmak için sunucu ve seçili AI sağlayıcısına gönderilir; gizli parola, token veya API anahtarı paylaşma.</div>
        <form className="ai-compose" onSubmit={send}>
          <textarea
            value={input}
            onChange={event => setInput(event.target.value)}
            placeholder={status.ready ? "Sorunu yaz veya kodunu buraya yapıştır..." : "Sunucu AI bağlantısı hazır olduğunda burada yazabilirsin..."}
            rows={3}
            maxLength={8000}
            disabled={busy || !status.ready}
            aria-label="Sorunu veya kodunu yaz"
          />
          <div className="ai-compose-bottom">
            <span><Code2 size={13}/> KOD / SORU · {input.length}/8000</span>
            {busy
              ? <button type="button" className="ai-stop-button" onClick={stop}><Square size={13}/> DURDUR</button>
              : <button type="submit" className="ai-send-button" disabled={!input.trim() || !status.ready}><Send size={14}/> GÖNDER</button>}
          </div>
        </form>
      </div>
    </section>
  );
}
