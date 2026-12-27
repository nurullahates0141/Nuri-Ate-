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
        groups[key] = { weekday: slot.weekday, time: slot.time, parts: [], sources: [] };
        order.push(key);
      }
      const text = String(slot.text || "").trim();
      if (text && groups[key].parts.indexOf(text) < 0) groups[key].parts.push(text);
      const source = String(slot.source || "").trim();
      if (source && groups[key].sources.indexOf(source) < 0) groups[key].sources.push(source);
    });
    return order.map(function (key) {
      const group = groups[key];
      const parts = group.parts.slice().sort(function (a, b) {
        const aClass = /^\d{1,2}\s*[A-Za-zÇĞİÖŞÜçğıöşü]$/.test(a) ? 0 : 1;
        const bClass = /^\d{1,2}\s*[A-Za-zÇĞİÖŞÜçğıöşü]$/.test(b) ? 0 : 1;
        return aClass - bClass;
      });
      const combined = { weekday: group.weekday, time: group.time, text: parts.join(" ") };
      if (group.sources.length) combined.source = group.sources.join(" + ");
      return combined;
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

  function repairPdfText(value) {
    return String(value || "")
      .replace(/!/g, "İ")
      .replace(/#/g, "Ğ")
      .replace(/%/g, "Ş")
      .replace(/\$/g, "ş")
      .replace(/"/g, "ı");
  }

  function lettersKey(value) {
    return fold(repairPdfText(value)).replace(/[^a-z]/g, "");
  }

  function looseKey(value) {
    return lettersKey(value).replace(/[is]/g, "");
  }

  function nameTokens(value) {
    const raw = fold(repairPdfText(value)).replace(/[^a-z]+/g, " ").trim().split(/\s+/).filter(Boolean);
    const merged = [];
    raw.forEach(function (token) {
      const prev = merged[merged.length - 1];
      if (prev && prev.length <= 2 && token.length <= 2) merged[merged.length - 1] = prev + token;
      else merged.push(token);
    });
    return merged;
  }

  function nameParts(value) {
    const tokens = nameTokens(value);
    if (tokens.length < 2) return null;
    return {
      tokens: tokens,
      last: looseKey(tokens[tokens.length - 1]),
      given: tokens.slice(0, -1),
      givenKey: looseKey(tokens.slice(0, -1).join("")),
    };
  }

  function givenCompatible(left, right) {
    if (!left.givenKey || !right.givenKey) return false;
    if (left.givenKey === right.givenKey) return true;
    if (left.givenKey.indexOf(right.givenKey) === 0 || right.givenKey.indexOf(left.givenKey) === 0) return true;
    const short = left.given.length <= right.given.length ? left : right;
    const long = short === left ? right : left;
    return short.given.every(function (token) {
      const key = looseKey(token);
      if (token.length === 1) {
        const initial = fold(token).charAt(0);
        return long.given.some(function (other) { return fold(other).charAt(0) === initial; });
      }
      return long.given.some(function (other) {
        const otherKey = looseKey(other);
        return otherKey === key || otherKey.indexOf(key) === 0 || key.indexOf(otherKey) === 0;
      });
    });
  }

  function namesLooselyMatch(left, right) {
    const a = nameParts(left);
    const b = nameParts(right);
    if (!a || !b || !a.last || a.last !== b.last) return false;
    return givenCompatible(a, b);
  }

  function classDayId(text) {
    const folded = lettersKey(text);
    if (!folded) return 0;
    if (folded.indexOf("pazartesi") === 0 || folded.indexOf("pazartes") === 0 || folded === "pzt") return 1;
    if (folded === "sali" || folded === "sal") return 2;
    if (folded.indexOf("carsamba") === 0 || folded.indexOf("carsamb") === 0 || folded === "car") return 3;
    if (folded.indexOf("persembe") === 0 || folded.indexOf("perembe") === 0 || folded === "per") return 4;
    if (folded === "cuma" || folded === "cum") return 5;
    return 0;
  }

  function timeRangeLabel(text) {
    const match = String(text || "").match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*-\s*([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
    if (!match) return "";
    return match[1].padStart(2, "0") + ":" + match[2];
  }

  function mergeSameOrigin(items) {
    const groups = [];
    const index = {};
    (items || []).forEach(function (item) {
      const key = (Number(item.page) || 0) + "|" + Number(item.y).toFixed(1) + "|" + Number(item.x).toFixed(1);
      if (!index[key]) {
        index[key] = { page: item.page, x: item.x, y: item.y, text: "" };
        groups.push(index[key]);
      }
      index[key].text += item.text;
    });
    return groups;
  }

  function groupPages(items) {
    const pages = {};
    (items || []).forEach(function (item) {
      const page = Number(item.page) || 0;
      if (!pages[page]) pages[page] = [];
      pages[page].push(item);
    });
    return pages;
  }

  function looksLikeClassSchedule(items) {
    const pages = groupPages(mergeSameOrigin(items));
    return Object.keys(pages).some(function (page) {
      const list = pages[page];
      const days = list.filter(function (item) { return classDayId(item.text); });
      if (days.length < 4) return false;
      const spreadX = Math.max.apply(null, days.map(function (item) { return item.x; })) - Math.min.apply(null, days.map(function (item) { return item.x; }));
      const spreadY = Math.max.apply(null, days.map(function (item) { return item.y; })) - Math.min.apply(null, days.map(function (item) { return item.y; }));
      const hasRange = list.some(function (item) { return Boolean(timeRangeLabel(item.text)); });
      return spreadX > spreadY && hasRange;
    });
  }

  const SUBJECT_LABELS = {
    hayatblgs: "HAYAT BİLGİSİ",
    turkce: "TÜRKÇE",
    matematk: "MATEMATİK",
    matematik: "MATEMATİK",
    gorselsanatlar: "GÖRSEL SANATLAR",
    muzk: "MÜZİK",
    muzik: "MÜZİK",
    serbestetknlkler: "SERBEST ETKİNLİKLER",
    serbestetkinlikler: "SERBEST ETKİNLİKLER",
    bedeneitmveoyun: "BEDEN EĞİTİMİ VE OYUN",
    bedenegitimiveoyun: "BEDEN EĞİTİMİ VE OYUN",
    yabancidl: "YABANCI DİL",
    yabancidil: "YABANCI DİL",
    fenblmler: "FEN BİLİMLERİ",
    fenbilimleri: "FEN BİLİMLERİ",
    sosyalblgler: "SOSYAL BİLGİLER",
    sosyalbilgiler: "SOSYAL BİLGİLER",
    dnkulturuveahlakblgs: "DİN KÜLTÜRÜ VE AHLAK BİLGİSİ",
    dinkulturuveahlakbilgisi: "DİN KÜLTÜRÜ VE AHLAK BİLGİSİ",
    trafkguvenlktrfikveilkyardmegitimi: "TRAFİK GÜVENLİĞİ",
    trafikguvenligi: "TRAFİK GÜVENLİĞİ",
    nsanhaklarivatandaslikvedemokras: "İNSAN HAKLARI, VATANDAŞLIK VE DEMOKRASİ",
    insanhaklarivatandaslikvedemokrasi: "İNSAN HAKLARI, VATANDAŞLIK VE DEMOKRASİ",
    toplumsaluyumbecer: "TOPLUMSAL UYUM BECERİLERİ",
    toplumsaluyumbecerileri: "TOPLUMSAL UYUM BECERİLERİ",
  };

  function cleanSubject(text) {
    const repaired = repairPdfText(text).replace(/\s+/g, " ").trim();
    const key = lettersKey(repaired);
    if (SUBJECT_LABELS[key]) return SUBJECT_LABELS[key];
    if (key.indexOf("trafik") === 0 || key.indexOf("trafk") === 0) return "TRAFİK GÜVENLİĞİ";
    if (key.indexOf("nsanhaklar") === 0 || key.indexOf("insanhaklar") === 0) return "İNSAN HAKLARI, VATANDAŞLIK VE DEMOKRASİ";
    if (key.indexOf("toplumsaluyum") === 0) return "TOPLUMSAL UYUM BECERİLERİ";
    return repaired;
  }

  function looksLikeTeacherName(text) {
    const repaired = repairPdfText(text).replace(/\s+/g, " ").trim();
    if (!repaired || repaired.length < 5) return false;
    if (/[():,]/.test(repaired)) return false;
    if (/^(ve|ile)\b/i.test(repaired)) return false;
    const words = repaired.split(/\s+/);
    if (words.length < 2 || words.length > 4) return false;
    if (!/^[A-Za-zÇĞİÖŞÜçğıöşü .]+$/.test(repaired)) return false;
    const key = lettersKey(repaired);
    if (classDayId(repaired)) return false;
    if (SUBJECT_LABELS[key] || cleanSubject(repaired) !== repaired) return false;
    if (/(bilgi|matemat|turkce|hayat|serbest|etkinlik|beden|egitim|oyun|gorsel|sanat|muzik|muzk|yabanci|fen|sosyal|kultur|ahlak|trafik|guven|insan|haklar|vatandas|demokra|ilkyardim|toplumsal|uyum|beceri|mudur|okul|ders|secmel)/.test(key)) return false;
    if (words.some(function (word) { return word.replace(/\./g, "").length < 2; })) return false;
    return true;
  }

  function collapseSpacedLetters(text) {
    return String(text || "").replace(/(^|[^A-Za-zÇĞİÖŞÜçğıöşü])((?:[A-Za-zÇĞİÖŞÜçğıöşü]\s+){2,}[A-Za-zÇĞİÖŞÜçğıöşü])(?=$|[^A-Za-zÇĞİÖŞÜçğıöşü])/g, function (_, prefix, letters) {
      return prefix + letters.replace(/\s+/g, "");
    });
  }

  function classLabelFromPage(items, dayY) {
    const title = collapseSpacedLetters(repairPdfText(items.filter(function (item) {
      return item.y > dayY + 4;
    }).sort(function (a, b) { return b.y - a.y || a.x - b.x; }).map(function (item) { return item.text; }).join(" "))).replace(/\s+/g, " ");
    const grade = title.match(/(\d)\s*\.\s*S[ıi]n[ıi]f/i);
    const section = title.match(/\/\s*([A-Za-zÇĞİÖŞÜçğıöşü])\s*Şube/i);
    const otistik = /otistik/i.test(title);
    if (grade && section) return grade[1] + section[1].toLocaleUpperCase("tr") + (otistik ? " Otistik" : "");
    if (/ana\s*s[ıi]n[ıi]f/i.test(title) && section) return "Ana " + section[1].toLocaleUpperCase("tr");
    if (/ana\s*s[ıi]n[ıi]f/i.test(title)) return "Ana sınıfı";
    return "";
  }

  function nearestDay(days, x, limit) {
    let best = null;
    let bestDist = Infinity;
    days.forEach(function (day) {
      const dist = Math.abs(day.x - x);
      if (dist < bestDist) {
        bestDist = dist;
        best = day;
      }
    });
    if (!best || bestDist > limit) return null;
    return best;
  }

  function parseClassPage(items) {
    const dayItems = [];
    items.forEach(function (item) {
      const day = classDayId(item.text);
      if (day) dayItems.push({ id: day, x: item.x, y: item.y });
    });
    if (dayItems.length < 4) return [];
    const dayY = dayItems.reduce(function (sum, item) { return sum + item.y; }, 0) / dayItems.length;
    const days = dayItems.filter(function (item) { return Math.abs(item.y - dayY) < 4; });
    if (days.length < 4) return [];
    const dayXs = days.map(function (item) { return item.x; }).sort(function (a, b) { return a - b; });
    const dayGap = (dayXs[dayXs.length - 1] - dayXs[0]) / Math.max(dayXs.length - 1, 1);
    const dayLimit = Math.max(70, dayGap * 0.55);
    const times = items.map(function (item) {
      const time = timeRangeLabel(item.text);
      return time ? { time: time, x: item.x, y: item.y } : null;
    }).filter(Boolean).sort(function (a, b) { return b.y - a.y; });
    if (!times.length) return [];
    const classLabel = classLabelFromPage(items, dayY);
    const slots = [];
    times.forEach(function (period, index) {
      const next = times[index + 1];
      const top = period.y + 2;
      const bottom = next ? next.y + 2 : period.y - 42;
      const cellItems = items.filter(function (item) {
        return item.y < top && item.y > bottom && item.x > period.x + 20;
      });
      days.forEach(function (day) {
        const inDay = cellItems.filter(function (item) {
          const nearest = nearestDay(days, item.x, dayLimit);
          return nearest && nearest.id === day.id;
        }).sort(function (a, b) { return b.y - a.y || a.x - b.x; });
        if (!inDay.length) return;
        let teacherName = "";
        const subjectParts = [];
        inDay.forEach(function (item) {
          const text = repairPdfText(item.text).replace(/\s+/g, " ").trim();
          if (!text) return;
          if (looksLikeTeacherName(text)) teacherName = text;
          else subjectParts.push(text);
        });
        if (!teacherName) return;
        const subject = cleanSubject(subjectParts.join(" "));
        const text = [classLabel, subject].filter(Boolean).join(" ");
        slots.push({
          teacherName: teacherName,
          weekday: day.id,
          time: period.time,
          text: text,
        });
      });
    });
    return slots;
  }

  function parseClassLayout(items) {
    const pages = groupPages(mergeSameOrigin(items));
    const byTeacher = {};
    const order = [];
    Object.keys(pages).sort(function (a, b) { return Number(a) - Number(b); }).forEach(function (page) {
      parseClassPage(pages[page]).forEach(function (slot) {
        const key = foldName(slot.teacherName) || slot.teacherName;
        if (!byTeacher[key]) {
          byTeacher[key] = { teacherName: slot.teacherName, slots: [] };
          order.push(key);
        }
        byTeacher[key].slots.push({ weekday: slot.weekday, time: slot.time, text: slot.text });
      });
    });
    return order.map(function (key) {
      const teacher = byTeacher[key];
      const parsed = scheduleFromSlots(combineLessonSlots(teacher.slots));
      parsed.teacherName = teacher.teacherName;
      parsed.grid = true;
      return parsed;
    }).filter(function (teacher) { return teacher.slots.length; });
  }

  function splitFileNames(value) {
    const names = [];
    String(value || "").split(/\s*\+\s*/).forEach(function (part) {
      const name = part.trim();
      if (name && names.indexOf(name) < 0) names.push(name);
    });
    return names;
  }

  function recordFileNames(record) {
    const names = [];
    function add(value) {
      splitFileNames(value).forEach(function (name) {
        if (names.indexOf(name) < 0) names.push(name);
      });
    }
    if (!record) return names;
    add(record.fileName);
    (record.fileNames || []).forEach(add);
    (record.slots || []).forEach(function (slot) { add(slot && slot.source); });
    return names;
  }

  function slotBelongsToFile(slot, fileName, record) {
    const name = String(fileName || "").trim();
    const source = String((slot && slot.source) || "").trim();
    if (source) return splitFileNames(source).indexOf(name) >= 0 && splitFileNames(source).length === 1;
    const names = recordFileNames(record);
    return names.length === 1 && names[0] === name;
  }

  function mergeTeacherSchedule(current, fileName, parsed) {
    const name = String(fileName || "").trim();
    const previous = current && typeof current === "object" ? current : null;
    const kept = ((previous && previous.slots) || []).filter(function (slot) {
      return !slotBelongsToFile(slot, name, previous);
    }).map(function (slot) {
      const names = recordFileNames(previous);
      return {
        weekday: slot.weekday,
        time: slot.time,
        text: slot.text,
        source: slot.source || (names.length === 1 ? names[0] : (previous && previous.fileName) || ""),
      };
    });
    const incoming = ((parsed && parsed.slots) || []).map(function (slot) {
      return {
        weekday: slot.weekday,
        time: slot.time,
        text: slot.text,
        source: name,
      };
    });
    const slots = kept.concat(incoming).filter(function (slot) {
      return String(slot.text || "").trim();
    });
    const suggested = daysFromSlots(slots);
    const fileNames = [];
    slots.forEach(function (slot) {
      splitFileNames(slot.source).forEach(function (item) {
        if (fileNames.indexOf(item) < 0) fileNames.push(item);
      });
    });
    if (name && fileNames.indexOf(name) < 0) fileNames.push(name);
    return {
      fileName: fileNames.join(" + "),
      fileNames: fileNames,
      slots: slots,
      suggestedDays: suggested,
      suitableDays: suggested.slice(),
      daysRead: suggested.length > 0,
      hoursRead: slots.length > 0,
      saved: true,
    };
  }

  function matchTeacherName(pdfName, teachers) {
    const repaired = repairPdfText(pdfName);
    const key = foldName(repaired);
    if (!key) return null;
    const list = teachers || [];
    for (let i = 0; i < list.length; i += 1) {
      if (foldName(list[i].name) === key) return list[i];
    }
    const hits = [];
    for (let j = 0; j < list.length; j += 1) {
      if (namesLooselyMatch(repaired, list[j].name)) hits.push(list[j]);
    }
    return hits.length === 1 ? hits[0] : null;
  }

  async function parseLessonPdf(fileName, data) {
    const name = String(fileName || "");
    if (!name.toLowerCase().endsWith(".pdf")) throw new Error("Ders programı PDF olmalı.");
    const text = await Calendar.extractPdfText(data);
    if (!pdfHasReadableText(text)) {
      throw new Error("Bu PDF tarama gibi görünüyor. Metin okunamadı. Boş program kaydedilmedi.");
    }
    let teachers = [];
    let classSchedule = false;
    if (typeof Calendar.extractPdfLayout === "function") {
      const items = await Calendar.extractPdfLayout(data);
      classSchedule = looksLikeClassSchedule(items);
      teachers = classSchedule ? parseClassLayout(items) : parseLayout(items);
    }
    if (!teachers.length && !classSchedule) {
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
    mergeTeacherSchedule: mergeTeacherSchedule,
    matchTeacherName: matchTeacherName,
    foldName: foldName,
    pdfHasReadableText: pdfHasReadableText,
  };
});
