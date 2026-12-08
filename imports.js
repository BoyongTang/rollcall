(() => {
  "use strict";

  function safePath(path) {
    const normalized = path.replaceAll("\\", "/");
    if (/^(?:\/|[A-Za-z]:)|[\0-\x1f]/u.test(normalized)) return null;
    const parts = normalized.split("/").filter(part => part && part !== ".");
    if (!parts.length || parts.some(part => part === ".." || part === "__MACOSX" ||
      part.startsWith("._") || /^(?:\.DS_Store|Thumbs\.db|desktop\.ini)$/iu.test(part))) return null;
    return parts.join("/");
  }

  function matchPath(path, people, matchFile) {
    const parts = path.split("/");
    const base = matchFile(parts.pop(), people);
    if (!parts.length || base.status === "matched") return base;

    const candidates = new Set(base.candidates);
    let definite = false;
    for (const folder of parts) {
      // The matcher strips an extension. Append one to keep dotted folder names intact.
      const match = matchFile(folder + ".folder", people);
      for (const id of match.candidates) candidates.add(id);
      if (match.status === "matched") definite = true;
    }
    if (!candidates.size) return base;
    const ids = people.filter(person => candidates.has(person.id)).map(person => person.id);
    const certain = base.status === "unmatched" && ids.length === 1 && definite;
    return {status: certain ? "matched" : "ambiguous", candidates: ids};
  }

  class ArchiveError extends Error {
    constructor(code = "archiveUnreadable") { super(code); this.code = code; }
  }

  const utf8 = new TextDecoder("utf-8", {fatal: true});
  const cp437 = "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ";

  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
    }
    return (crc ^ -1) >>> 0;
  }

  function zipName(raw, extra, flags, legacyEncoding) {
    if (flags & 0x800) return utf8.decode(raw);
    const view = new DataView(extra.buffer, extra.byteOffset, extra.byteLength);
    for (let i = 0; i < extra.length;) {
      if (i + 4 > extra.length) throw new ArchiveError();
      const type = view.getUint16(i, true);
      const end = i + 4 + view.getUint16(i + 2, true);
      if (end > extra.length) throw new ArchiveError();
      // Info-ZIP Unicode Path contains the CRC of the legacy filename it replaces.
      if (type === 0x7075 && end >= i + 9 && extra[i + 4] === 1 &&
          view.getUint32(i + 5, true) === crc32(raw)) {
        return utf8.decode(extra.subarray(i + 9, end));
      }
      i = end;
    }
    // Some exporters write UTF-8 without its flag. For legacy CJK archives use
    // the interface's regional code page if the bytes decode there.
    try { return utf8.decode(raw); } catch { /* Try the legacy encoding below. */ }
    if (legacyEncoding) {
      try { return new TextDecoder(legacyEncoding, {fatal: true}).decode(raw); }
      catch { /* Fall back to ZIP's original IBM code page. */ }
    }
    return Array.from(raw, b => b < 128 ? String.fromCharCode(b) : cp437[b - 128]).join("");
  }

  async function zipDirectory(blob, legacyEncoding) {
    const endSize = 22;
    if (blob.size < endSize) throw new ArchiveError();
    let tailStart = blob.size - endSize;
    let tail = new DataView(await blob.slice(tailStart).arrayBuffer());

    let unsupported = false;
    function endAt(i) {
      if (tail.getUint32(i, true) !== 0x06054b50 ||
          i + endSize + tail.getUint16(i + 20, true) !== tail.byteLength) return null;
      const disk = tail.getUint16(i + 4, true);
      const directoryDisk = tail.getUint16(i + 6, true);
      const onDisk = tail.getUint16(i + 8, true);
      const count = tail.getUint16(i + 10, true);
      const length = tail.getUint32(i + 12, true);
      const start = tail.getUint32(i + 16, true);
      if (disk || directoryDisk || onDisk !== count || count === 0xffff ||
          length === 0xffffffff || start === 0xffffffff) {
        unsupported = true;
        return null;
      }
      if (start + length !== tailStart + i || count * 46 > length) return null;
      return {count, start, end: start + length};
    }

    let directory = endAt(0);
    if (!directory) {
      // ZIP comments can place the end record up to 65,535 bytes before EOF.
      tailStart = Math.max(0, blob.size - endSize - 0xffff);
      tail = new DataView(await blob.slice(tailStart).arrayBuffer());
      for (let i = tail.byteLength - endSize; i >= 0 && !directory; i--) directory = endAt(i);
    }
    if (!directory) throw new ArchiveError(unsupported ? "archiveUnsupported" : "archiveUnreadable");

    let windowStart = -1;
    let windowBytes = new Uint8Array();
    async function read(at, length) {
      if (at + length > directory.end) throw new ArchiveError();
      if (at < windowStart || at + length > windowStart + windowBytes.length) {
        windowStart = at;
        const end = Math.min(directory.end, at + Math.max(65536, length));
        windowBytes = new Uint8Array(await blob.slice(at, end).arrayBuffer());
      }
      return windowBytes.subarray(at - windowStart, at - windowStart + length);
    }

    let at = directory.start;
    const entries = [];
    for (let index = 0; index < directory.count; index++) {
      const bytes = await read(at, 46);
      const h = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (h.getUint32(0, true) !== 0x02014b50) throw new ArchiveError();
      const nameLength = h.getUint16(28, true);
      const extraLength = h.getUint16(30, true);
      const next = at + 46 + nameLength + extraLength + h.getUint16(32, true);
      if (!nameLength || next > directory.end) throw new ArchiveError();
      if (h.getUint16(34, true) || [20, 24, 42].some(field => h.getUint32(field, true) === 0xffffffff)) {
        throw new ArchiveError("archiveUnsupported");
      }
      const metadata = await read(at + 46, nameLength + extraLength);
      const raw = metadata.subarray(0, nameLength);
      const name = zipName(raw, metadata.subarray(nameLength), h.getUint16(8, true), legacyEncoding);
      const attributes = h.getUint32(38, true);
      const unixType = h.getUint8(5) === 3 ? attributes >>> 28 : 0;
      const path = safePath(name);
      if (path && !/[\\/]$/u.test(name) && !(attributes & 16) && (!unixType || unixType === 8)) {
        entries.push({path, crc: h.getUint32(16, true), size: h.getUint32(24, true), index});
      }
      at = next;
    }
    // A central-directory digital signature may follow the advertised entries.
    if (at !== directory.end) {
      const bytes = await read(at, 6);
      const sig = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (sig.getUint32(0, true) !== 0x05054b50 || at + 6 + sig.getUint16(4, true) !== directory.end) {
        throw new ArchiveError();
      }
    }
    return entries;
  }

  function makeCollector({expandZip = true, legacyEncoding} = {}) {
    const result = {entries: [], issues: []};
    const locale = typeof document === "undefined" ? "" : document.documentElement.lang;
    const localEncoding = {"zh-Hans": "gb18030", "zh-Hant": "big5", ja: "shift_jis", ko: "euc-kr"}[locale];

    async function add(file, relativePath) {
      const path = safePath(relativePath);
      if (!path) return;
      const identity = [path, file.size, file.lastModified];
      if (expandZip && !path.includes("/") && /\.zip$/iu.test(path)) {
        try {
          const members = await zipDirectory(file, legacyEncoding ?? localEncoding);
          for (const member of members) {
            const key = JSON.stringify(["zip", ...identity, member.path, member.crc, member.size, member.index]);
            result.entries.push({
              name: member.path.split("/").pop(), path: path + "/" + member.path, matchPath: member.path, key
            });
          }
        } catch (error) {
          result.issues.push({path, code: error instanceof ArchiveError ? error.code : "archiveUnreadable"});
        }
      } else {
        result.entries.push({name: path.split("/").pop(), path, key: JSON.stringify(["file", ...identity])});
      }
    }

    async function walk(entry, parent = "") {
      const path = safePath(parent ? parent + "/" + entry.name : entry.name);
      if (!path) return;
      try {
        if (entry.kind === "directory") {
          for await (const child of entry.values()) await walk(child, path);
        } else if (entry.kind === "file") {
          await add(await entry.getFile(), path);
        } else if (entry.isFile) {
          const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
          await add(file, path);
        } else if (entry.isDirectory) {
          const reader = entry.createReader();
          for (;;) {
            const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
            if (!batch.length) break;
            for (const child of batch) await walk(child, path);
          }
        }
      } catch {
        result.issues.push({path, code: "directoryUnreadable"});
      }
    }
    return {add, walk, result};
  }

  async function fromFiles(fileList, options) {
    const collector = makeCollector(options);
    for (const file of Array.from(fileList)) await collector.add(file, file.webkitRelativePath || file.name);
    return collector.result;
  }

  async function fromDrop(transfer, options) {
    // DataTransfer leaves readable mode as soon as the drop handler yields.
    const files = Array.from(transfer.files || []);
    const items = Array.from(transfer.items || []).filter(item => item.kind === "file");
    const entries = items.map((item, index) => {
      const source = {file: files.length === items.length ? files[index] : null};
      // Modern handles also work when Chromium opens Rollcall directly from disk.
      try { source.handle = item.getAsFileSystemHandle?.()?.catch(() => null); } catch {}
      try { source.entry = item.webkitGetAsEntry?.(); } catch {}
      try { source.file = item.getAsFile?.() || source.file; } catch {}
      return source;
    });
    if (!entries.length) return fromFiles(files, options);
    const collector = makeCollector(options);
    for (const {entry, file, handle} of entries) {
      const modern = await handle;
      if (modern?.kind === "directory") await collector.walk(modern);
      else if (entry?.isDirectory) await collector.walk(entry);
      else if (file) await collector.add(file, file.webkitRelativePath || file.name);
      else if (modern || entry) await collector.walk(modern || entry);
      else collector.result.issues.push({path: "?", code: "directoryUnreadable"});
    }
    return collector.result;
  }

  const api = {fromFiles, fromDrop, matchPath};
  if (typeof window !== "undefined") window.RollcallImports = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
