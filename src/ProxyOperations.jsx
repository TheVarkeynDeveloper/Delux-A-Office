import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertCircle, CheckCircle2, ChevronLeft, ChevronRight,
  Clock3, RefreshCw, Search, Server, ShieldCheck, WifiOff, Zap
} from "lucide-react";
import "./proxy-operations.css";

const PAGE_SIZE = 18;
const AUTO_REFRESH_MS = 45000;
const PROTOCOLS = [
  { value: "all", label: "TÜM PROTOKOLLER" },
  { value: "http", label: "HTTP" },
  { value: "https", label: "HTTPS" },
  { value: "socks4", label: "SOCKS4" }
];
const STATUS_LABELS = {
  online: "ÇALIŞIYOR",
  offline: "ÇALIŞMIYOR",
  auth_required: "KİMLİK DOĞRULAMA",
  proxy_rejected: "İSTEK REDDEDİLDİ",
  timeout: "ZAMAN AŞIMI",
  tls_failed: "TLS HATASI",
  unreachable: "ULAŞILAMIYOR",
  invalid_response: "PROXY YANITI DEĞİL",
  no_response: "YANIT YOK",
  check_error: "KONTROL HATASI"
};

function formatTime(value) {
  if (!value) return "Henüz ölçüm yok";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Bilinmiyor" : date.toLocaleTimeString("tr-TR");
}

function formatLatency(value) {
  return Number.isFinite(value) ? Math.round(value) + " ms" : "—";
}

function ProtocolChip({ item }) {
  const online = item.status === "online";
  const tlsUnverified = item.protocol === "https" && item.identity_verified === false;
  return (
    <span className={"proxy-protocol-chip " + (online ? "is-online" : "is-offline")} title={(STATUS_LABELS[item.status] || item.status) + (tlsUnverified ? " · TLS sertifika alan adı doğrulanmadı" : "")}>
      <i />
      <b>{item.protocol.toUpperCase()}</b>
      <small>{online ? formatLatency(item.latency_ms) + (tlsUnverified ? " · TLS*" : "") : STATUS_LABELS[item.status] || "KONTROL EDİLEMEDİ"}</small>
    </span>
  );
}

export default function ProxyOperations({ apiBase }) {
  const [snapshot, setSnapshot] = useState(null);
  const [search, setSearch] = useState("");
  const [protocol, setProtocol] = useState("all");
  const [country, setCountry] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [refreshLimited, setRefreshLimited] = useState(false);
  const [page, setPage] = useState(1);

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
      if (!Array.isArray(data.results)) throw new Error("Proxy API beklenmeyen veri döndürdü.");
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

  const proxies = snapshot?.results || [];
  const countries = useMemo(
    () => [...new Set(proxies.map(item => item.country))].sort((a, b) => a.localeCompare(b, "tr")),
    [proxies]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR");
    return proxies.filter(item => {
      const matchesProtocol = protocol === "all" || item.protocol_checks?.some(check => check.protocol === protocol);
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesCountry = country === "all" || item.country === country;
      const haystack = [item.country, item.city, item.status, ...(item.protocol_checks || []).map(check => check.protocol)].join(" ").toLocaleLowerCase("tr-TR");
      return matchesProtocol && matchesStatus && matchesCountry && (!q || haystack.includes(q));
    });
  }, [proxies, search, protocol, country, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalCount = snapshot?.count ?? proxies.length;
  const onlineCount = snapshot?.online_count ?? proxies.filter(item => item.status === "online").length;
  const offlineCount = snapshot?.offline_count ?? Math.max(0, totalCount - onlineCount);

  useEffect(() => { setPage(1); }, [search, protocol, country, statusFilter]);

  return (
    <div className="proxy-page">
      <div className="proxy-ambient proxy-ambient-one" />
      <div className="proxy-ambient proxy-ambient-two" />

      <header className="proxy-heading">
        <div>
          <span className="proxy-eyebrow"><i/> DELUX NETWORK / PUBLIC NODE MONITOR</span>
          <h1>BEDAVA <em>PROXY HAVUZU</em></h1>
          <p>Havuzdaki adreslerin protokol el sıkışmasını doğrula; gerçek yanıt sürelerini ve çevrimiçi durumlarını izle.</p>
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
          <span className="proxy-hero-kicker"><Zap size={13}/> DELUX PUBLIC PROXY MONITOR</span>
          <h2>GERÇEK ZAMANLI <em>BAĞLANTI DURUMU</em></h2>
          <p>Port açık olması tek başına yeterli sayılmaz. HTTP/HTTPS için CONNECT 200, SOCKS4 için başarılı CONNECT yanıtı aranır.</p>
        </div>
        <div className="proxy-hero-status">
          <span className="proxy-hero-number">{onlineCount}<small> / {totalCount}</small></span>
          <span>PROXY ÇALIŞIYOR</span>
          <i style={{ "--proxy-online-ratio": totalCount ? (onlineCount / totalCount) * 100 + "%" : "0%" }}/>
        </div>
      </section>

      <section className="proxy-summary">
        <article className="proxy-summary-total"><Server/><small>HAVUZDAKİ PROXY</small><b>{totalCount}</b><span>benzersiz uç nokta</span></article>
        <article className="proxy-summary-online"><CheckCircle2/><small>ÇALIŞIYOR</small><b>{onlineCount}</b><span>protokol doğrulandı</span></article>
        <article className="proxy-summary-offline"><WifiOff/><small>ÇALIŞMIYOR</small><b>{offlineCount}</b><span>bağlantı kurulamadı</span></article>
        <article className="proxy-summary-latency"><Activity/><small>ORTALAMA MS</small><b>{formatLatency(snapshot?.average_latency_ms)}</b><span>başarılı el sıkışmalar</span></article>
      </section>

      <section className="proxy-integrity-note">
        <ShieldCheck size={17}/>
        <div>
          <b>GERÇEK PROTOKOL TESTİ</b>
          <p>Ölçüm Delux sunucusundan yapılır. HTTP/HTTPS proxylerinde sabit test hedefi için CONNECT yanıtı; SOCKS4'te protokol el sıkışması kontrol edilir. HTTPS kayıtlarında kaynakta alan adı olmadığı için TLS sertifika kimliği doğrulanamaz (TLS*). Ham IP adresleri ziyaretçilere gösterilmez ve kullanıcı trafiği bu proxylerden geçirilmez.</p>
        </div>
      </section>

      <section className="proxy-tools">
        <label className="proxy-search">
          <Search size={16}/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Ülke, şehir veya protokol ara..."/>
        </label>
        <label className="proxy-filter">
          <span>PROTOKOL</span>
          <select value={protocol} onChange={e => setProtocol(e.target.value)}>
            {PROTOCOLS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="proxy-filter">
          <span>DURUM</span>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">TÜM DURUMLAR</option>
            <option value="online">ÇALIŞIYOR</option>
            <option value="offline">ÇALIŞMIYOR</option>
          </select>
        </label>
        <label className="proxy-filter proxy-country-filter">
          <span>ÜLKE</span>
          <select value={country} onChange={e => setCountry(e.target.value)}>
            <option value="all">TÜM ÜLKELER</option>
            {countries.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <div className="proxy-result-count">{filtered.length} / {totalCount} KAYIT</div>
      </section>

      {error && <div className="proxy-error"><AlertCircle size={15}/><span>{error}</span><button onClick={() => setError("")}>KAPAT</button></div>}
      {refreshLimited && <div className="proxy-refresh-limit"><Clock3 size={14}/> Havuz ortak kullanıldığı için az önce yenilendi. Birazdan tekrar yenileyebilirsin.</div>}

      <section className="proxy-list-panel">
        <div className="proxy-list-head">
          <div><span>LIVE ENDPOINT HEALTH</span><h2>PROXY DURUM TABLOSU</h2></div>
          <span className="proxy-page-count">SAYFA {page} / {pageCount}</span>
        </div>
        {loading ? (
          <div className="proxy-state"><RefreshCw className="proxy-spin" size={25}/><b>Proxy el sıkışmaları ölçülüyor...</b><span>İlk kontrol sırasında sonuçlar hazırlanıyor.</span></div>
        ) : error && !snapshot ? (
          <div className="proxy-state"><AlertCircle size={25}/><b>Ölçüm servisine ulaşılamadı</b><button onClick={() => load(true, false)}>YENİDEN DENE</button></div>
        ) : visible.length === 0 ? (
          <div className="proxy-state"><Search size={25}/><b>Eşleşen proxy bulunamadı</b><span>Arama veya filtreleri değiştir.</span></div>
        ) : (
          <div className="proxy-table-wrap">
            <table className="proxy-table">
              <thead><tr>
                <th>NODE</th><th>KONUM</th><th>PROTOKOL TESTLERİ</th><th>GERÇEK MS</th><th>SONUÇ</th>
              </tr></thead>
              <tbody>
                {visible.map(proxy => (
                  <tr key={proxy.id} className={proxy.status === "online" ? "proxy-row-online" : "proxy-row-offline"}>
                    <td><span className="proxy-node-id">{proxy.id.toUpperCase()}</span></td>
                    <td><b className="proxy-location">{proxy.country}</b><small>{proxy.city}</small></td>
                    <td><div className="proxy-protocols">{(proxy.protocol_checks || []).map(item => <ProtocolChip key={item.protocol} item={item}/>)}</div></td>
                    <td><b className={"proxy-latency " + (proxy.status === "online" ? "is-online" : "is-offline")}>{formatLatency(proxy.latency_ms)}</b></td>
                    <td>
                      {proxy.status === "online"
                        ? <span className="proxy-status open"><i/>ÇALIŞIYOR</span>
                        : <span className="proxy-status closed"><i/>ÇALIŞMIYOR</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="proxy-pagination">
          <span>{filtered.length ? ((page - 1) * PAGE_SIZE + 1) + "–" + Math.min(page * PAGE_SIZE, filtered.length) : "0"} / {filtered.length}</span>
          <div>
            <button onClick={() => setPage(value => Math.max(1, value - 1))} disabled={page <= 1}><ChevronLeft size={15}/> ÖNCEKİ</button>
            <button onClick={() => setPage(value => Math.min(pageCount, value + 1))} disabled={page >= pageCount}>SONRAKİ <ChevronRight size={15}/></button>
          </div>
        </div>
      </section>

      <footer className="proxy-footer">
        <span><i/> SON SUNUCU ÖLÇÜMÜ: {formatTime(snapshot?.checked_at)}</span>
        <span>GLOBAL CACHE · 45 SECOND SCAN</span>
      </footer>
    </div>
  );
}
