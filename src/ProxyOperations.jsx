import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight,
  Clipboard, ExternalLink, Globe2, RefreshCw, Search, Server,
  ShieldAlert, Wifi, WifiOff, Zap
} from "lucide-react";
import "./proxy-operations.css";

const PAGE_SIZE = 20;
const PROTOCOLS = [
  { value: "all", label: "TÜMÜ" },
  { value: "http", label: "HTTP" },
  { value: "https", label: "HTTPS" },
  { value: "socks4", label: "SOCKS4" }
];

function proxyUri(proxy, protocol) {
  return protocol + "://" + proxy.ip + ":" + proxy.port;
}

export default function ProxyOperations({ apiBase, notify }) {
  const [proxies, setProxies] = useState([]);
  const [search, setSearch] = useState("");
  const [protocol, setProtocol] = useState("all");
  const [country, setCountry] = useState("all");
  const [checks, setChecks] = useState({});
  const [checking, setChecking] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(apiBase + "/api/v1/proxy-pool", {
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Proxy listesi alınamadı.");
      setProxies(Array.isArray(data.proxies) ? data.proxies : []);
    } catch (e) {
      setError(e.message || "Proxy servisine ulaşılamadı.");
    } finally {
      setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => { load(); }, [load]);

  const countries = useMemo(
    () => [...new Set(proxies.map(item => item.country))].sort((a, b) => a.localeCompare(b, "tr")),
    [proxies]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR");
    return proxies.filter(item => {
      const matchesProtocol = protocol === "all" || item.protocols.includes(protocol);
      const matchesCountry = country === "all" || item.country === country;
      const haystack = [item.ip, item.country, item.city, ...item.protocols].join(" ").toLocaleLowerCase("tr-TR");
      return matchesProtocol && matchesCountry && (!q || haystack.includes(q));
    });
  }, [proxies, search, protocol, country]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const reachableCount = Object.values(checks).filter(item => item.status === "port_open").length;
  const unreachableCount = Object.values(checks).filter(item => item.status === "unreachable").length;

  useEffect(() => { setPage(1); }, [search, protocol, country]);

  const copySettings = async (proxy, selectedProtocol) => {
    const value = proxyUri(proxy, selectedProtocol || proxy.protocols[0] || "http");
    try {
      await navigator.clipboard.writeText(value);
      notify?.("Proxy adresi kopyalandı.");
    } catch {
      setError("Panoya kopyalanamadı. Tarayıcı izinlerini kontrol et.");
    }
  };

  const checkOne = async proxy => {
    if (checking) return;
    setChecking(proxy.id);
    setError("");
    try {
      const response = await fetch(
        apiBase + "/api/v1/proxy-pool/" + encodeURIComponent(proxy.id) + "/check",
        { credentials: "include", cache: "no-store", headers: { Accept: "application/json" } }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.detail || "Kontrol tamamlanamadı.");
      setChecks(current => ({ ...current, [proxy.id]: data }));
    } catch (e) {
      setError(e.message || "Proxy kontrolü başarısız.");
    } finally {
      setChecking("");
    }
  };

  return (
    <div className="proxy-page">
      <header className="proxy-heading">
        <div>
          <span className="proxy-eyebrow"><i/> DELUX NETWORK / PROXY POOL</span>
          <h1>PROXY <em>İŞLEMLERİ</em></h1>
          <p>Yüklenen proxy havuzunu incele, filtrele, adresleri kopyala ve tek tek bağlantı noktalarını kontrol et.</p>
        </div>
        <button className="proxy-refresh" onClick={load} disabled={loading}>
          <RefreshCw size={15} className={loading ? "proxy-spin" : ""}/> YENİLE
        </button>
      </header>

      <section className="proxy-summary">
        <article><Server/><small>HAVUZDAKİ ADRESLER</small><b>{proxies.length}</b></article>
        <article><Globe2/><small>ÜLKE / BÖLGE</small><b>{countries.length}</b></article>
        <article><Wifi/><small>TCP PORTU AÇIK</small><b className="proxy-good">{reachableCount}</b></article>
        <article><WifiOff/><small>YANIT VERMEDİ</small><b className="proxy-bad">{unreachableCount}</b></article>
      </section>

      <section className="proxy-source-note">
        <AlertTriangle size={17}/>
        <div><b>Kaynak verileri içe aktarıldı</b><p>İki dosyadan 100 farklı IP:port kaydı eklendi. Listedeki hız ve anonimlik değerleri dosyada bildirilen değerlerdir; güncel performans garantisi değildir. “Kontrol Et” yalnızca TCP portunun erişilebilirliğini ölçer, proxy aktarımını veya güvenliğini doğrulamaz.</p></div>
      </section>

      <section className="proxy-tools">
        <label className="proxy-search">
          <Search size={16}/>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="IP, ülke veya şehir ara..."/>
        </label>
        <label className="proxy-filter">
          <span>PROTOKOL</span>
          <select value={protocol} onChange={e => setProtocol(e.target.value)}>
            {PROTOCOLS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="proxy-filter proxy-country-filter">
          <span>ÜLKE</span>
          <select value={country} onChange={e => setCountry(e.target.value)}>
            <option value="all">TÜM ÜLKELER</option>
            {countries.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <div className="proxy-result-count">{filtered.length} SONUÇ</div>
      </section>

      {error && <div className="proxy-error"><ShieldAlert size={15}/><span>{error}</span><button onClick={() => setError("")}>KAPAT</button></div>}

      <section className="proxy-list-panel">
        <div className="proxy-list-head">
          <div><span>ENDPOINT INVENTORY</span><h2>PROXY HAVUZU</h2></div>
          <span className="proxy-page-count">SAYFA {page} / {pageCount}</span>
        </div>
        {loading ? (
          <div className="proxy-state"><RefreshCw className="proxy-spin" size={23}/><b>Proxy havuzu yükleniyor...</b></div>
        ) : error && proxies.length === 0 ? (
          <div className="proxy-state"><AlertTriangle size={24}/><b>Proxy havuzu alınamadı</b><button onClick={load}>YENİDEN DENE</button></div>
        ) : visible.length === 0 ? (
          <div className="proxy-state"><Search size={24}/><b>Eşleşen proxy bulunamadı</b><span>Filtreleri değiştirip tekrar dene.</span></div>
        ) : (
          <div className="proxy-table-wrap">
            <table className="proxy-table">
              <thead><tr>
                <th>IP / PORT</th><th>KONUM</th><th>TÜR</th><th>HIZ (DOSYA)</th><th>ANONİMLİK</th><th>TCP DURUMU</th><th>İŞLEM</th>
              </tr></thead>
              <tbody>
                {visible.map(proxy => {
                  const result = checks[proxy.id];
                  return <tr key={proxy.id}>
                    <td><b className="proxy-ip">{proxy.ip}</b><small>:{proxy.port}</small></td>
                    <td><b>{proxy.country}</b><small>{proxy.city}</small></td>
                    <td><div className="proxy-protocols">{proxy.protocols.map(value => <span key={value}>{value.toUpperCase()}</span>)}</div></td>
                    <td><b>{proxy.reported_latency_ms == null ? "—" : proxy.reported_latency_ms + " ms"}</b></td>
                    <td><span className={"proxy-anonymity " + (proxy.anonymity === "High" ? "high" : "low")}>{proxy.anonymity === "High" ? "HIGH" : "NO"}</span></td>
                    <td>
                      {result?.status === "port_open" ? <span className="proxy-status open"><i/>PORT AÇIK · {result.latency_ms} ms</span>
                        : result?.status === "unreachable" ? <span className="proxy-status closed"><i/>YANIT YOK</span>
                        : <span className="proxy-status untested"><i/>TEST EDİLMEDİ</span>}
                    </td>
                    <td><div className="proxy-row-actions">
                      <button onClick={() => checkOne(proxy)} disabled={!!checking} title="TCP port kontrolü">
                        {checking === proxy.id ? <RefreshCw className="proxy-spin" size={14}/> : <Activity size={14}/>}
                        {checking === proxy.id ? "KONTROL" : "TEST ET"}
                      </button>
                      <button className="copy" onClick={() => copySettings(proxy, proxy.protocols[0])} title="Proxy ayarını kopyala">
                        <Clipboard size={14}/> KOPYALA
                      </button>
                    </div></td>
                  </tr>;
                })}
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

      <section className="proxy-guide">
        <div className="proxy-guide-title"><Zap size={17}/><b>PROXY AYARINI NASIL KULLANIRSIN?</b></div>
        <p>“Kopyala” ile seçilen adresi al. Kullanacağın tarayıcı veya işletim sisteminin manuel proxy ayarlarında sunucu IP’si, portu ve protokolünü gir. Bu web paneli cihazın sistem proxy anahtarını uzaktan değiştiremez.</p>
        <div className="proxy-guide-foot"><ShieldAlert size={14}/> Dosyadaki anonimlik seviyesi “No” olan kayıtlar anonimlik sağlamaz. Tanımadığın proxylerden hassas hesaplara giriş yapma.</div>
        <a href="https://support.microsoft.com/windows/use-a-proxy-server-in-windows" target="_blank" rel="noreferrer">Windows proxy ayarları <ExternalLink size={13}/></a>
      </section>
    </div>
  );
}
