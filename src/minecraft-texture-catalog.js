const DB_NAME = "delux-minecraft-texture-catalog";
const DB_VERSION = 1;
const STORE_NAME = "versions";

function openCatalogDB() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("Bu tarayıcı yerel katalog kaydını desteklemiyor."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "version" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Katalog veritabanı açılamadı."));
  });
}

export async function readTextureCatalog(version) {
  const db = await openCatalogDB();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(String(version));
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error("Kayıtlı katalog okunamadı."));
    });
  } finally {
    db.close();
  }
}

export async function writeTextureCatalog(version, catalog) {
  const db = await openCatalogDB();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ version: String(version), catalog, importedAt: new Date().toISOString() });
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Katalog kaydedilemedi."));
      tx.onabort = () => reject(tx.error || new Error("Katalog kaydı iptal edildi."));
    });
  } finally {
    db.close();
  }
}

function cleanModelId(value) {
  const raw = String(value || "").trim();
  if (raw.includes(":") && !raw.startsWith("minecraft:")) return "";
  return raw.replace(/^minecraft:/, "").replace(/^\/+/, "").replace(/\.json$/i, "");
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("ZIP açma desteği bulunamadı. Güncel Chrome veya Opera kullan.");
  }
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new Error("ZIP içeriği açılamadı. Minecraft JAR veya resource-pack ZIP dosyasını yeniden seç.");
  }
}

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const error = new Error("İşlem kullanıcı tarafından iptal edildi.");
    error.name = "AbortError";
    throw error;
  }
}

const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let value = n;
    for (let bit = 0; bit < 8; bit++) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    table[n] = value >>> 0;
  }
  return table;
})();

function zipCrc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = ZIP_CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function parseZip64Extra(extra, values) {
  const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
  let cursor = 0;
  while (cursor + 4 <= extra.length) {
    const id = view.getUint16(cursor, true);
    const size = view.getUint16(cursor + 2, true);
    const start = cursor + 4;
    const end = start + size;
    if (end > extra.length) throw new Error("ZIP ek alanı bozuk.");
    if (id === 0x0001) {
      let offset = start;
      const read64 = label => {
        if (offset + 8 > end) throw new Error("ZIP64 " + label + " alanı eksik.");
        const number = view.getBigUint64(offset, true);
        offset += 8;
        if (number > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("ZIP64 " + label + " tarayıcı sınırını aşıyor.");
        return Number(number);
      };
      if (values.uncompressedSize === 0xffffffff) values.uncompressedSize = read64("açılmış boyut");
      if (values.compressedSize === 0xffffffff) values.compressedSize = read64("sıkıştırılmış boyut");
      if (values.localOffset === 0xffffffff) values.localOffset = read64("dosya konumu");
      if (values.diskStart === 0xffff) {
        if (offset + 4 > end) throw new Error("ZIP64 disk alanı eksik.");
        values.diskStart = view.getUint32(offset, true);
      }
      return values;
    }
    cursor = end;
  }
  if (values.uncompressedSize === 0xffffffff || values.compressedSize === 0xffffffff ||
      values.localOffset === 0xffffffff || values.diskStart === 0xffff) {
    throw new Error("ZIP64 dosya bilgisi bulunamadı.");
  }
  return values;
}

async function readZip(file, onProgress, signal) {
  if (!file || !/\.(jar|zip)$/i.test(file.name || "")) {
    throw new Error("Minecraft sürüm JAR dosyası veya resource-pack ZIP seç.");
  }
  if (file.size > 250 * 1024 * 1024) throw new Error("Dosya 250 MB sınırını aşıyor.");
  throwIfAborted(signal);
  const bytes = new Uint8Array(file.size);
  const chunkSize = 8 * 1024 * 1024;
  for (let offset = 0; offset < file.size; offset += chunkSize) {
    throwIfAborted(signal);
    const part = new Uint8Array(await file.slice(offset, Math.min(file.size, offset + chunkSize)).arrayBuffer());
    bytes.set(part, offset);
    const current = Math.min(file.size, offset + part.byteLength);
    onProgress?.({
      stage: "read", current, total: file.size,
      percent: file.size ? Math.round(current / file.size * 100) : 100,
      label: "Arşiv okunuyor… " + (current / 1048576).toFixed(1) + " / " + (file.size / 1048576).toFixed(1) + " MB"
    });
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  throwIfAborted(signal);
  onProgress?.({ stage: "index", current: 0, total: 1, label: "ZIP dizini doğrulanıyor…" });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("Geçerli ZIP/JAR dizini bulunamadı.");
  let entryCount = view.getUint16(end + 10, true);
  let centralSize = view.getUint32(end + 12, true);
  let centralOffset = view.getUint32(end + 16, true);
  let directoryEnd = end;

  const toSafeNumber = (value, label) => {
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error("ZIP64 " + label + " tarayıcının desteklediği aralığı aşıyor.");
    }
    return Number(value);
  };
  const needsZip64 = entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff;
  if (needsZip64) {
    const locator = end - 20;
    if (typeof view.getBigUint64 !== "function" || locator < 0 || view.getUint32(locator, true) !== 0x07064b50) {
      throw new Error("ZIP64 arşiv dizini okunamadı veya eksik.");
    }
    const zip64Disk = view.getUint32(locator + 4, true);
    const zip64Offset = toSafeNumber(view.getBigUint64(locator + 8, true), "konumu");
    const totalDisks = view.getUint32(locator + 16, true);
    if (zip64Disk !== 0 || totalDisks !== 1) {
      throw new Error("Çok parçalı ZIP arşivleri desteklenmiyor.");
    }
    if (zip64Offset + 56 > bytes.length || view.getUint32(zip64Offset, true) !== 0x06064b50) {
      throw new Error("ZIP64 ana dizin kaydı geçersiz.");
    }
    const zip64RecordSize = toSafeNumber(view.getBigUint64(zip64Offset + 4, true), "kayıt boyutu");
    if (zip64RecordSize < 44 || zip64Offset + 12 + zip64RecordSize > locator) {
      throw new Error("ZIP64 ana dizin kaydı eksik veya bozuk.");
    }
    const diskNumber = view.getUint32(zip64Offset + 16, true);
    const centralDisk = view.getUint32(zip64Offset + 20, true);
    const entriesOnDisk = toSafeNumber(view.getBigUint64(zip64Offset + 24, true), "dosya sayısı");
    entryCount = toSafeNumber(view.getBigUint64(zip64Offset + 32, true), "toplam dosya sayısı");
    centralSize = toSafeNumber(view.getBigUint64(zip64Offset + 40, true), "dizin boyutu");
    centralOffset = toSafeNumber(view.getBigUint64(zip64Offset + 48, true), "dizin konumu");
    if (diskNumber !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) {
      throw new Error("Çok parçalı ZIP arşivleri desteklenmiyor.");
    }
    directoryEnd = zip64Offset;
  }

  if (entryCount > 100000) {
    throw new Error("Arşivde 100.000'den fazla kayıt var; güvenlik sınırı nedeniyle açılamıyor.");
  }
  const centralEnd = centralOffset + centralSize;
  if (!entryCount || !centralSize || centralOffset >= bytes.length || centralEnd > directoryEnd || centralEnd < centralOffset) {
    throw new Error("Arşiv dizini eksik veya geçersiz.");
  }

  const decoder = new TextDecoder("utf-8");
  const needed = [];
  let totalExtracted = 0;
  let cursor = centralOffset;
  for (let index = 0; index < entryCount; index++) {
    if (cursor + 46 > centralEnd || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("Arşivin merkez dizin kayıtları bozuk veya eksik.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const crcExpected = view.getUint32(cursor + 16, true);
    const zipValues = {
      compressedSize: view.getUint32(cursor + 20, true),
      uncompressedSize: view.getUint32(cursor + 24, true),
      localOffset: view.getUint32(cursor + 42, true),
      diskStart: view.getUint16(cursor + 34, true)
    };
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const nameStart = cursor + 46;
    const extraStart = nameStart + nameLength;
    const entryEnd = extraStart + extraLength + commentLength;
    if (entryEnd > centralEnd) throw new Error("Arşivde bozuk bir dosya kaydı bulundu.");
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength)).replace(/\\/g, "/");
    parseZip64Extra(bytes.subarray(extraStart, extraStart + extraLength), zipValues);
    const { compressedSize, uncompressedSize, localOffset, diskStart } = zipValues;
    cursor = entryEnd;
    if (diskStart !== 0) throw new Error("Çok parçalı ZIP arşivleri desteklenmiyor.");

    const isTexture = /^assets\/minecraft\/textures\/(blocks?|items?)\/.+\.png$/i.test(name);
    const isBlockState = /^assets\/minecraft\/blockstates\/.+\.json$/i.test(name);
    const isModel = /^assets\/minecraft\/models\/(block|item)\/.+\.json$/i.test(name);
    if ((!isTexture && !isBlockState && !isModel) || (flags & 1) || (method !== 0 && method !== 8)) continue;
    if (uncompressedSize > 3 * 1024 * 1024 || compressedSize > 3 * 1024 * 1024 || localOffset + 30 > bytes.length) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) continue;

    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataStart < 0 || dataEnd > bytes.length) continue;
    throwIfAborted(signal);
    const compressed = bytes.subarray(dataStart, dataEnd);
    let content;
    if (method === 0) content = compressed.slice();
    else content = await inflateRaw(compressed);
    if (content.byteLength !== uncompressedSize) continue;
    if (zipCrc32(content) !== crcExpected) throw new Error("Arşivde bozuk dosya bulundu: " + name);
    totalExtracted += content.byteLength;
    if (totalExtracted > 160 * 1024 * 1024) throw new Error("Arşivin açılmış dosya boyutu 160 MB sınırını aşıyor.");

    if (isTexture) {
      if (content.length < 8 || content[0] !== 137 || content[1] !== 80 || content[2] !== 78 || content[3] !== 71) continue;
      needed.push({ type: "texture", path: name, blob: new Blob([content], { type: "image/png" }) });
    } else {
      needed.push({ type: isBlockState ? "blockstate" : "model", path: name, text: decoder.decode(content) });
    }
    if (needed.length > 10000) throw new Error("Arşivde 10.000'den fazla doku/model var; tarama sınırını aşıyor.");
    if ((index + 1) % 100 === 0 || index + 1 === entryCount) {
      onProgress?.({
        stage: "extract", current: index + 1, total: entryCount, files: needed.length,
        percent: Math.round(((index + 1) / entryCount) * 100),
        label: "Arşiv taranıyor… " + (index + 1).toLocaleString("tr-TR") + " / " + entryCount.toLocaleString("tr-TR")
      });
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  if (cursor !== centralEnd) throw new Error("Arşiv dizinindeki dosya sayısı uyuşmuyor.");
  if (!needed.some(item => item.type === "texture")) {
    throw new Error("assets/minecraft/textures altında PNG bulunamadı. Seçilen dosya sürüm JAR'ı veya Minecraft resource pack değil.");
  }
  return needed;
}

function resolveTextureReference(reference, textures) {
  let clean = String(reference || "").replace(/^minecraft:/, "").replace(/^\/+/, "");
  if (!clean || clean.startsWith("#")) return null;
  clean = clean.replace(/^textures\//, "");
  if (!clean.toLowerCase().endsWith(".png")) clean += ".png";
  if (textures.has(clean)) return textures.get(clean);
  const basename = clean.split("/").pop();
  for (const [path, texture] of textures) {
    if (path.split("/").pop() === basename) return texture;
  }
  return null;
}

function findFirstModel(value) {
  if (!value || typeof value !== "object") return "";
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFirstModel(item);
      if (found) return found;
    }
    return "";
  }
  if (typeof value.model === "string") return value.model;
  for (const child of Object.values(value)) {
    const found = findFirstModel(child);
    if (found) return found;
  }
  return "";
}

function collectModelIds(value, found = new Set()) {
  if (!value || typeof value !== "object") return [...found];
  if (Array.isArray(value)) {
    for (const child of value) collectModelIds(child, found);
    return [...found];
  }
  if (typeof value.model === "string") {
    const id = cleanModelId(value.model);
    if (id) found.add(id);
  }
  for (const child of Object.values(value)) collectModelIds(child, found);
  return [...found];
}

function titleFromId(value) {
  return String(value || "").split("/").pop().replace(/_/g, " ").replace(/\b\w/g, char => char.toUpperCase());
}

export async function parseMinecraftTextureArchive(file, version, onProgress, signal) {
  const files = await readZip(file, onProgress, signal);
  throwIfAborted(signal);
  onProgress?.({ stage: "catalog", current: 0, total: files.length, label: "Blok ve eşya kataloğu hazırlanıyor…" });
  const textures = new Map();
  const models = new Map();
  const blockStates = new Map();

  for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
    throwIfAborted(signal);
    const item = files[fileIndex];
    if (item.type === "texture") {
      const relative = item.path.split("/textures/")[1];
      if (relative) textures.set(relative, { path: item.path, blob: item.blob });
    } else if (item.type === "model") {
      try { models.set(item.path.split("/models/")[1].replace(/\.json$/i, ""), JSON.parse(item.text)); }
      catch { /* bozuk tek model katalog kurulmasını durdurmaz */ }
    } else if (item.type === "blockstate") {
      try { blockStates.set(item.path.split("/blockstates/")[1].replace(/\.json$/i, ""), JSON.parse(item.text)); }
      catch { /* bozuk tek blockstate atlanır */ }
    }
    if ((fileIndex + 1) % 250 === 0 || fileIndex + 1 === files.length) {
      onProgress?.({ stage: "catalog", current: fileIndex + 1, total: files.length,
        percent: Math.round(((fileIndex + 1) / files.length) * 100),
        label: "Katalog hazırlanıyor… " + (fileIndex + 1).toLocaleString("tr-TR") + " / " + files.length.toLocaleString("tr-TR") });
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }

  const resolveModelTextures = (modelId, seen = new Set()) => {
    const key = cleanModelId(modelId);
    if (!key || seen.has(key)) return {};
    seen.add(key);
    const model = models.get(key) || {};
    const inherited = model.parent ? resolveModelTextures(model.parent, seen) : {};
    return { ...inherited, ...(model.textures || {}) };
  };

  const resolveModelDefinition = (modelId, seen = new Set()) => {
    const key = cleanModelId(modelId);
    if (!key || seen.has(key)) return {};
    seen.add(key);
    const model = models.get(key) || {};
    const inherited = model.parent ? resolveModelDefinition(model.parent, seen) : {};
    const merged = {
      ...inherited,
      ...model,
      textures: { ...(inherited.textures || {}), ...(model.textures || {}) }
    };
    delete merged.parent;
    return merged;
  };

  const pickTexture = (map, names) => {
    for (const name of names) {
      let value = map[name];
      const visited = new Set();
      while (typeof value === "string" && value.startsWith("#") && !visited.has(value)) {
        visited.add(value);
        value = map[value.slice(1)];
      }
      const texture = resolveTextureReference(value, textures);
      if (texture) return texture;
    }
    for (const value of Object.values(map)) {
      const texture = resolveTextureReference(value, textures);
      if (texture) return texture;
    }
    return null;
  };

  const blocks = [];
  const blockTextureNames = new Set();
  for (const [blockName, state] of blockStates) {
    const modelRefs = collectModelIds(state);
    const modelId = modelRefs[0] || findFirstModel(state);
    const textureMap = resolveModelTextures(modelId);
    const fallbackName = blockName.split("/").pop() + ".png";
    const all = pickTexture(textureMap, ["all", "particle", "side", "top", "front", "end", "bottom"]);
    let top = pickTexture(textureMap, ["up", "top", "all", "end", "particle", "side"]);
    let bottom = pickTexture(textureMap, ["down", "bottom", "end", "all", "side", "particle"]);
    let north = pickTexture(textureMap, ["north", "side", "all", "front", "end", "particle", "top"]);
    let south = pickTexture(textureMap, ["south", "side", "all", "front", "end", "particle", "top"]);
    let east = pickTexture(textureMap, ["east", "side", "all", "front", "end", "particle", "top"]);
    let west = pickTexture(textureMap, ["west", "side", "all", "front", "end", "particle", "top"]);
    let side = north || south || east || west || all;
    if (!side) side = resolveTextureReference("block/" + fallbackName, textures) || resolveTextureReference("blocks/" + fallbackName, textures);
    if (!side) continue;
    top = top || all || side;
    bottom = bottom || all || side;
    north = north || side;
    south = south || side;
    east = east || side;
    west = west || side;
    [top, bottom, north, south, east, west].forEach(item => item && blockTextureNames.add(item.path));
    const resolvedModelRefs = modelRefs.length ? modelRefs : (modelId ? [cleanModelId(modelId)] : []);
    blocks.push({
      id: "minecraft:" + blockName,
      kind: "block",
      name: blockName.split("/").pop(),
      displayName: titleFromId(blockName),
      path: south.path,
      topBlob: top.blob,
      bottomBlob: bottom.blob,
      frontBlob: south.blob,
      backBlob: north.blob,
      rightBlob: east.blob,
      leftBlob: west.blob,
      sideBlob: south.blob,
      previewBlob: south.blob,
      blockState: state,
      modelRefs: resolvedModelRefs,
      modelSet: resolvedModelRefs.map(id => ({ id, model: resolveModelDefinition(id) })).filter(item => Object.keys(item.model).length)
    });
  }

  if (!blocks.length) {
    for (const [relative, texture] of textures) {
      if (!/^blocks?\//i.test(relative)) continue;
      const name = relative.split("/").pop().replace(/\.png$/i, "");
      blocks.push({
        id: "minecraft:" + name, kind: "block", name, displayName: titleFromId(name),
        path: texture.path, topBlob: texture.blob, sideBlob: texture.blob,
        bottomBlob: texture.blob, previewBlob: texture.blob
      });
    }
  } else {
    const known = new Set(blocks.map(item => item.name));
    for (const [relative, texture] of textures) {
      if (!/^blocks?\//i.test(relative)) continue;
      const name = relative.split("/").pop().replace(/\.png$/i, "");
      if (known.has(name) || blockTextureNames.has(texture.path)) continue;
      blocks.push({
        id: "minecraft:texture_" + name, kind: "block", name,
        displayName: titleFromId(name) + " Texture", path: texture.path,
        topBlob: texture.blob, sideBlob: texture.blob, bottomBlob: texture.blob, previewBlob: texture.blob
      });
    }
  }

  const items = [];
  const usedItemTextures = new Set();
  for (const [modelName, model] of models) {
    if (!modelName.startsWith("item/")) continue;
    const textureMap = resolveModelTextures("minecraft:" + modelName);
    const texture = pickTexture(textureMap, ["layer0", "layer1", "all", "particle"]);
    if (!texture) continue;
    const name = modelName.split("/").pop();
    items.push({
      id: "minecraft:" + name, kind: "item", name, displayName: titleFromId(name),
      path: texture.path, previewBlob: texture.blob
    });
    usedItemTextures.add(texture.path);
  }
  for (const [relative, texture] of textures) {
    if (!/^items?\//i.test(relative) || usedItemTextures.has(texture.path)) continue;
    const name = relative.split("/").pop().replace(/\.png$/i, "");
    items.push({
      id: "minecraft:texture_" + name, kind: "item", name,
      displayName: titleFromId(name) + " Texture", path: texture.path, previewBlob: texture.blob
    });
  }

  const unique = list => {
    const seen = new Set();
    return list.filter(item => {
      const key = item.id + "|" + item.path;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).sort((a, b) => a.displayName.localeCompare(b.displayName, "tr"));
  };
  const catalog = { version: String(version), blocks: unique(blocks), items: unique(items) };
  if (!catalog.blocks.length && !catalog.items.length) {
    throw new Error("Arşivden blok/eşya kataloğu çıkarılamadı. Vanilla sürüm JAR dosyasını deneyin.");
  }
  return catalog;
}
