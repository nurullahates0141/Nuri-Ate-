(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NobetModel = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const WEEKDAYS = [
    { id: 1, name: "Pazartesi", short: "Pzt", header: "PAZARTESİ" },
    { id: 2, name: "Salı", short: "Sal", header: "SALI" },
    { id: 3, name: "Çarşamba", short: "Çar", header: "ÇARŞAMBA" },
    { id: 4, name: "Perşembe", short: "Per", header: "PERŞEMBE" },
    { id: 5, name: "Cuma", short: "Cum", header: "CUMA" },
  ];

  const MONTHS_TR_UPPER = [
    "OCAK", "ŞUBAT", "MART", "NİSAN", "MAYIS", "HAZİRAN",
    "TEMMUZ", "AĞUSTOS", "EYLÜL", "EKİM", "KASIM", "ARALIK",
  ];

  const SCHOOL_PLACES = [
    { id: "yer_idareci", name: "NÖBETÇİ İDARECİ", order: 0, section: "main", tone: "gray", role: "idareci" },
    { id: "yer_ana_sabah", name: "ANASINIFI SABAH", order: 1, section: "main", tone: "gray", role: "anasinifi_sabah" },
    { id: "yer_ana_oglen", name: "ANASINIFI ÖĞLEN", order: 2, section: "main", tone: "gray", role: "anasinifi_oglen" },
    { id: "yer_bahce_kapi", name: "BAHÇE KAPI", order: 3, section: "main", tone: "yellow", role: "ogretmen" },
    { id: "yer_bahce_ust", name: "BAHÇE ÜST", order: 4, section: "main", tone: "yellow", role: "ogretmen" },
    { id: "yer_kat_zemin", name: "KAT ZEMİN", order: 5, section: "main", tone: "yellow", role: "ogretmen" },
    { id: "yer_kat_1", name: "KAT 1", order: 6, section: "main", tone: "yellow", role: "ogretmen" },
    { id: "yer_kat_2", name: "KAT 2", order: 7, section: "main", tone: "yellow", role: "ogretmen" },
    { id: "yer_cikis_bahce_kapi", name: "BAHÇE KAPI", order: 8, section: "cikis", tone: "yellow", role: "cikis" },
    { id: "yer_cikis_kat_2", name: "KAT 2", order: 9, section: "cikis", tone: "yellow", role: "cikis" },
  ];

  const DEFAULT_INSTRUCTIONS = [
    "Öğretmenler nöbetlerini nöbet yönergesine uygun olarak tutarlar.",
    "Nöbet birinci ders girişinden 30 dakika önce başlar, son dersten 20 dakika sonra sona erer.",
    "7. ders saati bitimiyle alt tabloya göre ortaokul öğretmenleri nöbet görevlerini yerine getirir.",
    "Ana tablo ve ÇIKIŞ hücreleri dropdown: Havuz'daki uygun adlar (Hariç olmayan). Seçimi bu sayfada yapın.",
  ];

  function uid(prefix) {
    return (
      (prefix || "id") +
      "_" +
      Math.random().toString(36).slice(2, 8) +
      Date.now().toString(36).slice(-4)
    );
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function isoDate(date) {
    const d = date instanceof Date ? date : new Date(date);
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseIsoDate(value) {
    const [y, m, d] = String(value).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function mondayOf(date) {
    const d = date instanceof Date ? new Date(date.getTime()) : parseIsoDate(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function addDays(date, days) {
    const d = date instanceof Date ? new Date(date.getTime()) : parseIsoDate(date);
    d.setDate(d.getDate() + days);
    return d;
  }

  function formatTrDate(date) {
    const d = date instanceof Date ? date : parseIsoDate(date);
    return d.toLocaleDateString("tr-TR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  const WEEKDAY_NAMES_TR = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const MONTHS_TR = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
  ];

  function schoolYearLabel(weekStart) {
    const start = mondayOf(weekStart);
    const year = start.getFullYear();
    const month = start.getMonth() + 1;
    if (month >= 9) return year + "-" + (year + 1);
    return year - 1 + "-" + year;
  }

  function formatNowLabel(date) {
    const d = date instanceof Date ? date : new Date(date || Date.now());
    return (
      WEEKDAY_NAMES_TR[d.getDay()] +
      " " +
      d.getDate() +
      " " +
      MONTHS_TR[d.getMonth()] +
      " " +
      d.getFullYear() +
      " " +
      pad(d.getHours()) +
      ":" +
      pad(d.getMinutes()) +
      ":" +
      pad(d.getSeconds())
    );
  }

  function weekIsCreated(week) {
    return Boolean(week && ((week.assignments && week.assignments.length) || week.generatedAt));
  }

  function defaultDutyRules() {
    return {
      adminFirst: "FATMA KOÇ",
      adminSecond: "NURULLAH ATEŞ",
      adminAlternateDays: true,
      adminAlternateWeeks: true,
      morningNames: {
        1: "ESMANUR ÇALIŞKAN",
        2: "VİLDAN KILIÇ",
        3: "ZEYNEP B. EMREM",
        4: "ESMANUR ÇALIŞKAN",
        5: "VİLDAN KILIÇ",
      },
      morningRotate: false,
      afternoonNames: {
        1: "ESANUR EMREM",
        2: "ZEYNEP E. SEVİMLİ",
        3: "AYŞENUR Y. TURGUT",
        4: "ESANUR EMREM",
        5: "ZEYNEP E. SEVİMLİ",
      },
      afternoonRotate: true,
      placeOrder: ["BAHÇE KAPI", "BAHÇE ÜST", "KAT ZEMİN", "KAT 1", "KAT 2"],
      placeRotate: true,
      fixedDays: true,
      ciftDays: [2, 4, 5],
      ciftPlaceRotate: true,
      ciftRound: true,
      exitProximity: true,
      holidayEmpty: true,
      holidayKeepPlaces: true,
      fridayAutoWeek: true,
    };
  }

  function cleanRuleName(value, fallback) {
    const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    return text || fallback;
  }

  function normalizeDayNames(raw, fallback) {
    const source = raw && typeof raw === "object" ? raw : {};
    const names = {};
    for (let day = 1; day <= 5; day += 1) {
      names[day] = cleanRuleName(source[day] != null ? source[day] : source[String(day)], fallback[day]);
    }
    return names;
  }

  function normalizeDutyRules(raw) {
    const base = defaultDutyRules();
    if (!raw || typeof raw !== "object") return base;
    const ciftDays = Array.isArray(raw.ciftDays)
      ? raw.ciftDays.map(Number).filter(function (day, index, list) {
          return day >= 1 && day <= 5 && list.indexOf(day) === index;
        }).sort(function (a, b) { return a - b; })
      : base.ciftDays.slice();
    const placeOrder = Array.isArray(raw.placeOrder)
      ? raw.placeOrder.map(function (name) { return cleanRuleName(name, ""); }).filter(Boolean)
      : String(raw.placeOrder || "").split(/\n|,/).map(function (name) { return cleanRuleName(name, ""); }).filter(Boolean);
    return {
      adminFirst: cleanRuleName(raw.adminFirst, base.adminFirst),
      adminSecond: cleanRuleName(raw.adminSecond, base.adminSecond),
      adminAlternateDays: raw.adminAlternateDays !== false,
      adminAlternateWeeks: raw.adminAlternateWeeks !== false,
      morningNames: normalizeDayNames(raw.morningNames, base.morningNames),
      morningRotate: Boolean(raw.morningRotate),
      afternoonNames: normalizeDayNames(raw.afternoonNames, base.afternoonNames),
      afternoonRotate: raw.afternoonRotate !== false,
      placeOrder: placeOrder.length ? placeOrder : base.placeOrder.slice(),
      placeRotate: raw.placeRotate !== false,
      fixedDays: raw.fixedDays !== false,
      ciftDays: ciftDays.length ? ciftDays : base.ciftDays.slice(),
      ciftPlaceRotate: raw.ciftPlaceRotate !== false,
      ciftRound: raw.ciftRound !== false,
      exitProximity: raw.exitProximity !== false,
      holidayEmpty: raw.holidayEmpty !== false,
      holidayKeepPlaces: raw.holidayKeepPlaces !== false,
      fridayAutoWeek: raw.fridayAutoWeek !== false,
    };
  }

  function dutyRulesOf(state) {
    return normalizeDutyRules(state && state.dutyRules);
  }

  function holidayBlocksDuty(weekStart, weekday, state) {
    if (!dutyRulesOf(state).holidayEmpty) return false;
    return isHolidayWeekday(weekStart, weekday, state);
  }

  function weeksDueForAutoCreate(state, today) {
    if (!dutyRulesOf(state).fridayAutoWeek) return [];
    const weeks = (state && state.weeks) || {};
    const created = Object.keys(weeks).filter(function (key) { return weekIsCreated(weeks[key]); }).sort();
    if (!created.length) return [];
    const todayIso = typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : isoDate(today || new Date());
    const due = [];
    let last = created[created.length - 1];
    for (let guard = 0; guard < 60; guard += 1) {
      const friday = isoDate(addDays(mondayOf(last), 4));
      if (friday > todayIso) break;
      const next = isoDate(addDays(mondayOf(last), 7));
      if (weekIsCreated(weeks[next]) || due.indexOf(next) >= 0) {
        last = next;
        continue;
      }
      due.push(next);
      last = next;
    }
    return due;
  }

  function monthTabLabel(weekStart) {
    const start = mondayOf(weekStart);
    return MONTHS_TR[start.getMonth()] + " " + start.getFullYear();
  }

  function monthTabKey(weekStart) {
    const start = mondayOf(weekStart);
    return start.getFullYear() + "-" + String(start.getMonth() + 1).padStart(2, "0");
  }

  function weekLabel(weekStart) {
    const start = mondayOf(weekStart);
    const end = addDays(start, 4);
    return formatTrDate(start) + " – " + formatTrDate(end);
  }

  function sheetWeekLabel(weekStart) {
    const start = mondayOf(weekStart);
    const end = addDays(start, 4);
    const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
    if (sameMonth) {
      return start.getDate() + " - " + end.getDate() + " " + MONTHS_TR_UPPER[start.getMonth()] + " " + start.getFullYear();
    }
    return (
      start.getDate() +
      " " +
      MONTHS_TR_UPPER[start.getMonth()] +
      " - " +
      end.getDate() +
      " " +
      MONTHS_TR_UPPER[end.getMonth()] +
      " " +
      end.getFullYear()
    );
  }

  function defaultPlaces() {
    return SCHOOL_PLACES.map(function (p) {
      return {
        id: p.id,
        name: p.name,
        order: p.order,
        section: p.section,
        tone: p.tone,
        role: p.role,
      };
    });
  }

  function emptyState() {
    const now = new Date().toISOString();
    return {
      schemaVersion: 2,
      revision: 1,
      updatedAt: now,
      schoolName: "Okul Nöbet Çizelgesi",
      principalName: "Oktay ŞİRİN",
      principalTitle: "Okul Müdürü",
      instructions: DEFAULT_INSTRUCTIONS.slice(),
      teachers: [],
      places: defaultPlaces(),
      placePins: {},
      dayPins: {},
      weeks: {},
      currentWeekStart: isoDate(mondayOf(new Date())),
      workCalendar: null,
      dutyRules: defaultDutyRules(),
      lessonSchedules: {},
    };
  }

  function emptyConfig() {
    return {
      workerUrl: "",
      syncKey: "",
      syncToken: "",
      lastSyncedAt: null,
      lastRemoteRevision: 0,
      lastSyncStatus: "Kapalı — yalnızca bu bilgisayar",
    };
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function isLegacyPlaces(places) {
    if (!Array.isArray(places) || !places.length) return true;
    const names = places.map(function (p) { return p.name; }).join("|");
    return names === "Bahçe|Giriş|Koridor|Kantin";
  }

  function inferGroup(name, group) {
    const upper = String(name || "").toLocaleUpperCase("tr");
    if (group === "anasinifi_sabah" || group === "anasinifi_oglen" || group === "idareci" || group === "ogretmen") {
      return group;
    }
    if (["ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ", "ZEYNEP B. EMREM"].indexOf(upper) >= 0) return "anasinifi_sabah";
    if (["ESANUR EMREM", "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT"].indexOf(upper) >= 0) return "anasinifi_oglen";
    if (group === "anasinifi") return "anasinifi_sabah";
    return group || "ogretmen";
  }

  function normalizeTeacher(t) {
    const name = String(t.name || "").trim();
    return {
      id: t.id || uid("ogr"),
      name: name,
      branch: String(t.branch || "").trim(),
      active: t.active !== false,
      excluded: Boolean(t.excluded),
      group: inferGroup(name, t.group),
      ortaokul: t.ortaokul === true || t.ortaokul === false ? Boolean(t.ortaokul) : inferOrtaokul(name),
    };
  }

  const SAMPLE_ORTAOKUL = [
    "SEMİH TEMEL",
    "HABİBE BAKAN",
    "TOLGA UÇAR",
    "TUĞBA GÜNEŞ",
    "TUĞBA SAY",
    "ELİF HOROZ",
    "KÜBRA ÇETİN",
    "TARIK B. ÇALIKOĞLU",
    "FATMA A. YAYLA",
  ];

  function inferOrtaokul(name) {
    return SAMPLE_ORTAOKUL.indexOf(String(name || "").toLocaleUpperCase("tr")) >= 0;
  }

  function normalizePlace(p, index) {
    const fallback = SCHOOL_PLACES[index] || {};
    return {
      id: p.id || uid("yer"),
      name: String(p.name || "").trim() || "Yer " + (index + 1),
      order: Number.isFinite(p.order) ? p.order : index,
      section: p.section || fallback.section || "main",
      tone: p.tone || fallback.tone || (index < 3 ? "gray" : "yellow"),
      role: p.id === "yer_idareci"
        ? "idareci"
        : p.id === "yer_ana_sabah"
          ? "anasinifi_sabah"
          : p.id === "yer_ana_oglen"
            ? "anasinifi_oglen"
            : p.role === "anasinifi"
              ? (fallback.role || "anasinifi_sabah")
              : (p.role || fallback.role || "ogretmen"),
    };
  }

  function dedupeTeachers(state) {
    const keptById = {};
    const keptByName = {};
    const remap = {};
    const teachers = [];
    (state.teachers || []).forEach(function (teacher) {
      const nameKey = String(teacher.name || "").toLocaleUpperCase("tr");
      const existing = keptById[teacher.id] || keptByName[nameKey];
      if (existing) {
        remap[teacher.id] = existing.id;
        if (!existing.branch && teacher.branch) existing.branch = teacher.branch;
        if (teacher.ortaokul) existing.ortaokul = true;
        return;
      }
      keptById[teacher.id] = teacher;
      keptByName[nameKey] = teacher;
      teachers.push(teacher);
    });
    state.teachers = teachers;

    function remapPins(pins) {
      const next = {};
      Object.keys(pins || {}).forEach(function (id) {
        const target = remap[id] || id;
        if (next[target] == null) next[target] = pins[id];
      });
      return next;
    }
    state.placePins = remapPins(state.placePins);
    state.dayPins = remapPins(state.dayPins);
    Object.keys(state.weeks || {}).forEach(function (key) {
      const week = state.weeks[key];
      if (!week || !Array.isArray(week.assignments)) return;
      week.assignments.forEach(function (assignment) {
        if (assignment && remap[assignment.teacherId]) assignment.teacherId = remap[assignment.teacherId];
      });
    });
  }

  function normalizeState(raw) {
    const base = emptyState();
    if (!raw || typeof raw !== "object") return base;
    const state = Object.assign(base, clone(raw));
    state.schemaVersion = 2;
    state.teachers = Array.isArray(state.teachers) ? state.teachers.map(normalizeTeacher).filter(function (t) { return t.name; }) : [];
    if (isLegacyPlaces(state.places) && !state.teachers.length) {
      state.places = defaultPlaces();
    } else {
      state.places = Array.isArray(state.places) && state.places.length
        ? state.places.map(normalizePlace)
        : defaultPlaces();
    }
    state.placePins = state.placePins && typeof state.placePins === "object" ? state.placePins : {};
    state.dayPins = state.dayPins && typeof state.dayPins === "object" ? state.dayPins : {};
    state.sampleDayPinsApplied = Boolean(state.sampleDayPinsApplied);
    state.weeks = state.weeks && typeof state.weeks === "object" ? state.weeks : {};
    state.workCalendar = normalizeWorkCalendar(state.workCalendar);
    state.dutyRules = normalizeDutyRules(state.dutyRules);
    state.lessonSchedules = normalizeLessonSchedules(state.lessonSchedules, state.teachers);
    Object.keys(state.weeks).forEach(function (key) {
      const week = state.weeks[key] || {};
      week.weekStart = week.weekStart || key;
      week.assignments = Array.isArray(week.assignments) ? week.assignments.map(function (a) {
        return {
          weekday: Number(a.weekday),
          placeId: a.placeId,
          teacherId: a.teacherId,
          red: Boolean(a.red),
        };
      }) : [];
      week.warnings = Array.isArray(week.warnings) ? week.warnings : [];
      week.ciftPlaces = week.ciftPlaces && typeof week.ciftPlaces === "object" ? week.ciftPlaces : {};
      if (!Object.keys(week.ciftPlaces).length) {
        week.assignments.forEach(function (a) {
          if (a.red && !isCiftExemptPlaceId(state, a.placeId)) week.ciftPlaces[a.weekday + ":" + a.placeId] = true;
        });
      }
      Object.keys(week.ciftPlaces).forEach(function (cellKey) {
        const placeId = String(cellKey).split(":")[1] || "";
        if (isCiftExemptPlaceId(state, placeId)) delete week.ciftPlaces[cellKey];
      });
      week.assignments.forEach(function (a) {
        const place = placeById(state, a.placeId);
        const cikis = a.placeId === "yer_cikis_bahce_kapi" || a.placeId === "yer_cikis_kat_2" || (place && place.section === "cikis");
        if (isCiftExemptPlaceId(state, a.placeId) && !cikis) a.red = false;
      });
      week.keepSampleExits = key === "2026-12-21" && week.generatedAt === "2026-12-21T08:00:00.000Z";
      state.weeks[key] = week;
    });
    state.principalName = String(state.principalName || "Oktay ŞİRİN");
    state.principalTitle = String(state.principalTitle || "Okul Müdürü");
    state.instructions = Array.isArray(state.instructions) && state.instructions.length
      ? state.instructions
      : DEFAULT_INSTRUCTIONS.slice();
    if (state.instructions[0] === "Deneme görev notu.") {
      state.instructions[0] = DEFAULT_INSTRUCTIONS[0];
    }
    if (!state.currentWeekStart) {
      state.currentWeekStart = isoDate(mondayOf(new Date()));
    }
    dedupeTeachers(state);
    if (state.weeks["2026-12-21"]) {
      state.baseWeekRulesApplied = true;
      state.baseWeekUserListApplied = true;
      state.baseWeekListRestored = true;
    }
    if (!state.placePinsUserOwned) {
      state.placePins = {};
      state.placePinsUserOwned = true;
    }
    if (!state.sampleDayPinsApplied && state.weeks["2026-12-21"]) {
      const pins = sampleOrdinaryDayPins(state);
      Object.keys(pins).forEach(function (teacherId) {
        if (!state.dayPins[teacherId]) state.dayPins[teacherId] = pins[teacherId];
      });
      state.sampleDayPinsApplied = true;
    }
    return state;
  }

  function touch(state) {
    state.updatedAt = new Date().toISOString();
    state.revision = (Number(state.revision) || 0) + 1;
    return state;
  }

  function teacherById(state, id) {
    return state.teachers.find(function (t) { return t.id === id; }) || null;
  }

  function placeById(state, id) {
    return state.places.find(function (p) { return p.id === id; }) || null;
  }

  function isCiftExemptPlace(place) {
    if (!place) return false;
    return (
      place.id === "yer_idareci" ||
      place.id === "yer_ana_sabah" ||
      place.id === "yer_ana_oglen" ||
      place.role === "idareci" ||
      place.role === "anasinifi_sabah" ||
      place.role === "anasinifi_oglen" ||
      place.role === "cikis" ||
      place.section === "cikis"
    );
  }

  function isCiftExemptPlaceId(state, placeId) {
    if (placeId === "yer_idareci" || placeId === "yer_ana_sabah" || placeId === "yer_ana_oglen") return true;
    if (placeId === "yer_cikis_bahce_kapi" || placeId === "yer_cikis_kat_2") return true;
    return isCiftExemptPlace(state ? placeById(state, placeId) : null);
  }

  function dateForWeekday(weekStart, weekday) {
    return isoDate(addDays(mondayOf(weekStart), Number(weekday) - 1));
  }

  const RELIGIOUS_FULL_HOLIDAYS = {
    2026: ["2026-03-20", "2026-03-21", "2026-03-22", "2026-05-27", "2026-05-28", "2026-05-29", "2026-05-30"],
    2027: ["2027-03-09", "2027-03-10", "2027-03-11", "2027-05-16", "2027-05-17", "2027-05-18", "2027-05-19"],
    2028: ["2028-02-26", "2028-02-27", "2028-02-28", "2028-05-05", "2028-05-06", "2028-05-07", "2028-05-08"],
  };

  function calendarClosedDates(state) {
    const calendar = state && state.workCalendar;
    if (!calendar || !Array.isArray(calendar.closedDates) || !calendar.closedDates.length) return null;
    return calendar.closedDates;
  }

  function isOfficialHoliday(iso, state) {
    const value = String(iso || "");
    const closed = calendarClosedDates(state);
    if (closed) return closed.indexOf(value) >= 0;
    const parts = value.split("-").map(Number);
    const year = parts[0];
    const month = parts[1];
    const day = parts[2];
    if (!year || !month || !day) return false;
    if (month === 1 && day === 1) return true;
    if (month === 4 && day === 23) return true;
    if (month === 5 && day === 1) return true;
    if (month === 5 && day === 19) return true;
    if (month === 7 && day === 15) return true;
    if (month === 8 && day === 30) return true;
    if (month === 10 && day === 29) return true;
    const religious = RELIGIOUS_FULL_HOLIDAYS[year] || [];
    return religious.indexOf(value) >= 0;
  }

  function isHolidayWeekday(weekStart, weekday, state) {
    return isOfficialHoliday(dateForWeekday(weekStart, weekday), state);
  }

  function normalizeDayList(raw) {
    const list = Array.isArray(raw) ? raw : [];
    const days = [];
    list.forEach(function (day) {
      const value = Number(day);
      if (value >= 1 && value <= 5 && days.indexOf(value) < 0) days.push(value);
    });
    return days.sort(function (a, b) { return a - b; });
  }

  function normalizeLessonSchedules(raw, teachers) {
    const source = raw && typeof raw === "object" ? raw : {};
    const ids = {};
    (teachers || []).forEach(function (teacher) { ids[teacher.id] = true; });
    const schedules = {};
    Object.keys(source).forEach(function (teacherId) {
      if (!ids[teacherId]) return;
      const item = source[teacherId];
      if (!item || typeof item !== "object") return;
      const slots = Array.isArray(item.slots)
        ? item.slots.map(function (slot) {
            const weekday = Number(slot && slot.weekday);
            if (weekday < 1 || weekday > 5) return null;
            const next = {
              weekday: weekday,
              time: String((slot && slot.time) || "").trim(),
              text: String((slot && slot.text) || "").trim(),
            };
            const source = String((slot && slot.source) || "").trim();
            if (source) next.source = source;
            return next;
          }).filter(Boolean)
        : [];
      schedules[teacherId] = {
        fileName: String(item.fileName || "").trim(),
        fileNames: Array.isArray(item.fileNames) ? item.fileNames.map(function (name) { return String(name || "").trim(); }).filter(Boolean) : [],
        slots: slots,
        suggestedDays: normalizeDayList(item.suggestedDays),
        suitableDays: normalizeDayList(item.suitableDays),
        daysRead: Boolean(item.daysRead),
        hoursRead: Boolean(item.hoursRead),
        saved: Boolean(item.saved),
      };
    });
    return schedules;
  }

  function teacherSuitableOnDay(state, teacherId, weekday) {
    const schedules = (state && state.lessonSchedules) || {};
    const record = schedules[teacherId];
    if (!record || !record.saved) return true;
    return (record.suitableDays || []).indexOf(Number(weekday)) >= 0;
  }

  function normalizeWorkCalendar(raw) {
    if (!raw || typeof raw !== "object") return null;
    const closedDates = [];
    const seenDates = {};
    (Array.isArray(raw.closedDates) ? raw.closedDates : []).forEach(function (item) {
      const day = String(item || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || seenDates[day]) return;
      seenDates[day] = true;
      closedDates.push(day);
    });
    if (!closedDates.length) return null;
    const entries = [];
    const seenEntries = {};
    (Array.isArray(raw.entries) ? raw.entries : []).forEach(function (entry) {
      if (!entry) return;
      const key = String(entry.kind || "") + "|" + String(entry.start || "") + "|" + String(entry.end || "");
      if (seenEntries[key]) return;
      seenEntries[key] = true;
      entries.push(entry);
    });
    return {
      fileName: String(raw.fileName || ""),
      entries: entries,
      closedDates: closedDates,
      kinds: raw.kinds && typeof raw.kinds === "object" ? raw.kinds : {},
    };
  }

  function cellKey(weekday, placeId) {
    return weekday + ":" + placeId;
  }

  function placeLabel(place) {
    if (!place) return "?";
    return (place.section === "cikis" ? "ÇIKIŞ · " : "") + place.name;
  }

  function weekdayName(id) {
    const found = WEEKDAYS.find(function (d) { return d.id === Number(id); });
    return found ? found.name : "";
  }

  function poolTeachers(state) {
    return (state.teachers || []).filter(function (t) {
      return t.active && !t.excluded;
    });
  }

  function placesBySection(state, section) {
    return (state.places || [])
      .filter(function (p) { return (p.section || "main") === section; })
      .slice()
      .sort(function (a, b) { return a.order - b.order; });
  }

  function slugName(name) {
    return String(name)
      .toLocaleLowerCase("tr")
      .replace(/[^a-z0-9çğıöşü]+/gi, "_")
      .replace(/^_|_$/g, "");
  }

  function sampleState() {
    const state = emptyState();
    state.schoolName = "Okul Nöbet Çizelgesi";
    state.principalName = "Oktay ŞİRİN";
    state.principalTitle = "Okul Müdürü";
    state.currentWeekStart = "2026-12-21";

    const roster = [
      ["FATMA KOÇ", "idareci"],
      ["NURULLAH ATEŞ", "idareci"],
      ["ESMANUR ÇALIŞKAN", "anasinifi_sabah"],
      ["VİLDAN KILIÇ", "anasinifi_sabah"],
      ["ZEYNEP B. EMREM", "anasinifi_sabah"],
      ["ESANUR EMREM", "anasinifi_oglen"],
      ["ZEYNEP E. SEVİMLİ", "anasinifi_oglen"],
      ["AYŞENUR Y. TURGUT", "anasinifi_oglen"],
      ["ÖMER TAN", "ogretmen"],
      ["SİBEL YILDIZ", "ogretmen"],
      ["BÜŞRA ÇELTİK", "ogretmen"],
      ["MELİKE AKYILDIZ", "ogretmen"],
      ["TUĞBA SAY", "ogretmen"],
      ["SEMİH TEMEL", "ogretmen"],
      ["HABİBE BAKAN", "ogretmen"],
      ["TOLGA UÇAR", "ogretmen"],
      ["M. GAMZE SÜRÜCÜ", "ogretmen"],
      ["İREM ATABEK", "ogretmen"],
      ["ELİF HOROZ", "ogretmen"],
      ["YAKUP CİĞERLİ", "ogretmen"],
      ["ÖZGÜ GÜNGÖR", "ogretmen"],
      ["TARIK B. ÇALIKOĞLU", "ogretmen"],
      ["ŞEYDA A. HAVA", "ogretmen"],
      ["KÜBRA S. GÜLEŞ", "ogretmen"],
      ["KÜBRA ÇETİN", "ogretmen"],
      ["EDA TÜRK", "ogretmen"],
      ["FATMA A. YAYLA", "ogretmen"],
      ["DERYA EREKLİ", "ogretmen"],
      ["TUĞBA GÜNEŞ", "ogretmen"],
      ["BAHRİYE YAŞAR", "ogretmen"],
    ];

    state.teachers = roster.map(function (pair) {
      return {
        id: "ogr_" + slugName(pair[0]),
        name: pair[0],
        branch: pair[1] === "idareci" ? "İdare" : pair[1] === "anasinifi_sabah" ? "Anasınıfı Sabah" : pair[1] === "anasinifi_oglen" ? "Anasınıfı Öğlen" : "",
        active: true,
        excluded: false,
        group: pair[1],
        ortaokul: inferOrtaokul(pair[0]),
      };
    });

    const byName = {};
    state.teachers.forEach(function (t) { byName[t.name] = t.id; });

    function cell(placeId, names) {
      return names.map(function (entry, index) {
        const red = typeof entry === "object";
        const name = red ? entry.name : entry;
        if (!name) return null;
        return {
          weekday: index + 1,
          placeId: placeId,
          teacherId: byName[name],
          red: red,
        };
      }).filter(Boolean);
    }

    const assignments = []
      .concat(cell("yer_idareci", ["FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ"]))
      .concat(cell("yer_ana_sabah", ["ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ", "ZEYNEP B. EMREM", "ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ"]))
      .concat(cell("yer_ana_oglen", ["ESANUR EMREM", "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT", "ESANUR EMREM", "ZEYNEP E. SEVİMLİ"]))
      .concat(cell("yer_bahce_kapi", ["ÖMER TAN", "SİBEL YILDIZ", "BÜŞRA ÇELTİK", "MELİKE AKYILDIZ", ""]))
      .concat(cell("yer_bahce_ust", ["SEMİH TEMEL", "", "TOLGA UÇAR", "M. GAMZE SÜRÜCÜ", "İREM ATABEK"]))
      .concat(cell("yer_kat_zemin", ["ELİF HOROZ", "YAKUP CİĞERLİ", "ÖZGÜ GÜNGÖR", "", "HABİBE BAKAN"]))
      .concat(cell("yer_kat_1", ["ŞEYDA A. HAVA", "KÜBRA S. GÜLEŞ", "KÜBRA ÇETİN", "EDA TÜRK", "FATMA A. YAYLA"]))
      .concat(cell("yer_kat_2", ["TARIK B. ÇALIKOĞLU", "TUĞBA SAY", "DERYA EREKLİ", "TUĞBA GÜNEŞ", "BAHRİYE YAŞAR"]))
      .concat(cell("yer_cikis_bahce_kapi", ["SEMİH TEMEL", "", "TOLGA UÇAR", "TUĞBA GÜNEŞ", ""]))
      .concat(cell("yer_cikis_kat_2", ["ELİF HOROZ", "TUĞBA SAY", "KÜBRA ÇETİN", "", "FATMA A. YAYLA"]));

    const ciftPlaces = {
      "2:yer_bahce_ust": true,
      "4:yer_kat_zemin": true,
      "5:yer_bahce_kapi": true,
    };
    state.weeks["2026-12-21"] = {
      weekStart: "2026-12-21",
      generatedAt: "2026-12-21T08:00:00.000Z",
      assignments: assignments,
      warnings: [],
      ciftPlaces: ciftPlaces,
      keepSampleExits: true,
    };
    state.placePins = {};
    state.dayPins = sampleOrdinaryDayPins(state);
    state.sampleDayPinsApplied = true;
    state.baseWeekRulesApplied = true;
    state.baseWeekUserListApplied = true;
    state.baseWeekListRestored = true;
    state.placePinsUserOwned = true;
    return state;
  }

  function sampleOrdinaryDayPins(state) {
    const week = state && state.weeks && state.weeks["2026-12-21"];
    const pins = {};
    if (!week) return pins;
    (week.assignments || []).forEach(function (assignment) {
      if (!assignment || assignment.red || !assignment.teacherId) return;
      const place = placeById(state, assignment.placeId);
      if (!place || place.section === "cikis") return;
      if (place.role === "idareci" || place.role === "anasinifi_sabah" || place.role === "anasinifi_oglen") return;
      if (!pins[assignment.teacherId]) pins[assignment.teacherId] = Number(assignment.weekday);
    });
    return pins;
  }

  function publicSyncPayload(state) {
    const copy = clone(state);
    delete copy.sync;
    return copy;
  }

  return {
    WEEKDAYS: WEEKDAYS,
    SCHOOL_PLACES: SCHOOL_PLACES,
    DEFAULT_INSTRUCTIONS: DEFAULT_INSTRUCTIONS,
    uid: uid,
    isoDate: isoDate,
    parseIsoDate: parseIsoDate,
    mondayOf: mondayOf,
    addDays: addDays,
    formatTrDate: formatTrDate,
    schoolYearLabel: schoolYearLabel,
    formatNowLabel: formatNowLabel,
    weeksDueForAutoCreate: weeksDueForAutoCreate,
    defaultDutyRules: defaultDutyRules,
    normalizeDutyRules: normalizeDutyRules,
    dutyRulesOf: dutyRulesOf,
    holidayBlocksDuty: holidayBlocksDuty,
    monthTabLabel: monthTabLabel,
    monthTabKey: monthTabKey,
    weekLabel: weekLabel,
    sheetWeekLabel: sheetWeekLabel,
    emptyState: emptyState,
    emptyConfig: emptyConfig,
    clone: clone,
    normalizeState: normalizeState,
    touch: touch,
    teacherById: teacherById,
    placeById: placeById,
    isCiftExemptPlace: isCiftExemptPlace,
    isCiftExemptPlaceId: isCiftExemptPlaceId,
    weekdayName: weekdayName,
    placeLabel: placeLabel,
    dateForWeekday: dateForWeekday,
    isOfficialHoliday: isOfficialHoliday,
    isHolidayWeekday: isHolidayWeekday,
    normalizeWorkCalendar: normalizeWorkCalendar,
    normalizeLessonSchedules: normalizeLessonSchedules,
    teacherSuitableOnDay: teacherSuitableOnDay,
    cellKey: cellKey,
    poolTeachers: poolTeachers,
    placesBySection: placesBySection,
    sampleState: sampleState,
    sampleOrdinaryDayPins: sampleOrdinaryDayPins,
    publicSyncPayload: publicSyncPayload,
    defaultPlaces: defaultPlaces,
    inferOrtaokul: inferOrtaokul,
  };
});
