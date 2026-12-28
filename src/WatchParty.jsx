import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, Check, CheckCircle2, Clipboard, Copy, Crown, DoorOpen,
  ExternalLink, Film, Headphones, Link2, MessageCircle, Mic, MicOff, MonitorPlay,
  Pause, Play, RefreshCw, Send, ShieldCheck, Sparkles, Users, Volume2, X
} from "lucide-react";
import "./watch-party.css";

const PROVIDERS = [
  { name: "YouTube", url: "https://www.youtube.com/results?search_query=public+domain+films+full+movie", note: "Senkron oynatıcı desteklenir; video gömme izni açık olmalı.", kind: "sync" },
  { name: "Internet Archive", url: "https://archive.org/details/movies", note: "Kamu malı veya paylaşım izni olan MP4/WebM dosyalarını seç.", kind: "sync" },
  { name: "Tubi", url: "https://tubitv.com/", note: "Ücretsiz, reklam destekli katalog; ülke erişimi değişebilir.", kind: "external" },
  { name: "Pluto TV", url: "https://pluto.tv/", note: "Ücretsiz canlı kanallar ve isteğe bağlı içerikler.", kind: "external" },
  { name: "Plex", url: "https://www.plex.tv/watch-free/", note: "Ücretsiz reklam destekli film ve diziler.", kind: "external" },
  { name: "ARTE", url: "https://www.arte.tv/", note: "Ücretsiz film, belgesel ve kültür içerikleri.", kind: "external" },
  { name: "Netflix", url: "https://www.netflix.com/", note: "Resmî yayın sitesi; abonelik ve gömme kısıtları geçerlidir.", kind: "external" },
  { name: "Disney+", url: "https://www.disneyplus.com/", note: "Resmî yayın sitesi; abonelik ve gömme kısıtları geçerlidir.", kind: "external" },
  { name: "Exxen", url: "https://www.exxen.com/", note: "Resmî yayın sitesi; abonelik ve gömme kısıtları geçerlidir.", kind: "external" },
  { name: "Prime Video", url: "https://www.primevideo.com/", note: "Resmî yayın sitesi; abonelik ve gömme kısıtları geçerlidir.", kind: "external" },
];

const API_ROOT = "/api/v1/watch-party";

async function apiRequest(apiBase, path, options = {}) {
  const response = await fetch(apiBase + API_ROOT + path, {
    credentials: "include",
    cache: "no-store",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "İstek tamamlanamadı.");
  return data;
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

export default function WatchParty({ user, apiBase, notify, onExit }) {
  const [capacity, setCapacity] = useState(8);
  const [joinCode, setJoinCode] = useState("");
  const [session, setSession] = useState(null);
  const [roomState, setRoomState] = useState(null);
  const [catalog, setCatalog] = useState(PROVIDERS);
  const [sourceTitle, setSourceTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [audioError, setAudioError] = useState("");
  const [micOn, setMicOn] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [copyLabel, setCopyLabel] = useState("KODU KOPYALA");
  const [videoReady, setVideoReady] = useState(false);

  const liveKitRoomRef = useRef(null);
  const audioMountRef = useRef(null);
  const audioElementsRef = useRef(new Set());
  const videoRef = useRef(null);
  const ytMountRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const sessionRef = useRef(null);
  const playbackRef = useRef(null);
  const cursorRef = useRef(0);
  const lastPublishRef = useRef(0);
  const lastRemoteStateRef = useRef("");
  const suppressRef = useRef(false);

  const playback = roomState?.playback;
  const source = playback?.source;
  const members = roomState?.members || [];
  const proposal = roomState?.proposal;
  const isHost = !!playback?.is_host;
  const chatEvents = chatMessages;

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    playbackRef.current = playback;
  }, [playback]);

  useEffect(() => {
    let alive = true;
    apiRequest(apiBase, "/catalog")
      .then(data => {
        if (!alive) return;
        const mapped = [
          ...(data.synchronized || []).map(item => ({ ...item, kind: "sync" })),
          ...(data.official_platforms || []).map(item => ({ ...item, kind: "external" })),
        ];
        if (mapped.length) setCatalog(mapped);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [apiBase]);

  const disconnectLiveKit = async () => {
    const room = liveKitRoomRef.current;
    liveKitRoomRef.current = null;
    if (room) {
      try { await room.localParticipant.setMicrophoneEnabled(false); } catch {}
      try { await room.disconnect(); } catch {}
    }
    audioElementsRef.current.forEach(element => {
      try { element.remove(); } catch {}
    });
    audioElementsRef.current.clear();
    setMicOn(false);
    setLiveConnected(false);
  };

  const attachLiveKit = async (data) => {
    try {
      const { Room, RoomEvent } = await import("livekit-client");
      const room = new Room({ adaptiveStream: true, dynacast: true });
      room.on(RoomEvent.TrackSubscribed, track => {
        const element = track.attach();
        element.autoplay = true;
        element.playsInline = true;
        audioMountRef.current?.appendChild(element);
        audioElementsRef.current.add(element);
      });
      room.on(RoomEvent.TrackUnsubscribed, track => {
        track.detach().forEach(element => {
          audioElementsRef.current.delete(element);
          element.remove();
        });
      });
      await room.connect(data.url, data.token);
      liveKitRoomRef.current = room;
      setLiveConnected(true);
    } catch (err) {
      setAudioError("Sinema ve film senkronu açık; sesli oda bağlantısı kurulamadı: " + (err?.message || "LiveKit bağlantısı"));
    }
  };

  const enterSession = async (data) => {
    cursorRef.current = 0;
    setRoomState(null);
    setChatMessages([]);
    setSession({ ...data, isHost: !!data.is_host });
    setError("");
    setAudioError("");
    await attachLiveKit(data);
  };

  const createRoom = async () => {
    setBusy(true); setError("");
    try {
      const data = await apiRequest(apiBase, "/rooms", {
        method: "POST", body: JSON.stringify({ capacity }),
      });
      await enterSession(data);
      notify?.("Delux sinema odası oluşturuldu.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const joinRoom = async (event) => {
    event?.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) {
      setError("6 karakterli oda kodunu gir.");
      return;
    }
    setBusy(true); setError("");
    try {
      const data = await apiRequest(apiBase, "/rooms/join", {
        method: "POST", body: JSON.stringify({ code }),
      });
      await enterSession(data);
      notify?.("Sinema odasına katıldın.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const leaveRoom = async () => {
    const active = sessionRef.current;
    if (!active) return;
    setBusy(true);
    try {
      await apiRequest(apiBase, "/rooms/leave", {
        method: "POST", body: JSON.stringify({ code: active.code }),
      });
    } catch (err) {
      setError(err.message);
    }
    await disconnectLiveKit();
    setSession(null);
    setRoomState(null);
    setChatMessages([]);
    cursorRef.current = 0;
    setBusy(false);
    onExit?.();
  };

  useEffect(() => {
    if (!session?.code) return undefined;
    let alive = true;
    const poll = async () => {
      try {
        const data = await apiRequest(
          apiBase,
          "/rooms/" + encodeURIComponent(session.code) + "/state?after=" + cursorRef.current
        );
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
          if (event.type === "proposal_requested" && event.payload?.proposal_id) {
            notify?.("Bir oda üyesi film seçmek istiyor. Onayını bekliyor.");
          }
          if (event.type === "proposal_approved") notify?.("Film seçimi oda tarafından onaylandı.");
          if (event.type === "proposal_rejected") notify?.("Film seçme isteği reddedildi.");
        }
      } catch (err) {
        if (alive) setError(err.message);
      }
    };
    const heartbeat = () => apiRequest(apiBase, "/rooms/heartbeat", {
      method: "POST", body: JSON.stringify({ code: session.code }),
    }).catch(() => {});
    poll();
    const pollTimer = window.setInterval(poll, 1800);
    const heartbeatTimer = window.setInterval(heartbeat, 15000);
    heartbeat();
    return () => {
      alive = false;
      window.clearInterval(pollTimer);
      window.clearInterval(heartbeatTimer);
    };
  }, [apiBase, session?.code, notify]);

  const submitProposal = async (event) => {
    event.preventDefault();
    if (!session) return;
    setBusy(true); setError("");
    try {
      const data = await apiRequest(apiBase, "/rooms/" + session.code + "/proposals", {
        method: "POST",
        body: JSON.stringify({
          title: sourceTitle.trim(),
          url: sourceUrl.trim(),
          rights_confirmed: rightsConfirmed,
        }),
      });
      setSourceTitle(""); setSourceUrl(""); setRightsConfirmed(false);
      notify?.(data.status === "approved" ? "Film seçimi onaylandı." : "Film seçme isteği odadaki üyelere gönderildi.");
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const castVote = async (vote) => {
    if (!proposal?.id || !session) return;
    setBusy(true); setError("");
    try {
      await apiRequest(apiBase, "/rooms/" + session.code + "/proposals/" + proposal.id + "/vote", {
        method: "POST", body: JSON.stringify({ vote }),
      });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const sendChat = async (event) => {
    event.preventDefault();
    const message = chatDraft.trim();
    if (!message || !session) return;
    setChatDraft("");
    try {
      await apiRequest(apiBase, "/rooms/" + session.code + "/chat", {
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
      await apiRequest(apiBase, "/rooms/" + session.code + "/playback", {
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

  const controlPlayback = (action) => {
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
      if (video.paused) video.play().catch(() => setError("Oynatma için ekrana dokun."));
      else video.pause();
    } else {
      video.currentTime = Math.max(0, video.currentTime + action);
      setPlayback(video.currentTime, !video.paused);
    }
  };

  const applyRemotePlayback = (nextPlayback) => {
    if (!nextPlayback || nextPlayback.is_host) return;
    const updated = Date.parse(nextPlayback.updated_at || "");
    const target = Math.max(0, Number(nextPlayback.position || 0) +
      (nextPlayback.playing && Number.isFinite(updated) ? Math.max(0, (Date.now() - updated) / 1000) : 0));
    const signature = [nextPlayback.updated_at, nextPlayback.playing, Math.floor(target)].join(":");
    const previous = lastRemoteStateRef.current;
    if (previous === signature) return;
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
      if (nextPlayback.playing && video.paused) video.play().catch(() => setError("Oynatma için ekrana dokun."));
      if (!nextPlayback.playing && !video.paused) video.pause();
    }
    window.setTimeout(() => { suppressRef.current = false; }, 700);
  };

  useEffect(() => {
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
        width: "100%",
        height: "100%",
        videoId: source.video_id,
        playerVars: {
          autoplay: 0, controls: 0, disablekb: 1, playsinline: 1,
          rel: 0, modestbranding: 1, origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (disposed) return;
            ytPlayerRef.current = player;
            setVideoReady(true);
            if (playbackRef.current) applyRemotePlayback(playbackRef.current);
          },
          onStateChange: event => {
            if (!sessionRef.current || !sessionRef.current.isHost || suppressRef.current) return;
            const state = event.data;
            const playing = state === YT.PlayerState.PLAYING;
            if (state === YT.PlayerState.PLAYING || state === YT.PlayerState.PAUSED || state === YT.PlayerState.ENDED) {
              setPlayback(player.getCurrentTime?.() || 0, playing);
            }
          },
          onError: () => setError("Bu video YouTube tarafından gömülü oynatmaya kapatılmış olabilir."),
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
    if (source && roomState?.playback && !isHost) {
      applyRemotePlayback(roomState.playback);
    }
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
    if (!room) { setAudioError("Ses bağlantısı hazır değil."); return; }
    try {
      await room.localParticipant.setMicrophoneEnabled(!micOn);
      setMicOn(!micOn);
    } catch (err) {
      setAudioError("Mikrofon açılamadı: " + (err?.message || "Tarayıcı izni gerekli."));
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.code);
      setCopyLabel("KOPYALANDI");
      window.setTimeout(() => setCopyLabel("KODU KOPYALA"), 1800);
    } catch {
      setCopyLabel("KOD: " + session.code);
    }
  };

  const openProvider = (provider) => window.open(provider.url, "_blank", "noopener,noreferrer");

  if (!session) {
    return <section className="wp-shell">
      <div className="wp-hero">
        <div className="wp-hero-copy">
          <span className="wp-kicker"><span/> DELUX COMMUNITY CINEMA</span>
          <h2>DELUX <em>WATCH PARTY</em></h2>
          <p>Arkadaşlarınla özel bir sinema odası aç. Aynı filmi senkron izle, sesli sohbet et ve 3D salonda buluş.</p>
          <div className="wp-hero-tags"><span><ShieldCheck size={14}/> DAVET KODLU ODALAR</span><span><Headphones size={14}/> CANLI SES</span><span><Sparkles size={14}/> 3D SİNEMA</span></div>
        </div>
        <div className="wp-hero-art" aria-hidden="true"><div className="wp-hero-screen"/><div className="wp-hero-seat seat-a"/><div className="wp-hero-seat seat-b"/><div className="wp-hero-seat seat-c"/></div>
      </div>
      <div className="wp-lobby-grid">
        <div className="wp-lobby-card">
          <div className="wp-card-kicker"><Film size={16}/> YENİ SİNEMA ODASI</div>
          <h3>Arkadaşlarını davet et</h3>
          <p>Bir oda oluştur, kapasiteyi seç ve altı karakterli davet kodunu paylaş.</p>
          <label className="wp-field-label" htmlFor="wp-capacity">ODA KAPASİTESİ</label>
          <select id="wp-capacity" value={capacity} onChange={event => setCapacity(Number(event.target.value))}>
            {[2,3,4,6,8,10,12].map(value => <option value={value} key={value}>{value} kişi</option>)}
          </select>
          <button className="wp-primary" disabled={busy} onClick={createRoom}>{busy ? <RefreshCw className="wp-spin" size={16}/> : <Film size={16}/>} SİNEMA OLUŞTUR</button>
        </div>
        <form className="wp-lobby-card wp-join-card" onSubmit={joinRoom}>
          <div className="wp-card-kicker"><Users size={16}/> DAVET KODUYLA KATIL</div>
          <h3>Arkadaşının odasına gir</h3>
          <p>Paylaşılan oda kodunu gir. Üyeler ve film seçme istekleri canlı güncellenir.</p>
          <label className="wp-field-label" htmlFor="wp-code">SİNEMA KODU</label>
          <input id="wp-code" maxLength={6} autoCapitalize="characters" autoComplete="off" placeholder="ÖR. A7K9PQ" value={joinCode} onChange={event => setJoinCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}/>
          <button className="wp-primary" disabled={busy || joinCode.length !== 6}>{busy ? <RefreshCw className="wp-spin" size={16}/> : <ArrowUpRight size={16}/>} ODAYA KATIL</button>
        </form>
      </div>
      <div className="wp-provider-section">
        <div className="wp-section-head"><div><span className="wp-card-kicker">YAYIN KAYNAKLARI</span><h3>Ücretsiz ve resmî platformlar</h3></div><span className="wp-safe-chip"><ShieldCheck size={13}/> LİSANSLI KAYNAK</span></div>
        <div className="wp-provider-grid">{catalog.map(provider => <button type="button" className="wp-provider-card" key={provider.id || provider.name} onClick={() => openProvider(provider)}>
          <span className={provider.kind === "sync" ? "wp-provider-icon is-sync" : "wp-provider-icon"}>{provider.kind === "sync" ? <MonitorPlay size={19}/> : <ExternalLink size={18}/>}</span>
          <b>{provider.name}</b><small>{provider.note}</small><i>{provider.kind === "sync" ? "SENKRON KAYNAK" : "RESMÎ SİTEYİ AÇ"} <ArrowUpRight size={13}/></i>
        </button>)}</div>
        <p className="wp-footnote">Netflix, Disney+ ve Exxen gibi ücretli servisler yalnızca kendi resmî sitelerinden açılır. DRM veya bölge kısıtlaması aşılmaz. Senkron oynatma yalnızca YouTube gömme izni açık videolarda ve doğrudan MP4/WebM dosyalarında desteklenir.</p>
      </div>
      {error && <div className="wp-error"><X size={15}/>{error}</div>}
    </section>;
  }

  return <section className="wp-shell wp-in-room">
    <div className="wp-room-topbar">
      <button className="wp-back" onClick={leaveRoom} disabled={busy}><ArrowLeft size={15}/> ANONİM'E DÖN</button>
      <div className="wp-room-code"><span><i/> SİNEMA ODASI</span><b>{session.code}</b><button onClick={copyCode}><Copy size={13}/> {copyLabel}</button></div>
      <div className="wp-live-count"><Users size={15}/>{members.length}/{roomState?.room?.capacity || session.capacity}</div>
    </div>
    <div className="wp-room-layout">
      <main className="wp-room-main">
        <div className="wp-theater-wrap">
          <div className="wp-theater-scene">
            <div className="wp-wall wp-wall-left"/><div className="wp-wall wp-wall-right"/>
            <div className="wp-back-wall"/>
            <div className="wp-screen-frame">
              <div className="wp-screen-topline"><span><i/> DELUX CINEMA DISPLAY</span><b>{source ? "NOW SHOWING" : "READY FOR YOUR FILM"}</b></div>
              <div className="wp-player-stage">
                {source?.kind === "youtube" ? <div className="wp-yt-mount" key={source?.video_id} ref={ytMountRef}/> :
                  source?.kind === "direct" ? <video ref={videoRef} src={source.url} playsInline preload="metadata" onLoadedMetadata={() => { if (playbackRef.current && !sessionRef.current?.isHost) applyRemotePlayback(playbackRef.current); }} onPlay={() => { if (!suppressRef.current && sessionRef.current?.isHost) setPlayback(videoRef.current?.currentTime || 0, true); }} onPause={() => { if (!suppressRef.current && sessionRef.current?.isHost) setPlayback(videoRef.current?.currentTime || 0, false); }} onSeeked={() => { if (!suppressRef.current && sessionRef.current?.isHost) setPlayback(videoRef.current?.currentTime || 0, !videoRef.current?.paused); }} /> :
                  <div className="wp-empty-screen"><Film size={38}/><b>BU AKŞAM NE İZLİYORUZ?</b><span>Film seçme isteği gönder ve arkadaşlarının onayını al.</span></div>}
                {source && <div className="wp-player-overlay"><span>{videoReady ? "PLAYER READY" : "PLAYER CONNECTING"}</span><b>{source.quality_note || "Kaynak kalitesi"}</b></div>}
              </div>
            </div>
            <div className="wp-side-light wp-side-light-left"/><div className="wp-side-light wp-side-light-right"/>
            <div className="wp-stage-steps"/>
            <div className="wp-floor"/>
            <div className="wp-seats">
              {members.slice(0, 12).map((member, index) => <div className={"wp-seat seat-" + (index % 6)} key={member.user_id}>
                <span className="wp-seat-avatar"><i>{String(member.user_id) === String(roomState?.room?.owner_user_id) ? "★" : "●"}</i></span>
                <b>{member.alias || "Anonim"}</b>
                {roomState?.playback?.is_host && index === 0 && <small>YÖNETİCİ</small>}
              </div>)}
            </div>
            <div className="wp-theater-label"><span>DELUX VIRTUAL THEATER</span><b>{members.length} SEYİRCİ</b></div>
          </div>
        </div>

        <div className="wp-film-bar">
          <div><span className="wp-card-kicker">ŞU ANKİ GÖSTERİM</span><h3>{source ? (source.title || "Seçili film") : "Henüz film seçilmedi"}</h3><p>{source ? "Kaynağın sunduğu çözünürlükte oynatılır." : "Önce bir film seçme isteği gönder."}</p></div>
          <div className="wp-quality"><Sparkles size={15}/><b>HD / 4K DESTEĞİ</b><small>Kaynağa bağlı</small></div>
        </div>
        <div className="wp-playback-controls">
          <button onClick={() => controlPlayback(-10)} disabled={!isHost || !source} title="10 saniye geri">−10</button>
          <button className="wp-play-button" onClick={() => controlPlayback("toggle")} disabled={!isHost || !source} title="Oynat / duraklat">
            {playback?.playing ? <Pause size={18}/> : <Play size={18}/>}
          </button>
          <button onClick={() => controlPlayback(10)} disabled={!isHost || !source} title="10 saniye ileri">+10</button>
          <span>{isHost ? "SENKRON KONTROL SİZDE" : "OYNATMA ODA SAHİBİNDE"}</span>
          {isHost && <small><Crown size={13}/> HOST</small>}
        </div>

        <div className="wp-proposal-panel">
          <div className="wp-section-head"><div><span className="wp-card-kicker">TOPLULUK SEÇİMİ</span><h3>Film seçme isteği</h3></div><span className="wp-pending-label">{proposal ? "ONAY BEKLİYOR" : "YENİ ÖNERİ"}</span></div>
          {proposal ? <div className="wp-proposal-active">
            <div><b>{proposal.title}</b><p>{proposal.approved}/{proposal.required} onay · İstek süresi sınırlı</p></div>
            {proposal.can_vote && !proposal.my_vote ? <div className="wp-vote-actions">
              <button className="wp-approve" disabled={busy} onClick={() => castVote("approve")}><Check size={15}/> İZİN VER</button>
              <button className="wp-reject" disabled={busy} onClick={() => castVote("reject")}><X size={15}/> REDDET</button>
            </div> : <span className="wp-vote-status">{proposal.my_vote ? "OYUN KAYDEDİLDİ" : "DİĞER ÜYELERİN OYU BEKLENİYOR"}</span>}
          </div> : <form className="wp-source-form" onSubmit={submitProposal}>
            <label><span>FİLM / VİDEO ADI</span><input minLength={2} maxLength={160} required placeholder="Örn. Public domain film gecesi" value={sourceTitle} onChange={event => setSourceTitle(event.target.value)}/></label>
            <label><span>YOUTUBE VEYA MP4 / WEBM BAĞLANTISI</span><input type="url" required placeholder="https://youtu.be/..." value={sourceUrl} onChange={event => setSourceUrl(event.target.value)}/></label>
            <label className="wp-rights-check"><input type="checkbox" checked={rightsConfirmed} onChange={event => setRightsConfirmed(event.target.checked)}/><span>Bu içeriği paylaşma ve birlikte izleme iznim / hakkım olduğunu onaylıyorum.</span></label>
            <button className="wp-primary" disabled={busy || !rightsConfirmed}><Film size={16}/> ODAYA FİLM SEÇME İSTEĞİ GÖNDER</button>
          </form>}
        </div>
      </main>

      <aside className="wp-room-sidebar">
        <div className="wp-side-card">
          <div className="wp-section-head"><div><span className="wp-card-kicker">CANLI KATILIM</span><h3>İzleyiciler</h3></div><b>{members.length}/{roomState?.room?.capacity || session.capacity}</b></div>
          <div className="wp-member-list">{members.map((member, index) => <div className="wp-member" key={member.user_id}>
            <span className="wp-member-avatar">{String(member.user_id) === String(roomState?.room?.owner_user_id) ? <Crown size={15}/> : <Users size={15}/>}</span><span><b>{member.alias}</b><small>{String(member.user_id) === String(roomState?.room?.owner_user_id) ? "ODA SAHİBİ" : "SEYİRCİ"}</small></span>
            {String(member.user_id) === String(roomState?.room?.owner_user_id) && <i/>}
          </div>)}</div>
          <div className="wp-room-audio">
            <button className={micOn ? "is-on" : ""} onClick={toggleMic} disabled={!liveConnected}>
              {micOn ? <Mic size={15}/> : <MicOff size={15}/>} {micOn ? "MİKROFONU KAPAT" : "MİKROFONU AÇ"}
            </button>
            <small><Volume2 size={13}/> Sesli sohbet LiveKit üzerinden</small>
          </div>
        </div>
        <div className="wp-side-card wp-chat-card">
          <div className="wp-section-head"><div><span className="wp-card-kicker">CANLI SOHBET</span><h3>Sinema sohbeti</h3></div><MessageCircle size={17}/></div>
          <div className="wp-chat-messages">{chatEvents.map(event => <div className="wp-chat-message" key={event.id}><b>{event.payload.alias || "Anonim"}</b><p>{event.payload.message}</p></div>)}
            {!chatEvents.length && <div className="wp-chat-empty">Film başlamadan önce sohbete merhaba de.</div>}
          </div>
          <form className="wp-chat-form" onSubmit={sendChat}><input maxLength={350} placeholder="Bir mesaj yaz..." value={chatDraft} onChange={event => setChatDraft(event.target.value)}/><button disabled={!chatDraft.trim()} aria-label="Mesaj gönder"><Send size={16}/></button></form>
        </div>
        <div className="wp-side-note"><ShieldCheck size={15}/><p>Oda davet koduyla korunur. Üyelik, film onayları ve oynatma kontrolü sunucuda doğrulanır. Ses kaydı yapılmaz.</p></div>
      </aside>
    </div>
    <div ref={audioMountRef} className="wp-audio-mount" aria-hidden="true"/>
    {error && <div className="wp-error"><X size={15}/>{error}<button onClick={() => setError("")}><X size={14}/></button></div>}
    {audioError && <div className="wp-audio-warning"><Headphones size={15}/>{audioError}<button onClick={() => setAudioError("")}><X size={14}/></button></div>}
  </section>;
}
