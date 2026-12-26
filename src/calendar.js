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
    const single = parseOneDate(raw);
    if (single) return { start: single, end: single };
    const folded = fold(raw).replace(/\s+/g, " ");
    const sameMonth = folded.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (sameMonth && MONTHS[sameMonth[3]]) {
      const start = iso(Number(sameMonth[4]), MONTHS[sameMonth[3]], Number(sameMonth[1]));
      const end = iso(Number(sameMonth[4]), MONTHS[sameMonth[3]], Number(sameMonth[2]));
      if (start && end) return { start: start, end: end };
    }
    const parts = raw.split(/\s*[-–]\s*|\s+ile\s+/i);
    if (parts.length >= 2) {
      const start = parseOneDate(parts[0]);
      const end = parseOneDate(parts[parts.length - 1]);
      if (start && end) return { start: start, end: end };
    }
    return null;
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

  function buildCalendar(fileName, entries) {
    const closed = {};
    const kept = [];
    entries.forEach(function (entry) {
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

  async function parseCalendarFile(fileName, data) {
    const name = String(fileName || "").toLowerCase();
    let entries = [];
    if (name.endsWith(".csv") || name.endsWith(".txt")) {
      const text = typeof data === "string" ? data : new TextDecoder("utf-8").decode(data);
      entries = parseCsv(text);
    } else if (name.endsWith(".xlsx")) {
      entries = await parseXlsx(data);
    } else {
      throw new Error("İş takvimi Excel (.xlsx) veya CSV olmalı.");
    }
    const calendar = buildCalendar(fileName, entries);
    if (!calendar.closedDates.length) throw new Error("Takvimde resmi tatil veya ara tatil bulunamadı.");
    return calendar;
  }

  return {
    parseCalendarFile: parseCalendarFile,
    parseCsv: parseCsv,
    parseXlsx: parseXlsx,
    buildCalendar: buildCalendar,
    classify: classify,
    parseRange: parseRange,
  };
});
