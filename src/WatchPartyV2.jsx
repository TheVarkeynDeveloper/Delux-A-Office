import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, Check, CheckCircle2, Clapperboard, Clock3, Copy, Crown,
  Film, Globe2, Headphones, Link2, LockKeyhole, Maximize2, MessageCircle, Mic,
  MicOff, Pause, Play, RefreshCw, Search, Send, ShieldCheck, Sparkles, Users, Volume2, VolumeX, X, XCircle
} from "lucide-react";
import "./watch-party.css";
import "./watch-party-v2.css";
import "./watch-party-v3.css";
import "./watch-party-v4.css";

const API_ROOT = "/api/v1/watch-party";

async function request(apiBase, path, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), options.timeoutMs || 15000);
  try {
    const response = await fetch(apiBase + API_ROOT + path, {
      credentials: "include", cache: "no-store", ...options,
      signal: options.signal || controller.signal,
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
    });
    const raw = await response.text();
    let data = {};
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = { detail: raw.slice(0, 220) }; }
    if (!response.ok) throw new Error(data.detail || data.message || `Sunucu hatası (HTTP ${response.status}).`);
    return data;
  } catch (err) {
    if (err.name === "AbortError") throw new Error("Sunucu yanıt vermedi. Bağlantını kontrol edip tekrar dene.");
    if (err instanceof TypeError) throw new Error("Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.");
    throw err;
  } finally { window.clearTimeout(timeout); }
}

function ensureYouTubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => reject(new Error("YouTube oynatıcı yüklenemedi.")), 15000);
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (typeof previous === "function") previous();
      resolve(window.YT);
    };
    let script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    if (!script) {
      script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("YouTube oynatıcı betiği yüklenemedi."));
      };
      document.head.appendChild(script);
    }
  });
}

function durationLabel(value) {
  if (!Number.isFinite(Number(value))) return "SÜRE BİLGİSİ YOK";
  const seconds = Math.max(0, Math.floor(Number(value)));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

function Lobby({ apiBase, capacity, setCapacity, visibility, setVisibility, joinCode, setJoinCode, rooms, roomsBusy, refreshRooms, createRoom, joinRoom, busy, error }) {
  return <section className="wp-shell wpv2-shell wpv3-shell wpv3-lobby">
    <header className="wp-hero wpv2-hero">
      <div className="wp-hero-copy">
        <span className="wp-kicker"><span/> DELUX COMMUNITY CINEMA</span>
        <h2>DELUX <em>WATCH PARTY</em></h2>
        <p>Arkadaşlarınla aynı salonda buluş. Açık odalara katıl veya davet koduyla özel bir sinema gecesi başlat.</p>
        <div className="wp-hero-tags">
          <span><Globe2 size={14}/> AÇIK ODALAR</span>
          <span><Headphones size={14}/> CANLI SES</span>
          <span><Sparkles size={14}/> 3D SİNEMA</span>
        </div>
      </div>
      <div className="wp-hero-art" aria-hidden="true"><div className="wp-hero-screen"/><div className="wp-hero-seat seat-a"/><div className="wp-hero-seat seat-b"/><div className="wp-hero-seat seat-c"/></div>
    </header>

    <div className="wpv2-lobby-columns">
      <section className="wp-lobby-card wpv2-create-card">
        <div className="wp-card-kicker"><Clapperboard size={16}/> YENİ SİNEMA ODASI</div>
        <h3>Salonunu oluştur</h3>
        <p>Oda görünürlüğünü seç. Herkese açık salonlar listede görünür; gizli salonlara yalnızca davet koduyla girilir.</p>
        <label className="wp-field-label" htmlFor="wpv2-capacity">ODA KAPASİTESİ</label>
        <select id="wpv2-capacity" value={capacity} onChange={event => setCapacity(Number(event.target.value))}>
          {[2,3,4,6,8,10,12].map(value => <option value={value} key={value}>{value} kişi</option>)}
        </select>
        <div className="wpv2-visibility" role="group" aria-label="Oda görünürlüğü">
          <button type="button" className={visibility === "public" ? "active" : ""} onClick={() => setVisibility("public")}>
            <Globe2 size={17}/><span><b>HERKESE AÇIK</b><small>Oda listesinde görünür</small></span><i/>
          </button>
          <button type="button" className={visibility === "private" ? "active" : ""} onClick={() => setVisibility("private")}>
            <LockKeyhole size={17}/><span><b>GİZLİ</b><small>Yalnızca kodla katılım</small></span><i/>
          </button>
        </div>
        <button className="wp-primary" disabled={busy} onClick={createRoom}>
          {busy ? <RefreshCw className="wp-spin" size={16}/> : <Film size={16}/>} SİNEMA OLUŞTUR
        </button>
      </section>

      <form className="wp-lobby-card wpv2-join-card" onSubmit={joinRoom}>
        <div className="wp-card-kicker"><Users size={16}/> DAVET KODUYLA KATIL</div>
        <h3>Özel bir odaya gir</h3>
        <p>Arkadaşının paylaştığı altı karakterli oda kodunu kullan. Açık oda kodları da buradan girilebilir.</p>
        <label className="wp-field-label" htmlFor="wpv2-code">SİNEMA KODU</label>
        <input id="wpv2-code" maxLength={6} autoCapitalize="characters" autoComplete="off" placeholder="ÖR. A7K9PQ" value={joinCode} onChange={event => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}/>
        <button className="wp-primary" disabled={busy || joinCode.length !== 6}>{busy ? <RefreshCw className="wp-spin" size={16}/> : <ArrowUpRight size={16}/>} ODAYA KATIL</button>
      </form>
    </div>

    <section className="wpv2-public-rooms">
      <div className="wpv2-section-heading">
        <div><span className="wp-card-kicker">CANLI LOBİ</span><h3>Aktif oda listeleri</h3><p>Şu anda katılmaya açık herkese açık sinema salonları.</p></div>
        <button type="button" className="wpv2-refresh" onClick={refreshRooms} disabled={roomsBusy}><RefreshCw size={14} className={roomsBusy ? "wp-spin" : ""}/> YENİLE</button>
      </div>
      {roomsBusy && !rooms.length ? <div className="wpv2-room-empty"><RefreshCw className="wp-spin" size={20}/> Aktif salonlar kontrol ediliyor...</div>
        : rooms.length ? <div className="wpv2-room-grid">{rooms.map(room => <article className="wpv2-room-card" key={room.code}>
          <div className="wpv2-room-card-top"><span className="wpv2-public-tag"><i/> AÇIK ODA</span><span className="wpv2-room-count"><Users size={13}/> {room.member_count}/{room.capacity}</span></div>
          <h4>{room.video_title || "Film seçimi bekleniyor"}</h4>
          <p><Crown size={13}/> {room.host_alias || "Anonim yönetici"}</p>
          <div className="wpv2-room-card-bottom"><span>{room.has_video ? "GÖSTERİM DEVAM EDİYOR" : "SALON HAZIR"}</span><button type="button" onClick={() => joinRoom(null, room.code)} disabled={busy || room.member_count >= room.capacity}>KATIL <ArrowUpRight size={13}/></button></div>
        </article>)}</div>
        : <div className="wpv2-room-empty"><Film size={22}/><b>Şu anda herkese açık aktif oda yok.</b><span>İlk salonu sen açabilir veya bir arkadaşının davet kodunu girebilirsin.</span></div>}
    </section>
    {error && <div className="wp-error"><X size={15}/>{error}</div>}
    <p className="wpv2-privacy-note"><ShieldCheck size={14}/> Gizli odalar bu listede hiçbir zaman gösterilmez. Oda kapasitesi ve katılım durumu sunucuda doğrulanır.</p>
  </section>;
}

export default function WatchParty({ user, apiBase, notify, onExit }) {
  const [capacity, setCapacity] = useState(4);
  const [visibility, setVisibility] = useState("public");
  const [joinCode, setJoinCode] = useState("");
  const [rooms, setRooms] = useState([]);
  const [roomsBusy, setRoomsBusy] = useState(false);
  const [session, setSession] = useState(null);
  const [roomState, setRoomState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [audioError, setAudioError] = useState("");
  const [micOn, setMicOn] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [headphonesMuted, setHeadphonesMuted] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const [playerError, setPlayerError] = useState(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [copyLabel, setCopyLabel] = useState("KODU KOPYALA");
  const [videoReady, setVideoReady] = useState(false);
  const [videoMode, setVideoMode] = useState("search");
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [manualLink, setManualLink] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);

  const liveKitRoomRef = useRef(null);
  const audioMountRef = useRef(null);
  const audioElementsRef = useRef(new Set());
  const headphonesMutedRef = useRef(false);
  const videoRef = useRef(null);
  const ytMountRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const screenRef = useRef(null);
  const sessionRef = useRef(null);
  const playbackRef = useRef(null);
  const cursorRef = useRef(0);
  const lastPublishRef = useRef(0);
  const lastRemoteStateRef = useRef("");
  const suppressRef = useRef(false);
  const source = roomState?.playback?.source;
  const playback = roomState?.playback;
  const members = roomState?.members || [];
  const proposal = roomState?.proposal;
  const isHost = !!playback?.is_host;

  useEffect(() => { sessionRef.current = session; }, [session]);
  useEffect(() => { playbackRef.current = playback; }, [playback]);
  useEffect(() => { headphonesMutedRef.current = headphonesMuted; }, [headphonesMuted]);

  const refreshRooms = async () => {
    setRoomsBusy(true);
    try {
      const data = await request(apiBase, "/rooms");
      setRooms(data.rooms || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setRoomsBusy(false);
    }
  };

  useEffect(() => {
    if (session) return undefined;
    refreshRooms();
    const timer = window.setInterval(refreshRooms, 7000);
    return () => window.clearInterval(timer);
  }, [apiBase, !!session]);

  const disconnectLiveKit = async () => {
    const room = liveKitRoomRef.current;
    liveKitRoomRef.current = null;
    if (room) {
      try { await room.localParticipant.setMicrophoneEnabled(false); } catch {}
      try { await room.disconnect(); } catch {}
    }
    audioElementsRef.current.forEach(element => { try { element.remove(); } catch {} });
    audioElementsRef.current.clear();
    setMicOn(false);
    setLiveConnected(false);
    headphonesMutedRef.current = false;
    setHeadphonesMuted(false);
  };

  const attachLiveKit = async data => {
    if (liveKitRoomRef.current) return true;
    let room;
    try {
      const { Room, RoomEvent } = await import("livekit-client");
      room = new Room({ adaptiveStream: true, dynacast: true });
      room.on(RoomEvent.TrackSubscribed, track => {
        const element = track.attach();
        element.autoplay = true;
        element.playsInline = true;
        element.muted = headphonesMutedRef.current;
        element.setAttribute("aria-label", "Sinema sesli sohbeti");
        audioMountRef.current?.appendChild(element);
        audioElementsRef.current.add(element);
        const playAttempt = element.play?.();
        if (playAttempt?.catch) {
          playAttempt.catch(() => setAudioError("Tarayıcı gelen sesi durdurdu. Kulaklık sesini açıp tekrar dene."));
        }
      });
      room.on(RoomEvent.TrackUnsubscribed, track => {
        track.detach().forEach(element => {
          audioElementsRef.current.delete(element);
          element.remove();
        });
      });
      room.on(RoomEvent.Disconnected, () => {
        if (liveKitRoomRef.current === room) {
          liveKitRoomRef.current = null;
          setLiveConnected(false);
          setMicOn(false);
        }
      });
      await room.connect(data.url, data.token);
      liveKitRoomRef.current = room;
      setAudioError("");
      setLiveConnected(true);
      return true;
    } catch (err) {
      try { await room?.disconnect(); } catch {}
      setAudioError("Sesli sohbet bağlantısı kurulamadı: " + (err?.message || "LiveKit bağlantısı"));
      return false;
    }
  };

  const enterRoom = async data => {
    cursorRef.current = 0;
    lastRemoteStateRef.current = "";
    setRoomState(null);
    setChatMessages([]);
    setSession({ ...data, isHost: !!data.is_host });
    setError("");
    setAudioError("");
    setMicOn(false);
    setLiveConnected(false);
    setHeadphonesMuted(false);
    setPlayerError(null);
    setAutoplayBlocked(false);
  };

  const joinVoiceChat = async () => {
    if (!session || liveConnected || audioBusy) return;
    setAudioBusy(true);
    setAudioError("");
    try { await attachLiveKit(session); }
    finally { setAudioBusy(false); }
  };

  const leaveVoiceChat = async () => {
    setAudioBusy(true);
    await disconnectLiveKit();
    setAudioBusy(false);
    setAudioError("");
  };

  const toggleHeadphones = () => {
    const next = !headphonesMutedRef.current;
    headphonesMutedRef.current = next;
    audioElementsRef.current.forEach(element => { element.muted = next; });
    setHeadphonesMuted(next);
  };

  const createRoom = async () => {
    setBusy(true);
    setError("");
    try {
      const data = await request(apiBase, "/rooms", {
        method: "POST",
        body: JSON.stringify({ capacity, visibility }),
      });
      await enterRoom(data);
      notify?.(visibility === "public" ? "Herkese açık sinema odası oluşturuldu." : "Gizli sinema odası oluşturuldu.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const joinRoom = async (event, overrideCode = "") => {
    event?.preventDefault?.();
    const code = String(overrideCode || joinCode).trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setError("6 karakterli oda kodunu gir.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await request(apiBase, "/rooms/join", {
        method: "POST", body: JSON.stringify({ code }),
      });
      await enterRoom(data);
      notify?.("Sinema odasına katıldın.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const leaveRoom = async () => {
    const active = sessionRef.current;
    if (!active) return;
    setBusy(true);
    try {
      await request(apiBase, "/rooms/leave", { method: "POST", body: JSON.stringify({ code: active.code }) });
    } catch (err) { setError(err.message); }
    await disconnectLiveKit();
    setSession(null);
    setRoomState(null);
    setChatMessages([]);
    cursorRef.current = 0;
    setBusy(false);
    onExit?.();
  };

  const closeRoom = async () => {
    const active = sessionRef.current;
    if (!active || !isHost || busy) return;
    const confirmed = window.confirm("Bu sinema odasını kalıcı olarak kapatmak istiyor musun? Tüm üyeler odadan çıkarılacak ve yeni katılım engellenecek.");
    if (!confirmed) return;
    setBusy(true);
    setError("");
    try {
      const result = await request(apiBase, "/rooms/close", {
        method: "POST", body: JSON.stringify({ code: active.code }),
      });
      await disconnectLiveKit();
      setSession(null);
      setRoomState(null);
      setChatMessages([]);
      cursorRef.current = 0;
      notify?.(result.voice_room_closed ? "Sinema odası ve ses salonu kapatıldı." : "Sinema odası kapatıldı. Ses sunucusu geçici olarak yanıt vermedi.");
      onExit?.();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!session?.code) return undefined;
    let alive = true;
    const poll = async () => {
      try {
        const data = await request(apiBase, "/rooms/" + encodeURIComponent(session.code) + "/state?after=" + cursorRef.current);
        if (!alive) return;
        setRoomState(data);
        setChatMessages(current => {
          const known = new Set(current.map(item => item.id));
          const incoming = (data.events || []).filter(item => item.type === "chat" && !known.has(item.id));
          return [...current, ...incoming].slice(-60);
        });
        setSession(current => current ? ({ ...current, isHost: !!data.playback?.is_host }) : current);
        if (Number.isFinite(data.last_event_id)) cursorRef.current = data.last_event_id;
        for (const event of data.events || []) {
          if (event.type === "proposal_requested") notify?.("Film seçimi için onay isteği geldi.");
          if (event.type === "proposal_approved") notify?.("Film seçimi herkes tarafından onaylandı.");
          if (event.type === "proposal_rejected") notify?.("Film seçme isteği reddedildi.");
        }
      } catch (err) {
        if (!alive) return;
        if (/kapatıldı|bulunamadı/i.test(err.message || "")) {
          await disconnectLiveKit();
          setSession(null);
          setRoomState(null);
          setChatMessages([]);
          notify?.("Bu sinema odası kapatıldı veya artık erişilebilir değil.");
          onExit?.();
        } else setError(err.message);
      }
    };
    const heartbeat = () => request(apiBase, "/rooms/heartbeat", {
      method: "POST", body: JSON.stringify({ code: session.code }),
    }).catch(() => {});
    poll();
    heartbeat();
    const pollTimer = window.setInterval(poll, 1800);
    const heartbeatTimer = window.setInterval(heartbeat, 15000);
    return () => {
      alive = false;
      window.clearInterval(pollTimer);
      window.clearInterval(heartbeatTimer);
    };
  }, [apiBase, session?.code, notify]);

  useEffect(() => {
    if (!session || videoMode !== "search" || searchTerm.trim().length < 2) {
      setSearchResults([]);
      setSearchBusy(false);
      return undefined;
    }
    let alive = true;
    const timer = window.setTimeout(async () => {
      setSearchBusy(true);
      try {
        const data = await request(apiBase, "/videos/search?q=" + encodeURIComponent(searchTerm.trim()) + "&limit=8", { timeoutMs: 22000 });
        if (alive) setSearchResults(data.results || []);
      } catch (err) {
        if (alive) setError(err.message);
      } finally {
        if (alive) setSearchBusy(false);
      }
    }, 650);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [apiBase, searchTerm, videoMode, !!session]);

  const submitProposal = async (event, action = "suggest") => {
    event?.preventDefault?.();
    if (!session) return;
    const title = videoMode === "search" ? selectedVideo?.title?.slice(0, 160) : (manualTitle.trim().slice(0, 160) || manualLink.trim());
    const url = videoMode === "search" ? selectedVideo?.url : manualLink.trim();
    if (!title || !url) { setError("Önce bir video seç veya geçerli bağlantı gir."); return; }
    if (!rightsConfirmed) { setError("İçeriği birlikte izleme hakkını onaylamalısın."); return; }
    setBusy(true);
    setError("");
    try {
      const data = await request(apiBase, "/rooms/" + session.code + "/proposals", {
        method: "POST",
        body: JSON.stringify({ title, url, rights_confirmed: rightsConfirmed, action }),
      });
      setSelectedVideo(null);
      setManualLink("");
      setManualTitle("");
      setRightsConfirmed(false);
      notify?.(data.status === "started" ? "Yönetici olarak video açıldı." : data.status === "approved" ? "Video seçimi onaylandı." : "Video önerisi odaya gönderildi.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const castVote = async vote => {
    if (!proposal?.id || !session) return;
    setBusy(true);
    setError("");
    try {
      await request(apiBase, "/rooms/" + session.code + "/proposals/" + proposal.id + "/vote", {
        method: "POST", body: JSON.stringify({ vote }),
      });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const sendChat = async event => {
    event.preventDefault();
    const message = chatDraft.trim();
    if (!message || !session) return;
    setChatDraft("");
    try {
      await request(apiBase, "/rooms/" + session.code + "/chat", {
        method: "POST", body: JSON.stringify({ message }),
      });
    } catch (err) { setError(err.message); setChatDraft(message); }
  };

  const setPlayback = async (position, playing) => {
    if (!session || !isHost) return;
    const now = Date.now();
    if (now - lastPublishRef.current < 450 && playing === playbackRef.current?.playing) return;
    lastPublishRef.current = now;
    try {
      await request(apiBase, "/rooms/" + session.code + "/playback", {
        method: "POST",
        body: JSON.stringify({ position: Math.max(0, Number(position) || 0), playing: !!playing }),
      });
    } catch (err) { setError(err.message); }
  };

  const readPlayerPosition = () => {
    if (source?.kind === "youtube" && ytPlayerRef.current?.getCurrentTime) {
      try { return ytPlayerRef.current.getCurrentTime() || 0; } catch { return 0; }
    }
    return videoRef.current?.currentTime || playbackRef.current?.position || 0;
  };

  const controlPlayback = action => {
    if (!isHost) return;
    if (source?.kind === "youtube" && ytPlayerRef.current) {
      const player = ytPlayerRef.current;
      const current = player.getCurrentTime?.() || 0;
      if (action === "toggle") {
        const state = player.getPlayerState?.();
        if (state === window.YT?.PlayerState?.PLAYING) player.pauseVideo();
        else player.playVideo();
      } else {
        player.seekTo(Math.max(0, current + action), true);
        setPlayback(Math.max(0, current + action), playbackRef.current?.playing);
      }
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (action === "toggle") {
      if (video.paused) video.play().catch(() => setAutoplayBlocked(true));
      else video.pause();
    } else {
      video.currentTime = Math.max(0, video.currentTime + action);
      setPlayback(video.currentTime, !video.paused);
    }
  };

  const applyRemotePlayback = nextPlayback => {
    if (!nextPlayback || nextPlayback.is_host) return;
    const updated = Date.parse(nextPlayback.updated_at || "");
    const target = Math.max(0, Number(nextPlayback.position || 0) +
      (nextPlayback.playing && Number.isFinite(updated) ? Math.max(0, (Date.now() - updated) / 1000) : 0));
    const signature = [nextPlayback.updated_at, nextPlayback.playing, Math.floor(target)].join(":");
    if (lastRemoteStateRef.current === signature) return;
    lastRemoteStateRef.current = signature;
    suppressRef.current = true;
    if (source?.kind === "youtube" && ytPlayerRef.current) {
      const player = ytPlayerRef.current;
      try {
        const current = player.getCurrentTime?.() || 0;
        if (Math.abs(current - target) > 2.8) player.seekTo(target, true);
        const state = player.getPlayerState?.();
        if (nextPlayback.playing && state !== window.YT?.PlayerState?.PLAYING) player.playVideo();
        if (!nextPlayback.playing && state === window.YT?.PlayerState?.PLAYING) player.pauseVideo();
      } catch {}
    } else if (videoRef.current) {
      const video = videoRef.current;
      if (Math.abs(video.currentTime - target) > 2.8) video.currentTime = target;
      if (nextPlayback.playing && video.paused) video.play().catch(() => setAutoplayBlocked(true));
      if (!nextPlayback.playing && !video.paused) video.pause();
    }
    window.setTimeout(() => { suppressRef.current = false; }, 700);
  };

  useEffect(() => {
    setPlayerError(null);
    setAutoplayBlocked(false);
    if (!source || source.kind !== "youtube" || !ytMountRef.current) {
      setVideoReady(!!source && source.kind === "direct");
      return undefined;
    }
    let disposed = false;
    let player;
    setVideoReady(false);
    ensureYouTubeAPI().then(YT => {
      if (disposed || !ytMountRef.current) return;
      player = new YT.Player(ytMountRef.current, {
        width: "100%", height: "100%", videoId: source.video_id,
        playerVars: {
          autoplay: 0, controls: 1, disablekb: 0, playsinline: 1, rel: 0,
          enablejsapi: 1, origin: window.location.origin, widget_referrer: window.location.href,
        },
        events: {
          onReady: () => {
            if (disposed) return;
            ytPlayerRef.current = player;
            const iframe = player.getIframe?.();
            if (iframe) {
              iframe.setAttribute("referrerpolicy", "strict-origin");
              iframe.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
              iframe.setAttribute("allowfullscreen", "");
              iframe.setAttribute("title", source.title || "Delux Watch Party video oynatıcısı");
            }
            setVideoReady(true);
            setPlayerError(null);
            if (playbackRef.current && !playbackRef.current.is_host) applyRemotePlayback(playbackRef.current);
          },
          onStateChange: event => {
            if (!sessionRef.current || !sessionRef.current.isHost || suppressRef.current) return;
            const playing = event.data === YT.PlayerState.PLAYING;
            if ([YT.PlayerState.PLAYING, YT.PlayerState.PAUSED, YT.PlayerState.ENDED].includes(event.data)) {
              setPlayback(player.getCurrentTime?.() || 0, playing);
            }
          },
          onAutoplayBlocked: () => setAutoplayBlocked(true),
          onError: event => {
            const code = Number(event?.data);
            const messages = {
              2: "YouTube bu video kimliğini tanımadı. Başka bir sonuç seç.",
              5: "YouTube bu videoyu HTML5 oynatıcıda açamadı.",
              100: "Video kaldırılmış, gizli veya erişime kapatılmış.",
              101: "Video sahibi başka sitelerde gömülü oynatmaya izin vermiyor.",
              150: "Video sahibi başka sitelerde gömülü oynatmaya izin vermiyor.",
              153: "YouTube oynatıcı site kimliğini alamadı. Sayfayı yenileyip tekrar dene.",
            };
            setVideoReady(false);
            setPlayerError({
              code,
              message: messages[code] || "YouTube bu videoyu şu anda oynatamıyor.",
              url: "https://www.youtube.com/watch?v=" + encodeURIComponent(source.video_id || ""),
            });
          },
        },
      });
    }).catch(err => setError(err.message));
    return () => {
      disposed = true;
      ytPlayerRef.current = null;
      try { player?.destroy(); } catch {}
    };
  }, [source?.kind, source?.video_id]);

  useEffect(() => {
    if (source && roomState?.playback && !isHost) applyRemotePlayback(roomState.playback);
  }, [roomState?.playback?.updated_at, source?.url, isHost]);

  useEffect(() => {
    if (!session || !isHost || !source) return undefined;
    const timer = window.setInterval(() => {
      const playing = source.kind === "youtube"
        ? ytPlayerRef.current?.getPlayerState?.() === window.YT?.PlayerState?.PLAYING
        : !!videoRef.current && !videoRef.current.paused;
      if (playing) setPlayback(readPlayerPosition(), true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [session?.code, isHost, source?.kind, source?.video_id, source?.url]);

  useEffect(() => () => {
    const room = liveKitRoomRef.current;
    if (room) room.disconnect().catch(() => {});
    try { ytPlayerRef.current?.destroy(); } catch {}
  }, []);

  const toggleMic = async () => {
    const room = liveKitRoomRef.current;
    if (!room || !liveConnected) { setAudioError("Önce sesli sohbete katıl."); return; }
    const next = !micOn;
    try {
      await room.localParticipant.setMicrophoneEnabled(next);
      setMicOn(next);
      setAudioError("");
    } catch (err) {
      setAudioError("Mikrofon açılamadı: " + (err?.message || "Tarayıcı mikrofon izni gerekli."));
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.code);
      setCopyLabel("KOPYALANDI");
      window.setTimeout(() => setCopyLabel("KODU KOPYALA"), 1800);
    } catch { setCopyLabel("KOD: " + session.code); }
  };

  const toggleFullscreen = async () => {
    const target = screenRef.current;
    if (!target) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await target.requestFullscreen?.();
    } catch { setError("Tam ekran bu tarayıcıda kullanılamıyor."); }
  };

  if (!session) return <Lobby
    apiBase={apiBase} capacity={capacity} setCapacity={setCapacity}
    visibility={visibility} setVisibility={setVisibility}
    joinCode={joinCode} setJoinCode={setJoinCode} rooms={rooms}
    roomsBusy={roomsBusy} refreshRooms={refreshRooms} createRoom={createRoom}
    joinRoom={joinRoom} busy={busy} error={error}
  />;

  return <section className="wp-shell wp-in-room wpv2-shell wpv3-shell">
    <div className="wp-room-topbar wpv2-room-topbar wpv3-room-topbar">
      <button className="wp-back" onClick={leaveRoom} disabled={busy}><ArrowLeft size={15}/> LOBİYE DÖN</button>
      {isHost && <button type="button" className="wpv6-close-room" onClick={closeRoom} disabled={busy} title="Bu salonu herkes için kalıcı olarak kapat">
        {busy ? <RefreshCw size={14} className="wp-spin"/> : <XCircle size={15}/>} ODAYI KAPAT
      </button>}
      <div className="wp-room-code"><span><i/> SİNEMA ODASI</span><b>{session.code}</b><button onClick={copyCode}><Copy size={13}/> {copyLabel}</button></div>
      <div className="wpv3-audio-toolbar" aria-label="Sesli sohbet kontrolleri">
        <button type="button" className={"wpv3-audio-join " + (liveConnected ? "is-connected" : "")}
          onClick={liveConnected ? leaveVoiceChat : joinVoiceChat} disabled={audioBusy}>
          {audioBusy ? <RefreshCw size={15} className="wp-spin"/> : <Headphones size={15}/>}
          <span>{audioBusy ? "BAĞLANIYOR" : liveConnected ? "SESLİ SOHBETTEN AYRIL" : "SESLİ SOHBETE KATIL"}</span>
        </button>
        <button type="button" className={"wpv3-audio-control " + (headphonesMuted ? "is-muted" : "")}
          onClick={toggleHeadphones} disabled={!liveConnected} title={headphonesMuted ? "Kulaklık sesini aç" : "Gelen sesi kapat"}>
          {headphonesMuted ? <VolumeX size={16}/> : <Volume2 size={16}/>}
          <span>{headphonesMuted ? "KULAKLIK KAPALI" : "SES AÇIK"}</span>
        </button>
        <button type="button" className={"wpv3-audio-control " + (micOn ? "is-live" : "")}
          onClick={toggleMic} disabled={!liveConnected} title={micOn ? "Mikrofonu kapat" : "Mikrofonu aç"}>
          {micOn ? <Mic size={16}/> : <MicOff size={16}/>}
          <span>{micOn ? "MİKROFON AÇIK" : "MİKROFON KAPALI"}</span>
        </button>
      </div>
      <div className="wp-live-count" title="Sunucudan düzenli güncellenen aktif oda üyesi sayısı"><i className="wpv5-live-dot"/> <Users size={15}/><b>{members.length}</b>/{roomState?.room?.capacity || session.capacity}<small>CANLI</small></div>
    </div>

    <div className="wp-room-layout wpv2-room-layout">
      <main className="wp-room-main">
        <div className="wp-theater-wrap wpv2-theater-wrap wpv3-theater-wrap">
          <div className="wp-theater-scene">
            <div className="wp-wall wp-wall-left"/><div className="wp-wall wp-wall-right"/><div className="wp-back-wall"/>
            <div className="wp-screen-frame wpv2-screen-frame" ref={screenRef}>
              <div className="wp-screen-topline"><span><i/> DELUX CINEMA DISPLAY</span><b>{source ? "NOW SHOWING" : "READY FOR YOUR FILM"}</b></div>
              <div className="wp-player-stage">
                {source?.kind === "youtube" ? <div className="wp-yt-mount" key={source.video_id} ref={ytMountRef}/>
                  : source?.kind === "direct" ? <video ref={videoRef} src={source.url} playsInline controls={!isHost} preload="metadata"
                    onLoadedMetadata={() => { setVideoReady(true); setPlayerError(null); if (playbackRef.current && !sessionRef.current?.isHost) applyRemotePlayback(playbackRef.current); }}
                    onError={() => { setVideoReady(false); setPlayerError({code:0,message:"Video dosyasına erişilemiyor veya tarayıcı bu biçimi desteklemiyor.",url:source.url}); }}
                    onPlay={() => { if (!suppressRef.current && sessionRef.current?.isHost) setPlayback(videoRef.current?.currentTime || 0, true); }}
                    onPause={() => { if (!suppressRef.current && sessionRef.current?.isHost) setPlayback(videoRef.current?.currentTime || 0, false); }}
                    onSeeked={() => { if (!suppressRef.current && sessionRef.current?.isHost) setPlayback(videoRef.current?.currentTime || 0, !videoRef.current?.paused); }}/>
                  : <div className="wp-empty-screen"><Film size={38}/><b>BU AKŞAM NE İZLİYORUZ?</b><span>Video araması yap veya bir bağlantı ekle.</span></div>}
                {source && <div className="wp-player-overlay"><span>{videoReady ? "PLAYER READY" : "PLAYER CONNECTING"}</span><b>{source.quality_note || "Kaynak kalitesi"}</b></div>}
                {playerError && <div className="wpv3-player-error" role="alert">
                  <div className="wpv3-player-error-icon"><Film size={23}/></div>
                  <b>BU VİDEO GÖMÜLÜ OLARAK AÇILAMADI</b>
                  <span>{playerError.message}</span>
                  {playerError.url && <a href={playerError.url} target="_blank" rel="noopener noreferrer">VİDEOYU RESMÎ SAYFASINDA AÇ <ArrowUpRight size={14}/></a>}
                </div>}
                {autoplayBlocked && !playerError && <div className="wpv3-autoplay-notice">
                  <span>Tarayıcı otomatik oynatmayı durdurdu. Senkron izlemeyi başlatmak için dokun.</span>
                  <button type="button" onClick={() => {
                    setAutoplayBlocked(false);
                    if (isHost) controlPlayback("toggle");
                    else if (source?.kind === "youtube") ytPlayerRef.current?.playVideo();
                    else videoRef.current?.play?.().catch(() => setAutoplayBlocked(true));
                  }}><Play size={14}/> İZLEMEYİ BAŞLAT</button>
                </div>}
              </div>
              <button type="button" className="wpv2-fullscreen" onClick={toggleFullscreen} title="Tam ekran"><Maximize2 size={16}/></button>
            </div>
            <div className="wp-side-light wp-side-light-left"/><div className="wp-side-light wp-side-light-right"/>
            <div className="wp-stage-steps"/><div className="wp-floor"/>
            <div className="wp-seats">{members.slice(0, 12).map((member, index) => <div className={"wp-seat seat-" + (index % 6)} key={member.user_id}>
              <span className="wp-seat-avatar"><i>{String(member.user_id) === String(roomState?.room?.owner_user_id) ? "★" : "●"}</i></span>
              <b>{member.alias || "Anonim"}</b>{String(member.user_id) === String(roomState?.room?.owner_user_id) && <small>YÖNETİCİ</small>}
            </div>)}</div>
            <div className="wp-theater-label"><span>DELUX VIRTUAL THEATER</span><b>{members.length} SEYİRCİ</b></div>
          </div>
        </div>

        <div className="wp-film-bar wpv2-film-bar">
          <div><span className="wp-card-kicker">ŞU ANKİ GÖSTERİM</span><h3>{source ? source.title || "Seçili video" : "Henüz video seçilmedi"}</h3><p>{source ? "Oynatma tüm salonda senkronize edilir." : "Bir video seçme isteği gönder ve oda onayını bekle."}</p></div>
          <div className="wp-quality"><Sparkles size={15}/><b>HD / 4K</b><small>Kaynağın desteklediği kalite</small></div>
        </div>

        <div className="wp-playback-controls wpv2-playback-controls">
          <button onClick={() => controlPlayback(-10)} disabled={!isHost || !source}>−10</button>
          <button className="wp-play-button" onClick={() => controlPlayback("toggle")} disabled={!isHost || !source}>{playback?.playing ? <Pause size={18}/> : <Play size={18}/>}</button>
          <button onClick={() => controlPlayback(10)} disabled={!isHost || !source}>+10</button>
          <span>{isHost ? "SENKRON KONTROL SİZDE" : "OYNATMA ODA SAHİBİNDE"}</span>
          {isHost && <small><Crown size={13}/> HOST</small>}
        </div>

        <section className="wp-proposal-panel wpv2-video-picker wpv3-video-picker">
          <div className="wp-section-head"><div><span className="wp-card-kicker">AKILLI VİDEO BULUCU</span><h3>Ne izlemek istersin?</h3></div><span className="wpv2-auto-tag"><i/> OTOMATİK ARAMA AÇIK</span></div>
          {proposal ? <div className="wp-proposal-active">
            <div><b>{proposal.title}</b><p>{proposal.approved}/{proposal.required} onay · İstek süresi sınırlı</p></div>
            {proposal.can_vote && !proposal.my_vote ? <div className="wp-vote-actions">
              <button className="wp-approve" disabled={busy} onClick={() => castVote("approve")}><Check size={15}/> ONAYLA</button>
              <button className="wp-reject" disabled={busy} onClick={() => castVote("reject")}><X size={15}/> REDDET</button>
            </div> : <span className="wp-vote-status">{proposal.my_vote ? "OYUN KAYDEDİLDİ" : "DİĞER ÜYELERİN OYU BEKLENİYOR"}</span>}
          </div> : <>
            <div className="wpv2-source-tabs">
              <button type="button" className={videoMode === "search" ? "active" : ""} onClick={() => { setVideoMode("search"); setSelectedVideo(null); }}><Search size={15}/> VİDEO ADIYLA ARA</button>
              <button type="button" className={videoMode === "link" ? "active" : ""} onClick={() => { setVideoMode("link"); setSelectedVideo(null); }}><Link2 size={15}/> BAĞLANTI GİR</button>
            </div>
            {videoMode === "search" ? <div className="wpv2-video-search">
              <label className="wpv2-search-input"><Search size={17}/><input value={searchTerm} onChange={event => { setSearchTerm(event.target.value); setSelectedVideo(null); setSearchResults([]); }} placeholder="Film veya video adını yaz..." maxLength={120}/>{searchBusy && <RefreshCw size={15} className="wp-spin"/>}</label>
              {selectedVideo && <div className="wpv2-selected-video"><img src={selectedVideo.thumbnail} alt=""/><span><b>{selectedVideo.title}</b><small>{selectedVideo.channel} · {durationLabel(selectedVideo.duration)}</small></span><CheckCircle2 size={18}/></div>}
              {!selectedVideo && searchTerm.trim().length >= 2 && <div className="wpv2-search-results">
                {searchBusy && !searchResults.length ? <div className="wpv2-search-placeholder"><RefreshCw size={16} className="wp-spin"/> Uygun videolar taranıyor...</div>
                  : searchResults.length ? searchResults.map(video => <button type="button" className="wpv2-search-result" key={video.video_id} onClick={() => setSelectedVideo(video)}>
                    <img src={video.thumbnail} alt="" loading="lazy"/><span><b>{video.title}</b><small>{video.channel} · {durationLabel(video.duration)}</small></span><ArrowUpRight size={15}/>
                  </button>)
                  : <div className="wpv2-search-placeholder">Bu arama için sonuç bulunamadı. Farklı bir başlık dene.</div>}
              </div>}
              <p className="wpv2-search-help">Başlığı yazdıkça otomatik arama yapılır. Sonuçlardan birini seçmen yeterli; bağlantıyı elle yazman gerekmez.</p>
            </div> : <div className="wpv2-link-inputs">
              <label><span>VİDEO BAŞLIĞI</span><input value={manualTitle} onChange={event => setManualTitle(event.target.value)} placeholder="Video adı (isteğe bağlı)" maxLength={160}/></label>
              <label><span>VİDEO BAĞLANTISI</span><input value={manualLink} onChange={event => setManualLink(event.target.value)} placeholder="YouTube veya HTTPS MP4/WebM bağlantısı" maxLength={2048}/></label>
            </div>}
            <div className="wpv2-proposal-submit">
              <label className="wp-rights-check"><input type="checkbox" checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)}/><span>Bu içeriği birlikte izleme ve paylaşma hakkım olduğunu onaylıyorum.</span></label>
              <div className="wpv5-action-row">
                <button type="button" className="wp-primary wpv5-host-action" disabled={busy || !isHost || !rightsConfirmed || (videoMode === "search" ? !selectedVideo : !manualLink.trim())} onClick={() => submitProposal(null, "host_start")} title={isHost ? "Seçili videoyu yönetici olarak doğrudan başlat" : "Bu işlem yalnızca oda yöneticisine açık"}>
                  {busy ? <RefreshCw className="wp-spin" size={15}/> : <Crown size={15}/>} YÖNETİCİ OLARAK VİDEOYU AÇ
                </button>
                <button type="button" className="wp-primary wpv5-suggest-action" disabled={busy || !rightsConfirmed || (videoMode === "search" ? !selectedVideo : !manualLink.trim())} onClick={() => submitProposal(null, "suggest")}>
                  {busy ? <RefreshCw className="wp-spin" size={15}/> : <Users size={15}/>} ODAYA VİDEO ÖNER
                </button>
              </div>
              {!isHost && <small className="wpv5-host-hint">Videoyu doğrudan açma yetkisi oda yöneticisinde; sen öneri gönderebilirsin.</small>}
            </div>
          </>}
        </section>
      </main>

      <aside className="wp-room-sidebar wpv2-room-sidebar">
        <div className="wp-side-card">
          <div className="wp-section-head"><div><span className="wp-card-kicker">CANLI KATILIM</span><h3>İzleyiciler</h3></div><b>{members.length}/{roomState?.room?.capacity || session.capacity}</b></div>
          <div className="wp-member-list">{members.map(member => <div className="wp-member" key={member.user_id}>
            <span className="wp-member-avatar">{String(member.user_id) === String(roomState?.room?.owner_user_id) ? <Crown size={15}/> : <Users size={15}/>}</span>
            <span><b>{member.alias}</b><small>{String(member.user_id) === String(roomState?.room?.owner_user_id) ? "ODA SAHİBİ" : "SEYİRCİ"}</small></span>
            {String(member.user_id) === String(roomState?.room?.owner_user_id) && <i/>}
          </div>)}</div>
          <div className="wp-room-audio wpv3-audio-status">
            <span className={liveConnected ? "is-live" : ""}><i/>{liveConnected ? "SESLİ SOHBETE BAĞLISIN" : "SESLİ SOHBETE KATILMADIN"}</span>
            <small><Headphones size={13}/> Ses ve mikrofon kontrolleri üst çubukta.</small>
          </div>
        </div>
        <div className="wp-side-card wp-chat-card">
          <div className="wp-section-head"><div><span className="wp-card-kicker">CANLI SOHBET</span><h3>Sinema sohbeti</h3></div><MessageCircle size={17}/></div>
          <div className="wp-chat-messages">{chatMessages.map(event => <div className="wp-chat-message" key={event.id}><b>{event.payload.alias || "Anonim"}</b><p>{event.payload.message}</p></div>)}
            {!chatMessages.length && <div className="wp-chat-empty">Film başlamadan önce sohbete merhaba de.</div>}
          </div>
          <form className="wp-chat-form" onSubmit={sendChat}><input maxLength={350} placeholder="Bir mesaj yaz..." value={chatDraft} onChange={event => setChatDraft(event.target.value)}/><button disabled={!chatDraft.trim()} aria-label="Mesaj gönder"><Send size={16}/></button></form>
        </div>
        <div className="wp-side-note"><ShieldCheck size={15}/><p>Özel salonlar gizlidir. Film seçimi oda üyelerinin onayıyla başlar. Oynatma ve katılım sunucuda doğrulanır.</p></div>
      </aside>
    </div>
    <div ref={audioMountRef} className="wp-audio-mount" aria-hidden="true"/>
    {error && <div className="wp-error"><X size={15}/>{error}<button onClick={() => setError("")}><X size={14}/></button></div>}
    {audioError && <div className="wp-audio-warning"><Headphones size={15}/>{audioError}<button onClick={() => setAudioError("")}><X size={14}/></button></div>}
  </section>;
}
