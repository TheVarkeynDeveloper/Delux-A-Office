import React, { useEffect, useRef, useState } from "react";
import { Bot, Code2, Copy, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import "./ai-assistant.css";

const STARTER = {
  role: "assistant",
  text: "Merhaba! Kodunu buraya yapıştırabilir veya teknik sorunu yazabilirsin. Üç uzman rolü isteği inceler, güvenlik kontrolünden geçirir ve ortak yanıt üretir. Kodların çalıştırılmaz.",
  stages: []
};

export default function DeluxAssistant({ user, apiBase, notify }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [items, setItems] = useState([STARTER]);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 80);
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [open, items, active]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = async (event) => {
    event?.preventDefault?.();
    const content = input.trim();
    if (!content || busy) return;
    if (!user) {
      notify?.("AI asistanı için önce giriş yapmalısın.");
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

    let seenStages = [];
    try {
      const response = await fetch(apiBase + "/api/v1/assistant/chat", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "Accept": "text/event-stream" },
        body: JSON.stringify({ messages: nextHistory }),
        signal: controller.signal
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.detail || "Asistan bağlantısı kurulamadı.");
      }
      if (!response.body) throw new Error("Tarayıcı canlı yanıt akışını desteklemiyor.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finalText = "";
      let wasRefused = false;
      let streamError = "";

      const handleFrame = (frame) => {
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
          wasRefused = true;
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
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          handleFrame(frame);
        }
        if (done) break;
      }
      if (buffer.trim()) handleFrame(buffer);

      if (streamError) throw new Error(streamError);
      const answer = finalText.trim();
      if (!answer) throw new Error("Asistan tamamlandı ancak yanıt metni alınamadı.");
      setItems(current => [...current, {
        role: "assistant", text: answer, final: true,
        refused: wasRefused, stages: seenStages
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

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      notify?.("Yanıt panoya kopyalandı.");
    } catch {
      notify?.("Kopyalama başarısız oldu.");
    }
  };

  return (
    <>
      <button
        type="button"
        className={"delux-ai-launcher" + (open ? " is-open" : "")}
        onClick={() => setOpen(value => !value)}
        aria-label={open ? "DELUX AI penceresini kapat" : "DELUX AI asistanını aç"}
      >
        {open ? <X size={20}/> : <Bot size={21}/>}
        <span>DELUX AI</span>
        <i/>
      </button>

      {open && (
        <section className="delux-ai-panel" role="dialog" aria-label="DELUX AI asistanı">
          <header className="delux-ai-head">
            <div className="delux-ai-brand-icon"><Sparkles size={19}/></div>
            <div className="delux-ai-head-copy">
              <b>DELUX <em>AI</em></b>
              <small><i/> 3 UZMAN ROL · SON GÜVENLİK KONTROLÜ</small>
            </div>
            <button type="button" className="delux-ai-close" onClick={() => setOpen(false)} aria-label="Kapat"><X size={18}/></button>
          </header>

          <div className="delux-ai-intro">
            <span><ShieldCheck size={14}/> GÜVENLİ KOD İNCELEME</span>
            <p>Kod çalıştırılmaz. Zararlı veya izinsiz işlemlere yardımcı olunmaz.</p>
          </div>

          <div className="delux-ai-messages" ref={scrollRef} aria-live="polite">
            {items.map((item, index) => (
              <article key={index} className={"delux-ai-message " + (item.role === "user" ? "from-user" : "from-ai")}>
                <div className="delux-ai-message-role">{item.role === "user" ? "SEN" : "DELUX AI"}</div>
                <div className="delux-ai-message-text">{item.text}</div>
                {item.stages?.length > 0 && (
                  <div className="delux-ai-stages">
                    {item.stages.map((stage, stageIndex) => (
                      <div className="delux-ai-stage" key={stageIndex}>
                        <span className="delux-ai-stage-dot"/>
                        <div><b>{stage.label || stage.stage}</b>{stage.summary && <p>{stage.summary}</p>}</div>
                      </div>
                    ))}
                  </div>
                )}
                {item.role === "assistant" && item.final && !item.error && (
                  <button type="button" className="delux-ai-copy" onClick={() => copy(item.text)}><Copy size={13}/> KOPYALA</button>
                )}
              </article>
            ))}
            {active && (
              <article className="delux-ai-message from-ai is-live">
                <div className="delux-ai-message-role"><i/> CANLI UZMAN OTURUMU</div>
                {active.stages?.map((stage, index) => (
                  <div className="delux-ai-stage" key={index}>
                    <span className="delux-ai-stage-dot"/>
                    <div><b>{stage.label || stage.stage}</b>{stage.summary && <p>{stage.summary}</p>}</div>
                  </div>
                ))}
                {active.text && <div className="delux-ai-message-text">{active.text}</div>}
                {!active.text && <div className="delux-ai-thinking">Uzmanlar sırayla değerlendiriyor<span>...</span></div>}
              </article>
            )}
          </div>

          <div className="delux-ai-disclaimer">Şifre, API anahtarı veya kişisel veri yapıştırma. Sohbet geçmişi bu pencerede geçici tutulur; kod sunucuda çalıştırılmaz.</div>

          <form className="delux-ai-compose" onSubmit={send}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={event => setInput(event.target.value)}
              placeholder="Sorunu yaz veya kodunu buraya yapıştır..."
              rows={3}
              maxLength={12000}
              disabled={busy}
              aria-label="Sorunu veya kodunu yaz"
            />
            <div className="delux-ai-compose-bottom">
              <span><Code2 size={13}/> KOD / SORU · {input.length}/12000</span>
              {busy ? (
                <button type="button" className="delux-ai-stop" onClick={stop}>DURDUR</button>
              ) : (
                <button type="submit" className="delux-ai-send" disabled={!input.trim()}><Send size={15}/> GÖNDER</button>
              )}
            </div>
          </form>
        </section>
      )}
    </>
  );
}
