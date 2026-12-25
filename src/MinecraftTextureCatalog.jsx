import React, { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArrowRight, Box, ChevronDown, ChevronUp, Cuboid, Download, Search, ShieldCheck, Upload, Save, X } from "lucide-react";
import { parseMinecraftTextureArchive, readTextureCatalog, writeTextureCatalog } from "./minecraft-texture-catalog.js";

const API = (import.meta.env.VITE_API_BASE_URL || "https://deluxhacktools-api.onrender.com").replace(/\/+$/, "");

async function responseBlobWithProgress(response, onProgress, signal) {
  const total = Number(response.headers.get("Content-Length")) || 0;
  if (!response.body?.getReader) {
    const blob = await response.blob();
    onProgress?.({ stage: "download", current: blob.size, total: total || blob.size,
      percent: 100, label: "İndirme tamamlandı." });
    return blob;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel();
        const error = new Error("İşlem kullanıcı tarafından iptal edildi.");
        error.name = "AbortError";
        throw error;
      }
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onProgress?.({
        stage: "download", current: received, total,
        percent: total ? Math.min(100, Math.round(received / total * 100)) : null,
        label: "JAR indiriliyor: " + (received / 1048576).toFixed(1) + " MB" +
          (total ? " / " + (total / 1048576).toFixed(1) + " MB" : "")
      });
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks, { type: response.headers.get("Content-Type") || "application/java-archive" });
}

function useBlobUrl(blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return undefined;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

function CatalogImage({ blob, label }) {
  const url = useBlobUrl(blob);
  return url ? <img src={url} alt={label || ""} draggable="false"/> : <span className="ts-catalog-image-empty">▧</span>;
}

function CubeFace({ blob, override, className, faceId, selectedFace, onSelectFace }) {
  const url = useBlobUrl(blob);
  const source = override || url;
  return <div
    className={"ts-cube-face " + className + (selectedFace === faceId ? " face-selected" : "")}
    style={source ? { backgroundImage: "url(" + source + ")" } : undefined}
    onClick={onSelectFace ? () => onSelectFace(faceId) : undefined}
    title={faceId ? faceId.toUpperCase() + " yüzünü düzenle" : undefined}
  />;
}

const BLOCK_FACE_OPTIONS = [
  { id:"front", label:"ÖN", key:"south", className:"front" },
  { id:"back", label:"ARKA", key:"north", className:"back" },
  { id:"right", label:"SAĞ", key:"east", className:"right" },
  { id:"left", label:"SOL", key:"west", className:"left" },
  { id:"top", label:"ÜST", key:"up", className:"top" },
  { id:"bottom", label:"ALT", key:"down", className:"bottom" }
];

function BlockPreview({ entry, faceTextures, currentFace, rotation, onSelectFace, onPointerDown, onPointerMove, onPointerUp }) {
  if (!entry) return <div className="ts-3d-empty"><Cuboid size={34}/><span>Bir blok seç</span></div>;
  const fallback = {
    front:entry.frontBlob || entry.sideBlob || entry.previewBlob,
    back:entry.backBlob || entry.sideBlob || entry.previewBlob,
    right:entry.rightBlob || entry.sideBlob || entry.previewBlob,
    left:entry.leftBlob || entry.sideBlob || entry.previewBlob,
    top:entry.topBlob || entry.previewBlob,
    bottom:entry.bottomBlob || entry.previewBlob
  };
  const face = id => BLOCK_FACE_OPTIONS.find(item=>item.id===id);
  const selected = (id) => faceTextures?.[id] || "";
  return <div className="ts-3d-stage" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
    <div className="ts-3d-grid"/>
    <div className="ts-cube-scene">
      <div className="ts-cube-object" style={{ transform: "rotateX(" + rotation.x + "deg) rotateY(" + rotation.y + "deg)" }}>
        {BLOCK_FACE_OPTIONS.map(item=><CubeFace
          key={item.id}
          blob={fallback[item.id]}
          override={selected(item.id)}
          className={item.className}
          faceId={item.id}
          selectedFace={currentFace}
          onSelectFace={onSelectFace}
        />)}
      </div>
    </div>
    <span className="ts-3d-hint">Küpü sürükle · Yüzeye tıkla veya aşağıdan seç</span>
  </div>;
}

function ItemPreview({ entry, activeTextureData, rotation, onPointerDown, onPointerMove, onPointerUp }) {
  const url = useBlobUrl(entry?.previewBlob);
  const imageSource = activeTextureData || url;
  if (!entry) return <div className="ts-3d-empty"><Cuboid size={34}/><span>Bir eşya seç</span></div>;
  return <div className="ts-3d-stage ts-item-stage" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
    <div className="ts-3d-grid"/>
    <div className="ts-item-scene">
      <div className="ts-item-object" style={{ transform: "rotateX(" + rotation.x + "deg) rotateY(" + rotation.y + "deg)" }}>
        <div className="ts-item-back"/>
        <div className="ts-item-front">{imageSource && <img src={imageSource} alt={entry.displayName} draggable="false"/>}</div>
      </div>
    </div>
    <span className="ts-3d-hint">Sürükle · 360° döndür</span>
  </div>;
}

export default function MinecraftTextureCatalog({ version, kind, selectedPath, activeTextureData, activeFaceTextures, currentFace="front", onSelectFace, onSelect, onSaveCurrent, saving=false, notify }) {
  const [catalog, setCatalog] = useState({ blocks: [], items: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const importController = useRef(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState(kind === "item" ? "items" : "blocks");
  const [selected, setSelected] = useState(null);
  const [showCount, setShowCount] = useState(96);
  const [rotation, setRotation] = useState({ x: -24, y: 34 });
  const [status, setStatus] = useState("");
  const drag = useRef(null);
  const fileRef = useRef(null);

  const entries = tab === "items" ? catalog.items : catalog.blocks;
  const visibleEntries = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("tr");
    const filtered = query ? entries.filter(entry =>
      (entry.displayName + " " + entry.name + " " + entry.id).toLocaleLowerCase("tr").includes(query)
    ) : entries;
    return { filtered, visible: filtered.slice(0, showCount) };
  }, [entries, search, showCount]);

  useEffect(() => {
    setTab(kind === "item" ? "items" : "blocks");
  }, [kind]);

  useEffect(() => () => importController.current?.abort(), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setCatalog({ blocks: [], items: [] });
    setSelected(null);
    setSearch("");
    setShowCount(96);
    setStatus("");
    readTextureCatalog(version).then(record => {
      if (!alive) return;
      if (record?.catalog) {
        setCatalog(record.catalog);
        setStatus("Bu sürümün kataloğu tarayıcıda kayıtlı.");
      } else {
        setStatus("Bu sürüm için henüz vanilla katalog içe aktarılmadı.");
      }
    }).catch(error => {
      if (alive) setStatus(error.message || "Yerel katalog okunamadı.");
    }).finally(() => {
      if (alive) setLoading(false);
    });
    return () => { alive = false; };
  }, [version]);

  useEffect(() => {
    if (!catalog.blocks.length && !catalog.items.length) return;
    const all = [...catalog.blocks, ...catalog.items];
    const match = all.find(entry => entry.path === selectedPath);
    if (match) setSelected(match);
  }, [catalog, selectedPath]);

  function announce(message) {
    setStatus(message);
    if (notify) notify(message);
  }

  async function extractAndSave(file, sourceLabel, signal) {
    const nextCatalog = await parseMinecraftTextureArchive(file, version, update => {
      setProgress(update);
      if (update.label) setStatus(update.label);
    }, signal);
    if (signal?.aborted) throw new DOMException("İşlem iptal edildi.", "AbortError");
    setCatalog(nextCatalog);
    setSelected(null);
    setTab(kind === "item" ? "items" : "blocks");
    setSearch("");
    setShowCount(96);
    try {
      await writeTextureCatalog(version, nextCatalog);
      announce(sourceLabel + " Java " + version + " kataloğu tarayıcıya kaydedildi. " + nextCatalog.blocks.length + " blok, " + nextCatalog.items.length + " eşya.");
    } catch (storageError) {
      announce("Katalog hazır; tarayıcı kalıcı kayda izin vermedi. Sayfayı kapatmadan kullanabilirsin.");
    }
  }

  async function importArchive(file) {
    if (!file) return;
    const controller = new AbortController();
    importController.current = controller;
    try {
      setBusy(true);
      setProgress({ stage: "read", current: 0, total: file.size, label: "Java " + version + " arşivi hazırlanıyor…" });
      setStatus("Java " + version + " arşivi hazırlanıyor…");
      await extractAndSave(file, "İçe aktarılan", controller.signal);
    } catch (error) {
      announce(error.name === "AbortError" ? "Arşiv taraması iptal edildi." : (error.message || "Minecraft arşivi taranamadı."));
    } finally {
      setBusy(false);
      setProgress(null);
      if (importController.current === controller) importController.current = null;
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function importOfficialVersion() {
    const controller = new AbortController();
    importController.current = controller;
    try {
      setBusy(true);
      setProgress({ stage: "download", current: 0, total: 0, label: "Mojang sürüm bilgisi kontrol ediliyor…" });
      setStatus("Mojang sunucusundan Java " + version + " resmî istemci dosyası indiriliyor…");
      const response = await fetch(API + "/api/v1/texture-studio/vanilla/" + encodeURIComponent(version) + "/client.jar", {
        method: "GET",
        credentials: "include",
        headers: { Accept: "application/java-archive" },
        signal: controller.signal
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.detail || "Resmî Minecraft dosyası indirilemedi.");
      }
      const blob = await responseBlobWithProgress(response, setProgress, controller.signal);
      if (!blob.size || blob.size > 200 * 1024 * 1024) {
        throw new Error("İndirilen dosya boş veya 200 MB sınırını aşıyor.");
      }
      setStatus("Resmî Java " + version + " dosyası alındı; blok ve eşya modelleri çıkarılıyor…");
      const file = new File([blob], "minecraft-" + version + ".jar", { type: "application/java-archive" });
      await extractAndSave(file, "Mojang'dan indirilen resmî", controller.signal);
    } catch (error) {
      announce(error.name === "AbortError" ? "Sürüm indirme/tarama işlemi iptal edildi." : (error.message || "Resmî Minecraft dosyası alınamadı."));
    } finally {
      setBusy(false);
      setProgress(null);
      if (importController.current === controller) importController.current = null;
    }
  }

  function chooseEntry(entry) {
    setSelected(entry);
    setRotation({ x: -24, y: 34 });
    if (onSelect) onSelect(entry);
  }

  function pointerDown(event) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, rotation: { ...rotation } };
  }
  function pointerMove(event) {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    setRotation({
      x: Math.max(-80, Math.min(80, drag.current.rotation.x - dy * 0.7)),
      y: drag.current.rotation.y + dx * 0.7
    });
  }
  function pointerUp() {
    drag.current = null;
  }

  const current = selected || [...catalog.blocks, ...catalog.items].find(entry => entry.path === selectedPath) || null;
  const selectedIsItem = current?.kind === "item";
  const blockCount = catalog.blocks.length;
  const itemCount = catalog.items.length;
  const navigationEntries = visibleEntries.filtered.length ? visibleEntries.filtered : entries;
  const currentIndex = current ? navigationEntries.findIndex(entry => entry.path === current.path) : -1;
  function navigateSelection(step) {
    if (!navigationEntries.length) return;
    const start = currentIndex < 0 ? (step > 0 ? -1 : 0) : currentIndex;
    const nextIndex = (start + step + navigationEntries.length) % navigationEntries.length;
    chooseEntry(navigationEntries[nextIndex]);
  }
  async function saveAndNext() {
    if (!current || !onSaveCurrent || saving) return;
    const saved = await onSaveCurrent();
    if (saved !== false) navigateSelection(1);
  }

  return <section className="ts-catalog-panel">
    <div className="ts-catalog-top">
      <div className="ts-catalog-title">
        <span className="ts-catalog-icon"><Box size={18}/></span>
        <div><small>VANILLA ASSET BROWSER · JAVA {version}</small><h2>Blok ve eşya kataloğu</h2><p>Seçtiğin sürümün gerçek oyun dokularını içe aktar, blokları 3D döndür ve düzenle.</p></div>
      </div>
      <div className="ts-catalog-import">
        <div className="ts-catalog-import-actions">
          <button type="button" className="ts-catalog-official" onClick={importOfficialVersion} disabled={busy}>
            {busy ? <span className="ts-catalog-spinner"/> : <Download size={15}/>}
            {busy ? "SÜRÜM HAZIRLANIYOR" : "MOJANG'DAN OTOMATİK AL"}
          </button>
          <input ref={fileRef} type="file" accept=".jar,.zip,application/java-archive,application/zip" onChange={event => importArchive(event.target.files?.[0])}/>
          <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}>
            <Upload size={15}/> JAR / ZIP İÇE AKTAR
          </button>
          {busy && <button type="button" className="ts-catalog-cancel" onClick={() => importController.current?.abort()}>
            İŞLEMİ İPTAL ET
          </button>}
        </div>
        {busy && <div className="ts-import-progress" role="status" aria-live="polite">
          <div><span>{progress?.label || "Sürüm hazırlanıyor…"}</span><b>{Number.isFinite(progress?.percent) ? progress.percent + "%" : "…"}</b></div>
          <div className="ts-import-progress-track"><i style={{ width: Number.isFinite(progress?.percent) ? progress.percent + "%" : "20%" }}/></div>
        </div>}
        <small>Resmî Java {version} dokuları sürümüne özel çıkarılır ve tarayıcıya kaydedilir.</small>
      </div>
    </div>

    <div className="ts-catalog-body">
      <div className="ts-catalog-browser">
        <div className="ts-catalog-controls">
          <div className="ts-catalog-tabs">
            <button type="button" className={tab === "blocks" ? "active" : ""} onClick={() => { setTab("blocks"); setSelected(null); setShowCount(96); }}>
              <Box size={14}/> BLOKLAR <b>{blockCount}</b>
            </button>
            <button type="button" className={tab === "items" ? "active" : ""} onClick={() => { setTab("items"); setSelected(null); setShowCount(96); }}>
              <Archive size={14}/> EŞYALAR <b>{itemCount}</b>
            </button>
          </div>
          <label className="ts-catalog-search"><Search size={14}/><input value={search} onChange={event => { setSearch(event.target.value); setShowCount(96); }} placeholder="Dirt, stone, elmas kılıç ara…"/></label>
        </div>
        {loading ? <div className="ts-catalog-empty"><span className="ts-catalog-spinner"/>Sürüm kataloğu yükleniyor…</div> :
          entries.length === 0 ? <div className="ts-catalog-empty"><Archive size={25}/><b>Java {version} kataloğu boş</b><span>{"Bu sürümün .minecraft/versions/" + version + "/" + version + ".jar dosyasını veya bir resource-pack ZIP dosyasını içe aktar."}</span></div> :
          visibleEntries.visible.length === 0 ? <div className="ts-catalog-empty"><Search size={23}/><b>Sonuç bulunamadı</b><span>Başka bir blok/eşya adı ara.</span></div> :
          <div className="ts-catalog-grid">
            {visibleEntries.visible.map(entry => <button type="button" key={entry.id + entry.path} className={"ts-catalog-tile" + (current?.id === entry.id && current?.path === entry.path ? " selected" : "")} onClick={() => chooseEntry(entry)}>
              <span className="ts-catalog-thumb"><CatalogImage blob={entry.previewBlob || entry.sideBlob} label={entry.displayName}/></span>
              <b>{entry.displayName}</b><small>{entry.id}</small>
            </button>)}
          </div>}
        {!loading && visibleEntries.filtered.length > visibleEntries.visible.length && <button type="button" className="ts-catalog-more" onClick={() => setShowCount(value => value + 96)}>
          DAHA FAZLA GÖSTER <ChevronDown size={14}/> ({visibleEntries.filtered.length - visibleEntries.visible.length} kaldı)
        </button>}
      </div>

      <aside className="ts-catalog-preview">
        <div className="ts-catalog-preview-head"><div><small>LIVE 3D VIEWPORT</small><b>{current?.displayName || "Blok önizleme"}</b></div><span>{selectedIsItem ? "ITEM" : "BLOCK"}</span></div>
        {selectedIsItem
          ? <ItemPreview entry={current} activeTextureData={selectedPath === current?.path ? activeTextureData : ""} rotation={rotation} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}/>
           : <BlockPreview entry={current} faceTextures={selectedPath === current?.path ? activeFaceTextures : null} currentFace={currentFace} onSelectFace={onSelectFace} rotation={rotation} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp}/>}
        {!selectedIsItem && current && <div className="ts-face-selector" aria-label="Düzenlenecek blok yüzü">
          {BLOCK_FACE_OPTIONS.map(item=><button
            key={item.id}
            type="button"
            className={currentFace===item.id?"active":""}
            onClick={()=>onSelectFace?.(item.id)}
          ><span className={"ts-face-mini ts-face-mini-"+item.id}/>{item.label}</button>)}
        </div>}
        <div className="ts-catalog-selected">
          <b>{current?.id || "Henüz seçim yapılmadı"}</b>
          <small>{current?.path || "Önce katalogdan bir blok veya eşya seç."}</small>
        </div>
        <div className="ts-catalog-nav">
          <button type="button" onClick={()=>navigateSelection(-1)} disabled={!current||navigationEntries.length<2}>‹ ÖNCEKİ</button>
          <button type="button" className="save-next" onClick={saveAndNext} disabled={!current||!onSaveCurrent||saving}>
            <Save size={13}/> {saving?"KAYDEDİLİYOR":"KAYDET & SONRAKİ"} <ArrowRight size={13}/>
          </button>
          <button type="button" onClick={()=>navigateSelection(1)} disabled={!current||navigationEntries.length<2}>SONRAKİ ›</button>
        </div>
        <div className="ts-catalog-preview-foot"><ShieldCheck size={13}/> Vanilla dosyası bu sürüm için yerel katalogda saklanır.</div>
      </aside>
    </div>
    <div className="ts-catalog-status"><span className={catalog.blocks.length || catalog.items.length ? "ready" : ""}/>{status || "JAR içe aktarılınca seçtiğin sürüme ait tüm çıkarılabilir blok ve eşya dokuları listelenir."}</div>
  </section>;
}
