(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NobetCalendar = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MONTHS = {
    ocak: 1, subat: 2, şubat: 2, mart: 3, nisan: 4, mayis: 5, mayıs: 5,
    haziran: 6, temmuz: 7, agustos: 8, ağustos: 8, eylul: 9, eylül: 9,
    ekim: 10, kasim: 11, kasım: 11, aralik: 12, aralık: 12,
  };

  function fold(value) {
    return String(value || "")
      .toLocaleLowerCase("tr")
      .replace(/ı/g, "i")
      .replace(/İ/g, "i")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function iso(year, month, day) {
    if (!year || !month || !day) return "";
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return "";
    return year + "-" + pad(month) + "-" + pad(day);
  }

  function addDays(isoDate, days) {
    const parts = String(isoDate).split("-").map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2] + days);
    return iso(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }

  function weekdayOf(isoDate) {
    const parts = String(isoDate).split("-").map(Number);
    const day = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
    return day === 0 ? 7 : day;
  }

  function excelSerial(value) {
    const serial = Number(value);
    if (!Number.isFinite(serial) || serial < 20000 || serial > 80000) return "";
    const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
    const date = new Date(utc);
    return iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  function parseOneDate(text) {
    const raw = String(text || "").trim();
    if (!raw) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const serial = excelSerial(raw);
    if (serial) return serial;
    const dotted = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
    if (dotted) return iso(Number(dotted[3]), Number(dotted[2]), Number(dotted[1]));
    const named = fold(raw).match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (named && MONTHS[named[2]]) return iso(Number(named[3]), MONTHS[named[2]], Number(named[1]));
    return "";
  }

  function parseRange(text) {
    const raw = String(text || "").trim();
    if (!raw) return null;
    const folded = fold(raw).replace(/\s+/g, " ");
    const cross = folded.match(/(\d{1,2})\s+([a-z]+)\s*[-–]\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (cross && MONTHS[cross[2]] && MONTHS[cross[4]]) {
      const start = iso(Number(cross[5]), MONTHS[cross[2]], Number(cross[1]));
      const endYear = Number(cross[5]) + (MONTHS[cross[4]] < MONTHS[cross[2]] ? 1 : 0);
      const end = iso(endYear, MONTHS[cross[4]], Number(cross[3]));
      if (start && end) return { start: start, end: end };
    }
    const sameMonth = folded.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (sameMonth && MONTHS[sameMonth[3]]) {
      const start = iso(Number(sameMonth[4]), MONTHS[sameMonth[3]], Number(sameMonth[1]));
      const end = iso(Number(sameMonth[4]), MONTHS[sameMonth[3]], Number(sameMonth[2]));
      if (start && end) return { start: start, end: end };
    }
    const dottedRange = raw.match(/(\d{1,2}[./]\d{1,2}[./]\d{4})\s*[-–]\s*(\d{1,2}[./]\d{1,2}[./]\d{4})/);
    if (dottedRange) {
      const start = parseOneDate(dottedRange[1]);
      const end = parseOneDate(dottedRange[2]);
      if (start && end) return { start: start, end: end };
    }
    const single = parseOneDate(raw);
    if (single) return { start: single, end: single };
    const parts = raw.split(/\s*[-–]\s*|\s+ile\s+/i);
    if (parts.length >= 2) {
      const start = parseOneDate(parts[0]);
      const end = parseOneDate(parts[parts.length - 1]);
      if (start && end) return { start: start, end: end };
      if (!start && end) {
        const year = Number(String(end).slice(0, 4));
        const namedStart = fold(parts[0]).match(/(\d{1,2})\s+([a-z]+)/);
        if (namedStart && MONTHS[namedStart[2]]) {
          const filled = iso(year, MONTHS[namedStart[2]], Number(namedStart[1]));
          if (filled) return { start: filled, end: end };
        }
      }
    }
    return null;
  }

  function findRangeInText(text) {
    const raw = String(text || "").replace(/\([^)]*\)/g, " ").replace(/\b(pazartesi|sali|salı|carsamba|çarşamba|persembe|perşembe|cuma|cumartesi|pazar)\b/gi, " ");
    const direct = parseRange(raw);
    if (direct) return direct;
    const folded = fold(raw).replace(/\s+/g, " ");
    const cross = folded.match(/(\d{1,2})\s+([a-z]+)\s*[-–]\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (cross && MONTHS[cross[2]] && MONTHS[cross[4]]) {
      const start = iso(Number(cross[5]), MONTHS[cross[2]], Number(cross[1]));
      const end = iso(Number(cross[5]), MONTHS[cross[4]], Number(cross[3]));
      if (start && end) return { start: start, end: end };
    }
    const same = folded.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (same && MONTHS[same[3]]) {
      const start = iso(Number(same[4]), MONTHS[same[3]], Number(same[1]));
      const end = iso(Number(same[4]), MONTHS[same[3]], Number(same[2]));
      if (start && end) return { start: start, end: end };
    }
    const one = folded.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (one && MONTHS[one[2]]) {
      const day = iso(Number(one[3]), MONTHS[one[2]], Number(one[1]));
      if (day) return { start: day, end: day };
    }
    const dotted = raw.match(/(\d{1,2}[./]\d{1,2}[./]\d{4})(?:\s*[-–]\s*(\d{1,2}[./]\d{1,2}[./]\d{4}))?/);
    if (dotted) {
      const start = parseOneDate(dotted[1]);
      const end = dotted[2] ? parseOneDate(dotted[2]) : start;
      if (start && end) return { start: start, end: end };
    }
    return null;
  }

  function holidayKindFromText(text) {
    const value = fold(text);
    if (!value) return "";
    if (/(baslangic|baslangici|sona ermesi|sona erer|toplant|uyum egitim|mesleki calis|kurul)/.test(value) && value.indexOf("tatil") < 0 && value.indexOf("bayram") < 0) {
      return "";
    }
    if (/(^|[^0-9])0?1 mayis\b/.test(value) || value.indexOf("emek ve dayanisma") >= 0) return "resmi";
    return classify(text);
  }

  function isNarrativeLine(line) {
    const value = fold(line);
    if (String(line || "").length > 90) return true;
    return /(tarihlerinde|gundur|fikrasi|sayilmaktadir|hukumleri|dogrultusunda)/.test(value);
  }

  function hasHalfDayMark(text) {
    const value = fold(text);
    return /\d\s*,\s*5\s*gun/.test(value) || value.indexOf("yarim") >= 0 || value.indexOf("arife") >= 0;
  }

  function pushHolidayEntry(entries, kind, range, label) {
    const start = range.start;
    const end = range.end < range.start ? range.start : range.end;
    if (hasHalfDayMark(label) && start !== end) {
      entries.push({ kind: "arife", start: start, end: start, label: label });
      const next = addDays(start, 1);
      if (next && next <= end) entries.push({ kind: kind === "arife" ? "resmi" : kind, start: next, end: end, label: label });
      return;
    }
    entries.push({
      kind: kind,
      start: start,
      end: end,
      label: label,
    });
  }

  function entriesFromText(text) {
    const lines = String(text || "").split(/\n+/).map(function (line) { return line.replace(/\s+/g, " ").trim(); }).filter(Boolean);
    const entries = [];
    let pendingKind = "";
    let pendingLabel = "";
    lines.forEach(function (line) {
      if (isNarrativeLine(line)) {
        pendingKind = "";
        pendingLabel = "";
        return;
      }
      const kind = holidayKindFromText(line);
      const range = findRangeInText(line);
      if (range && (kind || pendingKind)) {
        pushHolidayEntry(entries, kind || pendingKind, range, pendingLabel ? pendingLabel + " " + line : line);
        pendingKind = "";
        pendingLabel = "";
        return;
      }
      if (kind && !range) {
        pendingKind = kind;
        pendingLabel = line;
        return;
      }
      pendingKind = "";
      pendingLabel = "";
    });
    return entries;
  }

  function classify(text) {
    const value = fold(text);
    if (!value) return "";
    if (/(arife|yarim gun|yarım gun|yarim gün)/.test(value) || value.indexOf("yarim") >= 0) return "arife";
    if (value.indexOf("ara tatil") >= 0) return "ara";
    if (value.indexOf("yariyil") >= 0 || value.indexOf("yarıyıl") >= 0) return "yariyil";
    if (
      value.indexOf("resmi tatil") >= 0 ||
      value.indexOf("resmi") >= 0 ||
      value.indexOf("bayram") >= 0 ||
      value.indexOf("yilbasi") >= 0 ||
      value.indexOf("tatil") >= 0
    ) return "resmi";
    return "";
  }

  function eachWeekday(start, end, visit) {
    let cursor = start;
    let guard = 0;
    while (cursor && cursor <= end && guard < 400) {
      const day = weekdayOf(cursor);
      if (day >= 1 && day <= 5) visit(cursor);
      cursor = addDays(cursor, 1);
      guard += 1;
    }
  }

  function headerIndex(headers, names) {
    for (let i = 0; i < headers.length; i += 1) {
      const header = fold(headers[i]);
      if (names.some(function (name) { return header.indexOf(name) >= 0; })) return i;
    }
    return -1;
  }

  function rowsFromTable(table) {
    if (!table.length) return [];
    const headers = table[0].map(function (cell) { return String(cell || ""); });
    const looksLikeHeader = headers.some(function (cell) {
      const value = fold(cell);
      return value.indexOf("tarih") >= 0 || value.indexOf("tur") >= 0 || value.indexOf("baslangic") >= 0 || value.indexOf("aciklama") >= 0;
    });
    const body = looksLikeHeader ? table.slice(1) : table;
    const dateCol = looksLikeHeader ? headerIndex(headers, ["tarih", "gun"]) : -1;
    const startCol = looksLikeHeader ? headerIndex(headers, ["baslangic", "baslama"]) : -1;
    const endCol = looksLikeHeader ? headerIndex(headers, ["bitis", "son"]) : -1;
    const typeCol = looksLikeHeader ? headerIndex(headers, ["tur", "tip"]) : -1;
    const labelCol = looksLikeHeader ? headerIndex(headers, ["aciklama", "ad", "neden"]) : -1;
    const entries = [];
    body.forEach(function (row) {
      const cells = row.map(function (cell) { return String(cell == null ? "" : cell).trim(); });
      if (!cells.some(Boolean)) return;
      const joined = cells.join(" ");
      const kind = classify(typeCol >= 0 ? cells[typeCol] : joined) || classify(joined);
      if (!kind) return;
      let range = null;
      if (startCol >= 0) {
        const start = parseOneDate(cells[startCol]) || (parseRange(cells[startCol]) || {}).start;
        const end = endCol >= 0 ? (parseOneDate(cells[endCol]) || (parseRange(cells[endCol]) || {}).end) : start;
        if (start) range = { start: start, end: end || start };
      }
      if (!range && dateCol >= 0) range = parseRange(cells[dateCol]);
      if (!range) {
        for (let i = 0; i < cells.length; i += 1) {
          range = parseRange(cells[i]);
          if (range) break;
        }
      }
      if (!range) return;
      const label = (labelCol >= 0 && cells[labelCol]) || (typeCol >= 0 && cells[typeCol]) || joined;
      entries.push({ kind: kind, start: range.start, end: range.end < range.start ? range.start : range.end, label: label });
    });
    return entries;
  }

  function splitCsvLine(line, sep) {
    const cells = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else quoted = !quoted;
      } else if (ch === sep && !quoted) {
        cells.push(current);
        current = "";
      } else current += ch;
    }
    cells.push(current);
    return cells;
  }

  function parseCsv(text) {
    const clean = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = clean.split("\n").filter(function (line) { return line.trim(); });
    const sep = (lines[0] || "").indexOf(";") >= 0 ? ";" : ",";
    return rowsFromTable(lines.map(function (line) { return splitCsvLine(line, sep); }));
  }

  function xmlText(xml) {
    return String(xml || "")
      .replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, function (_, code) { return String.fromCharCode(Number(code)); });
  }

  function colIndex(ref) {
    const letters = String(ref || "").replace(/[^A-Z]/gi, "").toUpperCase();
    let n = 0;
    for (let i = 0; i < letters.length; i += 1) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  function parseSheet(xml, shared) {
    const rows = [];
    const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rowMatch;
    while ((rowMatch = rowRe.exec(xml))) {
      const cells = [];
      const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g;
      let cellMatch;
      while ((cellMatch = cellRe.exec(rowMatch[1]))) {
        const attrs = cellMatch[1] || cellMatch[3] || "";
        const body = cellMatch[2] || "";
        const ref = (attrs.match(/\br="([A-Z]+)\d+"/i) || [])[1] || "";
        const type = (attrs.match(/\bt="([^"]+)"/) || [])[1] || "";
        let value = "";
        if (type === "s") {
          const idx = Number((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1]);
          value = shared[idx] || "";
        } else if (type === "inlineStr") {
          value = xmlText(body);
        } else {
          value = xmlText((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || body);
        }
        const index = ref ? colIndex(ref) : cells.length;
        cells[index] = value;
      }
      rows.push(cells.map(function (cell) { return cell == null ? "" : cell; }));
    }
    return rows;
  }

  function parseShared(xml) {
    const items = [];
    const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    let match;
    while ((match = re.exec(xml))) items.push(xmlText(match[1]));
    return items;
  }

  async function inflateRaw(bytes) {
    if (typeof process !== "undefined" && process.versions && process.versions.node) {
      const zlib = require("zlib");
      return new Uint8Array(zlib.inflateRawSync(Buffer.from(bytes)));
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function u16(view, offset) { return view.getUint16(offset, true); }
  function u32(view, offset) { return view.getUint32(offset, true); }

  async function unzip(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= 0; i -= 1) {
      if (u32(view, i) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("Excel dosyası okunamadı.");
    const count = u16(view, eocd + 10);
    let offset = u32(view, eocd + 16);
    const files = {};
    const decoder = new TextDecoder("utf-8");
    for (let i = 0; i < count; i += 1) {
      if (u32(view, offset) !== 0x02014b50) throw new Error("Excel dosyası okunamadı.");
      const method = u16(view, offset + 10);
      const compressed = u32(view, offset + 20);
      const nameLen = u16(view, offset + 28);
      const extraLen = u16(view, offset + 30);
      const commentLen = u16(view, offset + 32);
      const local = u32(view, offset + 42);
      const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
      const localNameLen = u16(view, local + 26);
      const localExtra = u16(view, local + 28);
      const dataStart = local + 30 + localNameLen + localExtra;
      const packed = bytes.subarray(dataStart, dataStart + compressed);
      let data = packed;
      if (method === 8) data = await inflateRaw(packed);
      else if (method !== 0) throw new Error("Excel sıkıştırması desteklenmiyor.");
      files[name] = decoder.decode(data);
      offset += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  async function parseXlsx(buffer) {
    const files = await unzip(buffer);
    const sheetName = Object.keys(files).find(function (name) { return /xl\/worksheets\/sheet1\.xml$/i.test(name); })
      || Object.keys(files).find(function (name) { return /xl\/worksheets\/sheet\d+\.xml$/i.test(name); });
    if (!sheetName) throw new Error("Excel sayfası bulunamadı.");
    const sharedName = Object.keys(files).find(function (name) { return /xl\/sharedStrings\.xml$/i.test(name); });
    const shared = sharedName ? parseShared(files[sharedName]) : [];
    return rowsFromTable(parseSheet(files[sheetName], shared));
  }

  function uniqueEntries(entries) {
    const seen = {};
    const unique = [];
    (entries || []).forEach(function (entry) {
      if (!entry) return;
      const key = String(entry.kind || "") + "|" + String(entry.start || "") + "|" + String(entry.end || "");
      if (seen[key]) return;
      seen[key] = true;
      unique.push(entry);
    });
    return unique;
  }

  function buildCalendar(fileName, entries) {
    const closed = {};
    const kept = [];
    uniqueEntries(entries).forEach(function (entry) {
      if (entry.kind === "arife") {
        kept.push(entry);
        return;
      }
      eachWeekday(entry.start, entry.end, function (day) {
        closed[day] = entry.kind;
      });
      kept.push(entry);
    });
    const closedDates = Object.keys(closed).sort();
    return {
      fileName: fileName || "",
      entries: kept,
      closedDates: closedDates,
      kinds: closed,
    };
  }

  async function inflateZlib(bytes) {
    if (typeof process !== "undefined" && process.versions && process.versions.node) {
      const zlib = require("zlib");
      try {
        return new Uint8Array(zlib.inflateSync(Buffer.from(bytes)));
      } catch (err) {
        return new Uint8Array(zlib.inflateRawSync(Buffer.from(bytes)));
      }
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function pdfBytes(data) {
    if (typeof data === "string") return new TextEncoder().encode(data);
    if (data instanceof Uint8Array) return data;
    if (data && data.buffer) return new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength || data.length);
    return new Uint8Array(data || []);
  }

  function latin1(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
    return out;
  }

  function pdfStreamStart(body) {
    const marker = body.indexOf("stream");
    if (marker < 0) return -1;
    let start = marker + 6;
    if (body[start] === "\r") start += 1;
    if (body[start] === "\n") start += 1;
    return start;
  }

  function pdfDeclaredLength(body, objects) {
    const direct = body.match(/\/Length\s+(\d+)(?!\s+0\s+R)/);
    if (direct) return Number(direct[1]);
    const indirect = body.match(/\/Length\s+(\d+)\s+0\s+R/);
    if (!indirect || !objects) return 0;
    const target = objects[Number(indirect[1])];
    if (!target) return 0;
    const value = String(target.body || "").match(/(\d+)/);
    return value ? Number(value[1]) : 0;
  }

  function parsePdfObjects(bytes) {
    const text = latin1(bytes);
    const objects = {};
    const re = /(\d+)\s+0\s+obj/g;
    let match;
    const starts = [];
    while ((match = re.exec(text))) {
      starts.push({ num: Number(match[1]), start: match.index + match[0].length, index: match.index });
    }
    for (let i = 0; i < starts.length; i += 1) {
      const start = starts[i].start;
      const limit = i + 1 < starts.length ? starts[i + 1].index : text.length;
      let body = text.slice(start, limit);
      const streamAt = pdfStreamStart(body);
      const length = streamAt >= 0 ? pdfDeclaredLength(body, objects) : 0;
      if (streamAt >= 0 && length > 0 && streamAt + length <= body.length) {
        body = body.slice(0, streamAt + length) + "\nendstream\n";
      } else {
        const end = body.indexOf("endobj");
        if (end >= 0) body = body.slice(0, end);
      }
      objects[starts[i].num] = { body: body, start: start };
    }
    Object.keys(objects).forEach(function (id) {
      const body = objects[id].body;
      const streamAt = pdfStreamStart(body);
      if (streamAt < 0) return;
      const length = pdfDeclaredLength(body, objects);
      if (length > 0 && streamAt + length <= body.length && body.indexOf("endstream") !== streamAt + length + 1) {
        objects[id].body = body.slice(0, streamAt + length) + "\nendstream\n";
      }
    });
    return { text: text, objects: objects };
  }

  async function pdfStreamBytes(objectBody) {
    const start = pdfStreamStart(objectBody);
    if (start < 0) return null;
    const length = pdfDeclaredLength(objectBody, null);
    let raw;
    if (length > 0 && start + length <= objectBody.length) {
      raw = objectBody.slice(start, start + length);
    } else {
      const end = objectBody.lastIndexOf("endstream");
      if (end < 0) return null;
      raw = objectBody.slice(start, end);
      if (raw.endsWith("\r\n")) raw = raw.slice(0, -2);
      else if (raw.endsWith("\n") || raw.endsWith("\r")) raw = raw.slice(0, -1);
    }
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i) & 0xff;
    if (/\/Filter\s*\/FlateDecode/.test(objectBody) || /\/Filter\s*\[\s*\/FlateDecode/.test(objectBody)) {
      return inflateZlib(bytes);
    }
    return bytes;
  }

  function parseCMap(text) {
    const mapping = {};
    String(text || "").replace(/beginbfchar([\s\S]*?)endbfchar/g, function (_, body) {
      const re = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
      let match;
      while ((match = re.exec(body))) {
        mapping[parseInt(match[1], 16)] = utf16Hex(match[2]);
      }
      return "";
    });
    String(text || "").replace(/beginbfrange([\s\S]*?)endbfrange/g, function (_, body) {
      const simple = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
      let match;
      while ((match = simple.exec(body))) {
        const from = parseInt(match[1], 16);
        const to = parseInt(match[2], 16);
        const base = parseInt(match[3], 16);
        for (let code = from; code <= to; code += 1) mapping[code] = String.fromCharCode(base + (code - from));
      }
      const listed = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*\[([\s\S]*?)\]/g;
      while ((match = listed.exec(body))) {
        const from = parseInt(match[1], 16);
        const values = match[3].match(/<([0-9A-Fa-f]+)>/g) || [];
        values.forEach(function (item, index) {
          mapping[from + index] = utf16Hex(item.slice(1, -1));
        });
      }
      return "";
    });
    return mapping;
  }

  function utf16Hex(hex) {
    const clean = String(hex || "");
    let out = "";
    for (let i = 0; i + 3 < clean.length + 1; i += 4) {
      const unit = clean.slice(i, i + 4);
      if (unit.length < 4) break;
      out += String.fromCharCode(parseInt(unit, 16));
    }
    return out || "";
  }

  function decodePdfLiteral(value) {
    let out = "";
    for (let i = 0; i < value.length; i += 1) {
      if (value[i] !== "\\") {
        out += value[i];
        continue;
      }
      const next = value[i + 1] || "";
      const map = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
      if (map[next]) {
        out += map[next];
        i += 1;
        continue;
      }
      if (/[0-7]/.test(next)) {
        let oct = next;
        i += 1;
        if (/[0-7]/.test(value[i + 1] || "")) {
          oct += value[i + 1];
          i += 1;
        }
        if (/[0-7]/.test(value[i + 1] || "")) {
          oct += value[i + 1];
          i += 1;
        }
        out += String.fromCharCode(parseInt(oct, 8));
        continue;
      }
      out += next;
      i += 1;
    }
    return out;
  }

  function decodePdfHex(hex, font) {
    const clean = String(hex || "").replace(/\s+/g, "");
    if (!clean) return "";
    if (font && font.cmap) {
      let out = "";
      const width = font.identity || clean.length % 4 === 0 ? 4 : 2;
      void width;
      for (let i = 0; i + width <= clean.length; i += width) {
        const code = parseInt(clean.slice(i, i + width), 16);
        out += font.cmap[code] || "";
      }
      return out;
    }
    let out = "";
    for (let i = 0; i + 1 < clean.length; i += 2) out += String.fromCharCode(parseInt(clean.slice(i, i + 2), 16));
    return out;
  }

  function fontMapFromResources(resourceText, objects) {
    const fonts = {};
    let fontBlock = "";
    const named = namedDict(resourceText, "Font");
    if (named && /^\d+$/.test(named) && objects[Number(named)]) fontBlock = objects[Number(named)].body;
    else fontBlock = named;
    const re = /\/([A-Za-z0-9]+)\s+(\d+)\s+0\s+R/g;
    let match;
    while ((match = re.exec(fontBlock))) fonts[match[1]] = Number(match[2]);
    return fonts;
  }

  async function loadFont(objects, fontNum, cache) {
    if (cache[fontNum]) return cache[fontNum];
    const body = (objects[fontNum] && objects[fontNum].body) || "";
    const font = { cmap: null, identity: /\/Identity-H/.test(body) };
    const toUnicode = body.match(/\/ToUnicode\s+(\d+)\s+0\s+R/);
    if (toUnicode && objects[Number(toUnicode[1])]) {
      const stream = await pdfStreamBytes(objects[Number(toUnicode[1])].body);
      if (stream) font.cmap = parseCMap(latin1(stream));
    }
    cache[fontNum] = font;
    return font;
  }

  function sliceDict(text, openIndex) {
    let depth = 0;
    for (let i = openIndex; i < text.length - 1; i += 1) {
      if (text[i] === "<" && text[i + 1] === "<") {
        depth += 1;
        i += 1;
      } else if (text[i] === ">" && text[i + 1] === ">") {
        depth -= 1;
        i += 1;
        if (depth === 0) return text.slice(openIndex + 2, i - 1);
      }
    }
    return "";
  }

  function namedDict(text, name) {
    const marker = "/" + name;
    const index = String(text || "").indexOf(marker);
    if (index < 0) return "";
    const after = text.slice(index + marker.length);
    const trimmed = after.replace(/^\s*/, "");
    if (trimmed.startsWith("<<")) return sliceDict(trimmed, 0);
    const ref = trimmed.match(/^(\d+)\s+0\s+R/);
    return ref ? ref[1] : "";
  }

  async function resolveResourceDict(body, objects) {
    const marker = body.indexOf("/Resources");
    if (marker >= 0) {
      const after = body.slice(marker + "/Resources".length).replace(/^\s*/, "");
      if (after.startsWith("<<")) return sliceDict(after, 0);
      const ref = after.match(/^(\d+)\s+0\s+R/);
      if (ref && objects[Number(ref[1])]) return objects[Number(ref[1])].body;
    }
    const ref = body.match(/\/Resources\s+(\d+)\s+0\s+R/);
    if (ref && objects[Number(ref[1])]) return objects[Number(ref[1])].body;
    return body;
  }

  async function extractPdfText(data) {
    const bytes = pdfBytes(data);
    if (latin1(bytes.slice(0, 5)) !== "%PDF-") throw new Error("PDF dosyası okunamadı.");
    const parsed = parsePdfObjects(bytes);
    const objects = parsed.objects;
    const fontCache = {};
    const lines = [];

    async function fontsFor(resourceText) {
      const ids = fontMapFromResources(resourceText || "", objects);
      const fonts = {};
      const names = Object.keys(ids);
      for (let i = 0; i < names.length; i += 1) fonts[names[i]] = await loadFont(objects, ids[names[i]], fontCache);
      return fonts;
    }

    async function readContent(content, fonts, seen) {
      const text = latin1(content);
      let current = null;
      let line = "";
      const token = /\/([A-Za-z0-9]+)\s+[\d.]+\s+Tf|\((?:\\.|[^\\)])*\)\s*Tj|<([0-9A-Fa-f\s]+)>\s*Tj|\[(.*?)\]\s*TJ|(-?[\d.]+)\s+(-?[\d.]+)\s+Td|T\*|(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm|\/([A-Za-z0-9]+)\s+Do/g;
      let match;
      while ((match = token.exec(text))) {
        const raw = match[0];
        if (raw.endsWith("Tf")) {
          current = raw.split(/\s+/)[0].slice(1);
          continue;
        }
        if (raw.endsWith("Do")) {
          if (line) {
            lines.push(line);
            line = "";
          }
          const name = match[12];
          await drawXObject(name, fonts, seen);
          continue;
        }
        if (raw.endsWith("Td") || raw === "T*" || raw.endsWith("Tm")) {
          if (line) {
            lines.push(line);
            line = "";
          }
          continue;
        }
        const font = fonts[current] || null;
        if (raw.endsWith("Tj") && raw[0] === "(") {
          line += decodePdfLiteral(raw.slice(1, raw.lastIndexOf(")")));
        } else if (raw.endsWith("Tj") && raw[0] === "<") {
          line += decodePdfHex(match[2], font);
        } else if (raw.endsWith("TJ")) {
          const arr = match[3] || "";
          const part = /\((?:\\.|[^\\)])*\)|<([0-9A-Fa-f\s]+)>/g;
          let piece;
          while ((piece = part.exec(arr))) {
            if (piece[0][0] === "(") line += decodePdfLiteral(piece[0].slice(1, -1));
            else line += decodePdfHex(piece[1], font);
          }
        }
      }
      if (line) lines.push(line);
    }

    async function drawXObject(name, fonts, seen) {
      const ids = Object.keys(objects);
      for (let i = 0; i < ids.length; i += 1) {
        const body = objects[ids[i]].body;
        if (body.indexOf("/Subtype /Form") < 0 && body.indexOf("/Subtype/Form") < 0) continue;
        if (seen[ids[i]]) continue;
        const stream = await pdfStreamBytes(body);
        if (!stream) continue;
        seen[ids[i]] = true;
        const resources = await resolveResourceDict(body, objects);
        const formFonts = await fontsFor(resources);
        await readContent(stream, Object.keys(formFonts).length ? formFonts : fonts, seen);
      }
    }

    const pageIds = Object.keys(objects).filter(function (id) {
      const body = objects[id].body;
      return /\/Type\s*\/Page\b/.test(body) && !/\/Type\s*\/Pages\b/.test(body);
    });
    const seen = {};
    for (let p = 0; p < pageIds.length; p += 1) {
      const body = objects[pageIds[p]].body;
      const resources = await resolveResourceDict(body, objects);
      const fonts = await fontsFor(resources);
      const contentIds = [];
      const single = body.match(/\/Contents\s+(\d+)\s+0\s+R/);
      const many = body.match(/\/Contents\s*\[([\s\S]*?)\]/);
      if (single) contentIds.push(Number(single[1]));
      else if (many) {
        const refs = many[1].match(/(\d+)\s+0\s+R/g) || [];
        refs.forEach(function (ref) { contentIds.push(Number(String(ref).split(/\s+/)[0])); });
      }
      for (let c = 0; c < contentIds.length; c += 1) {
        const contentObj = objects[contentIds[c]];
        if (!contentObj) continue;
        const stream = await pdfStreamBytes(contentObj.body);
        if (stream) await readContent(stream, fonts, seen);
      }
      const xobjectDict = namedDict(resources, "XObject");
      if (xobjectDict) {
        const refs = xobjectDict.match(/\/([A-Za-z0-9]+)\s+(\d+)\s+0\s+R/g) || [];
        for (let x = 0; x < refs.length; x += 1) {
          const name = refs[x].replace(/^\//, "").split(/\s+/)[0];
          await drawXObject(name, fonts, seen);
        }
      }
    }

    if (!lines.length) {
      const ids = Object.keys(objects);
      for (let i = 0; i < ids.length; i += 1) {
        const stream = await pdfStreamBytes(objects[ids[i]].body);
        if (stream && (latin1(stream).indexOf("Tj") >= 0 || latin1(stream).indexOf("TJ") >= 0)) {
          await readContent(stream, {}, seen);
        }
      }
    }
    return lines.join("\n");
  }

  async function extractPdfLayout(data) {
    const bytes = pdfBytes(data);
    if (latin1(bytes.slice(0, 5)) !== "%PDF-") throw new Error("PDF dosyası okunamadı.");
    const parsed = parsePdfObjects(bytes);
    const objects = parsed.objects;
    const fontCache = {};
    const items = [];

    async function fontsFor(resourceText) {
      const ids = fontMapFromResources(resourceText || "", objects);
      const fonts = {};
      const names = Object.keys(ids);
      for (let i = 0; i < names.length; i += 1) fonts[names[i]] = await loadFont(objects, ids[names[i]], fontCache);
      return fonts;
    }

    function decodeRun(raw, match, font) {
      let text = "";
      if (raw.endsWith("Tj") && raw[0] === "(") {
        text += decodePdfLiteral(raw.slice(1, raw.lastIndexOf(")")));
      } else if (raw.endsWith("Tj") && raw[0] === "<") {
        text += decodePdfHex(match[2], font);
      } else if (raw.endsWith("TJ")) {
        const arr = match[3] || "";
        const part = /\((?:\\.|[^\\)])*\)|<([0-9A-Fa-f\s]+)>/g;
        let piece;
        while ((piece = part.exec(arr))) {
          if (piece[0][0] === "(") text += decodePdfLiteral(piece[0].slice(1, -1));
          else text += decodePdfHex(piece[1], font);
        }
      }
      return text;
    }

    async function readLayout(content, fonts, seen, page) {
      const text = latin1(content);
      let current = null;
      let x = 0;
      let y = 0;
      const token = /\/([A-Za-z0-9]+)\s+[\d.]+\s+Tf|\((?:\\.|[^\\)])*\)\s*Tj|<([0-9A-Fa-f\s]+)>\s*Tj|\[(.*?)\]\s*TJ|(-?[\d.]+)\s+(-?[\d.]+)\s+Td|T\*|(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm|\/([A-Za-z0-9]+)\s+Do/g;
      let match;
      while ((match = token.exec(text))) {
        const raw = match[0];
        if (raw.endsWith("Tf")) {
          current = raw.split(/\s+/)[0].slice(1);
          continue;
        }
        if (raw.endsWith("Do")) {
          await drawLayout(match[12], fonts, seen, page);
          continue;
        }
        if (raw.endsWith("Tm")) {
          x = Number(match[10]);
          y = Number(match[11]);
          continue;
        }
        if (raw.endsWith("Td")) {
          x += Number(match[4]);
          y += Number(match[5]);
          continue;
        }
        if (raw === "T*") continue;
        const piece = decodeRun(raw, match, fonts[current] || null);
        if (piece) items.push({ page: page, text: piece, x: x, y: y });
      }
    }

    async function drawLayout(name, fonts, seen, page) {
      const ids = Object.keys(objects);
      for (let i = 0; i < ids.length; i += 1) {
        const body = objects[ids[i]].body;
        if (body.indexOf("/Subtype /Form") < 0 && body.indexOf("/Subtype/Form") < 0) continue;
        if (seen[ids[i]]) continue;
        const stream = await pdfStreamBytes(body);
        if (!stream) continue;
        seen[ids[i]] = true;
        const resources = await resolveResourceDict(body, objects);
        const formFonts = await fontsFor(resources);
        await readLayout(stream, Object.keys(formFonts).length ? formFonts : fonts, seen, page);
      }
    }

    const pageIds = Object.keys(objects).filter(function (id) {
      const body = objects[id].body;
      return /\/Type\s*\/Page\b/.test(body) && !/\/Type\s*\/Pages\b/.test(body);
    });
    const seen = {};
    for (let p = 0; p < pageIds.length; p += 1) {
      const body = objects[pageIds[p]].body;
      const resources = await resolveResourceDict(body, objects);
      const fonts = await fontsFor(resources);
      const contentIds = [];
      const single = body.match(/\/Contents\s+(\d+)\s+0\s+R/);
      const many = body.match(/\/Contents\s*\[([\s\S]*?)\]/);
      if (single) contentIds.push(Number(single[1]));
      else if (many) {
        const refs = many[1].match(/(\d+)\s+0\s+R/g) || [];
        refs.forEach(function (ref) { contentIds.push(Number(String(ref).split(/\s+/)[0])); });
      }
      for (let c = 0; c < contentIds.length; c += 1) {
        const contentObj = objects[contentIds[c]];
        if (!contentObj) continue;
        const stream = await pdfStreamBytes(contentObj.body);
        if (stream) await readLayout(stream, fonts, seen, p);
      }
      const xobjectDict = namedDict(resources, "XObject");
      if (xobjectDict) {
        const refs = xobjectDict.match(/\/([A-Za-z0-9]+)\s+(\d+)\s+0\s+R/g) || [];
        for (let x = 0; x < refs.length; x += 1) {
          const name = refs[x].replace(/^\//, "").split(/\s+/)[0];
          await drawLayout(name, fonts, seen, p);
        }
      }
    }
    return items;
  }

  function pdfHasReadableText(text) {
    const letters = String(text || "").replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, "");
    return letters.length >= 12;
  }

  async function parseCalendarFile(fileName, data) {
    const name = String(fileName || "").toLowerCase();
    let entries = [];
    if (name.endsWith(".csv") || name.endsWith(".txt")) {
      const text = typeof data === "string" ? data : new TextDecoder("utf-8").decode(data);
      entries = parseCsv(text);
    } else if (name.endsWith(".xlsx")) {
      entries = await parseXlsx(data);
    } else if (name.endsWith(".pdf")) {
      const text = await extractPdfText(data);
      if (!pdfHasReadableText(text)) {
        throw new Error("Bu PDF tarama gibi görünüyor. Metin okunamadı. Excel, CSV veya metin içeren bir PDF yükleyin.");
      }
      entries = entriesFromText(text);
    } else {
      throw new Error("İş takvimi Excel (.xlsx), CSV veya PDF olmalı.");
    }
    const calendar = buildCalendar(fileName, entries);
    if (!calendar.closedDates.length) throw new Error("Takvimde resmi tatil veya ara tatil bulunamadı.");
    return calendar;
  }

  return {
    parseCalendarFile: parseCalendarFile,
    parseCsv: parseCsv,
    parseXlsx: parseXlsx,
    extractPdfText: extractPdfText,
    extractPdfLayout: extractPdfLayout,
    entriesFromText: entriesFromText,
    buildCalendar: buildCalendar,
    classify: classify,
    parseRange: parseRange,
  };
});
