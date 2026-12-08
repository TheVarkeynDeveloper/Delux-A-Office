import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Copy, Download,
  Clock3, Gauge, Globe2, Layers3, RefreshCw, Search, ShieldCheck,
  Signal, Wifi, WifiOff, Zap
} from "lucide-react";
import "./proxy-operations.css";

const SAME_ORIGIN_SNAPSHOT_URL =
  import.meta.env.VITE_PROXY_CATALOG_FALLBACK || "/proxy_snapshot.json";

const SNAPSHOT_SOURCES = [
  {
    url: "https://deluxhacktools-api.onrender.com/api/v1/proxy-pool/directory",
    timeoutMs: 12000
  },
  {
    url: SAME_ORIGIN_SNAPSHOT_URL,
    timeoutMs: 10000
  },
  {
    url: "https://raw.githubusercontent.com/TheVarkeynDeveloper/Delux-A-Office/proxy-data/data/proxy_snapshot.json",
    timeoutMs: 15000
  },
  {
    url: "https://cdn.jsdelivr.net/gh/TheVarkeynDeveloper/Delux-A-Office@proxy-data/data/proxy_snapshot.json",
    timeoutMs: 15000
  }
];
const AUTO_REFRESH_MS = 5 * 60 * 1000;
const PAGE_SIZE = 50;
const PROTOCOLS = [
  ["http", "HTTP", "Web"],
  ["https", "HTTPS", "Şifreli web"],
  ["socks4", "SOCKS4", "Soket"],
  ["socks5", "SOCKS5", "Soket"]
];

function formatTime(value) {
  if (!value) return "Zaman yayımlanmamış";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Bilinmiyor"
    : date.toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });
}

function formatLatency(value) {
  return Number.isFinite(value) ? Math.round(value) + " ms" : "Ölçüm yok";
}

function hasTestReport(node) {
  return node?.status === "source_test_reported"
    || node?.status === "source_checked"
    || (node?.protocols || []).some((item) =>
      item.status === "source_test_reported" || item.status === "source_checked"
    );
}

function formatCountry(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === "bilinmiyor") return "Ülke bilinmiyor";
  if (/^[a-z]{2}$/i.test(raw) && typeof Intl !== "undefined" && Intl.DisplayNames) {
    try {
      return new Intl.DisplayNames(["tr"], { type: "region" }).of(raw.toUpperCase()) || raw.toUpperCase();
    } catch {
      return raw.toUpperCase();
    }
  }
  return raw;
}

function protocolLabel(protocol) {
  return String(protocol || "").toUpperCase();
}

export default function ProxyOperations() {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const activeLoadRef = useRef(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [protocolFilter, setProtocolFilter] = useState("all");
  const [countryFilter, setCountryFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async (quiet = false) => {
    if (activeLoadRef.current) return;
    activeLoadRef.current = true;
    if (!quiet) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      let data = null;
      let lastError = null;
      for (const source of SNAPSHOT_SOURCES) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), source.timeoutMs);
        try {
          const response = await fetch(source.url + "?v=" + Date.now(), {
            method: "GET",
            cache: "no-store",
            headers: { Accept: "application/json" },
            signal: controller.signal
          });
          if (!response.ok) {
            throw new Error("Katalog kaynağı HTTP " + response.status);
          }
          const candidate = await response.json();
          if (!candidate || !Array.isArray(candidate.results)) {
            throw new Error("Katalog veri biçimi geçersiz.");
          }
          if (candidate.results.length === 0 && Number(candidate.count) > 0) {
            throw new Error("Katalog kaynağı eksik veri döndürdü.");
          }
          if (candidate.results.length && !candidate.results.some((row) => typeof row.endpoint === "string" && row.endpoint.includes(":"))) {
            throw new Error("Bu katalog kopyasında IP:PORT alanı bulunmuyor; yeni kaynak senkronu bekleniyor.");
          }
          data = candidate;
          break;
        } catch (sourceError) {
          lastError = sourceError;
        } finally {
          window.clearTimeout(timeout);
        }
      }
      if (!data) {
        throw new Error(lastError?.name === "AbortError"
          ? "Katalog bağlantısı zaman aşımına uğradı. Yeniden deneyebilirsin."
          : "Delux Network veri akışı şu anda yanıt vermiyor. Yeniden deneyebilirsin.");
      }
      setSnapshot(data);
    } catch (err) {
      setError(err?.message || "Proxy kataloğuna ulaşılamadı.");
    } finally {
      setLoading(false);
      setRefreshing(false);
      activeLoadRef.current = false;
    }
  }, []);

  useEffect(() => {
    void load(false);
    const timer = window.setInterval(() => void load(true), AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const allNodes = snapshot?.results || [];
  const total = allNodes.length;
  const reportedCount = useMemo(
    () => allNodes.filter(hasTestReport).length,
    [allNodes]
  );
  const unverifiedCount = Math.max(0, total - reportedCount);

  const averageLatency = useMemo(() => {
    const values = allNodes
      .map((node) => node.latency_ms)
      .filter((value) => Number.isFinite(value));
    return values.length
      ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
      : null;
  }, [allNodes]);

  const protocolStats = useMemo(() => {
    const stats = Object.fromEntries(PROTOCOLS.map(([key, label, detail]) => [
      key, { key, label, detail, total: 0, reported: 0, latencies: [] }
    ]));
    allNodes.forEach((node) => {
      (node.protocols || []).forEach((item) => {
        const key = String(item.protocol || "").toLowerCase();
        if (!stats[key]) return;
        stats[key].total += 1;
        if (item.status === "source_test_reported" || item.status === "source_checked") stats[key].reported += 1;
        if (Number.isFinite(item.latency_ms)) stats[key].latencies.push(item.latency_ms);
      });
    });
    return Object.values(stats).filter((item) => item.total > 0).map((item) => ({
      ...item,
      averageLatency: item.latencies.length
        ? Math.round(item.latencies.reduce((sum, value) => sum + value, 0) / item.latencies.length)
        : null
    }));
  }, [allNodes]);

  const countries = useMemo(
    () => [...new Set(allNodes.map((node) => String(node.country || "").trim()).filter(Boolean))].sort(),
    [allNodes]
  );

  const visibleNodes = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("tr-TR");
    return allNodes.filter((node) => {
      const tested = hasTestReport(node);
      if (filter === "reported" && !tested) return false;
      if (filter === "unverified" && tested) return false;
      if (countryFilter !== "all" && node.country !== countryFilter) return false;
      if (protocolFilter !== "all" && !(node.protocols || []).some((item) => item.protocol === protocolFilter)) return false;
      if (!query) return true;
      const haystack = [
        node.id, node.endpoint, node.country, formatCountry(node.country), node.city,
        ...(node.protocols || []).map((item) => item.protocol),
        ...(node.sources || [])
      ].join(" ").toLocaleLowerCase("tr-TR");
      return haystack.includes(query);
    });
  }, [allNodes, filter, search, protocolFilter, countryFilter]);

  const copyEndpoints = useCallback(async (nodes) => {
    const values = nodes.map((node) => node.endpoint).filter((value) => typeof value === "string" && value.includes(":"));
    const unique = [...new Set(values)];
    if (!unique.length) {
      setNotice("Kopyalanacak IP:PORT kaydı bulunamadı.");
      return;
    }
    const value = unique.join("\n");
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const field = document.createElement("textarea");
        field.value = value;
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand("copy");
        field.remove();
        if (!copied) throw new Error("Kopyalama desteklenmiyor.");
      }
      setNotice(unique.length.toLocaleString("tr-TR") + " proxy panoya kopyalandı.");
    } catch {
      setNotice("Tarayıcı panoya erişemedi. Sayfayı HTTPS üzerinden açıp tekrar dene.");
    }
  }, []);

  const downloadEndpoints = useCallback((nodes, filename) => {
    const values = [...new Set(nodes
      .map((node) => node.endpoint)
      .filter((value) => typeof value === "string" && value.includes(":")))];
    if (!values.length) {
      setNotice("Bu filtre için indirilecek IP:PORT kaydı bulunamadı.");
      return;
    }
    const blob = new Blob([values.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setNotice(filename + " hazırlandı · " + values.length.toLocaleString("tr-TR") + " kayıt.");
  }, []);

  const totalPages = Math.max(1, Math.ceil(visibleNodes.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = visibleNodes.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const pageStart = visibleNodes.length ? (safePage - 1) * PAGE_SIZE + 1 : 0;
  const pageEnd = Math.min(safePage * PAGE_SIZE, visibleNodes.length);

  return (
    <main className="proxy-command proxy-directory-v2">
      <div className="proxy-bg-grid" aria-hidden="true" />
      <div className="proxy-glow proxy-glow-a" aria-hidden="true" />
      <div className="proxy-glow proxy-glow-b" aria-hidden="true" />
      <div className="proxy-glow proxy-glow-c" aria-hidden="true" />

      <header className="proxy-v2-header">
        <div className="proxy-v2-brand">
          <div className="proxy-brand-mark"><Signal size={22}/></div>
          <div>
            <span className="proxy-overline">DELUX NETWORK / GLOBAL CONTROL CENTER</span>
            <h1>DELUX <em>PROXY NETWORK</em></h1>
            <p>Global ağ envanteri · ölçüm takibi · merkezi kontrol</p>
          </div>
        </div>
        <div className="proxy-v2-header-actions">
          <span className="proxy-v2-refresh-state"><i/> {snapshot?.delivery?.stale ? "YEDEK KATALOG VERİSİ" : snapshot ? "KATALOG SENKRONLANDI" : "KATALOG BAĞLANTISI"}</span>
          <button className="proxy-refresh-button" type="button" onClick={() => void load(false)} disabled={loading || refreshing}>
            <RefreshCw size={15} className={refreshing ? "proxy-v2-icon-spin" : ""}/>
            {refreshing ? "YENİLENİYOR" : "ŞİMDİ YENİLE"}
          </button>
        </div>
      </header>

      <section className="proxy-v2-hero">
        <div className="proxy-v2-hero-copy">
          <span className="proxy-section-tag"><Zap size={13}/> NETWORK INTELLIGENCE</span>
          <h2>DELUX <em>NETWORK CONTROL</em></h2>
          <p>Global ağ envanteri, protokol dağılımı ve yayımlanan bağlantı ölçümleri Delux kontrol merkezinde tek ekranda birleştirilir. Kayıtların durumu ve ölçüm zamanı, mevcut kaynak verisine göre gösterilir.</p>
          <div className="proxy-v2-hero-meta">
            <span><Clock3 size={13}/> SON KATALOG: {formatTime(snapshot?.generated_at)}</span>
            <span><Activity size={13}/> EKRAN KONTROLÜ: 5 DAKİKA</span>
            <span><Clock3 size={13}/> ARKA PLAN SENKRONU: 5 DAKİKA</span>
          </div>
        </div>
        <div className="proxy-v2-total">
          <div className="proxy-v2-total-ring">
            <div><b>{snapshot ? total.toLocaleString("tr-TR") : "—"}</b><small>PROXY KAYDI</small></div>
          </div>
          <span><i/> KATALOGDAKİ TOPLAM</span>
        </div>
      </section>

      {error && (
        <div className="proxy-error-strip">
          <AlertTriangle size={16}/>
          <span>{error}</span>
          <button type="button" onClick={() => void load(false)}>TEKRAR DENE</button>
        </div>
      )}

      <section className="proxy-v2-stats">
        <article className="proxy-v2-stat">
          <div className="proxy-v2-stat-icon"><Layers3 size={18}/></div>
          <div><span>TOPLAM PROXY</span><strong>{snapshot ? total.toLocaleString("tr-TR") : "—"}</strong><small>Katalog kayıtları</small></div>
        </article>
        <article className="proxy-v2-stat is-reported">
          <div className="proxy-v2-stat-icon"><CheckCircle2 size={18}/></div>
          <div><span>KAYNAK TEST ÖLÇÜMÜ</span><strong>{snapshot ? reportedCount.toLocaleString("tr-TR") : "—"}</strong><small>Üçüncü taraf ölçüm yayımlamış</small></div>
        </article>
        <article className="proxy-v2-stat is-unknown">
          <div className="proxy-v2-stat-icon"><WifiOff size={18}/></div>
          <div><span>SADECE LİSTELENMİŞ</span><strong>{snapshot ? unverifiedCount.toLocaleString("tr-TR") : "—"}</strong><small>Kaynak test ölçümü sunmuyor</small></div>
        </article>
        <article className="proxy-v2-stat is-latency">
          <div className="proxy-v2-stat-icon"><Gauge size={18}/></div>
          <div><span>KAYNAK GECİKME ORTALAMASI</span><strong>{formatLatency(averageLatency)}</strong><small>Yayımlanan ölçümlerin ortalaması</small></div>
        </article>
      </section>

      <section className="proxy-v2-protocols">
        <div className="proxy-v2-section-heading">
          <div><span className="proxy-section-tag">PROTOCOL OVERVIEW</span><h3>PROTOKOL <em>DAĞILIMI</em></h3></div>
          <span className="proxy-result-chip">{protocolStats.length} PROTOKOL</span>
        </div>
        <div className="proxy-v2-protocol-grid">
          {protocolStats.map((item) => (
            <article className="proxy-v2-protocol-card" key={item.key}>
              <div className="proxy-v2-protocol-top">
                <span className="proxy-v2-protocol-icon"><Wifi size={16}/></span>
                <div><b>{item.label}</b><small>{item.detail}</small></div>
              </div>
              <strong>{item.total.toLocaleString("tr-TR")}<small> kayıt</small></strong>
              <div className="proxy-v2-protocol-bar"><i style={{width: ((item.reported / item.total) * 100) + "%"}}/></div>
              <div className="proxy-v2-protocol-bottom">
                <span>{item.reported.toLocaleString("tr-TR")} kaynak ölçümü</span>
                <b>{formatLatency(item.averageLatency)}</b>
              </div>
            </article>
          ))}
        </div>
      </section>

      {snapshot?.sources?.length > 0 && (
        <section className="proxy-v2-sources">
          <div className="proxy-v2-section-heading">
            <div><span className="proxy-section-tag">UPSTREAM FEEDS</span><h3>ÜCRETSİZ PROXY <em>KAYNAKLARI</em></h3></div>
            <span className="proxy-result-chip">{snapshot.sources.length} KAYNAK</span>
          </div>
          <div className="proxy-v2-source-grid">
            {snapshot.sources.map((source) => (
              <article className="proxy-v2-source-card" key={source.key}>
                <div className="proxy-v2-source-head">
                  <i className={source.status === "ok" ? "is-ok" : "is-error"}/>
                  <span>{source.status === "ok" ? "KAYNAK OKUNDU" : "KAYNAK HATASI"}</span>
                </div>
                <b>{source.name}</b>
                <small>{source.license}</small>
                <div className="proxy-v2-source-counts">
                  <span><em>OKUNAN</em><strong>{Number(source.fetched_count || 0).toLocaleString("tr-TR")}</strong></span>
                  <span><em>EKLENEN</em><strong>{Number(source.accepted_count || 0).toLocaleString("tr-TR")}</strong></span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="proxy-v2-list">
        <div className="proxy-v2-section-heading proxy-v2-list-heading">
          <div><span className="proxy-section-tag">PROXY CATALOGUE</span><h3>PROXY <em>KAYITLARI</em></h3></div>
          <button className="proxy-refresh-button proxy-v2-inline-refresh" type="button" onClick={() => void load(false)} disabled={loading || refreshing}>
            <RefreshCw size={14} className={refreshing ? "proxy-v2-icon-spin" : ""}/>
            {refreshing ? "YENİLENİYOR" : "LİSTEYİ YENİLE"}
          </button>
        </div>

        <div className="proxy-v2-toolbar">
          <div className="proxy-v2-filters">
            {[
              ["all", "TÜMÜ", total],
              ["reported", "KAYNAK TEST ÖLÇÜMÜ", reportedCount],
              ["unverified", "SADECE LİSTELENMİŞ", unverifiedCount]
            ].map(([value, label, count]) => (
              <button
                type="button"
                key={value}
                className={filter === value ? "active" : ""}
                disabled={Number(count) === 0}
                onClick={() => { setFilter(value); setPage(1); }}
              >
                {label}<b>{Number(count).toLocaleString("tr-TR")}</b>
              </button>
            ))}
          </div>
          <div className="proxy-v2-selects">
            <label><span>PROTOKOL</span><select value={protocolFilter} onChange={(event) => { setProtocolFilter(event.target.value); setPage(1); }}>
              <option value="all">Tüm protokoller</option>
              {PROTOCOLS.map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select></label>
            <label><span>ÜLKE</span><select value={countryFilter} onChange={(event) => { setCountryFilter(event.target.value); setPage(1); }}>
              <option value="all">Tüm ülkeler</option>
              {countries.map((country) => <option value={country} key={country}>{formatCountry(country)}</option>)}
            </select></label>
          </div>
          <label className="proxy-v2-search">
            <Search size={15}/>
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder="ID, ülke, şehir veya protokol ara..."
              aria-label="Proxy kayıtlarında ara"
            />
          </label>
        </div>
        <div className="proxy-v2-export-bar">
          <button type="button" onClick={() => void copyEndpoints(visibleNodes)}><Copy size={13}/> GÖRÜNENLERİ KOPYALA</button>
          <button type="button" onClick={() => downloadEndpoints(allNodes.filter(hasTestReport), "kaynak-test-raporlu.txt")}><Download size={13}/> KAYNAK TEST RAPORLU TXT</button>
          <button type="button" onClick={() => downloadEndpoints(allNodes.filter((node) => !hasTestReport(node)), "olcum-bilgisi-olmayan.txt")}><Download size={13}/> ÖLÇÜM BİLGİSİ OLMAYAN TXT</button>
          <button type="button" onClick={() => downloadEndpoints(visibleNodes, "filtrelenmis-proxy-listesi.txt")}><Download size={13}/> FİLTRELİ LİSTE TXT</button>
        </div>
        {notice && <div className="proxy-v2-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>KAPAT</button></div>}

        {loading && !snapshot ? (
          <div className="proxy-empty-state"><RefreshCw className="proxy-rotate" size={23}/><b>Proxy kataloğu yükleniyor</b><span>Proxy kayıtları hazırlanıyor.</span></div>
        ) : !snapshot ? (
          <div className="proxy-empty-state">
            <AlertTriangle size={23}/>
            <b>Proxy kataloğu yüklenemedi</b>
            <span>{error || "Katalog bağlantısı kurulamadı."}</span>
            <button type="button" className="proxy-empty-retry" onClick={() => void load(false)}>YENİDEN DENE</button>
          </div>
        ) : pageRows.length ? (
          <>
            <div className="proxy-v2-table-wrap">
              <table className="proxy-v2-table">
                <thead><tr><th>KAYIT KODU</th><th>IP:PORT</th><th>KONUM</th><th>PROTOKOL</th><th>KAYNAK DURUMU</th><th>GECİKME</th><th>KONTROL ZAMANI</th><th>İŞLEM</th></tr></thead>
                <tbody>
                  {pageRows.map((node) => {
                    const tested = hasTestReport(node);
                    return (
                      <tr key={node.id}>
                        <td><b className="proxy-v2-id">{node.id}</b></td>
                        <td><code className="proxy-v2-endpoint">{node.endpoint || "Yayınlanmıyor"}</code></td>
                        <td><span className="proxy-v2-city">{node.city || "Konum bilinmiyor"}</span><small className="proxy-v2-country">{formatCountry(node.country)}</small></td>
                        <td>
                          <div className="proxy-v2-protocol-tags">
                            {(node.protocols || []).map((item, index) => (
                              <span key={item.protocol + "-" + index}>{protocolLabel(item.protocol)}</span>
                            ))}
                          </div>
                        </td>
                        <td><span className={"proxy-v2-status " + (tested ? "reported" : "unknown")}><i/>{tested ? "KAYNAK ÖLÇÜMÜ VAR" : "SADECE LİSTELENMİŞ"}</span></td>
                        <td><b className="proxy-v2-latency">{formatLatency(node.latency_ms)}</b></td>
                        <td><span className="proxy-v2-time">{formatTime(node.checked_at)}</span></td>
                        <td><button className="proxy-v2-copy-row" type="button" onClick={() => void copyEndpoints([node])} disabled={!node.endpoint} title="IP:PORT kopyala"><Copy size={13}/> KOPYALA</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="proxy-v2-pagination">
              <span>{pageStart.toLocaleString("tr-TR")}–{pageEnd.toLocaleString("tr-TR")} / {visibleNodes.length.toLocaleString("tr-TR")} kayıt</span>
              <div>
                <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={safePage <= 1} aria-label="Önceki sayfa"><ChevronLeft size={16}/></button>
                <b>{safePage} / {totalPages}</b>
                <button type="button" onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={safePage >= totalPages} aria-label="Sonraki sayfa"><ChevronRight size={16}/></button>
              </div>
            </div>
          </>
        ) : (
          <div className="proxy-empty-state">
            <Search size={23}/>
            <b>{total > 0 ? "Eşleşen kayıt bulunamadı" : "Katalogda henüz kayıt yok"}</b>
            <span>{total > 0 ? "Arama veya durum filtresi seçili kayıtlarla eşleşmiyor." : "Katalog verisi boş geldi. Yeniden deneyebilirsin."}</span>
            {total > 0 && (search || filter !== "all") && (
              <button
                type="button"
                className="proxy-empty-retry"
                onClick={() => { setSearch(""); setFilter("all"); setProtocolFilter("all"); setCountryFilter("all"); setPage(1); }}
              >
                FİLTRELERİ TEMİZLE · TÜM KAYITLARI GÖSTER
              </button>
            )}
            {total === 0 && (
              <button type="button" className="proxy-empty-retry" onClick={() => void load(false)}>YENİDEN DENE</button>
            )}
          </div>
        )}
      </section>

      <section className="proxy-v2-disclosure">
        <ShieldCheck size={18}/>
        <p><b>DELUX NETWORK DATA</b> IP:PORT kayıtları herkese açık üçüncü taraf proxy listelerinden alınır. “Kaynak test raporu var” ifadesi yalnızca kaynakta ölçüm bulunduğunu gösterir; proxy şu anda çalışıyor demek değildir. Ölçüm bulunmayan kayıtlar çalışmıyor olarak sınıflandırılmaz. Proxy sahibinin kullanım izni ayrıca doğrulanmalıdır.</p>
      </section>

      <footer className="proxy-v2-footer">
        <span><i/> {snapshot ? "KATALOG OKUNDU" : "VERİ BEKLENİYOR"}</span>
        <span>ARKA PLAN SENKRONU · 5 DK &nbsp; / &nbsp; EKRAN KONTROLÜ · 5 DK</span>
        <span>DELUX NETWORK <b>◆</b> GLOBAL CONTROL</span>
      </footer>
    </main>
  );
}
