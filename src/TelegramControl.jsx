import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Bot, Cable, CheckCircle2, ChevronRight, CircleAlert, Hash, MessageSquare, Plus, RefreshCw, Send, ShieldCheck, Trash2, Users, X } from "lucide-react";
import "./telegram-control.css";

export default function TelegramControl({ apiBase, notify }) {
  const [bots, setBots] = useState([]);
  const [selected, setSelected] = useState("");
  const [chats, setChats] = useState([]);
  const [token, setToken] = useState("");
  const [botId, setBotId] = useState("");
  const [introProgress, setIntroProgress] = useState(1);
  const [introDone, setIntroDone] = useState(false);
  const [chatId, setChatId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState("overview");
  const activeBot = bots.find(bot => bot.id === selected);

  const request = useCallback(async (path, options = {}) => {
    const response = await fetch(apiBase + path, {
      credentials: "include", cache: "no-store",
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || "İşlem tamamlanamadı.");
    return data;
  }, [apiBase]);

  const loadBots = useCallback(async () => {
    try {
      const data = await request("/api/v1/telegram/bots");
      setBots(data.bots || []);
      setSelected(current => current && data.bots?.some(bot => bot.id === current) ? current : data.bots?.[0]?.id || "");
      setError("");
    } catch (e) { setError(e.message); }
  }, [request]);

  const loadChats = useCallback(async (botId = selected) => {
    if (!botId) return;
    try {
      const data = await request("/api/v1/telegram/bots/" + botId + "/chats");
      setChats(data.chats || []);
    } catch (e) { setError(e.message); }
  }, [request, selected]);

  useEffect(() => {
    let finishTimer;
    const timer = window.setInterval(() => {
      setIntroProgress(current => {
        const next = Math.min(100, current + (current < 35 ? 2 : current < 80 ? 1 : 2));
        if (next >= 100) {
          window.clearInterval(timer);
          finishTimer = window.setTimeout(() => setIntroDone(true), 380);
        }
        return next;
      });
    }, 28);
    return () => { window.clearInterval(timer); window.clearTimeout(finishTimer); };
  }, []);

  useEffect(() => { loadBots(); }, [loadBots]);
  useEffect(() => { if (selected) loadChats(selected); else setChats([]); }, [selected, loadChats]);

  const connectBot = async (event) => {
    event.preventDefault();
    if (!token.trim()) return;
    setBusy("connect"); setError("");
    try {
      await request("/api/v1/telegram/bots", { method: "POST", body: JSON.stringify({ token: token.trim(), ...(botId.trim() ? { bot_id: Number(botId.trim()) } : {}) }) });
      setToken(""); setBotId(""); await loadBots(); notify?.("Telegram botu güvenli şekilde bağlandı."); setTab("overview");
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  };

  const sync = async () => {
    if (!selected) return;
    setBusy("sync"); setError("");
    try {
      const data = await request("/api/v1/telegram/bots/" + selected + "/sync", { method: "POST", body: "{}" });
      await loadChats(); await loadBots(); notify?.(data.updates + " Telegram güncellemesi alındı.");
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  };

  const send = async (event) => {
    event.preventDefault();
    if (!selected || !chatId || !message.trim()) return;
    setBusy("send"); setError("");
    try {
      await request("/api/v1/telegram/bots/" + selected + "/messages", {
        method: "POST", body: JSON.stringify({ chat_id: Number(chatId), text: message.trim() })
      });
      setMessage(""); notify?.("Mesaj Telegram'a gönderildi.");
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  };

  const remove = async () => {
    if (!selected || !window.confirm("Bu botu Delux panelinden kaldırmak istiyor musun? Telegram botu silinmez.")) return;
    setBusy("remove");
    try {
      await request("/api/v1/telegram/bots/" + selected, { method: "DELETE" });
      setChats([]); await loadBots(); notify?.("Bot panelden kaldırıldı.");
    } catch (e) { setError(e.message); }
    finally { setBusy(""); }
  };

  const chatCount = useMemo(() => chats.length, [chats]);
  if (!introDone) return <section className="tg-intro">
    <div className="tg-intro-grid"/>
    <div className="tg-intro-orbit"><div className="tg-intro-core"><Bot size={42}/></div></div>
    <div className="tg-intro-kicker">DELUX SYSTEM INITIALIZATION</div>
    <h1>TELEGRAM <em>CONTROL CENTER</em></h1>
    <p>Güvenli bot kontrol paneli hazırlanıyor...</p>
    <div className="tg-intro-progress"><span style={{width:introProgress+"%"}}/></div>
    <div className="tg-intro-status"><b>{String(introProgress).padStart(2,"0")}%</b><span>{introProgress < 35 ? "ARAYÜZ BİLEŞENLERİ YÜKLENİYOR" : introProgress < 70 ? "TELEGRAM MODÜLLERİ HAZIRLANIYOR" : introProgress < 100 ? "GÜVENLİ BAĞLANTI KONTROL EDİLİYOR" : "SİSTEM HAZIR"}</span></div>
    <div className="tg-intro-footer"><i/> DELUX TELEGRAM NODE <i/> SECURE SESSION</div>
  </section>;
  return <div className="tg-control">
    <div className="tg-heading"><div><span className="tg-kicker"><i/> DELUX INTEGRATION / TELEGRAM</span><h1>TELEGRAM <em>CONTROL CENTER</em></h1><p>Botlarını tek merkezden bağla, izle ve yönet.</p></div><div className="tg-live"><span/> API READY</div></div>
    <div className="tg-metrics">
      <div><Bot/><small>BAĞLI BOT</small><b>{bots.length}</b></div>
      <div><Users/><small>ERİŞİLEN SOHBET</small><b>{chatCount}</b></div>
      <div><Activity/><small>BAĞLANTI</small><b>{activeBot ? "HAZIR" : "BEKLEMEDE"}</b></div>
    </div>
    <div className="tg-layout">
      <aside className="tg-bot-list">
        <div className="tg-list-head"><b>BOTLARIM</b><span>{bots.length} BOT</span></div>
        <button className={"tg-add-bot " + (tab === "create" ? "active" : "")} onClick={() => setTab("create")}><Plus size={17}/> BOT OLUŞTUR / BAĞLA <ChevronRight size={15}/></button>
        {bots.length ? bots.map(bot => <button key={bot.id} className={"tg-bot-item " + (selected === bot.id ? "selected" : "")} onClick={() => {setSelected(bot.id);setTab("overview");}}><span className="tg-bot-avatar"><Bot/></span><span><b>@{bot.username || bot.first_name}</b><small>ID: {bot.bot_id}</small></span><i/></button>) : <div className="tg-empty-mini">Henüz bot bağlanmadı.</div>}
        <div className="tg-list-foot"><ShieldCheck size={14}/> TOKENLAR ŞİFRELİ SAKLANIR</div>
      </aside>
      <section className="tg-main-panel">
        {tab === "create" ? <div className="tg-create-view">
          <div className="tg-panel-kicker">NEW TELEGRAM INTEGRATION</div><h2>BOT OLUŞTUR <em>/ BAĞLA</em></h2>
          <p>Önce Telegram'da BotFather üzerinden botunu oluştur. Ardından API tokenini buraya girerek Delux'a güvenli şekilde bağla.</p>
          <div className="tg-steps"><div><b>01</b><span>Telegram'da <strong>@BotFather</strong>'ı aç.</span></div><div><b>02</b><span><strong>/newbot</strong> komutuyla botunu oluştur.</span></div><div><b>03</b><span>Verilen tokeni aşağıya yapıştır.</span></div></div>
          <form className="tg-connect-form" onSubmit={connectBot}><label>TELEGRAM BOT API TOKEN</label><input type="password" value={token} onChange={e=>setToken(e.target.value)} placeholder="123456789:AA..." autoComplete="new-password" required/><small>BotFather tarafından verilen API tokeni. Yalnızca güvenli sunucuya gönderilir.</small><label>TELEGRAM BOT ID <span>(İSTEĞE BAĞLI)</span></label><input inputMode="numeric" pattern="[0-9]+" value={botId} onChange={e=>setBotId(e.target.value.replace(/[^0-9]/g,""))} placeholder="Boş bırakırsan otomatik bulunur"/><small>Bot ID girmen gerekmiyor. Sistem token üzerinden gerçek ID’yi otomatik doğrular.</small><button disabled={busy==="connect" || !token.trim()}><Cable size={17}/>{busy==="connect"?"BAĞLANIYOR...":"BOTU GÜVENLİ BAĞLA"}</button></form>
          <div className="tg-note"><ShieldCheck size={17}/> Token şifrelenerek saklanır. Bu panel yalnızca senin bağladığın botları yönetir.</div>
        </div> : activeBot ? <div className="tg-overview">
          <div className="tg-bot-hero"><span className="tg-bot-avatar big"><Bot/></span><div><div className="tg-panel-kicker">CONNECTED TELEGRAM BOT</div><h2>@{activeBot.username || activeBot.first_name}</h2><small>BOT ID: {activeBot.bot_id}</small></div><span className="tg-connected"><i/> BAĞLI</span></div>
          <div className="tg-tabs"><button className={tab==="overview"?"active":""} onClick={()=>setTab("overview")}>GENEL BAKIŞ</button><button className={tab==="messages"?"active":""} onClick={()=>setTab("messages")}>MESAJ GÖNDER</button><button className={tab==="chats"?"active":""} onClick={()=>setTab("chats")}>KANAL / GRUPLAR</button></div>
          <div className="tg-actions"><button onClick={sync} disabled={!!busy}><RefreshCw size={15}/> {busy==="sync"?"SENKRONİZE...":"GÜNCELLEMELERİ AL"}</button><button className="danger" onClick={remove} disabled={!!busy}><Trash2 size={15}/> PANELDEN KALDIR</button></div>
          {tab==="messages" && <form className="tg-message-form" onSubmit={send}><label>SOHBET / KANAL ID</label><input value={chatId} onChange={e=>setChatId(e.target.value)} placeholder="-1001234567890" required/><label>MESAJ</label><textarea value={message} onChange={e=>setMessage(e.target.value)} placeholder="Telegram mesajını yaz..." rows={5} required/><button disabled={busy==="send"}><Send size={16}/> {busy==="send"?"GÖNDERİLİYOR...":"MESAJI GÖNDER"}</button><small>Botun hedef sohbete eklenmiş ve mesaj gönderme iznine sahip olmalı.</small></form>}
          {(tab==="chats" || tab==="overview") && <div className="tg-chats"><div className="tg-section-head"><div><h3>ERİŞİLEN KANALLAR & GRUPLAR</h3><p>Botun güncellemeler yoluyla gördüğü sohbetler.</p></div><span>{chats.length} KAYIT</span></div>{chats.length ? chats.map(chat=><div className="tg-chat-row" key={chat.chat_id}><span><Hash size={16}/></span><div><b>{chat.title}</b><small>{chat.chat_type.toUpperCase()} {chat.username ? "· @"+chat.username : ""}</small></div><code>{chat.chat_id}</code><button onClick={()=>{setChatId(chat.chat_id);setTab("messages");}} title="Bu sohbete mesaj gönder"><Send size={15}/></button></div>) : <div className="tg-empty"><MessageSquare size={26}/><b>Henüz sohbet kaydı yok</b><p>Botu hedef kanala/gruba ekle, ardından bir güncelleme almasını sağla ve senkronize et.</p></div>}</div>}
        </div> : <div className="tg-welcome"><div className="tg-orb"><Bot size={40}/></div><div className="tg-panel-kicker">YOUR TELEGRAM WORKSPACE</div><h2>BOTLARININ KONTROLÜ <em>SENDE.</em></h2><p>Telegram botunu bağlayarak mesaj gönderme, erişilen sohbetleri görüntüleme ve bağlantı durumunu yönetme araçlarını aç.</p><button onClick={()=>setTab("create")}><Plus size={17}/> İLK BOTUNU BAĞLA</button></div>}
        {error && <div className="tg-error"><CircleAlert size={16}/>{error}<button onClick={()=>setError("")}><X size={14}/></button></div>}
      </section>
    </div>
  </div>;
}
