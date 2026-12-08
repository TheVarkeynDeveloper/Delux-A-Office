import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, Check, CheckCircle2, Clock3, Database,
  Gauge, Layers3, RefreshCw, Server, ShieldCheck, Signal, Wifi,
  WifiOff, Zap
} from "lucide-react";
import "./proxy-operations.css";

const SNAPSHOT_URL = "https://raw.githubusercontent.com/TheVarkeynDeveloper/Delux-A-Office/proxy-data/data/proxy_snapshot.json";
const AUTO_REFRESH_MS = 60000;
const PROTOCOLS = [
  ["http", "HTTP", "Web bağlantı protokolü"],
  ["https", "HTTPS", "Şifreli tünel desteği"],
  ["socks4", "SOCKS4", "Soket yönlendirme protokolü"],
  ["socks5", "SOCKS5", "Genişletilmiş soket protokolü"]
];

function formatTime(value) {
  if (!value) return "Kaynak zamanı paylaşmamış";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Bilinmiyor"
    : date.toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });
}
function formatLatency(value) {
  return Number.isFinite(value) ? Math.round(value) + " ms" : "Kaynakta ölçüm yok";
}
function safePercent(part, total) {
  return total > 0 ? Math.max(0, Math.min(100, (part / total) * 100)) : 0;
}
function statusLabel(status) {
  return status === "source_checked" ? "KAYNAKTA TEST EDİLMİŞ" : "YALNIZCA LİSTELENMİŞ";
}

export default function ProxyOperations() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [nodeFilter, setNodeFilter] = useState("all");
  const [nodeSearch, setNodeSearch] = useState("");

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const response = await fetch(SNAPSHOT_URL + "?v=" + Date.now(), {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("İlk otomatik veri paketi hazırlanıyor. Kaynak senkronu tamamlanınca burada görünecek.");
        }
        throw new Error("Otomatik proxy veri paketi alınamadı (" + response.status + ").");
      }
      const data = await response.json();
      if (!data || !Array.isArray(data.results) || !Array.isArray(data.sources)) {
        throw new Error("Kaynak veri paketi biçimi geçersiz.");
      }
      setSnapshot(data);
    } catch (err) {
      setError(err?.message || "Kaynak veri paketine ulaşılamadı.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const timer = window.setInterval(() => void load(true), AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const protocolRows = useMemo(() => PROTOCOLS.map(([key, label, description]) => ({
    key, label, description, ...(snapshot?.protocol_summary?.[key] || {})
  })).filter((item) => Number(item.total) > 0), [snapshot]);

  const sourceNames = useMemo(
    () => Object.fromEntries((snapshot?.sources || []).map((source) => [source.key, source.name])),
    [snapshot]
  );

  const allNodes = snapshot?.results || [];
  const visibleNodes = useMemo(() => {
    const query = nodeSearch.trim().toLocaleLowerCase("tr-TR");
    return allNodes.filter((node) => {
      if (nodeFilter === "checked" && node.status !== "source_checked") return false;
      if (nodeFilter === "listed" && node.status === "source_checked") return false;
      if (nodeFilter === "multi" && Number(node.source_count || 0) < 2) return false;
      if (!query) return true;
      const nodeSources = (node.sources || []).map((key) => sourceNames[key] || key);
      const haystack = [
        node.id, node.country, node.city, node.anonymity,
        ...(node.protocols || []).map((p) => p.protocol),
        ...nodeSources
      ].join(" ").toLocaleLowerCase("tr-TR");
      return haystack.includes(query);
    });
  }, [allNodes, nodeFilter, nodeSearch, sourceNames]);

  const total = Number(snapshot?.count || 0);
  const sourceChecked = Number(snapshot?.online_count || 0);
  const listedOnly = Number(snapshot?.offline_count || 0);
  const averageLatency = snapshot?.average_latency_ms;
  const sourceCount = (snapshot?.sources || []).filter((source) => source.status === "ok").length;
  const checkedPercent = safePercent(sourceChecked, total);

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
            <span className="proxy-overline">DELUX NETWORK / SOURCE INTELLIGENCE</span>
            <h1>PROXY <em>COMMAND</em></h1>
            <p>Çoklu kaynak birleştirme · tekrar temizliği · anonim durum paneli</p>
          </div>
        </div>
        <div className="proxy-top-actions">
          <div className="proxy-live-pill"><i/> KAYNAK TAKİBİ</div>
          <button className="proxy-refresh-button" onClick={() => void load(false)} disabled={loading || refreshing}>
            <RefreshCw size={15} className={refreshing ? "proxy-rotate" : ""}/>
            {refreshing ? "GÜNCELLENİYOR" : "ŞİMDİ YENİLE"}
          </button>
        </div>
      </header>

      <section className="proxy-command-banner">
        <div className="proxy-banner-copy">
          <span className="proxy-section-tag"><Zap size={13}/> OTOMATİK KAYNAK SENKRONU</span>
          <h2>DELUX <em>PROXY DATA CORE</em></h2>
          <p>Dört açık veri kaynağından yayımlanan anonim durum bilgileri birleştirilir. Tekrarlar ayıklanır; yeni paket başarıyla geldiğinde önceki liste bütünüyle değiştirilir. Delux proxy sunucularına bağlanmaz ve ziyaretçi trafiğini yönlendirmez.</p>
          <div className="proxy-banner-meta">
            <span><Clock3 size={13}/> SON PAKET: {formatTime(snapshot?.generated_at)}</span>
            <span><Activity size={13}/> OTOMATİK SENKRON: 10 DAKİKA</span>
          </div>
        </div>
        <div className="proxy-total-orbit">
          <div className="proxy-orbit-ring"><div><b>{snapshot ? total.toLocaleString("tr-TR") : "—"}</b><small>ANONİM KAYIT</small></div></div>
          <span><i/> BİRLEŞTİRİLMİŞ HAVUZ</span>
        </div>
        <div className="proxy-banner-scanline" aria-hidden="true"/>
      </section>

      {error && (
        <div className="proxy-error-strip"><AlertTriangle size={16}/><span>{error}</span><button onClick={() => void load(false)}>TEKRAR DENE</button></div>
      )}

      <section className="proxy-status-pair">
        <article className="proxy-status-card proxy-status-online">
          <div className="proxy-status-card-head"><span><CheckCircle2 size={17}/> KAYNAKTA TEST EDİLMİŞ</span><b>TESTLİ</b></div>
          <div className="proxy-count-line"><strong>{snapshot ? sourceChecked.toLocaleString("tr-TR") : "—"}</strong><span>/{snapshot ? total.toLocaleString("tr-TR") : "—"} kayıt</span></div>
          <div className="proxy-meter"><i style={{width: snapshot ? checkedPercent + "%" : "0%"}}/></div>
          <div className="proxy-status-foot"><span><i/> EN AZ BİR KAYNAK TEST BİLGİSİ SUNMUŞ</span><b>{snapshot ? checkedPercent.toFixed(1) : "—"}%</b></div>
        </article>
        <article className="proxy-status-card proxy-status-offline">
          <div className="proxy-status-card-head"><span><Layers3 size={17}/> YALNIZCA LİSTELENEN</span><b>TESTSİZ</b></div>
          <div className="proxy-count-line"><strong>{snapshot ? listedOnly.toLocaleString("tr-TR") : "—"}</strong><span>/{snapshot ? total.toLocaleString("tr-TR") : "—"} kayıt</span></div>
          <div className="proxy-meter"><i style={{width: snapshot ? (100 - checkedPercent) + "%" : "0%"}}/></div>
          <div className="proxy-status-foot"><span><i/> KAYNAKTA TEST BİLGİSİ YOK</span><b>{snapshot ? (100 - checkedPercent).toFixed(1) : "—"}%</b></div>
        </article>
      </section>

      <section className="proxy-metric-grid">
        <article className="proxy-metric"><div className="proxy-metric-icon"><Database size={17}/></div><div><span>AKTİF VERİ KAYNAĞI</span><strong>{snapshot ? sourceCount + " / " + snapshot.sources.length : "—"}</strong><small>Son pakette yanıt veren kaynaklar</small></div></article>
        <article className="proxy-metric"><div className="proxy-metric-icon green"><Layers3 size={17}/></div><div><span>ÇOKLU KAYNAK EŞLEŞMESİ</span><strong>{snapshot ? allNodes.filter((node) => Number(node.source_count || 0) > 1).length.toLocaleString("tr-TR") : "—"}</strong><small>Birden fazla listede görünenler</small></div></article>
        <article className="proxy-metric"><div className="proxy-metric-icon red"><Server size={17}/></div><div><span>DESTEKLENEN PROTOKOL</span><strong>{snapshot ? Object.keys(snapshot.protocol_summary || {}).length : "—"}</strong><small>HTTP · HTTPS · SOCKS4 · SOCKS5</small></div></article>
        <article className="proxy-metric"><div className="proxy-metric-icon gold"><Gauge size={17}/></div><div><span>KAYNAK BİLDİRİMLİ GECİKME</span><strong>{formatLatency(averageLatency)}</strong><small>Delux tarafından ölçülmez</small></div></article>
      </section>

      <section className="proxy-source-section">
        <div className="proxy-section-heading">
          <div><span className="proxy-section-tag">SOURCE HEALTH / 10 MIN SYNC</span><h3>VERİ <em>KAYNAKLARI</em></h3></div>
          <span className="proxy-result-chip">{sourceCount} / {(snapshot?.sources || []).length} KAYNAK HAZIR</span>
        </div>
        {snapshot?.sources?.length ? (
          <div className="proxy-source-grid">
            {snapshot.sources.map((source) => (
              <article className="proxy-source-card" key={source.key}>
                <div className="proxy-source-card-head">
                  <span className="proxy-source-mark"><Database size={15}/></span>
                  <i className={source.status === "ok" ? "source-ok" : "source-fail"}/>
                </div>
                <b>{source.name}</b>
                <span className="proxy-source-license">{source.license}</span>
                <div className="proxy-source-counts">
                  <span><small>OKUNAN</small><strong>{Number(source.fetched_count || 0).toLocaleString("tr-TR")}</strong></span>
                  <span><small>EŞLEŞEN</small><strong>{Number(source.accepted_count || 0).toLocaleString("tr-TR")}</strong></span>
                </div>
                <small className="proxy-source-updated">VERİ ALIMI · {formatTime(source.published_at || snapshot?.generated_at)}</small>
              </article>
            ))}
          </div>
        ) : (
          <div className="proxy-empty-state"><RefreshCw className={loading ? "proxy-rotate" : ""} size={22}/><b>Kaynak özeti bekleniyor</b><span>İlk otomatik veri paketi geldikten sonra kaynaklar burada listelenecek.</span></div>
        )}
      </section>

      <section className="proxy-protocol-section">
        <div className="proxy-section-heading">
          <div><span className="proxy-section-tag">PROTOCOL BREAKDOWN</span><h3>PROTOKOL <em>DAĞILIMI</em></h3></div>
          <span className="proxy-result-chip">{protocolRows.length} PROTOKOL</span>
        </div>
        {protocolRows.length ? (
          <div className="proxy-protocol-grid">
            {protocolRows.map((item) => {
              const tested = Number(item.online || 0);
              const listed = Number(item.offline || 0);
              const count = Number(item.total || 0);
              const pct = safePercent(tested, count);
              return (
                <article className="proxy-protocol-card" key={item.key}>
                  <div className="proxy-protocol-head"><span className="proxy-protocol-icon"><Activity size={15}/></span><div><b>{item.label}</b><small>{item.description}</small></div><i className={tested > 0 ? "is-up" : "is-down"}/></div>
                  <div className="proxy-protocol-count">{count.toLocaleString("tr-TR")}<small> kayıt</small></div>
                  <div className="proxy-protocol-caption">KAYNAK TESTLİ / YALNIZCA LİSTELİ</div>
                  <div className="proxy-protocol-meter"><i style={{width:pct + "%"}}/></div>
                  <div className="proxy-protocol-details"><span className="good"><Check size={12}/> {tested} kaynak testli</span><span className="bad"><WifiOff size={12}/> {listed} listeli</span></div>
                  <div className="proxy-protocol-latency"><span>KAYNAK ORTALAMASI</span><b>{formatLatency(item.average_latency_ms)}</b></div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="proxy-empty-state"><Activity size={24}/><b>Protokol verisi bekleniyor</b><span>Kaynak senkronu tamamlandığında protokol dağılımı görünecek.</span></div>
        )}
      </section>

      <section className="proxy-node-section">
        <div className="proxy-section-heading proxy-node-heading">
          <div><span className="proxy-section-tag">ANONYMIZED SOURCE DIRECTORY</span><h3>BİRLEŞTİRİLMİŞ <em>KAYITLAR</em></h3></div>
          <div className="proxy-node-heading-actions">
            <span className="proxy-result-chip">{visibleNodes.length.toLocaleString("tr-TR")} / {allNodes.length.toLocaleString("tr-TR")} GÖSTERİLİYOR</span>
            <button
              type="button"
              className="proxy-refresh-button proxy-refresh-inline"
              onClick={() => void load(false)}
              disabled={loading || refreshing}
              aria-label="Proxy kayıtlarını şimdi yenile"
              title="Proxy kayıtlarını şimdi yenile"
            >
              <RefreshCw size={14} className={refreshing ? "proxy-rotate" : ""}/>
              {refreshing ? "GÜNCELLENİYOR" : "KAYITLARI YENİLE"}
            </button>
          </div>
        </div>
        <div className="proxy-node-toolbar">
          <div className="proxy-node-filters">
            {[
              ["all", "TÜMÜ", allNodes.length],
              ["checked", "KAYNAK TESTLİ", sourceChecked],
              ["listed", "YALNIZCA LİSTELİ", listedOnly],
              ["multi", "ÇOKLU KAYNAK", allNodes.filter((node) => Number(node.source_count || 0) > 1).length]
            ].map(([value, label, count]) => (
              <button type="button" key={value} className={nodeFilter === value ? "active" : ""} onClick={() => setNodeFilter(value)}>
                {label}<b>{Number(count).toLocaleString("tr-TR")}</b>
              </button>
            ))}
          </div>
          <input aria-label="Anonim kaynak kayıtlarında ara" value={nodeSearch} onChange={(event) => setNodeSearch(event.target.value)} placeholder="ID, ülke, şehir, protokol veya kaynak ara..." />
        </div>
        {loading && !snapshot ? (
          <div className="proxy-empty-state"><RefreshCw className="proxy-rotate" size={22}/><b>Anonim veri paketi yükleniyor</b><span>Kaynakların güncel özeti alınıyor.</span></div>
        ) : visibleNodes.length ? (
          <div className="proxy-node-table-wrap">
            <table className="proxy-node-table">
              <thead><tr><th>KAYIT</th><th>KONUM</th><th>KAYNAKLAR</th><th>PROTOKOLLER</th><th>KAYNAK DURUMU</th><th>GECİKME</th><th>SON BİLGİ</th></tr></thead>
              <tbody>
                {visibleNodes.map((node) => (
                  <tr key={node.id} className={node.status === "source_checked" ? "node-up" : "node-down"}>
                    <td><b className="proxy-node-id">{node.id}</b></td>
                    <td><span className="proxy-node-location">{node.city || "—"}</span><small>{node.country || "Konum bilinmiyor"}</small></td>
                    <td><span className="proxy-source-count-pill">{Number(node.source_count || 0)} kaynak</span>{Number(node.upstream_source_count || 0) > 0 && <small>Alt listeler: {node.upstream_source_count}</small>}</td>
                    <td><div className="proxy-node-protocols">
                      {(node.protocols || []).map((protocol, index) => (
                        <span key={protocol.protocol + index} className={"proxy-node-protocol " + (protocol.status === "source_checked" ? "ok" : "fail")}>
                          <i/>{String(protocol.protocol || "").toUpperCase()}
                          {protocol.latency_ms != null ? " · " + Math.round(protocol.latency_ms) + " ms" : ""}
                        </span>
                      ))}
                    </div></td>
                    <td><span className={"proxy-node-state " + (node.status === "source_checked" ? "up" : "down")}><i/>{statusLabel(node.status)}</span></td>
                    <td><b className={"proxy-node-ms " + (node.latency_ms != null ? "up" : "down")}>{formatLatency(node.latency_ms)}</b></td>
                    <td><span className="proxy-node-time">{formatTime(node.checked_at)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="proxy-empty-state"><Activity size={22}/><b>Bu filtrede kayıt bulunamadı</b><span>Filtreyi değiştir veya aramayı temizle.</span></div>
        )}
        <div className="proxy-node-table-footer"><span>{allNodes.length.toLocaleString("tr-TR")} anonim kayıt · IP ve port bilgisi görüntülenmez</span><span>VERİ PAKETİ · {formatTime(snapshot?.generated_at)}</span></div>
      </section>

      <section className="proxy-measurement-note">
        <ShieldCheck size={18}/>
        <div><b>ŞEFFAF VERİ BİLGİSİ</b><p>{snapshot?.note || "Yalnızca kaynakların kendi yayımladığı anonim durum bilgileri kullanılır. Delux proxy uç noktalarına bağlanmaz, IP/port bilgilerini ekranda göstermez ve ziyaretçi trafiğini yönlendirmez. Kaynakta listelenmek, sunucu sahibinden kullanım izni alındığı anlamına gelmez."}</p></div>
      </section>

      <footer className="proxy-command-footer">
        <span><i/> {snapshot ? "KAYNAK PAKETİ OKUNDU" : "VERİ BEKLENİYOR"}</span>
        <span>OTOMATİK YENİLEME · 10 DK</span>
        <span>DELUX NETWORK <b>◆</b> SOURCE MONITOR</span>
      </footer>
    </main>
  );
}
