(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./calendar"));
  } else {
    root.NobetSchedule = factory(root.NobetCalendar);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Calendar) {
  const DAY_WORDS = [
    { id: 1, words: ["pazartesi", "pzt"] },
    { id: 2, words: ["sali", "sal"] },
    { id: 3, words: ["carsamba", "car"] },
    { id: 4, words: ["persembe", "per"] },
    { id: 5, words: ["cuma", "cum"] },
  ];

  function fold(value) {
    return String(value || "")
      .toLocaleLowerCase("tr")
      .replace(/ı/g, "i")
      .replace(/İ/g, "i")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  function foldName(value) {
    return fold(value).replace(/[^a-z0-9]+/g, "");
  }

  function pdfHasReadableText(text) {
    const letters = String(text || "").replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, "");
    return letters.length >= 12;
  }

  function dayOnLine(folded) {
    for (let i = 0; i < DAY_WORDS.length; i += 1) {
      const day = DAY_WORDS[i];
      for (let j = 0; j < day.words.length; j += 1) {
        const word = day.words[j];
        const re = new RegExp("(^|[^a-z])" + word + "([^a-z]|$)");
        if (re.test(folded)) return day.id;
      }
    }
    return 0;
  }

  function exactDay(text) {
    const folded = fold(text).trim();
    for (let i = 0; i < DAY_WORDS.length; i += 1) {
      if (DAY_WORDS[i].words.indexOf(folded) >= 0) return DAY_WORDS[i].id;
    }
    return 0;
  }

  function timesOnLine(line) {
    const found = [];
    const re = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g;
    let match;
    while ((match = re.exec(String(line || "")))) found.push(match[1].padStart(2, "0") + ":" + match[2]);
    const lesson = fold(line).match(/\b(\d{1,2})\s*\.?\s*ders\b/);
    if (lesson) found.push(lesson[1] + ". ders");
    return found;
  }

  function timeLabel(text) {
    const match = String(text || "").match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
    if (!match) return "";
    return match[1].padStart(2, "0") + ":" + match[2];
  }

  function uniqueDays(days) {
    const seen = {};
    const list = [];
    (days || []).forEach(function (day) {
      const value = Number(day);
      if (value >= 1 && value <= 5 && !seen[value]) {
        seen[value] = true;
        list.push(value);
      }
    });
    return list.sort(function (a, b) { return a - b; });
  }

  function scheduleFromSlots(slots, suggestedDays) {
    const days = uniqueDays(suggestedDays && suggestedDays.length ? suggestedDays : slots.map(function (slot) { return slot.weekday; }));
    const hourDays = {};
    slots.forEach(function (slot) { hourDays[slot.weekday] = true; });
    return {
      slots: slots,
      suggestedDays: days,
      daysRead: days.length > 0,
      hoursRead: slots.length > 0,
      hourDays: Object.keys(hourDays).map(Number).sort(function (a, b) { return a - b; }),
    };
  }

  function parseLessonText(text) {
    const lines = String(text || "").split(/\r?\n/);
    const slots = [];
    const daysSeen = {};
    let currentDay = 0;
    lines.forEach(function (line) {
      const folded = fold(line);
      const day = dayOnLine(folded);
      if (day) {
        currentDay = day;
        daysSeen[day] = true;
      }
      const times = timesOnLine(line);
      if (currentDay && times.length) {
        times.forEach(function (time) {
          slots.push({ weekday: currentDay, time: time, text: String(line || "").trim() });
        });
      } else if (day && times.length) {
        times.forEach(function (time) {
          slots.push({ weekday: day, time: time, text: String(line || "").trim() });
        });
      }
    });
    return scheduleFromSlots(slots, Object.keys(daysSeen).map(Number));
  }

  function teacherNameFromText(text) {
    const match = String(text || "").trim().match(/^öğretmen\s+(.+)$/i) || fold(text).trim().match(/^ogretmen\s+(.+)$/);
    if (!match) return "";
    const raw = String(text || "").trim().replace(/^öğretmen\s+/i, "").replace(/^ogretmen\s+/i, "");
    return raw.trim();
  }

  function isHeaderText(text) {
    const folded = fold(text).trim();
    if (!folded) return true;
    if (exactDay(text)) return true;
    if (/^\d{1,2}$/.test(folded)) return true;
    if (timeLabel(text)) return true;
    if (/^ders plani/.test(folded)) return true;
    if (/^asc\b/.test(folded) || folded.indexOf("ders dagitim") >= 0) return true;
    if (/^ogretmen\b/.test(folded)) return true;
    return false;
  }

  function nearest(items, value, axis, limit) {
    let best = null;
    let bestDist = Infinity;
    items.forEach(function (item) {
      const dist = Math.abs(item[axis] - value);
      if (dist < bestDist) {
        bestDist = dist;
        best = item;
      }
    });
    if (!best || bestDist > limit) return null;
    return best;
  }

  function parseGridPage(items) {
    const dayItems = [];
    const timeItems = [];
    let teacherName = "";
    items.forEach(function (item) {
      const day = exactDay(item.text);
      if (day) dayItems.push({ id: day, x: item.x, y: item.y });
      const time = timeLabel(item.text);
      if (time) timeItems.push({ time: time, x: item.x, y: item.y, text: String(item.text || "").trim() });
      const name = teacherNameFromText(item.text);
      if (name) teacherName = name;
    });
    if (dayItems.length < 2 || !timeItems.length) return null;

    const daySpreadX = Math.max.apply(null, dayItems.map(function (item) { return item.x; })) - Math.min.apply(null, dayItems.map(function (item) { return item.x; }));
    const daySpreadY = Math.max.apply(null, dayItems.map(function (item) { return item.y; })) - Math.min.apply(null, dayItems.map(function (item) { return item.y; }));
    const daysAreRows = daySpreadY >= daySpreadX;
    const dayGap = (daysAreRows ? daySpreadY : daySpreadX) / Math.max(dayItems.length - 1, 1);
    const dayLimit = Math.max(70, dayGap * 0.62);
    const timeSpreadX = Math.max.apply(null, timeItems.map(function (item) { return item.x; })) - Math.min.apply(null, timeItems.map(function (item) { return item.x; }));
    const timeSpreadY = Math.max.apply(null, timeItems.map(function (item) { return item.y; })) - Math.min.apply(null, timeItems.map(function (item) { return item.y; }));
    const timesAreColumns = timeSpreadX >= timeSpreadY;
    const timeGap = (timesAreColumns ? timeSpreadX : timeSpreadY) / Math.max(timeItems.length - 1, 1);
    const timeLimit = Math.max(70, timeGap * 0.62);

    const lessons = items.filter(function (item) { return !isHeaderText(item.text); });
    const slots = [];
    const occupied = {};
    lessons.forEach(function (lesson) {
      const day = nearest(dayItems, daysAreRows ? lesson.y : lesson.x, daysAreRows ? "y" : "x", dayLimit);
      if (!day) return;
      occupied[day.id] = true;
      const time = nearest(timeItems, timesAreColumns ? lesson.x : lesson.y, timesAreColumns ? "x" : "y", timeLimit);
      slots.push({
        weekday: day.id,
        time: time ? time.time : "",
        text: String(lesson.text || "").trim(),
      });
    });
    const parsed = scheduleFromSlots(combineLessonSlots(slots.filter(function (slot) { return slot.time; })), Object.keys(occupied).map(Number));
    if (!parsed.slots.length && parsed.suggestedDays.length) {
      parsed.hoursRead = timeItems.length > 0;
    }
    parsed.teacherName = teacherName;
    parsed.grid = true;
    return parsed;
  }

  function combineLessonSlots(slots) {
    const groups = {};
    const order = [];
    (slots || []).forEach(function (slot) {
      const key = slot.weekday + "|" + slot.time;
      if (!groups[key]) {
        groups[key] = { weekday: slot.weekday, time: slot.time, parts: [] };
        order.push(key);
      }
      const text = String(slot.text || "").trim();
      if (text && groups[key].parts.indexOf(text) < 0) groups[key].parts.push(text);
    });
    return order.map(function (key) {
      const group = groups[key];
      const parts = group.parts.slice().sort(function (a, b) {
        const aClass = /^\d{1,2}\s*[A-Za-zÇĞİÖŞÜçğıöşü]$/.test(a) ? 0 : 1;
        const bClass = /^\d{1,2}\s*[A-Za-zÇĞİÖŞÜçğıöşü]$/.test(b) ? 0 : 1;
        return aClass - bClass;
      });
      return { weekday: group.weekday, time: group.time, text: parts.join(" ") };
    });
  }

  function daysFromSlots(slots) {
    return uniqueDays((slots || []).filter(function (slot) {
      return String(slot && slot.text || "").trim();
    }).map(function (slot) { return slot.weekday; }));
  }

  function parseLayout(items) {
    const pages = {};
    (items || []).forEach(function (item) {
      const page = Number(item.page) || 0;
      if (!pages[page]) pages[page] = [];
      pages[page].push(item);
    });
    const teachers = [];
    Object.keys(pages).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (page) {
      const parsed = parseGridPage(pages[page]);
      if (parsed && parsed.daysRead) teachers.push(parsed);
    });
    return teachers;
  }

  function matchTeacherName(pdfName, teachers) {
    const key = foldName(pdfName);
    if (!key) return null;
    const list = teachers || [];
    for (let i = 0; i < list.length; i += 1) {
      if (foldName(list[i].name) === key) return list[i];
    }
    return null;
  }

  async function parseLessonPdf(fileName, data) {
    const name = String(fileName || "");
    if (!name.toLowerCase().endsWith(".pdf")) throw new Error("Ders programı PDF olmalı.");
    const text = await Calendar.extractPdfText(data);
    if (!pdfHasReadableText(text)) {
      throw new Error("Bu PDF tarama gibi görünüyor. Metin okunamadı. Boş program kaydedilmedi.");
    }
    let teachers = [];
    if (typeof Calendar.extractPdfLayout === "function") {
      const items = await Calendar.extractPdfLayout(data);
      teachers = parseLayout(items);
    }
    if (!teachers.length) {
      const parsed = parseLessonText(text);
      parsed.teacherName = "";
      teachers = [parsed];
    }
    const first = teachers[0];
    return {
      fileName: name,
      teachers: teachers,
      slots: first.slots,
      suggestedDays: first.suggestedDays,
      daysRead: first.daysRead,
      hoursRead: first.hoursRead,
    };
  }

  return {
    parseLessonPdf: parseLessonPdf,
    parseLessonText: parseLessonText,
    parseLayout: parseLayout,
    combineLessonSlots: combineLessonSlots,
    daysFromSlots: daysFromSlots,
    matchTeacherName: matchTeacherName,
    foldName: foldName,
    pdfHasReadableText: pdfHasReadableText,
  };
});
