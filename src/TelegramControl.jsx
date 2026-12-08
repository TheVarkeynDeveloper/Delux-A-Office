import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, Bot, Cable, CheckCircle2, ChevronRight, CircleAlert,
  Clock3, Hash, History, LoaderCircle, MessageSquare, Plus, RefreshCw, Search,
  Send, Server, ShieldCheck, Trash2, Users, Wifi, Zap, X
} from "lucide-react";
import "./telegram-control.css";

const QUICK_TEMPLATES = [
  { label: "Karşılama", text: "Merhaba! Bize ulaştığın için teşekkürler. Sana nasıl yardımcı olabiliriz?" },
  { label: "Bilgilendirme", text: "Merhaba, önemli bir bilgilendirme paylaşmak istiyoruz: " },
  { label: "Destek", text: "Destek talebini aldık. En kısa sürede sana dönüş yapacağız." }
];

function explainError(detail) {
  if (Array.isArray(detail)) {
    return detail.map(item => {
      const field = Array.isArray(item.loc) ? item.loc.filter(part => part !== "body").join(".") : "";
      return (field ? field + ": " : "") + (item.msg || "Geçersiz alan");
    }).join(" · ");
  }
  return typeof detail === "string" ? detail : "İşlem tamamlanamadı. Tekrar dene.";
}

export default function TelegramControl({ apiBase, notify }) {
  const [bots, setBots] = useState([]);
  const [selected, setSelected] = useState("");
  const [chats, setChats] = useState([]);
  const [messages, setMessages] = useState([]);
  const [token, setToken] = useState("");
  const [botId, setBotId] = useState("");
  const [introProgress, setIntroProgress] = useState(1);
  const [introDone, setIntroDone] = useState(false);
  const [chatId, setChatId] = useState("");
  const [message, setMessage] = useState("");
  const [chatSearch, setChatSearch] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const [botStatus, setBotStatus] = useState(null);
  const [lastSync, setLastSync] = useState(null);

  const activeBot = bots.find(bot => bot.id === selected);
  const chatCount = chats.length;
  const messageCount = messages.length;

  const request = useCallback(async (path, options = {}) => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 18000);
    let response;
    try {
      response = await fetch(apiBase + path, {
        credentials: "include",
        cache: "no-store",
        ...options,
        signal: controller.signal,
        headers: { ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
      });
    } catch (error) {
      if (controller.signal.aborted) throw new Error("İstek zaman aşımına uğradı. Bağlantıyı yenileyip tekrar dene.");
      throw new Error("Sunucuya ulaşılamadı. İnternet bağlantını veya API durumunu kontrol et.");
    } finally {
      window.clearTimeout(timeout);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(explainError(data.detail));
    return data;
  }, [apiBase]);

  const loadBots = useCallback(async () => {
    const data = await request("/api/v1/telegram/bots");
    const nextBots = data.bots || [];
    setBots(nextBots);
    setSelected(current => current && nextBots.some(bot => bot.id === current) ? current : (nextBots[0]?.id || ""));
    return nextBots;
  }, [request]);

  const loadChats = useCallback(async (botRef) => {
    if (!botRef) { setChats([]); return []; }
    const data = await request("/api/v1/telegram/bots/" + botRef + "/chats");
    setChats(data.chats || []);
    return data.chats || [];
  }, [request]);

  const loadHistory = useCallback(async (botRef) => {
    if (!botRef) { setMessages([]); return []; }
    const data = await request("/api/v1/telegram/bots/" + botRef + "/messages?limit=80");
    setMessages(data.messages || []);
    return data.messages || [];
  }, [request]);

  const checkStatus = useCallback(async (botRef) => {
    if (!botRef) { setBotStatus(null); return null; }
    const data = await request("/api/v1/telegram/bots/" + botRef + "/status");
    setBotStatus(data);
    return data;
  }, [request]);

  const refreshWorkspace = useCallback(async (botRef = selected) => {
    if (!botRef) return;
    const results = await Promise.allSettled([loadChats(botRef), loadHistory(botRef), checkStatus(botRef)]);
    const failed = results.find(item => item.status === "rejected");
    if (failed) setError(failed.reason?.message || "Bazı bilgiler yenilenemedi.");
  }, [selected, loadChats, loadHistory, checkStatus]);

  useEffect(() => {
    let finishTimer;
    const timer = window.setInterval(() => {
      setIntroProgress(current => {
        const next = Math.min(100, current + (current < 35 ? 2 : current < 80 ? 1 : 2));
        if (next >= 100) {
          window.clearInterval(timer);
          finishTimer = window.setTimeout(() => setIntroDone(true), 320);
        }
        return next;
      });
    }, 24);
    return () => { window.clearInterval(timer); window.clearTimeout(finishTimer); };
  }, []);

  useEffect(() => {
    loadBots().catch(e => setError(e.message));
  }, [loadBots]);

  useEffect(() => {
    if (!selected) {
      setChats([]);
      setMessages([]);
      setBotStatus(null);
      return;
    }
    setChats([]);
    setMessages([]);
    setBotStatus(null);
    refreshWorkspace(selected);
  }, [selected, refreshWorkspace]);

  const connectBot = async event => {
    event.preventDefault();
    if (!token.trim()) return;
    setBusy("connect");
    setError("");
    try {
      const payload = { token: token.trim() };
      if (botId.trim()) payload.bot_id = Number(botId.trim());
      const result = await request("/api/v1/telegram/bots", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      setToken("");
      setBotId("");
      setSelected(result.bot.id);
      await loadBots();
      setTab("overview");
      notify?.("Telegram botu güvenli şekilde bağlandı.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const sync = async () => {
    if (!selected) return;
    setBusy("sync");
    setError("");
    try {
      const data = await request("/api/v1/telegram/bots/" + selected + "/sync", {
        method: "POST",
        body: "{}"
      });
      await Promise.all([loadChats(selected), loadHistory(selected), checkStatus(selected)]);
      setLastSync(new Date());
      notify?.(data.updates + " Telegram güncellemesi işlendi.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const testConnection = async () => {
    if (!selected) return;
    setBusy("test");
    setError("");
    try {
      const data = await checkStatus(selected);
      notify?.("Bağlantı doğrulandı: @" + (data?.username || data?.first_name || "bot"));
    } catch (e) {
      setBotStatus(null);
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const send = async event => {
    event.preventDefault();
    const target = chatId.trim();
    if (!selected || !target || !message.trim()) return;
    if (!/^-?\d+$/.test(target) || !Number.isSafeInteger(Number(target))) {
      setError("Sohbet ID yalnızca rakamlardan oluşmalı. Kanal ID'si eksi işareti içerebilir.");
      return;
    }
    setBusy("send");
    setError("");
    try {
      await request("/api/v1/telegram/bots/" + selected + "/messages", {
        method: "POST",
        body: JSON.stringify({ chat_id: Number(target), text: message.trim() })
      });
      setMessage("");
      await loadHistory(selected);
      notify?.("Mesaj Telegram'a gönderildi.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    if (!selected || !window.confirm("Bu botu yalnızca Delux panelinden kaldırmak istiyor musun? Telegram botun silinmez.")) return;
    setBusy("remove");
    setError("");
    try {
      await request("/api/v1/telegram/bots/" + selected, { method: "DELETE" });
      setChats([]);
      setMessages([]);
      setBotStatus(null);
      setSelected("");
      await loadBots();
      notify?.("Bot panelden kaldırıldı.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const filteredChats = useMemo(() => {
    const q = chatSearch.trim().toLocaleLowerCase("tr");
    if (!q) return chats;
    return chats.filter(chat =>
      String(chat.title || "").toLocaleLowerCase("tr").includes(q) ||
      String(chat.username || "").toLocaleLowerCase("tr").includes(q) ||
      String(chat.chat_id).includes(q)
    );
  }, [chats, chatSearch]);

  if (!introDone) return (
    <section className="tg-intro">
      <div className="tg-intro-grid" />
      <div className="tg-intro-orbit"><div className="tg-intro-core"><Bot size={42} /></div></div>
      <div className="tg-intro-kicker">DELUX SYSTEM INITIALIZATION</div>
      <h1>TELEGRAM <em>CONTROL CENTER</em></h1>
      <p>Güvenli bot kontrol merkezi hazırlanıyor...</p>
      <div className="tg-intro-progress"><span style={{ width: introProgress + "%" }} /></div>
      <div className="tg-intro-status"><b>{String(introProgress).padStart(2, "0")}%</b><span>{introProgress < 35 ? "ARAYÜZ BİLEŞENLERİ YÜKLENİYOR" : introProgress < 70 ? "TELEGRAM MODÜLLERİ HAZIRLANIYOR" : introProgress < 100 ? "API KONTROLLERİ HAZIRLANIYOR" : "SİSTEM HAZIR"}</span></div>
      <div className="tg-intro-footer"><i /> DELUX TELEGRAM NODE <i /> SECURE SESSION</div>
    </section>
  );

  return (
    <div className="tg-control">
      <header className="tg-heading">
        <div>
          <span className="tg-kicker"><i /> DELUX INTEGRATION / TELEGRAM</span>
          <h1>TELEGRAM <em>CONTROL CENTER</em></h1>
          <p>Bot bağlantılarını, sohbetlerini ve mesaj geçmişini tek merkezden yönet.</p>
        </div>
        <div className={"tg-live " + (botStatus ? "is-online" : "")}><span />{botStatus ? "BOT ONLINE" : "CONTROL PANEL READY"}</div>
      </header>

      <div className="tg-metrics">
        <div className="tg-metric-card"><Bot /><small>BAĞLI BOT</small><b>{bots.length}</b><span>HESABINDA</span></div>
        <div className="tg-metric-card"><Users /><small>ERİŞİLEN SOHBET</small><b>{chatCount}</b><span>SON SENKRONİZASYON</span></div>
        <div className="tg-metric-card"><History /><small>KAYITLI MESAJ</small><b>{messageCount}</b><span>SON 80 KAYIT</span></div>
        <div className="tg-metric-card"><Wifi /><small>API DURUMU</small><b>{botStatus ? "AKTİF" : "KONTROL"}</b><span>{botStatus ? "TOKEN DOĞRULANDI" : "TEST GEREKLİ"}</span></div>
      </div>

      <div className="tg-layout">
        <aside className="tg-bot-list">
          <div className="tg-list-head"><div><span>WORKSPACE</span><b>BOTLARIM</b></div><span className="tg-count">{bots.length} BOT</span></div>
          <button className={"tg-add-bot " + (tab === "create" ? "active" : "")} onClick={() => { setError(""); setTab("create"); }}>
            <Plus size={17} /> YENİ BOT BAĞLA <ChevronRight size={15} />
          </button>
          <div className="tg-bot-items">
            {bots.length ? bots.map(bot => (
              <button key={bot.id} className={"tg-bot-item " + (selected === bot.id ? "selected" : "")} onClick={() => { setSelected(bot.id); setTab("overview"); setError(""); }}>
                <span className="tg-bot-avatar"><Bot /></span>
                <span className="tg-bot-label"><b>@{bot.username || bot.first_name}</b><small>ID: {bot.bot_id}</small></span>
                <i />
              </button>
            )) : <div className="tg-empty-mini"><Bot size={21} /><span>Henüz bot bağlanmadı.</span></div>}
          </div>
          <div className="tg-list-foot"><ShieldCheck size={15} /> TOKENLAR ŞİFRELİ SAKLANIR</div>
        </aside>

        <main className="tg-main-panel">
          {tab === "create" ? (
            <section className="tg-create-view">
              <div className="tg-panel-kicker">NEW TELEGRAM INTEGRATION</div>
              <h2>BOTUNU BAĞLA <em>/ ACTIVATE</em></h2>
              <p>Botunu Telegram'daki BotFather üzerinden oluştur. Ardından tokeni buraya ekleyerek Delux kontrol merkezine bağla.</p>
              <div className="tg-steps">
                <div><b>01</b><span><a href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather'ı aç</a> ve <strong>/newbot</strong> komutunu gönder.</span></div>
                <div><b>02</b><span>BotFather'ın verdiği API tokenini aşağıya ekle.</span></div>
                <div><b>03</b><span>Delux tokeni doğrulasın; bot kimliği otomatik alınır.</span></div>
              </div>
              <form className="tg-connect-form" onSubmit={connectBot}>
                <label>TELEGRAM BOT API TOKEN</label>
                <input type="password" value={token} onChange={e => setToken(e.target.value)} placeholder="BotFather API tokeni" autoComplete="new-password" required />
                <small>Token yalnızca şifreli bağlantıyla sunucuya gönderilir; ekranda tekrar gösterilmez.</small>
                <label>TELEGRAM BOT ID <span>İSTEĞE BAĞLI</span></label>
                <input inputMode="numeric" pattern="[0-9]+" value={botId} onChange={e => setBotId(e.target.value.replace(/[^0-9]/g, ""))} placeholder="Boş bırak: otomatik tespit" />
                <small>ID'yi bilmiyorsan boş bırak. Sistem token üzerinden gerçek ID'yi bulur.</small>
                <button disabled={busy === "connect" || !token.trim()}><Cable size={17} />{busy === "connect" ? "DOĞRULANIYOR..." : "BOTU GÜVENLİ BAĞLA"}</button>
              </form>
              <div className="tg-note"><ShieldCheck size={17} /> Delux mevcut botlarını yönetir; yeni bot tokeni BotFather'dan alınır.</div>
            </section>
          ) : activeBot ? (
            <section className="tg-overview">
              <div className="tg-bot-hero">
                <span className="tg-bot-avatar big"><Bot /></span>
                <div className="tg-bot-identity"><div className="tg-panel-kicker">CONNECTED TELEGRAM BOT</div><h2>@{activeBot.username || activeBot.first_name}</h2><small>BOT ID: {activeBot.bot_id}</small></div>
                <span className={"tg-connected " + (botStatus ? "online" : "")}><i />{botStatus ? "ONLINE" : "BAĞLI KAYIT"}</span>
              </div>

              <nav className="tg-tabs">
                <button className={tab === "overview" ? "active" : ""} onClick={() => setTab("overview")}><Activity size={14} /> GENEL BAKIŞ</button>
                <button className={tab === "chats" ? "active" : ""} onClick={() => setTab("chats")}><Users size={14} /> SOHBETLER</button>
                <button className={tab === "composer" ? "active" : ""} onClick={() => setTab("composer")}><Send size={14} /> MESAJ GÖNDER</button>
                <button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}><History size={14} /> MESAJ GEÇMİŞİ</button>
              </nav>

              <div className="tg-actions">
                <button onClick={testConnection} disabled={!!busy}><Wifi size={15} />{busy === "test" ? "TEST EDİLİYOR..." : "BAĞLANTIYI TEST ET"}</button>
                <button onClick={sync} disabled={!!busy}><RefreshCw size={15} />{busy === "sync" ? "SENKRONİZE..." : "GÜNCELLEMELERİ AL"}</button>
                <button className="danger" onClick={remove} disabled={!!busy}><Trash2 size={15} /> PANELDEN KALDIR</button>
              </div>

              {tab === "overview" && (
                <div className="tg-diagnostics">
                  <div className="tg-diagnostic-grid">
                    <article><span><Server size={17} /></span><small>BOT KİMLİĞİ</small><b>{botStatus ? "DOĞRULANDI" : "TEST BEKLİYOR"}</b><p>{botStatus ? "Telegram getMe yanıtı başarılı." : "Bağlantıyı test ederek doğrula."}</p></article>
                    <article><span><Cable size={17} /></span><small>GÜNCELLEME MODU</small><b>{botStatus?.webhook_active ? "WEBHOOK" : "GET UPDATES"}</b><p>{botStatus?.webhook_active ? "Webhook etkin; polling ile eşzamanlama yapılamaz." : "Yeni mesajlar manuel eşzamanlanır."}</p></article>
                    <article><span><Clock3 size={17} /></span><small>BEKLEYEN GÜNCELLEME</small><b>{botStatus ? botStatus.pending_updates : "—"}</b><p>Telegram tarafındaki bekleyen güncelleme sayısı.</p></article>
                  </div>
                  {botStatus?.last_error && <div className="tg-warning"><AlertTriangle size={16} />{botStatus.last_error}</div>}
                  <div className="tg-info-card">
                    <div><Zap size={18} /><b>HIZLI İŞLEMLER</b></div>
                    <p>Bağlantıyı test et, sohbet listesini eşitle veya doğrudan kayıtlı bir sohbete mesaj hazırla.</p>
                    <button onClick={() => setTab("chats")}>SOHBETLERİ AÇ <ChevronRight size={15} /></button>
                  </div>
                  <div className="tg-last-sync">SON YENİLEME: {lastSync ? lastSync.toLocaleTimeString("tr-TR") : "HENÜZ YAPILMADI"}</div>
                </div>
              )}

              {tab === "chats" && (
                <div className="tg-chat-browser">
                  <div className="tg-section-head"><div><h3>ERİŞİLEN SOHBETLER</h3><p>Botun gördüğü özel sohbetler, gruplar ve kanallar.</p></div><span>{chats.length} KAYIT</span></div>
                  <div className="tg-search"><Search size={16} /><input value={chatSearch} onChange={e => setChatSearch(e.target.value)} placeholder="Sohbet adı, kullanıcı adı veya ID ara..." /></div>
                  {filteredChats.length ? filteredChats.map(chat => (
                    <article className="tg-chat-row" key={chat.chat_id}>
                      <span className="tg-chat-icon"><Hash size={16} /></span>
                      <div className="tg-chat-meta"><b>{chat.title}</b><small>{String(chat.chat_type || "chat").toUpperCase()}{chat.username ? " · @" + chat.username : ""}</small></div>
                      <code>{chat.chat_id}</code>
                      <button onClick={() => { setChatId(String(chat.chat_id)); setTab("composer"); }} title="Bu sohbete mesaj hazırla"><Send size={15} /></button>
                    </article>
                  )) : <div className="tg-empty"><MessageSquare size={25} /><b>{chats.length ? "Aramana uygun sohbet yok" : "Henüz sohbet kaydı yok"}</b><p>{chats.length ? "Arama ifadesini değiştir." : "Botu hedef gruba veya kanala ekle; bir mesaj/güncelleme aldıktan sonra Güncellemeleri Al'a bas."}</p></div>}
                </div>
              )}

              {tab === "composer" && (
                <div className="tg-composer">
                  <div className="tg-section-head"><div><h3>TEK SOHBETE MESAJ</h3><p>Yalnızca seçtiğin sohbet için mesaj gönderilir.</p></div><span>TELEGRAM API</span></div>
                  {chats.length > 0 && <div className="tg-chat-shortcuts"><label>KAYITLI SOHBETTEN SEÇ</label><div>{chats.slice(0, 8).map(chat => <button key={chat.chat_id} className={String(chatId) === String(chat.chat_id) ? "selected" : ""} onClick={() => setChatId(String(chat.chat_id))}>{chat.title || chat.chat_id}</button>)}</div></div>}
                  <form className="tg-message-form" onSubmit={send}>
                    <label>HEDEF SOHBET / KANAL ID</label>
                    <input value={chatId} onChange={e => setChatId(e.target.value.replace(/[^0-9-]/g, ""))} placeholder="-1001234567890" inputMode="numeric" required />
                    <label>MESAJ İÇERİĞİ</label>
                    <div className="tg-templates">{QUICK_TEMPLATES.map(item => <button type="button" key={item.label} onClick={() => setMessage(item.text)}>{item.label}</button>)}</div>
                    <textarea value={message} onChange={e => setMessage(e.target.value.slice(0, 4096))} placeholder="Mesajını yaz..." rows={6} maxLength={4096} required />
                    <div className="tg-composer-footer"><small>{message.length}/4096 karakter · Telegram limitine uygun</small><button disabled={busy === "send" || !chatId.trim() || !message.trim()}><Send size={16} />{busy === "send" ? "GÖNDERİLİYOR..." : "MESAJI GÖNDER"}</button></div>
                  </form>
                  <div className="tg-note"><ShieldCheck size={16} /> Bot hedef sohbete eklenmiş olmalı ve mesaj gönderme iznine sahip olmalı. İstenmeyen/toplu mesaj gönderimi için tasarlanmamıştır.</div>
                </div>
              )}

              {tab === "history" && (
                <div className="tg-history">
                  <div className="tg-section-head"><div><h3>MESAJ GEÇMİŞİ</h3><p>Botun senkronize ettiği veya panelden gönderdiği son kayıtlar.</p></div><span>{messages.length} KAYIT</span></div>
                  {messages.length ? messages.map((item, index) => (
                    <article className="tg-history-row" key={item.chat_id + "-" + item.message_id + "-" + index}>
                      <span><MessageSquare size={15} /></span><div><b>{item.text || "(metin içermeyen mesaj)"}</b><small>SOHBET {item.chat_id} · MESAJ #{item.message_id}</small></div><time>{new Date(item.created_at).toLocaleString("tr-TR")}</time>
                    </article>
                  )) : <div className="tg-empty"><History size={25} /><b>Henüz geçmiş kaydı yok</b><p>Botun aldığı güncellemeleri eşitle veya panelden bir mesaj gönder.</p></div>}
                </div>
              )}
            </section>
          ) : (
            <section className="tg-welcome">
              <div className="tg-orb"><Bot size={40} /></div>
              <div className="tg-panel-kicker">YOUR TELEGRAM WORKSPACE</div>
              <h2>BOTLARININ KONTROLÜ <em>SENDE.</em></h2>
              <p>Botunu bağla; kimlik doğrulama, sohbet eşitleme, tekil mesaj gönderme ve mesaj geçmişi özelliklerini tek merkezden kullan.</p>
              <button onClick={() => setTab("create")}><Plus size={17} /> İLK BOTUNU BAĞLA</button>
            </section>
          )}
          {error && <div className="tg-error"><CircleAlert size={16} /><span>{error}</span><button onClick={() => setError("")}><X size={14} /></button></div>}
        </main>
      </div>
    </div>
  );
}
