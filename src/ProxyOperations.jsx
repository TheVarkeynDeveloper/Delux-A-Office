import React, { useCallback, useEffect, useState } from "react";
import {
  Activity, AlertCircle, CheckCircle2, Clock3, Globe2,
  RefreshCw, Server, ShieldCheck, WifiOff, Zap
} from "lucide-react";
import "./proxy-operations.css";

const AUTO_REFRESH_MS = 45000;
const PROTOCOL_LABELS = {
  http: "HTTP",
  https: "HTTPS",
  socks4: "SOCKS4"
};

function formatTime(value) {
  if (!value) return "Henüz ölçüm yok";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Bilinmiyor" : date.toLocaleTimeString("tr-TR");
}

function formatLatency(value) {
  return Number.isFinite(value) ? Math.round(value) + " ms" : "—";
}

export default function ProxyOperations({ apiBase }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [refreshLimited, setRefreshLimited] = useState(false);

  const load = useCallback(async (force = false, quiet = false) => {
    if (force) setRefreshing(true);
    else if (!quiet) setLoading(true);
    setError("");
    try {
      const url = apiBase + "/api/v1/proxy-pool" + (force ? "?refresh=true" : "");
      const response = await fetch(url, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Proxy ölçümleri alınamadı.");
      setSnapshot(data);
      setRefreshLimited(Boolean(data.refresh_limited));
    } catch (e) {
      setError(e.message || "Proxy servisine ulaşılamadı.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBase]);

  useEffect(() => {
    void load(false, false);
    const timer = window.setInterval(() => { void load(false, true); }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const protocolSummary = snapshot?.protocol_summary || {};
  const protocolEntries = Object.entries(protocolSummary);

  return (
    <div className="proxy-page">
      <div className="proxy-ambient proxy-ambient-one" />
      <div className="proxy-ambient proxy-ambient-two" />

      <header className="proxy-heading">
        <div>
          <span className="proxy-eyebrow"><i/> DELUX NETWORK / PUBLIC HEALTH MONITOR</span>
          <h1>BEDAVA <em>PROXY HAVUZU</em></h1>
          <p>Havuz sağlığının toplu durumunu, protokol başarı oranlarını ve sunucudan ölçülen gerçek yanıt sürelerini takip et.</p>
          <div className="proxy-live-meta">
            <span className="proxy-live-indicator"><i/> CANLI DURUM TAKİBİ</span>
            <span><Clock3 size={12}/> SON ÖLÇÜM: {formatTime(snapshot?.checked_at)}</span>
            <span>OTOMATİK YENİLEME · 45 SN</span>
          </div>
        </div>
        <button className="proxy-refresh" onClick={() => load(true, false)} disabled={refreshing || loading}>
          <RefreshCw size={15} className={refreshing ? "proxy-spin" : ""}/>
          {refreshing ? "ÖLÇÜLÜYOR..." : "YENİLE"}
        </button>
      </header>

      <section className="proxy-hero">
        <div className="proxy-hero-grid"/>
        <div className="proxy-hero-main">
          <span className="proxy-hero-kicker"><Zap size={13}/> DELUX PROXY HEALTH</span>
          <h2>GERÇEK ZAMANLI <em>HAVUZ DURUMU</em></h2>
          <p>HTTP/HTTPS için CONNECT yanıtı, SOCKS4 için protokol el sıkışması kontrol edilir. MS değerleri Delux sunucusundan ölçülür.</p>
        </div>
        <div className="proxy-hero-status">
          <span className="proxy-hero-number">{snapshot?.online_count ?? "—"}<small> / {snapshot?.count ?? "—"}</small></span>
          <span>ÇALIŞAN KAYIT</span>
          <i style={{ "--proxy-online-ratio": snapshot?.count ? (snapshot.online_count / snapshot.count) * 100 + "%" : "0%" }}/>
        </div>
      </section>

      <section className="proxy-summary">
        <article className="proxy-summary-total"><Server/><small>HAVUZ KAYDI</small><b>{snapshot?.count ?? "—"}</b><span>içe aktarılan kayıt</span></article>
        <article className="proxy-summary-online"><CheckCircle2/><small>PROTOKOL ÇALIŞIYOR</small><b>{snapshot?.online_count ?? "—"}</b><span>el sıkışma başarılı</span></article>
        <article className="proxy-summary-offline"><WifiOff/><small>YANIT ALINAMADI</small><b>{snapshot?.offline_count ?? "—"}</b><span>test başarısız</span></article>
        <article className="proxy-summary-latency"><Activity/><small>ORTALAMA MS</small><b>{formatLatency(snapshot?.average_latency_ms)}</b><span>başarılı kontroller</span></article>
      </section>

      <section className="proxy-integrity-note">
        <ShieldCheck size={17}/>
        <div>
          <b>TOPLU SAĞLIK GÖSTERGESİ</b>
          <p>Bu herkese açık ekranda yalnızca toplam istatistikler gösterilir. Tekil üçüncü taraf proxy adresleri veya ziyaretçilerin kullanabileceği bağlantı bilgileri yayımlanmaz. Ziyaretçi internet trafiği bu proxylerden geçirilmez. HTTPS satırlarında kaynak alan adı olmadığı için sertifika kimliği doğrulanamaz.</p>
        </div>
      </section>

      <section className="proxy-list-panel proxy-protocol-panel">
        <div className="proxy-list-head">
          <div><span>PROTOCOL HEALTH / AGGREGATE</span><h2>PROTOKOL BAZINDA DURUM</h2></div>
          <span className="proxy-page-count">TOPLU SONUÇ</span>
        </div>
        {loading ? (
          <div className="proxy-state"><RefreshCw className="proxy-spin" size={25}/><b>Bağlantı ölçümleri hazırlanıyor...</b><span>İlk kontrol tamamlandığında istatistikler görünecek.</span></div>
        ) : error && !snapshot ? (
          <div className="proxy-state"><AlertCircle size={25}/><b>Ölçüm servisine ulaşılamadı</b><button onClick={() => load(true, false)}>YENİDEN DENE</button></div>
        ) : protocolEntries.length === 0 ? (
          <div className="proxy-state"><Globe2 size={25}/><b>Henüz protokol sonucu yok</b><span>Yenile düğmesiyle toplu kontrol başlat.</span></div>
        ) : (
          <div className="proxy-protocol-summary-grid">
            {protocolEntries.map(([key, value]) => (
              <article className="proxy-protocol-summary-card" key={key}>
                <div className="proxy-protocol-summary-top">
                  <span>{PROTOCOL_LABELS[key] || key.toUpperCase()}</span>
                  <i className={value.online > 0 ? "is-online" : "is-offline"}/>
                </div>
                <b>{value.online} <small>/ {value.total}</small></b>
                <span className="proxy-protocol-summary-latency">{formatLatency(value.average_latency_ms)} <small>ortalama yanıt</small></span>
                <div className="proxy-protocol-summary-track"><i style={{ width: value.total ? (value.online / value.total) * 100 + "%" : "0%" }}/></div>
                <small className="proxy-protocol-summary-foot">{value.offline} yanıt vermedi</small>
              </article>
            ))}
          </div>
        )}
        <div className="proxy-pagination proxy-summary-footer">
          <span><i/> SON SUNUCU ÖLÇÜMÜ: {formatTime(snapshot?.checked_at)}</span>
          <span>GLOBAL CACHE · 45 SECOND SCAN</span>
        </div>
      </section>

      {error && snapshot && <div className="proxy-error"><AlertCircle size={15}/><span>{error}</span><button onClick={() => setError("")}>KAPAT</button></div>}
      {refreshLimited && <div className="proxy-refresh-limit"><Clock3 size={14}/> Ortak havuz yeni ölçüldü. Yenileme sırası dolunca yeni sonuç alınacak.</div>}

      <footer className="proxy-footer">
        <span><i/> SON ÖLÇÜM: {formatTime(snapshot?.checked_at)}</span>
        <span>DELUX NETWORK · PUBLIC AGGREGATE STATUS</span>
      </footer>
    </div>
  );
}
