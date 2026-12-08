import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, Check, CheckCircle2, Clock3, Gauge,
  RefreshCw, Server, ShieldCheck, Signal, Wifi, WifiOff, Zap
} from "lucide-react";
import "./proxy-operations.css";

const AUTO_REFRESH_MS = 45000;
const PROTOCOLS = [
  ["http", "HTTP", "Web proxy"],
  ["https", "HTTPS", "TLS tüneli"],
  ["socks4", "SOCKS4", "Socket protokolü"]
];

function formatTime(value) {
  if (!value) return "Henüz ölçüm yok";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Bilinmiyor" : date.toLocaleTimeString("tr-TR");
}
function formatLatency(value) {
  return Number.isFinite(value) ? Math.round(value) + " ms" : "—";
}
function safePercent(part, total) {
  return total > 0 ? Math.max(0, Math.min(100, (part / total) * 100)) : 0;
}

export default function ProxyOperations({ apiBase = "" }) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [nodeFilter, setNodeFilter] = useState("all");
  const [nodeSearch, setNodeSearch] = useState("");

  const load = useCallback(async (force = false, quiet = false) => {
    if (force) setRefreshing(true);
    else if (!quiet) setLoading(true);
    setError("");
    try {
      const base = String(apiBase || "").replace(/\/$/, "");
      const response = await fetch(base + "/api/v1/proxy-pool" + (force ? "?refresh=true" : ""), {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Proxy sağlık verileri alınamadı.");
      setSnapshot(data);
    } catch (err) {
      setError(err?.message || "Ölçüm servisine ulaşılamadı.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [apiBase]);

  useEffect(() => {
    void load(false, false);
    const timer = window.setInterval(() => void load(false, true), AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const protocolRows = useMemo(() => PROTOCOLS.map(([key, label, description]) => ({
    key, label, description, ...(snapshot?.protocol_summary?.[key] || {})
  })).filter((item) => Number(item.total) > 0), [snapshot]);

  const allNodes = snapshot?.results || [];
  const visibleNodes = useMemo(() => {
    const query = nodeSearch.trim().toLocaleLowerCase("tr-TR");
    return allNodes.filter((node) => {
      if (nodeFilter === "online" && node.status !== "online") return false;
      if (nodeFilter === "offline" && node.status !== "offline") return false;
      if (!query) return true;
      const haystack = [node.id, node.country, node.city, ...(node.protocols || []).map((p) => p.protocol)].join(" ").toLocaleLowerCase("tr-TR");
      return haystack.includes(query);
    });
  }, [allNodes, nodeFilter, nodeSearch]);

  const total = Number(snapshot?.count || 0);
  const online = Number(snapshot?.online_count || 0);
  const offline = Number(snapshot?.offline_count || 0);
  const onlinePercent = safePercent(online, total);
  const offlinePercent = safePercent(offline, total);

  return (
    <main className="proxy-command">
      <div className="proxy-bg-grid" aria-hidden="true" />
      <div className="proxy-glow proxy-glow-a" aria-hidden="true" />
      <div className="proxy-glow proxy-glow-b" aria-hidden="true" />
      <div className="proxy-glow proxy-glow-c" aria-hidden="true" />

      <header className="proxy-topbar">
        <div className="proxy-brand">
          <div className="proxy-brand-mark"><Signal size={21}/></div>
          <div>
            <span className="proxy-overline">DELUX NETWORK / OPERATIONS</span>
            <h1>PROXY <em>COMMAND</em></h1>
            <p>Canlı havuz sağlığı · protokol analizi · gecikme ölçümü</p>
          </div>
        </div>
        <div className="proxy-top-actions">
          <div className="proxy-live-pill"><i/> LIVE MONITOR</div>
          <button className="proxy-refresh-button" onClick={() => void load(true, false)} disabled={loading || refreshing}>
            <RefreshCw size={15} className={refreshing ? "proxy-rotate" : ""}/>
            {refreshing ? "TARANIYOR" : "YENİLE"}
          </button>
        </div>
      </header>

      <section className="proxy-command-banner">
        <div className="proxy-banner-copy">
          <span className="proxy-section-tag"><Zap size={13}/> SYSTEM HEALTH OVERVIEW</span>
          <h2>HAVUZUN <em>ANLIK DURUMU</em></h2>
          <p>Her kontrol Delux sunucusunda gerçekleştirilir. Başarılı bağlantı sayısı, yanıt vermeyen kayıtlar ve gerçek ölçüm gecikmeleri aşağıda gösterilir.</p>
          <div className="proxy-banner-meta">
            <span><Clock3 size={13}/> SON TARAMA: {formatTime(snapshot?.checked_at)}</span>
            <span><Activity size={13}/> OTOMATİK GÜNCELLEME: 45 SN</span>
          </div>
        </div>
        <div className="proxy-total-orbit">
          <div className="proxy-orbit-ring"><div><b>{snapshot ? total : "—"}</b><small>TOPLAM</small></div></div>
          <span><i/> KAYITLI UÇ NOKTA</span>
        </div>
        <div className="proxy-banner-scanline" aria-hidden="true"/>
      </section>

      {error && (
        <div className="proxy-error-strip"><AlertTriangle size={16}/><span>{error}</span><button onClick={() => void load(true, false)}>TEKRAR DENE</button></div>
      )}

      <section className="proxy-status-pair">
        <article className="proxy-status-card proxy-status-online">
          <div className="proxy-status-card-head"><span><CheckCircle2 size={17}/> ÇALIŞAN PROXY KAYITLARI</span><b>ONLINE</b></div>
          <div className="proxy-count-line"><strong>{snapshot ? online : "—"}</strong><span>/{snapshot ? total : "—"} kayıt</span></div>
          <div className="proxy-meter"><i style={{width: snapshot ? onlinePercent + "%" : "0%"}}/></div>
          <div className="proxy-status-foot"><span><i/> BAĞLANTI TESTİ BAŞARILI</span><b>{snapshot ? onlinePercent.toFixed(1) : "—"}%</b></div>
        </article>
        <article className="proxy-status-card proxy-status-offline">
          <div className="proxy-status-card-head"><span><WifiOff size={17}/> YANIT VERMEYEN KAYITLAR</span><b>OFFLINE</b></div>
          <div className="proxy-count-line"><strong>{snapshot ? offline : "—"}</strong><span>/{snapshot ? total : "—"} kayıt</span></div>
          <div className="proxy-meter"><i style={{width: snapshot ? offlinePercent + "%" : "0%"}}/></div>
          <div className="proxy-status-foot"><span><i/> TEST BAŞARISIZ / ZAMAN AŞIMI</span><b>{snapshot ? offlinePercent.toFixed(1) : "—"}%</b></div>
        </article>
      </section>

      <section className="proxy-metric-grid">
        <article className="proxy-metric"><div className="proxy-metric-icon"><Server size={17}/></div><div><span>HAVUZDAKİ KAYIT</span><strong>{snapshot ? total : "—"}</strong><small>Toplam kontrol hedefi</small></div></article>
        <article className="proxy-metric"><div className="proxy-metric-icon green"><Wifi size={17}/></div><div><span>ÇALIŞAN</span><strong>{snapshot ? online : "—"}</strong><small>Başarılı el sıkışma</small></div></article>
        <article className="proxy-metric"><div className="proxy-metric-icon red"><WifiOff size={17}/></div><div><span>ÇALIŞMAYAN</span><strong>{snapshot ? offline : "—"}</strong><small>Başarısız / yanıt yok</small></div></article>
        <article className="proxy-metric"><div className="proxy-metric-icon gold"><Gauge size={17}/></div><div><span>ORTALAMA GECİKME</span><strong>{formatLatency(snapshot?.average_latency_ms)}</strong><small>Başarılı kontroller</small></div></article>
      </section>

      <section className="proxy-protocol-section">
        <div className="proxy-section-heading">
          <div><span className="proxy-section-tag">PROTOCOL BREAKDOWN</span><h3>PROTOKOL <em>PERFORMANSI</em></h3></div>
          <span className="proxy-result-chip">{protocolRows.length} PROTOKOL</span>
        </div>
        {loading && !snapshot ? (
          <div className="proxy-empty-state"><RefreshCw className="proxy-rotate" size={24}/><b>Canlı ölçümler alınıyor</b><span>İlk tarama tamamlandığında sonuçlar burada görünecek.</span></div>
        ) : protocolRows.length ? (
          <div className="proxy-protocol-grid">
            {protocolRows.map((item) => {
              const ok = Number(item.online || 0);
              const count = Number(item.total || 0);
              const pct = safePercent(ok, count);
              return (
                <article className="proxy-protocol-card" key={item.key}>
                  <div className="proxy-protocol-head"><span className="proxy-protocol-icon"><Activity size={15}/></span><div><b>{item.label}</b><small>{item.description}</small></div><i className={ok > 0 ? "is-up" : "is-down"}/></div>
                  <div className="proxy-protocol-count">{ok}<small> / {count}</small></div>
                  <div className="proxy-protocol-caption">ÇALIŞAN / TOPLAM</div>
                  <div className="proxy-protocol-meter"><i style={{width:pct + "%"}}/></div>
                  <div className="proxy-protocol-details"><span className="good"><Check size={12}/> {ok} çalışan</span><span className="bad"><WifiOff size={12}/> {Number(item.offline || 0)} yanıt yok</span></div>
                  <div className="proxy-protocol-latency"><span>ORTALAMA YANIT</span><b>{formatLatency(item.average_latency_ms)}</b></div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="proxy-empty-state"><Activity size={24}/><b>Henüz protokol verisi yok</b><span>Yenile butonuyla yeni kontrol başlat.</span></div>
        )}
      </section>

      <section className="proxy-node-section">
        <div className="proxy-section-heading proxy-node-heading">
          <div><span className="proxy-section-tag">NODE-BY-NODE LIVE CHECK</span><h3>TÜM PROXY <em>KAYITLARI</em></h3></div>
          <span className="proxy-result-chip">{visibleNodes.length} / {allNodes.length} GÖSTERİLİYOR</span>
        </div>
        <div className="proxy-node-toolbar">
          <div className="proxy-node-filters">
            {[
              ["all", "TÜMÜ", allNodes.length],
              ["online", "ÇALIŞAN", online],
              ["offline", "ÇALIŞMAYAN", offline]
            ].map(([value, label, count]) => (
              <button type="button" key={value} className={nodeFilter === value ? "active" : ""} onClick={() => setNodeFilter(value)}>
                {label}<b>{count}</b>
              </button>
            ))}
          </div>
          <input aria-label="Proxy kayıtlarında ara" value={nodeSearch} onChange={(event) => setNodeSearch(event.target.value)} placeholder="ID, ülke, şehir veya protokol ara..." />
        </div>
        {loading && !snapshot ? (
          <div className="proxy-empty-state"><RefreshCw className="proxy-rotate" size={22}/><b>Proxy kayıtları kontrol ediliyor</b><span>Canlı sonuçlar yükleniyor.</span></div>
        ) : visibleNodes.length ? (
          <div className="proxy-node-table-wrap">
            <table className="proxy-node-table">
              <thead><tr><th>KAYIT</th><th>KONUM</th><th>PROTOKOL KONTROLLERİ</th><th>SONUÇ</th><th>GECİKME</th><th>SON KONTROL</th></tr></thead>
              <tbody>
                {visibleNodes.map((node) => (
                  <tr key={node.id} className={node.status === "online" ? "node-up" : "node-down"}>
                    <td><b className="proxy-node-id">{node.id}</b></td>
                    <td><span className="proxy-node-location">{node.city || "—"}</span><small>{node.country || "Konum bilinmiyor"}</small></td>
                    <td><div className="proxy-node-protocols">
                      {(node.protocols || []).map((protocol, index) => (
                        <span key={protocol.protocol + index} className={"proxy-node-protocol " + (protocol.status === "online" ? "ok" : "fail")}>
                          <i/>{String(protocol.protocol || "").toUpperCase()} · {protocol.status === "online" ? "OK" : protocol.status === "timeout" ? "TIMEOUT" : "OFF"}
                          {protocol.latency_ms != null ? " · " + Math.round(protocol.latency_ms) + " ms" : ""}
                        </span>
                      ))}
                    </div></td>
                    <td><span className={"proxy-node-state " + (node.status === "online" ? "up" : "down")}><i/>{node.status === "online" ? "ÇALIŞIYOR" : "YANIT YOK"}</span></td>
                    <td><b className={"proxy-node-ms " + (node.status === "online" ? "up" : "down")}>{formatLatency(node.latency_ms)}</b></td>
                    <td><span className="proxy-node-time">{formatTime(node.checked_at)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="proxy-empty-state"><Activity size={22}/><b>Bu filtrede kayıt bulunamadı</b><span>Filtreyi değiştir veya aramayı temizle.</span></div>
        )}
        <div className="proxy-node-table-footer"><span>{allNodes.length} anonim kayıt · IP ve port gizli</span><span>SON TARAMA · {formatTime(snapshot?.checked_at)}</span></div>
      </section>

      <section className="proxy-measurement-note">
        <ShieldCheck size={18}/>
        <div><b>ÖLÇÜM HAKKINDA</b><p>Milisaniye değerleri kaynak dosyadaki eski hız bilgilerinden alınmaz; sunucunun gerçekleştirdiği anlık protokol kontrolünün süresidir. Herkese açık panel toplu online/offline sayılarını gösterir, tekil üçüncü taraf IP ve portlarını yayımlamaz. Bu kontrol ziyaretçi trafiğini proxylerden geçirmez.</p></div>
      </section>

      <footer className="proxy-command-footer">
        <span><i/> {snapshot ? "ÖLÇÜM AKTİF" : "VERİ BEKLENİYOR"}</span>
        <span>LAST UPDATE · {formatTime(snapshot?.checked_at)}</span>
        <span>DELUX NETWORK <b>◆</b> PROXY MONITOR</span>
      </footer>
    </main>
  );
}
