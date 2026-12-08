import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, ArrowDownToLine, CheckCircle2, ChevronRight,
  CircleAlert, Clock3, Globe2, LockKeyhole, MapPin, Plus, RefreshCw,
  ShieldCheck, Smartphone, Trash2, Wifi, WifiOff, Monitor, Server, Users,
  Cable, Zap
} from "lucide-react";
import "./vpn-control.css";

const PLATFORM_LABELS = {
  android: "Android",
  ios: "iPhone / iPad",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux"
};

function bytes(value) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return n + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024, i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return v.toFixed(v >= 100 ? 0 : 1) + " " + units[i];
}

function displayTime(value) {
  if (!value) return "Henüz bağlantı yok";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Bilinmiyor" : date.toLocaleString("tr-TR");
}

function friendlyError(detail) {
  if (Array.isArray(detail)) return detail.map(x => x.msg || "Geçersiz alan").join(" · ");
  return typeof detail === "string" ? detail : "İşlem tamamlanamadı.";
}

export default function VpnControl({ apiBase, notify }) {
  const [intro, setIntro] = useState(1);
  const [introDone, setIntroDone] = useState(false);
  const [server, setServer] = useState(null);
  const [regions, setRegions] = useState([]);
  const [devices, setDevices] = useState([]);
  const [ping, setPing] = useState(null);
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("windows");
  const [regionId, setRegionId] = useState("");
  const [selectedDevice, setSelectedDevice] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [lastChecked, setLastChecked] = useState(null);
  const [connectGuideOpen, setConnectGuideOpen] = useState(false);
  const configured = server?.configured === true;
  const serverOnline = configured && server?.online === true;

  const request = useCallback(async (path, options = {}) => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    let response;
    try {
      response = await fetch(apiBase + path, {
        credentials: "include",
        cache: "no-store",
        ...options,
        signal: controller.signal,
        headers: { ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) }
      });
    } catch {
      if (controller.signal.aborted) throw new Error("VPN isteği zaman aşımına uğradı. Sunucu durumunu kontrol et.");
      throw new Error("Delux API'ye ulaşılamadı. Bağlantını kontrol et.");
    } finally {
      window.clearTimeout(timeout);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(friendlyError(data.detail));
    return data;
  }, [apiBase]);

  const refresh = useCallback(async () => {
    setBusy("refresh");
    setError("");
    try {
      const [s, r, d, p] = await Promise.allSettled([
        request("/api/v1/vpn/status"),
        request("/api/v1/vpn/regions"),
        request("/api/v1/vpn/devices"),
        request("/api/v1/vpn/ping")
      ]);
      let succeeded = false;
      if (s.status === "fulfilled") { setServer(s.value); succeeded = true; }
      if (r.status === "fulfilled") { setRegions(r.value.regions || []); succeeded = true; }
      if (d.status === "fulfilled") {
        const nextDevices = d.value.devices || [];
        setDevices(nextDevices);
        setSelectedDevice(current => current && nextDevices.some(item => item.id === current) ? current : (nextDevices[0]?.id || ""));
        succeeded = true;
      }
      if (p.status === "fulfilled") {
        const measuredPing = p.value?.latency_ms == null ? null : Number(p.value.latency_ms);
        setPing({ ...p.value, latency_ms: Number.isFinite(measuredPing) ? measuredPing : null });
        succeeded = true;
      }
      const failed = [s, r, d, p].find(item => item.status === "rejected");
      if (failed) setError(failed.reason?.message || "Bazı VPN bilgileri yenilenemedi.");
      if (succeeded) setLastChecked(new Date());
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }, [request]);

  useEffect(() => {
    let timeout;
    const timer = window.setInterval(() => {
      setIntro(current => {
        const next = Math.min(100, current + (current < 55 ? 3 : 2));
        if (next >= 100) {
          window.clearInterval(timer);
          timeout = window.setTimeout(() => setIntroDone(true), 260);
        }
        return next;
      });
    }, 25);
    return () => { window.clearInterval(timer); window.clearTimeout(timeout); };
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!configured) return undefined;
    let active = true;
    const timer = window.setInterval(async () => {
      try {
        const data = await request("/api/v1/vpn/devices");
        if (active) {
          setDevices(data.devices || []);
          setLastChecked(new Date());
        }
      } catch {
        // Keep the last verified state visible; the manual refresh shows errors.
      }
    }, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [configured, request]);

  const addDevice = async event => {
    event.preventDefault();
    if (name.trim().length < 2) {
      setError("Cihaz adı en az 2 karakter olmalı.");
      return;
    }
    setBusy("create");
    setError("");
    try {
      const result = await request("/api/v1/vpn/devices", {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), platform, region_id: regionId || null })
      });
      setName("");
      await refresh();
      if (result.device?.id) setSelectedDevice(result.device.id);
      notify?.("Cihaz profili oluşturuldu.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const downloadConfig = async device => {
    if (!device?.id) return;
    setBusy("config-" + device.id);
    setError("");
    try {
      const data = await request("/api/v1/vpn/devices/" + encodeURIComponent(device.id) + "/config");
      const blob = new Blob([data.config], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = data.filename || "delux-vpn.conf";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      notify?.("Güvenli VPN yapılandırması indirildi.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const revoke = async device => {
    if (!device?.id || !window.confirm(device.name + " cihazının VPN erişimi kalıcı olarak iptal edilsin mi?")) return;
    setBusy("revoke");
    setError("");
    try {
      await request("/api/v1/vpn/devices/" + encodeURIComponent(device.id), { method: "DELETE" });
      await refresh();
      notify?.("Cihazın VPN erişimi iptal edildi.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  };

  const selected = devices.find(device => device.id === selectedDevice);
  const activeDevices = useMemo(() => devices.filter(device => device.online === true || device.connected === true).length, [devices]);
  if (!introDone) return (
    <section className="vpn-intro">
      <div className="vpn-intro-grid" />
      <div className="vpn-intro-emblem"><ShieldCheck size={42} /></div>
      <span className="vpn-intro-kicker">DELUX PRIVATE NETWORK / SECURE NODE</span>
      <h1>DELUX <em>VPN</em></h1>
      <p>Güvenli bağlantı merkezi başlatılıyor...</p>
      <div className="vpn-intro-track"><span style={{ width: intro + "%" }} /></div>
      <div className="vpn-intro-meta"><b>{String(intro).padStart(2, "0")}%</b><span>{intro < 35 ? "ŞİFRELİ OTURUM HAZIRLANIYOR" : intro < 75 ? "VPN DENETİM MODÜLLERİ YÜKLENİYOR" : "SUNUCU DURUMU KONTROL EDİLİYOR"}</span></div>
    </section>
  );

  return (
    <div className="vpn-page">
      <header className="vpn-heading">
        <div>
          <span className="vpn-kicker"><i /> DELUX NETWORK / PRIVATE TUNNEL</span>
          <h1>VPN <em>KONTROL MERKEZİ</em></h1>
          <p>Cihaz profillerini yönet, güvenli yapılandırmanı indir ve bağlantı durumunu takip et.</p>
        </div>
        <button className="vpn-refresh" onClick={refresh} disabled={!!busy}><RefreshCw size={15} className={busy === "refresh" ? "vpn-spinning" : ""} /> YENİLE</button>
      </header>

      <section className={"vpn-hero " + (serverOnline ? "is-online" : "")}>
        <div className="vpn-hero-scan" />
        <div className="vpn-hero-copy">
          <span className="vpn-node-label"><i /> DELUX WIREGUARD NODE</span>
          <h2>{serverOnline ? "SUNUCU ÇEVRİMİÇİ" : configured ? "SUNUCUYA ULAŞILAMIYOR" : "VPN SUNUCUSU BEKLENİYOR"}</h2>
          <p>{serverOnline ? (server.server_name || "Delux VPN") + (server.region ? " · " + server.region : "") : configured ? "VPN düğümü yanıt vermiyor. Durumu yeniden kontrol et." : "Kontrol paneli hazır. Gerçek VPN bağlantısı için WireGuard sunucu düğümünün kurulması gerekiyor."}</p>
          <div className="vpn-hero-tags"><span><LockKeyhole size={13} /> WireGuard</span><span><ShieldCheck size={13} /> Şifreli tünel</span><span><Globe2 size={13} /> Çoklu cihaz</span></div>
          <button className="vpn-hero-connect" onClick={() => selected && downloadConfig(selected)} disabled={!configured || !selected || !selected.enabled || !!busy}>
            <Wifi size={17}/>{!configured ? "SUNUCU BEKLENİYOR" : !selected ? "ÖNCE CİHAZ EKLE" : selected.online ? "PROFİLİ AÇ / YENİDEN İÇE AKTAR" : "VPN'E BAĞLAN"}
            <ChevronRight size={16}/>
          </button>
          {serverOnline && <div className="vpn-endpoint-info"><span>ÇIKIŞ IP <b>{server.public_ip || "—"}</b></span><span>UDP <b>{server.endpoint || "51820"}</b></span></div>}
        </div>
        <div className="vpn-hero-orb"><div><Wifi size={32} /></div><span>{serverOnline ? "NODE ONLINE" : configured ? "NODE ERROR" : "NODE OFFLINE"}</span></div>
      </section>

      <div className="vpn-stats">
        <article><Server /><small>SUNUCU DURUMU</small><b className={serverOnline ? "ok" : "pending"}>{serverOnline ? "AKTİF" : configured ? "HATA" : "BEKLEMEDE"}</b></article>
        <article><Users /><small>BAĞLI CİHAZ</small><b>{configured ? activeDevices : "—"}</b></article>
        <article><Activity /><small>VPN YÖNETİM PİNGİ</small><b>{ping?.latency_ms != null ? Number(ping.latency_ms).toFixed(0) + " ms" : "—"}</b></article>
        <article><MapPin /><small>VPN KONUMU</small><b>{server?.region || "—"}</b></article>
      </div>

      {!configured && (
        <section className="vpn-setup-alert">
          <AlertTriangle size={19} />
          <div><b>VPN veri sunucusu henüz bağlanmadı</b><p>Bu ekranda sahte bağlantı gösterilmiyor. WireGuard tünelini çalıştırmak için UDP destekli ayrı bir sunucu ve Delux VPN yönetim servisi gerekiyor. Web uygulaması tek başına cihazın sistem trafiğini VPN'e alamaz.</p></div>
        </section>
      )}

      {!configured && (
        <section className="vpn-free-alt">
          <div className="vpn-free-copy">
            <span>FREE PERSONAL NETWORK</span>
            <h3>ÜCRETSİZ ÖZEL AĞ ALTERNATİFİ</h3>
            <p>Rastgele açık proxyleri kullanmak yerine, yalnızca kendi cihazların ve davet ettiğin kişiler için özel ağ kurabilirsin. Tailscale kişisel planı 6 kullanıcıya kadar ücretsizdir; cihaz sayısı sınırsızdır. Bu seçenek Delux üzerinden herkese açık VPN sağlamaz ve kişisel, ticari olmayan kullanım içindir.</p>
            <small>Çıkış noktası olarak yalnızca sana ait veya kullanma iznin olan bir cihazı seç.</small>
          </div>
          <div className="vpn-free-actions">
            <a href="https://tailscale.com/download" target="_blank" rel="noreferrer">RESMÎ UYGULAMAYI AÇ <ChevronRight size={14}/></a>
            <a href="https://tailscale.com/docs/features/exit-nodes" target="_blank" rel="noreferrer">ÖZEL AĞ NASIL ÇALIŞIR? <ChevronRight size={14}/></a>
          </div>
        </section>
      )}

      <div className="vpn-workspace">
        <section className="vpn-panel vpn-create-panel">
          <div className="vpn-panel-title"><div><span>DEVICE PROVISIONING</span><h3>YENİ CİHAZ EKLE</h3></div><span className="vpn-index">01</span></div>
          <p className="vpn-panel-desc">Her telefon veya bilgisayar için ayrı WireGuard profili oluştur.</p>
          <form className="vpn-create-form" onSubmit={addDevice}>
            <label>PROFİL / CİHAZ ADI</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Örn. Benim bilgisayarım" maxLength={40} required disabled={!configured || !!busy} />
            <label>CİHAZ TÜRÜ</label>
            <div className="vpn-platforms">
              {Object.entries(PLATFORM_LABELS).map(([value, label]) => (
                <button type="button" key={value} className={platform === value ? "selected" : ""} onClick={() => setPlatform(value)} disabled={!configured || !!busy}>
                  {value === "android" || value === "ios" ? <Smartphone size={16} /> : <Monitor size={16} />}{label}
                </button>
              ))}
            </div>
            {regions.length > 0 && <>
              <label>BAĞLANTI KONUMU</label>
              <select value={regionId} onChange={e => setRegionId(e.target.value)} disabled={!configured || !!busy}>
                <option value="">Otomatik / En uygun</option>
                {regions.map(region => <option key={region.id} value={region.id}>{region.name}{region.country ? " · " + region.country : ""}</option>)}
              </select>
            </>}
            <button className="vpn-primary" disabled={!configured || !name.trim() || !!busy}><Plus size={16} />{busy === "create" ? "PROFİL OLUŞTURULUYOR..." : "GÜVENLİ CİHAZ PROFİLİ OLUŞTUR"}</button>
          </form>
          <div className="vpn-secure-note"><ShieldCheck size={15} /> Her cihaz için ayrı anahtar. Bir cihazı iptal etmek diğer cihazların bağlantısını etkilemez.</div>
        </section>

        <section className="vpn-panel vpn-device-panel">
          <div className="vpn-panel-title"><div><span>MY ENDPOINTS</span><h3>CİHAZLARIM</h3></div><span className="vpn-index">02</span></div>
          <p className="vpn-panel-desc">Yalnızca hesabına ait VPN profilleri listelenir.</p>
          {!configured ? (
            <div className="vpn-empty"><LockKeyhole size={25} /><b>Sunucu bağlantısı bekleniyor</b><p>VPN sunucusu yapılandırıldığında cihazlarını burada oluşturabileceksin.</p></div>
          ) : devices.length ? (
            <div className="vpn-device-list">
              {devices.map(device => {
                const online = device.online === true || device.connected === true;
                return <button key={device.id} className={"vpn-device-row " + (selectedDevice === device.id ? "selected" : "")} onClick={() => setSelectedDevice(device.id)}>
                  <span className="vpn-device-icon">{(device.platform === "android" || device.platform === "ios") ? <Smartphone size={18} /> : <Monitor size={18} />}</span>
                  <span className="vpn-device-copy"><b>{device.name || "Adsız cihaz"}</b><small>{PLATFORM_LABELS[device.platform] || device.platform || "Cihaz"} · {device.address || device.vpn_ip || "IP atanmadı"}</small></span>
                  <i className={online ? "online" : ""} /><em>{online ? "BAĞLI" : device.enabled === false ? "İPTAL" : "BEKLEMEDE"}</em>
                  <ChevronRight size={14} />
                </button>;
              })}
            </div>
          ) : <div className="vpn-empty"><Smartphone size={25} /><b>Henüz cihaz profili yok</b><p>İlk cihaz profilini oluşturduğunda burada görünecek.</p></div>
          }
          {selected && configured && (
            <div className="vpn-device-detail">
              <div className="vpn-detail-heading"><div><span>SELECTED DEVICE</span><b>{selected.name}</b></div><span className={"vpn-status-chip " + (selected.online || selected.connected ? "online" : "")}>{selected.online || selected.connected ? "BAĞLI" : "BAĞLI DEĞİL"}</span></div>
              <div className="vpn-detail-grid">
                <div><small>SON EL SIKIŞMA</small><b>{displayTime(selected.last_handshake_at || selected.lastHandshake)}</b></div>
                <div><small>İNDİRİLEN</small><b>{bytes(selected.download_bytes ?? selected.transfer_rx)}</b></div>
                <div><small>YÜKLENEN</small><b>{bytes(selected.upload_bytes ?? selected.transfer_tx)}</b></div>
              </div>
              <div className="vpn-device-actions">
                <button className="vpn-primary" onClick={() => downloadConfig(selected)} disabled={!!busy || !selected.enabled}><Wifi size={15} />{busy === "config-" + selected.id ? "HAZIRLANIYOR..." : "VPN'E BAĞLAN / PROFİLİ İNDİR"}</button>
                <button className="vpn-revoke" onClick={() => revoke(selected)} disabled={!!busy}><Trash2 size={15} /> ERİŞİMİ İPTAL ET</button>
              </div>
            </div>
          )}
        </section>
      </div>

      <section className="vpn-howto">
        <div className="vpn-panel-title"><div><span>HOW TO CONNECT</span><h3>VPN'E NASIL BAĞLANIRSIN?</h3></div><span className="vpn-index">03</span></div>
        <div className="vpn-howto-grid">
          <article><b>01</b><Smartphone size={19} /><strong>Cihaz profili oluştur</strong><p>Telefon veya bilgisayarını seçip ayrı bir profil aç.</p></article>
          <article><b>02</b><ArrowDownToLine size={19} /><strong>Yapılandırmayı indir</strong><p>O cihaza özel WireGuard yapılandırma dosyasını al.</p></article>
          <article><b>03</b><Cable size={19} /><strong>WireGuard'a aktar</strong><p>WireGuard uygulamasında dosyayı içe aktar ve tüneli oradan aç.</p></article>
          <article><b>04</b><Activity size={19} /><strong>Durumu izle</strong><p>Son bağlantı, trafik ve sunucu ölçümlerini bu panelden yenile.</p></article>
        </div>
        <div className="vpn-howto-foot"><AlertTriangle size={15} /><span>Güvenlik notu: VPN'i açıp kapatma işlemi cihazdaki WireGuard uygulamasından yapılır. Site, sunucuya ait gerçek el sıkışma ve trafik bilgilerini gösterir; cihazın sistem VPN düğmesini tarayıcıdan uzaktan değiştiremez.</span></div>
      </section>

      <footer className="vpn-footer"><span><i /> SON KONTROL: {lastChecked ? lastChecked.toLocaleTimeString("tr-TR") : "—"}</span><span>WIREGUARD · DELUX NETWORK</span></footer>
      {connectGuideOpen && (
        <div className="vpn-connect-overlay" role="dialog" aria-modal="true" aria-labelledby="vpn-connect-title">
          <section className="vpn-connect-dialog">
            <button className="vpn-dialog-close" onClick={() => setConnectGuideOpen(false)} aria-label="Pencereyi kapat">×</button>
            <span className="vpn-dialog-emblem"><ShieldCheck size={27}/></span>
            <span className="vpn-dialog-kicker">DELUX SECURE TUNNEL</span>
            <h2 id="vpn-connect-title">Profilin hazır</h2>
            <p>İndirilen cihaz dosyasını WireGuard uygulamasında içe aktar. Ardından o uygulamadaki anahtarı açarak tüneli etkinleştir.</p>
            <div className="vpn-connect-steps">
              <div><b>01</b><span><strong>WireGuard'ı aç</strong><small>Bu cihazda resmî WireGuard uygulamasını kullan.</small></span></div>
              <div><b>02</b><span><strong>Dosyayı içe aktar</strong><small>İndirilen <code>.conf</code> profilini seç.</small></span></div>
              <div><b>03</b><span><strong>Tüneli etkinleştir</strong><small>Bağlantı kurulduğunda cihaz panelde çevrimiçi görünür.</small></span></div>
            </div>
            <a className="vpn-install-link" href="https://www.wireguard.com/install/" target="_blank" rel="noreferrer">WireGuard uygulamasını edin <ChevronRight size={15}/></a>
            <div className="vpn-dialog-warning"><LockKeyhole size={15}/> Profil dosyası özel anahtar içerir. Kimseyle paylaşma.</div>
            <button className="vpn-dialog-done" onClick={() => setConnectGuideOpen(false)}>TAMAM</button>
          </section>
        </div>
      )}
      {error && <div className="vpn-error"><CircleAlert size={16} /><span>{error}</span><button onClick={() => setError("")}>KAPAT</button></div>}
    </div>
  );
}
