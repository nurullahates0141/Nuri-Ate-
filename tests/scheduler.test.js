const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../src/model");
const Scheduler = require("../src/scheduler");
const Calendar = require("../src/calendar");
const zlib = require("zlib");

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipDeflate(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  files.forEach((file) => {
    const name = Buffer.from(file.name);
    const raw = Buffer.from(file.data);
    const packed = zlib.deflateRawSync(raw);
    const local = Buffer.alloc(30 + name.length + packed.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    packed.copy(local, 30 + name.length);
    locals.push(local);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length;
  });
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat(centrals).concat([end]));
}

function buildCalendarXlsx(rows) {
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, colIndex) => {
      const ref = String.fromCharCode(65 + colIndex) + (rowIndex + 1);
      return '<c r="' + ref + '" t="inlineStr"><is><t>' + String(value).replace(/&/g, "&amp;") + "</t></is></c>";
    }).join("");
    return '<row r="' + (rowIndex + 1) + '">' + cells + "</row>";
  }).join("");
  return zipDeflate([
    { name: "[Content_Types].xml", data: '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>' },
    { name: "xl/workbook.xml", data: '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet name="Takvim" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: "xl/worksheets/sheet1.xml", data: '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheetRows + "</sheetData></worksheet>" },
  ]);
}

function withTeachers(count) {
  const state = Model.emptyState();
  for (let i = 0; i < count; i += 1) {
    state.teachers.push({
      id: "t" + i,
      name: "Öğretmen " + String(i + 1).padStart(2, "0"),
      branch: "Branş",
      active: true,
      excluded: false,
      group: "ogretmen",
    });
  }
  return state;
}

describe("nöbet çizelgesi üretici", () => {
  it("yer sabitlemesini uygular", () => {
    const state = withTeachers(20);
    state.placePins.t0 = "yer_bahce_kapi";
    const result = Scheduler.generateWeek(state, state.currentWeekStart);
    const duties = result.assignments.filter((a) => a.teacherId === "t0" && a.placeId !== "yer_cikis_bahce_kapi" && a.placeId !== "yer_cikis_kat_2");
    assert.ok(duties.length >= 1);
    duties.forEach((d) => assert.equal(d.placeId, "yer_bahce_kapi"));
  });

  it("gün sabitlemesini uygular", () => {
    const state = withTeachers(20);
    state.dayPins.t1 = 1;
    const result = Scheduler.generateWeek(state, state.currentWeekStart);
    const duties = result.assignments.filter((a) => a.teacherId === "t1");
    assert.ok(duties.some((d) => d.weekday === 1));
  });

  it("hem yer hem gün sabitlemesini birlikte uygular", () => {
    const state = withTeachers(20);
    state.placePins.t2 = "yer_kat_1";
    state.dayPins.t2 = 3;
    const result = Scheduler.generateWeek(state, state.currentWeekStart);
    const duties = result.assignments.filter((a) => a.teacherId === "t2" && a.placeId === "yer_kat_1");
    assert.ok(duties.some((d) => d.weekday === 3 && d.placeId === "yer_kat_1"));
  });

  it("örnek listedeki olağan günleri sabitler ve kırmızı yazımı saymaz", () => {
    const state = Model.normalizeState(Model.sampleState());
    const expected = {
      "ÖMER TAN": 1,
      "SEMİH TEMEL": 1,
      "ELİF HOROZ": 1,
      "ŞEYDA A. HAVA": 1,
      "TARIK B. ÇALIKOĞLU": 1,
      "SİBEL YILDIZ": 2,
      "YAKUP CİĞERLİ": 2,
      "KÜBRA S. GÜLEŞ": 2,
      "TUĞBA SAY": 2,
      "BÜŞRA ÇELTİK": 3,
      "TOLGA UÇAR": 3,
      "ÖZGÜ GÜNGÖR": 3,
      "KÜBRA ÇETİN": 3,
      "DERYA EREKLİ": 3,
      "MELİKE AKYILDIZ": 4,
      "M. GAMZE SÜRÜCÜ": 4,
      "EDA TÜRK": 4,
      "TUĞBA GÜNEŞ": 4,
      "İREM ATABEK": 5,
      "HABİBE BAKAN": 5,
      "FATMA A. YAYLA": 5,
      "BAHRİYE YAŞAR": 5,
    };
    Object.keys(expected).forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      assert.equal(Number(state.dayPins[teacher.id]), expected[name]);
      assert.equal(state.placePins[teacher.id], undefined);
    });
    assert.equal(Object.keys(state.dayPins).length, 22);
    const sample = state.weeks["2026-12-21"];
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    Object.keys(expected).forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      const duty = generated.assignments.find((item) => item.teacherId === teacher.id && mainPlaces.includes(item.placeId));
      if (Model.isHolidayWeekday("2026-12-28", expected[name])) {
        assert.equal(duty, undefined);
        return;
      }
      assert.ok(duty);
      assert.equal(duty.weekday, expected[name]);
    });
    assert.equal(sample.assignments.length, 44);
    assert.equal(Object.keys(state.placePins).length, 0);
    const habibeSample = sample.assignments.find((item) => item.weekday === 5 && item.placeId === "yer_kat_zemin");
    assert.equal(state.teachers.find((item) => item.id === habibeSample.teacherId).name, "HABİBE BAKAN");
  });

  it("örnek hafta ızgarasını ve çift nöbet hücrelerini yükler", () => {
    const state = Model.sampleState();
    assert.equal(state.currentWeekStart, "2026-12-21");
    assert.equal(Model.sheetWeekLabel(state.currentWeekStart), "21 - 25 ARALIK 2026");
    const week = state.weeks["2026-12-21"];
    assert.equal(week.assignments.length, 44);
    assert.equal(Object.keys(week.ciftPlaces).length, 3);
    const names = state.teachers.map((t) => t.name);
    assert.ok(names.includes("NURULLAH ATEŞ"));
    assert.ok(names.includes("TUĞBA SAY"));
    const fridayGate = week.assignments.find((a) => a.placeId === "yer_bahce_kapi" && a.weekday === 5);
    assert.equal(fridayGate, undefined);
    assert.equal(Scheduler.isCiftCell(week, 5, "yer_bahce_kapi"), true);
    const dirty = Model.sampleState();
    const irem = dirty.teachers.find((teacher) => teacher.name === "İREM ATABEK");
    const tugba = dirty.teachers.find((teacher) => teacher.name === "TUĞBA SAY");
    dirty.weeks["2026-12-21"].assignments.push({ weekday: 5, placeId: "yer_bahce_kapi", teacherId: irem.id, red: false });
    dirty.weeks["2026-12-21"].assignments.push({ weekday: 2, placeId: "yer_bahce_ust", teacherId: tugba.id, red: true });
    dirty.baseWeekListRestored = false;
    const restored = Model.normalizeState(dirty);
    assert.equal(restored.weeks["2026-12-21"].assignments.some((item) => item.weekday === 5 && item.placeId === "yer_bahce_kapi" && item.teacherId === irem.id), true);
    assert.equal(restored.weeks["2026-12-21"].assignments.some((item) => item.weekday === 2 && item.placeId === "yer_bahce_ust" && item.teacherId === tugba.id), true);
    const restoredIrem = restored.weeks["2026-12-21"].assignments.find((item) => item.weekday === 5 && item.placeId === "yer_bahce_ust");
    assert.equal(restored.teachers.find((teacher) => teacher.id === restoredIrem.teacherId).name, "İREM ATABEK");
    function exitName(weekday, placeId) {
      const assignment = state.weeks["2026-12-21"].assignments.find((a) => a.weekday === weekday && a.placeId === placeId);
      return assignment ? state.teachers.find((t) => t.id === assignment.teacherId).name : "";
    }
    assert.equal(exitName(1, "yer_cikis_bahce_kapi"), "SEMİH TEMEL");
    assert.equal(exitName(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    assert.equal(exitName(2, "yer_cikis_bahce_kapi"), "");
    assert.equal(exitName(2, "yer_cikis_kat_2"), "TUĞBA SAY");
    assert.equal(exitName(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");
    assert.equal(exitName(4, "yer_cikis_kat_2"), "");
    assert.equal(exitName(5, "yer_cikis_bahce_kapi"), "");
    assert.equal(exitName(5, "yer_cikis_kat_2"), "FATMA A. YAYLA");
    assert.equal(Scheduler.isCiftCell(week, 2, "yer_cikis_bahce_kapi", state), false);
    assert.equal(Scheduler.isCiftCell(week, 4, "yer_cikis_kat_2", state), false);
    assert.equal(state.instructions[0], "Öğretmenler nöbetlerini nöbet yönergesine uygun olarak tutarlar.");
    Scheduler.refreshCikis(state, "2026-12-21");
    assert.equal(exitName(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    assert.equal(exitName(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");
    assert.equal(exitName(4, "yer_cikis_kat_2"), "");
    assert.equal(exitName(5, "yer_cikis_bahce_kapi"), "");
  });

  it("nöbetçi idareci sırasını haftadan haftaya ters çevirir", () => {
    const state = Model.sampleState();
    const first = Scheduler.generateWeek(state, "2026-12-21");
    const firstRow = [1, 2, 3, 4, 5].map((day) => {
      const assignment = first.assignments.find((a) => a.placeId === "yer_idareci" && a.weekday === day);
      return state.teachers.find((t) => t.id === assignment.teacherId).name;
    });
    assert.deepEqual(firstRow, ["FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ"]);

    state.weeks["2026-12-21"] = {
      weekStart: "2026-12-21",
      assignments: first.assignments,
      warnings: first.warnings,
      ciftPlaces: {},
    };
    const second = Scheduler.generateWeek(state, "2026-12-28");
    const secondRow = [1, 2, 3, 4, 5].map((day) => {
      const assignment = second.assignments.find((a) => a.placeId === "yer_idareci" && a.weekday === day);
      return assignment ? state.teachers.find((t) => t.id === assignment.teacherId).name : "";
    });
    assert.deepEqual(secondRow, ["NURULLAH ATEŞ", "FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ", ""]);

    state.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      assignments: second.assignments,
      warnings: second.warnings,
      ciftPlaces: {},
    };
    const third = Scheduler.generateWeek(state, "2027-01-04");
    const thirdRow = [1, 2, 3, 4, 5].map((day) => {
      const assignment = third.assignments.find((a) => a.placeId === "yer_idareci" && a.weekday === day);
      return state.teachers.find((t) => t.id === assignment.teacherId).name;
    });
    assert.deepEqual(thirdRow, ["FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ"]);
  });

  it("anasınıfı sabah sabit kalır, öğlen listedeki sırayla kesintisiz döner", () => {
    const state = Model.sampleState();
    const first = Scheduler.generateWeek(state, "2026-12-21");
    function row(result, placeId) {
      return [1, 2, 3, 4, 5].map((day) => {
        const assignment = result.assignments.find((a) => a.placeId === placeId && a.weekday === day);
        return assignment ? state.teachers.find((t) => t.id === assignment.teacherId).name : "";
      });
    }
    assert.deepEqual(row(first, "yer_ana_sabah"), [
      "ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ", "ZEYNEP B. EMREM", "ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ",
    ]);
    assert.deepEqual(row(first, "yer_ana_oglen"), [
      "ESANUR EMREM", "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT", "ESANUR EMREM", "ZEYNEP E. SEVİMLİ",
    ]);

    state.weeks["2026-12-21"] = {
      weekStart: "2026-12-21",
      assignments: first.assignments,
      warnings: first.warnings,
      ciftPlaces: {},
    };
    const second = Scheduler.generateWeek(state, "2026-12-28");
    assert.deepEqual(row(second, "yer_ana_sabah"), [
      "ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ", "ZEYNEP B. EMREM", "ESMANUR ÇALIŞKAN", "",
    ]);
    assert.deepEqual(row(second, "yer_ana_oglen"), [
      "AYŞENUR Y. TURGUT", "ESANUR EMREM", "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT", "",
    ]);

    state.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      assignments: second.assignments,
      warnings: second.warnings,
      ciftPlaces: second.ciftPlaces || {},
      generatedAt: "2026-12-26T08:00:00.000Z",
    };
    const third = Scheduler.generateWeek(state, "2027-01-04");
    assert.deepEqual(row(third, "yer_ana_sabah"), [
      "ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ", "ZEYNEP B. EMREM", "ESMANUR ÇALIŞKAN", "VİLDAN KILIÇ",
    ]);
    assert.deepEqual(row(third, "yer_ana_oglen"), [
      "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT", "ESANUR EMREM", "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT",
    ]);
    assert.deepEqual(row({ assignments: state.weeks["2026-12-21"].assignments }, "yer_ana_oglen"), [
      "ESANUR EMREM", "ZEYNEP E. SEVİMLİ", "AYŞENUR Y. TURGUT", "ESANUR EMREM", "ZEYNEP E. SEVİMLİ",
    ]);
  });

  it("idareci ve anasınıfı yerlerini ayrı nöbet yerleri olarak kullanır", () => {
    const state = Model.sampleState();
    const sabah = state.teachers.find((t) => t.name === "ESMANUR ÇALIŞKAN");
    const oglen = state.teachers.find((t) => t.name === "ESANUR EMREM");
    const idare = state.teachers.find((t) => t.name === "FATMA KOÇ");
    state.placePins[sabah.id] = "yer_ana_sabah";
    state.placePins[oglen.id] = "yer_ana_oglen";
    state.placePins[idare.id] = "yer_idareci";
    const result = Scheduler.generateWeek(state, "2026-12-21");
    result.assignments.filter((a) => a.teacherId === sabah.id).forEach((a) => assert.equal(a.placeId, "yer_ana_sabah"));
    result.assignments.filter((a) => a.teacherId === oglen.id).forEach((a) => assert.equal(a.placeId, "yer_ana_oglen"));
    result.assignments.filter((a) => a.teacherId === idare.id).forEach((a) => assert.equal(a.placeId, "yer_idareci"));
    assert.ok(result.assignments.some((a) => a.teacherId === sabah.id && a.placeId === "yer_ana_sabah"));
    assert.ok(result.assignments.some((a) => a.teacherId === oglen.id && a.placeId === "yer_ana_oglen"));
    assert.ok(result.assignments.some((a) => a.teacherId === idare.id && a.placeId === "yer_idareci"));

    const generated = Scheduler.generateWeek(Model.sampleState(), "2026-12-21");
    const sample = Model.sampleState();
    generated.assignments.forEach((a) => {
      const teacher = sample.teachers.find((t) => t.id === a.teacherId);
      if (teacher.group === "anasinifi_sabah") assert.equal(a.placeId, "yer_ana_sabah");
      if (teacher.group === "anasinifi_oglen") assert.equal(a.placeId, "yer_ana_oglen");
      if (teacher.group === "idareci") assert.equal(a.placeId, "yer_idareci");
    });
    assert.equal(Model.placeLabel(sample.places.find((p) => p.id === "yer_ana_sabah")), "ANASINIFI SABAH");
    assert.equal(Model.placeLabel(sample.places.find((p) => p.id === "yer_ana_oglen")), "ANASINIFI ÖĞLEN");
    assert.equal(Model.placeLabel(sample.places.find((p) => p.id === "yer_idareci")), "NÖBETÇİ İDARECİ");
    assert.equal(Model.placeLabel(sample.places.find((p) => p.id === "yer_cikis_bahce_kapi")), "ÇIKIŞ · BAHÇE KAPI");

    const weekStart = "2026-12-21";
    state.weeks[weekStart] = {
      weekStart,
      assignments: result.assignments,
      warnings: [],
      ciftPlaces: {},
    };
    assert.equal(Scheduler.toggleCiftCell(state.weeks[weekStart], 1, "yer_ana_sabah", state), false);
    assert.equal(Scheduler.toggleCiftCell(state.weeks[weekStart], 1, "yer_ana_oglen", state), false);
    assert.equal(Scheduler.toggleCiftCell(state.weeks[weekStart], 1, "yer_idareci", state), false);
    assert.equal(Scheduler.isCiftCell(state.weeks[weekStart], 1, "yer_ana_sabah", state), false);
    assert.equal(Scheduler.isCiftCell(state.weeks[weekStart], 1, "yer_ana_oglen", state), false);
    assert.equal(Scheduler.isCiftCell(state.weeks[weekStart], 1, "yer_idareci", state), false);
    const records = Scheduler.doubleDutyReport(state, weekStart).records.map((r) => r.placeName);
    assert.equal(records.includes("ANASINIFI SABAH"), false);
    assert.equal(records.includes("ANASINIFI ÖĞLEN"), false);
    assert.equal(records.includes("NÖBETÇİ İDARECİ"), false);
  });

  it("idareci ve anasınıfı görevlerini çift nöbet saymaz", () => {
    const state = Model.sampleState();
    const weekStart = "2026-12-21";
    const week = state.weeks[weekStart];
    week.ciftPlaces["1:yer_idareci"] = true;
    week.ciftPlaces["1:yer_ana_sabah"] = "tab";
    week.ciftPlaces["1:yer_ana_oglen"] = true;
    week.assignments.forEach((assignment) => {
      if (assignment.placeId === "yer_idareci" || assignment.placeId === "yer_ana_sabah" || assignment.placeId === "yer_ana_oglen") {
        assignment.red = true;
      }
    });
    const normalized = Model.normalizeState(state);
    const saved = normalized.weeks[weekStart];
    assert.equal(saved.ciftPlaces["1:yer_idareci"], undefined);
    assert.equal(saved.ciftPlaces["1:yer_ana_sabah"], undefined);
    assert.equal(saved.ciftPlaces["1:yer_ana_oglen"], undefined);
    saved.assignments
      .filter((assignment) => assignment.placeId === "yer_idareci" || assignment.placeId === "yer_ana_sabah" || assignment.placeId === "yer_ana_oglen")
      .forEach((assignment) => assert.equal(assignment.red, false));
    const records = Scheduler.doubleDutyReport(normalized, weekStart).records.map((record) => record.placeName);
    assert.equal(records.includes("NÖBETÇİ İDARECİ"), false);
    assert.equal(records.includes("ANASINIFI SABAH"), false);
    assert.equal(records.includes("ANASINIFI ÖĞLEN"), false);
    assert.equal(Scheduler.isCiftCell(saved, 5, "yer_bahce_kapi", normalized), true);
    assert.equal(records.includes("BAHÇE KAPI"), false);
  });

  it("çıkış nöbetini yalnızca ortaokul öğretmenlerine ve yer yakınlığına göre verir", () => {
    const state = Model.sampleState();
    const ortaokulNames = state.teachers.filter((t) => t.ortaokul).map((t) => t.name).sort();
    assert.deepEqual(ortaokulNames, [
      "ELİF HOROZ",
      "FATMA A. YAYLA",
      "HABİBE BAKAN",
      "KÜBRA ÇETİN",
      "SEMİH TEMEL",
      "TARIK B. ÇALIKOĞLU",
      "TOLGA UÇAR",
      "TUĞBA GÜNEŞ",
      "TUĞBA SAY",
    ]);

    const sampleWeek = state.weeks["2026-12-21"];
    function exitNameOrEmpty(weekday, placeId) {
      const assignment = sampleWeek.assignments.find((a) => a.weekday === weekday && a.placeId === placeId);
      return assignment ? state.teachers.find((t) => t.id === assignment.teacherId).name : "";
    }
    assert.equal(exitNameOrEmpty(1, "yer_cikis_bahce_kapi"), "SEMİH TEMEL");
    assert.equal(exitNameOrEmpty(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    assert.equal(exitNameOrEmpty(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");
    assert.equal(exitNameOrEmpty(5, "yer_cikis_bahce_kapi"), "");
    Scheduler.refreshCikis(state, "2026-12-21");
    assert.equal(exitNameOrEmpty(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    assert.equal(exitNameOrEmpty(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");

    const generatedWeekStart = "2026-12-28";
    const generatedPreview = Scheduler.generateWeek(state, generatedWeekStart);
    state.weeks[generatedWeekStart] = {
      weekStart: generatedWeekStart,
      assignments: generatedPreview.assignments,
      warnings: generatedPreview.warnings,
      ciftPlaces: generatedPreview.ciftPlaces,
      keepSampleExits: false,
    };
    Scheduler.clearCiftAssignments(state.weeks[generatedWeekStart]);
    Scheduler.refreshCikis(state, generatedWeekStart);
    state.weeks[generatedWeekStart].assignments
      .filter((a) => a.placeId === "yer_cikis_bahce_kapi" || a.placeId === "yer_cikis_kat_2")
      .forEach((a) => {
        const onDuty = state.weeks[generatedWeekStart].assignments.some((item) => item.weekday === a.weekday && item.teacherId === a.teacherId && ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"].includes(item.placeId));
        assert.equal(onDuty, true);
        const teacher = state.teachers.find((t) => t.id === a.teacherId);
        assert.equal(teacher.ortaokul, true);
      });

    const generated = Scheduler.generateWeek(Model.sampleState(), "2026-12-21");
    generated.assignments
      .filter((a) => a.placeId === "yer_cikis_bahce_kapi" || a.placeId === "yer_cikis_kat_2")
      .forEach((a) => {
        const teacher = state.teachers.find((t) => t.id === a.teacherId);
        assert.equal(Boolean(teacher && teacher.ortaokul), true);
      });
  });

  it("yeni haftayı son oluşturulan haftanın kurallarıyla üretir", () => {
    const state = Model.sampleState();
    const first = Scheduler.generateWeek(state, "2026-12-21");
    state.weeks["2026-12-21"] = {
      weekStart: "2026-12-21",
      assignments: first.assignments,
      warnings: first.warnings,
      ciftPlaces: { "5:yer_bahce_kapi": true },
      generatedAt: "2026-12-21T08:00:00.000Z",
    };
    const second = Scheduler.generateWeek(state, "2026-12-28");
    function nameAt(result, weekday, placeId) {
      const assignment = result.assignments.find((a) => a.weekday === weekday && a.placeId === placeId);
      return state.teachers.find((t) => t.id === assignment.teacherId).name;
    }
    assert.equal(nameAt(second, 1, "yer_idareci"), "NURULLAH ATEŞ");
    assert.equal(nameAt(second, 1, "yer_ana_sabah"), "ESMANUR ÇALIŞKAN");
    assert.equal(nameAt(second, 1, "yer_ana_oglen"), "AYŞENUR Y. TURGUT");
    [1, 2, 3, 4, 5].forEach((day) => {
      const exits = second.assignments.filter((a) => a.weekday === day && (a.placeId === "yer_cikis_bahce_kapi" || a.placeId === "yer_cikis_kat_2"));
      if (Model.isHolidayWeekday("2026-12-28", day)) {
        assert.equal(exits.length, 0);
        return;
      }
      assert.ok(exits.length >= 1);
      exits.forEach((a) => {
        const teacher = state.teachers.find((t) => t.id === a.teacherId);
        assert.equal(Boolean(teacher && teacher.ortaokul), true);
      });
    });
    assert.equal(state.weeks["2026-12-21"].ciftPlaces["5:yer_bahce_kapi"], true);
    const sampleAgain = Model.sampleState();
    const sampleWeek = sampleAgain.weeks["2026-12-21"];
    function sampleExit(weekday, placeId) {
      const assignment = sampleWeek.assignments.find((a) => a.weekday === weekday && a.placeId === placeId);
      return assignment ? sampleAgain.teachers.find((t) => t.id === assignment.teacherId).name : "";
    }
    assert.equal(sampleExit(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    assert.equal(sampleExit(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");
    assert.equal(sampleExit(4, "yer_cikis_kat_2"), "");
    const later = Scheduler.generateWeek(sampleAgain, "2026-12-28");
    assert.equal(sampleExit(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    later.assignments
      .filter((a) => a.placeId === "yer_cikis_bahce_kapi" || a.placeId === "yer_cikis_kat_2")
      .forEach((a) => {
        const teacher = sampleAgain.teachers.find((t) => t.id === a.teacherId);
        assert.equal(Boolean(teacher && teacher.ortaokul), true);
      });
  });

  it("sağ tık hücresini kaydeder ve tur görünürlüğünü uygular", () => {
    const state = withTeachers(3);
    const weekStart = "2026-12-21";
    state.currentWeekStart = weekStart;
    state.weeks[weekStart] = {
      weekStart,
      assignments: [
        { weekday: 1, placeId: "yer_bahce_kapi", teacherId: "t0" },
        { weekday: 2, placeId: "yer_kat_1", teacherId: "t0" },
      ],
      ciftPlaces: {},
      warnings: [],
    };

    Scheduler.toggleCiftCell(state.weeks[weekStart], 1, "yer_bahce_kapi");
    assert.equal(Scheduler.isCiftCell(state.weeks[weekStart], 1, "yer_bahce_kapi"), true);
    assert.equal(Scheduler.ciftNumberAt(state, weekStart, 1, "yer_bahce_kapi", "t0"), 1);

    let report = Scheduler.doubleDutyReport(state, weekStart);
    assert.equal(report.round, 1);
    assert.deepEqual(report.visible.map((row) => row.teacher.id).sort(), ["t1", "t2"]);
    assert.equal(report.records.length, 1);
    assert.equal(report.records[0].placeName, "BAHÇE KAPI");
    assert.equal(report.records[0].date, "2026-12-21");

    Scheduler.toggleCiftCell(state.weeks[weekStart], 2, "yer_kat_1");
    assert.equal(Scheduler.ciftCount(state, "t0"), 1);
    assert.equal(Scheduler.doubleDutyReport(state, weekStart).records.length, 1);
    assert.equal(Scheduler.ciftNumberAt(state, weekStart, 2, "yer_kat_1", "t0"), 1);
    state.weeks[weekStart].assignments.push({ weekday: 3, placeId: "yer_kat_2", teacherId: "t1" });
    Scheduler.toggleCiftCell(state.weeks[weekStart], 3, "yer_kat_2");
    state.weeks[weekStart].assignments.push({ weekday: 4, placeId: "yer_bahce_ust", teacherId: "t2" });
    Scheduler.toggleCiftCell(state.weeks[weekStart], 4, "yer_bahce_ust");

    report = Scheduler.doubleDutyReport(state, weekStart);
    assert.equal(report.round, 2);
    assert.deepEqual(report.visible.map((row) => row.teacher.id).sort(), ["t0", "t1", "t2"]);
    assert.equal(report.visible.find((row) => row.teacher.id === "t0").count, 1);
    assert.equal(Scheduler.ciftCount(state, "t0"), 1);
    assert.equal(report.records.length, 3);
  });

  it("çift nöbet yalnızca işaretlenen hücreye yazılan öğretmeni sayar", () => {
    const state = Model.sampleState();
    const tarik = state.teachers.find((teacher) => teacher.name === "TARIK B. ÇALIKOĞLU");
    const tugba = state.teachers.find((teacher) => teacher.name === "TUĞBA SAY");
    const semih = state.teachers.find((teacher) => teacher.name === "SEMİH TEMEL");
    const fatma = state.teachers.find((teacher) => teacher.name === "FATMA KOÇ");
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    assert.equal(Scheduler.ciftCount(state, tarik.id), 0);
    assert.equal(Scheduler.ciftCount(state, tugba.id), 0);
    assert.equal(Scheduler.ciftCount(state, habibe.id), 0);
    assert.equal(Scheduler.ciftCount(state, semih.id), 0);
    assert.equal(Scheduler.ciftCount(state, fatma.id), 0);
    Scheduler.setAssignment(state.weeks["2026-12-21"], 2, "yer_bahce_ust", habibe.id);
    Scheduler.setAssignmentRed(state.weeks["2026-12-21"], 2, "yer_bahce_ust", true);
    assert.equal(Scheduler.ciftCount(state, habibe.id), 1);
    const report = Scheduler.doubleDutyReport(state, "2026-12-21");
    assert.equal(report.records.length, 1);
    assert.equal(report.records.filter((record) => record.teacherId === habibe.id).length, 1);
    assert.equal(report.records.find((record) => record.teacherId === habibe.id).placeName, "BAHÇE ÜST");
    assert.equal(report.records.find((record) => record.teacherId === habibe.id).number, 1);
    assert.equal(Scheduler.ciftNumberAt(state, "2026-12-21", 2, "yer_bahce_ust", habibe.id), 1);
    assert.equal(Scheduler.isCiftCell(state.weeks["2026-12-21"], 2, "yer_cikis_bahce_kapi", state), false);
    assert.equal(Scheduler.toggleCiftCell(state.weeks["2026-12-21"], 2, "yer_cikis_kat_2", state), false);
    assert.equal(Scheduler.isWeekCiftTeacher(state, state.weeks["2026-12-21"], habibe.id), true);
    assert.equal(Scheduler.isWeekCiftTeacher(state, state.weeks["2026-12-21"], tugba.id), false);
    assert.equal(report.visible.some((row) => row.teacher.name === "FATMA KOÇ"), false);
    assert.equal(report.visible.some((row) => row.teacher.name === "ESMANUR ÇALIŞKAN"), false);
  });

  it("yeni haftada çift nöbet günü sabit kalır ve yer bir adım döner", () => {
    const state = Model.sampleState();
    const samplePlaces = Scheduler.mainCiftPlaces(state, state.weeks["2026-12-21"].ciftPlaces);
    assert.deepEqual(Object.keys(samplePlaces).sort(), [
      "2:yer_bahce_ust",
      "4:yer_kat_zemin",
      "5:yer_bahce_kapi",
    ]);
    const rotated = Scheduler.rotateCiftPlaces(state, samplePlaces);
    assert.deepEqual(Object.keys(rotated).sort(), [
      "2:yer_kat_zemin",
      "4:yer_kat_1",
      "5:yer_bahce_ust",
    ]);
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    assert.deepEqual(Object.keys(generated.ciftPlaces).sort(), ["2:yer_kat_zemin", "4:yer_kat_1"]);
    state.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      assignments: generated.assignments,
      warnings: generated.warnings,
      ciftPlaces: generated.ciftPlaces,
      keepSampleExits: false,
    };
    Scheduler.clearCiftAssignments(state.weeks["2026-12-28"]);
    Scheduler.refreshCikis(state, "2026-12-28");
    Scheduler.clearCiftAssignments(state.weeks["2026-12-28"]);
    Object.keys(generated.ciftPlaces).forEach((key) => {
      const weekday = Number(key.split(":")[0]);
      const placeId = key.split(":")[1];
      const assignment = state.weeks["2026-12-28"].assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
      assert.equal(assignment, undefined);
      assert.equal(Scheduler.isCiftCell(state.weeks["2026-12-28"], weekday, placeId, state), true);
    });
    assert.equal(state.weeks["2026-12-28"].assignments.some((item) => item.weekday === 5), false);
    assert.equal(Model.isHolidayWeekday("2026-12-28", 5), true);
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    ["yer_cikis_bahce_kapi", "yer_cikis_kat_2"].forEach((placeId) => {
      [1, 2, 3, 4, 5].forEach((weekday) => {
        const assignment = state.weeks["2026-12-28"].assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
        assert.equal(Scheduler.isCiftCell(state.weeks["2026-12-28"], weekday, placeId, state), false);
        if (!assignment) return;
        const onDuty = state.weeks["2026-12-28"].assignments.some((item) => item.weekday === weekday && item.teacherId === assignment.teacherId && mainPlaces.includes(item.placeId));
        assert.equal(onDuty, true);
      });
    });
    assert.equal(state.weeks["2026-12-28"].assignments.some((item) => item.weekday === 2 && item.placeId === "yer_cikis_kat_2"), false);
    assert.equal(state.weeks["2026-12-28"].assignments.some((item) => item.weekday === 4 && item.placeId === "yer_cikis_kat_2"), false);
    function nextExit(weekday, placeId) {
      const assignment = state.weeks["2026-12-28"].assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
      return assignment ? state.teachers.find((teacher) => teacher.id === assignment.teacherId).name : "";
    }
    assert.equal(nextExit(1, "yer_cikis_bahce_kapi"), "TARIK B. ÇALIKOĞLU");
    assert.equal(nextExit(1, "yer_cikis_kat_2"), "ELİF HOROZ");
    assert.equal(nextExit(2, "yer_cikis_bahce_kapi"), "TUĞBA SAY");
    assert.equal(nextExit(3, "yer_cikis_bahce_kapi"), "TOLGA UÇAR");
    assert.equal(nextExit(3, "yer_cikis_kat_2"), "KÜBRA ÇETİN");
    assert.equal(nextExit(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");
    assert.equal(nextExit(5, "yer_cikis_bahce_kapi"), "");
    assert.equal(nextExit(5, "yer_cikis_kat_2"), "");
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    assert.equal(state.weeks["2026-12-28"].assignments.some((item) => item.teacherId === habibe.id && (item.weekday === 2 || item.weekday === 4)), false);
    assert.equal(state.weeks["2026-12-21"].assignments.length, 44);
    assert.deepEqual(Object.keys(state.weeks["2026-12-21"].ciftPlaces).sort(), Object.keys(samplePlaces).sort());
    const later = Scheduler.generateWeek(state, "2027-01-04");
    assert.deepEqual(Object.keys(later.ciftPlaces).sort(), ["2:yer_kat_1", "4:yer_kat_2", "5:yer_bahce_ust"]);
    const laterPlaces = later.ciftPlaces;
    state.weeks["2027-01-04"] = {
      weekStart: "2027-01-04",
      assignments: later.assignments,
      warnings: later.warnings,
      ciftPlaces: later.ciftPlaces,
      keepSampleExits: false,
    };
    Scheduler.clearCiftAssignments(state.weeks["2027-01-04"]);
    Object.keys(laterPlaces).forEach((key) => {
      const weekday = Number(key.split(":")[0]);
      const placeId = key.split(":")[1];
      assert.equal(state.weeks["2027-01-04"].assignments.some((item) => item.weekday === weekday && item.placeId === placeId), false);
    });
  });

  it("örnek haftadaki günü sabit tutar ve nöbet yerini değiştirir", () => {
    const state = Model.sampleState();
    const sample = state.weeks["2026-12-21"];
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    state.teachers.filter((teacher) => teacher.group === "ogretmen").forEach((teacher) => {
      const before = sample.assignments.find((item) => item.teacherId === teacher.id && mainPlaces.includes(item.placeId) && !sample.ciftPlaces[item.weekday + ":" + item.placeId]);
      const after = generated.assignments.filter((item) => item.teacherId === teacher.id && mainPlaces.includes(item.placeId));
      assert.ok(before);
      if (Model.isHolidayWeekday("2026-12-28", before.weekday)) {
        assert.equal(after.length, 0);
        return;
      }
      after.forEach((item) => assert.equal(item.weekday, before.weekday));
      if (after.length) assert.notEqual(after[0].placeId, before.placeId);
    });
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    const tarik = state.teachers.find((teacher) => teacher.name === "TARIK B. ÇALIKOĞLU");
    const tugba = state.teachers.find((teacher) => teacher.name === "TUĞBA SAY");
    const habibeNext = generated.assignments.find((item) => item.teacherId === habibe.id && mainPlaces.includes(item.placeId));
    assert.equal(habibeNext, undefined);
    const tarikNext = generated.assignments.find((item) => item.teacherId === tarik.id && mainPlaces.includes(item.placeId));
    const tugbaNext = generated.assignments.find((item) => item.teacherId === tugba.id && mainPlaces.includes(item.placeId));
    assert.equal(tugbaNext.weekday, 2);
    if (tarikNext) assert.equal(tarikNext.weekday, 1);
    const omer = state.teachers.find((teacher) => teacher.name === "ÖMER TAN");
    const omerNext = generated.assignments.find((item) => item.teacherId === omer.id && mainPlaces.includes(item.placeId));
    assert.equal(omerNext.weekday, 1);
    assert.equal(omerNext.placeId, "yer_bahce_ust");
    Object.keys(generated.ciftPlaces).forEach((key) => {
      const weekday = Number(key.split(":")[0]);
      const placeId = key.split(":")[1];
      assert.equal(generated.assignments.some((item) => item.weekday === weekday && item.placeId === placeId), false);
    });
    assert.equal(sample.assignments.length, 44);
  });

  it("excel indirmesi gerçek xlsx çalışma kitabı üretir", () => {
    global.NobetModel = Model;
    require("../src/export-sheet");
    const bytes = global.NobetExport.buildExcel(Model.sampleState());
    assert.equal(bytes[0], 0x50);
    assert.equal(bytes[1], 0x4b);
    const text = Buffer.from(bytes).toString("utf8");
    assert.ok(text.includes("xl/workbook.xml"));
    assert.ok(text.includes("21 - 25 ARALIK 2026"));
    assert.equal(text.includes("2026-2027"), false);
    assert.ok(text.includes("orientation=\"landscape\""));
    assert.equal(text.includes("mso-application"), false);
  });

  it("cuma günü biten haftanın ardından sonraki haftayı bir kez ister", () => {
    const state = Model.sampleState();
    assert.deepEqual(Model.weeksDueForAutoCreate(state, "2026-12-24"), []);
    assert.deepEqual(Model.weeksDueForAutoCreate(state, "2026-12-25"), ["2026-12-28"]);
    assert.deepEqual(Model.weeksDueForAutoCreate(state, "2026-12-26"), ["2026-12-28"]);
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    state.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      assignments: generated.assignments,
      warnings: generated.warnings,
      ciftPlaces: generated.ciftPlaces,
      generatedAt: "2026-12-26T08:00:00.000Z",
      keepSampleExits: false,
    };
    assert.deepEqual(Model.weeksDueForAutoCreate(state, "2026-12-26"), []);
    assert.deepEqual(Model.weeksDueForAutoCreate(state, "2027-01-01"), ["2027-01-04"]);
    assert.equal(state.weeks["2026-12-21"].assignments.length, 44);
    assert.equal(state.weeks["2026-12-21"].keepSampleExits, true);
  });

  it("sabit gün dışına ve aynı gün ikinci ana yere yazmaz", () => {
    const state = Model.sampleState();
    const first = Scheduler.generateWeek(state, "2026-12-28");
    state.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      assignments: first.assignments,
      warnings: first.warnings,
      ciftPlaces: first.ciftPlaces,
      generatedAt: "2026-12-28T08:00:00.000Z",
      keepSampleExits: false,
    };
    const second = Scheduler.generateWeek(state, "2027-01-04");
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    [first, second].forEach((week) => {
      state.teachers.forEach((teacher) => {
        const pin = Number(state.dayPins[teacher.id] || 0);
        const duties = week.assignments.filter((item) => item.teacherId === teacher.id && mainPlaces.includes(item.placeId));
        duties.forEach((item) => {
          if (pin) assert.equal(item.weekday, pin);
        });
        const days = duties.map((item) => item.weekday);
        assert.equal(days.length, new Set(days).size);
      });
    });
    const bahriye = state.teachers.find((teacher) => teacher.name === "BAHRİYE YAŞAR");
    const firstBahriye = first.assignments.filter((item) => item.teacherId === bahriye.id && mainPlaces.includes(item.placeId));
    assert.equal(firstBahriye.length, 0);
    const secondBahriye = second.assignments.filter((item) => item.teacherId === bahriye.id && mainPlaces.includes(item.placeId));
    assert.equal(secondBahriye.length, 1);
    assert.equal(secondBahriye[0].weekday, 5);
    assert.equal(state.weeks["2026-12-21"].assignments.length, 44);
    assert.equal(state.weeks["2026-12-21"].keepSampleExits, true);
  });

  it("ortaokul yoksa çıkış hücresini boş bırakır ve ilkokul yazmaz", () => {
    const state = Model.sampleState();
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    const sibel = state.teachers.find((teacher) => teacher.name === "SİBEL YILDIZ");
    const irem = state.teachers.find((teacher) => teacher.name === "İREM ATABEK");
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    const week = {
      weekStart: "2026-12-28",
      assignments: generated.assignments,
      warnings: generated.warnings,
      ciftPlaces: generated.ciftPlaces,
      keepSampleExits: false,
    };
    state.weeks["2026-12-28"] = week;
    Scheduler.clearCiftAssignments(week);
    Scheduler.refreshCikis(state, "2026-12-28");
    function exitName(weekday, placeId) {
      const assignment = week.assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
      return assignment ? state.teachers.find((teacher) => teacher.id === assignment.teacherId).name : "";
    }
    assert.equal(exitName(2, "yer_cikis_kat_2"), "");
    assert.equal(Scheduler.isCiftCell(week, 2, "yer_cikis_kat_2", state), false);
    Scheduler.setAssignment(week, 2, "yer_cikis_kat_2", sibel.id);
    Scheduler.refreshCikis(state, "2026-12-28", 2);
    assert.equal(exitName(2, "yer_cikis_kat_2"), "SİBEL YILDIZ");
    Scheduler.setAssignment(week, 2, "yer_kat_zemin", habibe.id);
    Scheduler.refreshCikis(state, "2026-12-28", 2);
    assert.equal(exitName(2, "yer_cikis_bahce_kapi"), "TUĞBA SAY");
    assert.equal(exitName(2, "yer_cikis_kat_2"), "HABİBE BAKAN");
    generated.assignments
      .filter((item) => item.placeId === "yer_cikis_bahce_kapi" || item.placeId === "yer_cikis_kat_2")
      .forEach((item) => {
        const teacher = state.teachers.find((entry) => entry.id === item.teacherId);
        assert.equal(Boolean(teacher && teacher.ortaokul), true);
        assert.notEqual(teacher.name, irem.name);
      });
    const thursday = ["MELİKE AKYILDIZ", "M. GAMZE SÜRÜCÜ", "EDA TÜRK", "TUĞBA GÜNEŞ"];
    thursday.forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      const duty = generated.assignments.find((item) => item.teacherId === teacher.id && ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"].includes(item.placeId));
      assert.ok(duty);
      assert.equal(duty.weekday, 4);
    });
    assert.equal(Scheduler.selectableForPlace(sibel, state.places.find((place) => place.id === "yer_cikis_bahce_kapi"), state.teachers), true);
    assert.equal(Scheduler.eligibleForPlace(sibel, state.places.find((place) => place.id === "yer_cikis_bahce_kapi"), state.teachers), false);
  });

  it("yeri ve günü sabit öğretmenin yerini döngüde ve çift nöbette korur", () => {
    const state = Model.sampleState();
    const kat1 = ["ŞEYDA A. HAVA", "KÜBRA S. GÜLEŞ", "KÜBRA ÇETİN", "EDA TÜRK", "FATMA A. YAYLA"];
    kat1.forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      state.placePins[teacher.id] = "yer_kat_1";
    });
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    kat1.forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      const duty = generated.assignments.find((item) => item.teacherId === teacher.id && mainPlaces.includes(item.placeId));
      if (Number(state.dayPins[teacher.id]) === 5) {
        assert.equal(duty, undefined);
        return;
      }
      assert.ok(duty);
      assert.equal(duty.placeId, "yer_kat_1");
    });
    const ozgu = state.teachers.find((item) => item.name === "ÖZGÜ GÜNGÖR");
    const ozguDuty = generated.assignments.find((item) => item.teacherId === ozgu.id && mainPlaces.includes(item.placeId));
    assert.equal(ozguDuty.weekday, 3);
    assert.equal(ozguDuty.placeId, "yer_kat_2");
    const eda = state.teachers.find((item) => item.name === "EDA TÜRK");
    const edaDuty = generated.assignments.find((item) => item.teacherId === eda.id && mainPlaces.includes(item.placeId));
    assert.equal(edaDuty.weekday, 4);
    assert.equal(edaDuty.placeId, "yer_kat_1");
    assert.equal(generated.ciftPlaces["4:yer_kat_1"], undefined);
    assert.equal(generated.ciftPlaces["4:yer_kat_2"], true);
    assert.equal(generated.assignments.some((item) => item.weekday === 4 && item.placeId === "yer_kat_1" && item.teacherId === eda.id), true);
    ["MELİKE AKYILDIZ", "M. GAMZE SÜRÜCÜ", "EDA TÜRK", "TUĞBA GÜNEŞ"].forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      const duty = generated.assignments.find((item) => item.teacherId === teacher.id && mainPlaces.includes(item.placeId));
      assert.ok(duty);
      assert.equal(duty.weekday, 4);
    });
    const rotated = Scheduler.rotateCiftPlaces(state, state.weeks["2026-12-21"].ciftPlaces);
    assert.equal(rotated["4:yer_kat_1"], undefined);
    assert.equal(rotated["4:yer_kat_2"], true);
    assert.equal(Scheduler.toggleCiftCell({ ciftPlaces: {} }, 4, "yer_kat_1", state), false);
  });

  it("örnek sabitlemede yerler Sabit değil kalır", () => {
    const state = Model.normalizeState(Model.sampleState());
    assert.equal(Object.keys(state.placePins).length, 0);
    ["ŞEYDA A. HAVA", "KÜBRA S. GÜLEŞ", "KÜBRA ÇETİN", "EDA TÜRK", "FATMA A. YAYLA"].forEach((name) => {
      const teacher = state.teachers.find((item) => item.name === name);
      assert.equal(state.placePins[teacher.id], undefined);
      assert.ok(state.dayPins[teacher.id]);
    });
    const stale = Model.sampleState();
    const seyda = stale.teachers.find((item) => item.name === "ŞEYDA A. HAVA");
    stale.placePins[seyda.id] = "yer_kat_1";
    stale.placePinsUserOwned = false;
    stale.baseWeekUserListApplied = false;
    const cleaned = Model.normalizeState(stale);
    assert.equal(cleaned.placePins[seyda.id], undefined);
    assert.equal(Number(cleaned.dayPins[seyda.id]), 1);
  });

  it("çıkıştaki çift nöbet öğretmeninin adı kırmızı olur, çıkış çift yeri olmaz", () => {
    const state = Model.sampleState();
    const week = state.weeks["2026-12-21"];
    const tugba = state.teachers.find((teacher) => teacher.name === "TUĞBA SAY");
    const semih = state.teachers.find((teacher) => teacher.name === "SEMİH TEMEL");
    assert.equal(Scheduler.isWeekCiftTeacher(state, week, tugba.id), false);
    Scheduler.setAssignment(week, 2, "yer_bahce_ust", tugba.id);
    Scheduler.setAssignmentRed(week, 2, "yer_bahce_ust", true);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 2, tugba.id), true);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 1, tugba.id), false);
    assert.equal(Scheduler.isWeekCiftTeacher(state, week, semih.id), false);
    assert.equal(Scheduler.isCiftCell(week, 2, "yer_cikis_kat_2", state), false);
    assert.equal(Scheduler.ciftCount(state, tugba.id), 1);
    const exit = week.assignments.find((item) => item.weekday === 2 && item.placeId === "yer_cikis_kat_2");
    assert.equal(exit.teacherId, tugba.id);
    global.NobetModel = Model;
    global.NobetScheduler = Scheduler;
    require("../src/export-sheet");
    state.currentWeekStart = "2026-12-21";
    const bytes = global.NobetExport.buildExcel(state);
    const text = Buffer.from(bytes).toString("utf8");
    assert.ok(text.includes('cellXfs count="17"'));
    assert.ok(text.includes('s="16"'));
  });

  it("çıkış adı yalnızca çift nöbet gününde kırmızı olur", () => {
    const state = Model.sampleState();
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    const week = {
      weekStart: "2026-12-28",
      assignments: generated.assignments,
      warnings: generated.warnings,
      ciftPlaces: generated.ciftPlaces,
      keepSampleExits: false,
    };
    state.weeks["2026-12-28"] = week;
    const kubra = state.teachers.find((teacher) => teacher.name === "KÜBRA ÇETİN");
    const bahriye = state.teachers.find((teacher) => teacher.name === "BAHRİYE YAŞAR");
    Scheduler.setAssignment(week, 2, "yer_kat_zemin", kubra.id);
    Scheduler.setAssignment(week, 4, "yer_kat_1", bahriye.id);
    Scheduler.setAssignment(week, 4, "yer_cikis_kat_2", bahriye.id);
    Scheduler.refreshCikis(state, "2026-12-28", 2);
    assert.equal(week.ciftPlaces["2:yer_kat_zemin"], true);
    assert.equal(week.ciftPlaces["4:yer_kat_1"], true);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 2, kubra.id), true);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 3, kubra.id), false);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 4, bahriye.id), true);
    const kubraExit = week.assignments.find((item) => item.teacherId === kubra.id && item.weekday === 3 && (item.placeId === "yer_cikis_bahce_kapi" || item.placeId === "yer_cikis_kat_2"));
    assert.ok(kubraExit);
    assert.equal(Scheduler.isCiftCell(week, 3, kubraExit.placeId, state), false);
    const bahriyeExit = week.assignments.find((item) => item.weekday === 4 && item.placeId === "yer_cikis_kat_2");
    assert.equal(bahriyeExit.teacherId, bahriye.id);
    assert.equal(Scheduler.isCiftCell(week, 4, "yer_cikis_kat_2", state), false);
  });

  it("resmi tatil günü boş kalır ve yer döngüsü sonraki iş gününde işler", () => {
    const state = Model.sampleState();
    const holidayWeek = Scheduler.generateWeek(state, "2026-12-28");
    assert.equal(holidayWeek.assignments.some((item) => item.weekday === 5), false);
    assert.equal(holidayWeek.ciftPlaces["5:yer_bahce_ust"], undefined);
    state.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      assignments: holidayWeek.assignments,
      warnings: holidayWeek.warnings,
      ciftPlaces: holidayWeek.ciftPlaces,
      keepSampleExits: false,
    };
    const next = Scheduler.generateWeek(state, "2027-01-04");
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    const fatma = state.teachers.find((teacher) => teacher.name === "FATMA A. YAYLA");
    const bahriye = state.teachers.find((teacher) => teacher.name === "BAHRİYE YAŞAR");
    const irem = state.teachers.find((teacher) => teacher.name === "İREM ATABEK");
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    function fridayPlace(teacher) {
      const duty = next.assignments.find((item) => item.teacherId === teacher.id && item.weekday === 5 && mainPlaces.includes(item.placeId));
      return duty ? duty.placeId : "";
    }
    assert.equal(fridayPlace(habibe), "yer_kat_1");
    assert.equal(fridayPlace(fatma), "yer_kat_2");
    assert.equal(fridayPlace(bahriye), "yer_bahce_kapi");
    assert.equal(fridayPlace(irem), "yer_kat_zemin");
    assert.equal(next.ciftPlaces["5:yer_bahce_ust"], true);
    const cleaned = Model.normalizeState(Model.sampleState());
    cleaned.weeks["2026-12-28"] = {
      weekStart: "2026-12-28",
      generatedAt: "2026-12-26T08:00:00.000Z",
      assignments: [{ weekday: 5, placeId: "yer_kat_1", teacherId: habibe.id, red: false }],
      ciftPlaces: { "5:yer_bahce_ust": true },
      warnings: [],
    };
    const normalized = Model.normalizeState(cleaned);
    assert.equal(normalized.weeks["2026-12-28"].assignments.length, 1);
    assert.equal(normalized.weeks["2026-12-28"].assignments[0].teacherId, habibe.id);
    assert.equal(normalized.weeks["2026-12-28"].ciftPlaces["5:yer_bahce_ust"], true);
  });

  it("temel haftada çift nöbet öğretmeni uygun çıkışa yazılır", () => {
    const state = Model.sampleState();
    const week = state.weeks["2026-12-21"];
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    const tarik = state.teachers.find((teacher) => teacher.name === "TARIK B. ÇALIKOĞLU");
    const tugba = state.teachers.find((teacher) => teacher.name === "TUĞBA SAY");
    function exitName(weekday, placeId) {
      const assignment = week.assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
      return assignment ? state.teachers.find((teacher) => teacher.id === assignment.teacherId).name : "";
    }
    assert.equal(week.keepSampleExits, true);
    assert.equal(exitName(2, "yer_cikis_bahce_kapi"), "");
    assert.equal(exitName(5, "yer_cikis_bahce_kapi"), "");
    Scheduler.refreshCikis(state, "2026-12-21");
    assert.equal(exitName(1, "yer_cikis_bahce_kapi"), "SEMİH TEMEL");
    assert.equal(exitName(2, "yer_cikis_kat_2"), "TUĞBA SAY");

    Scheduler.setAssignment(week, 2, "yer_bahce_ust", habibe.id);
    Scheduler.setAssignmentRed(week, 2, "yer_bahce_ust", true);
    Scheduler.refreshCikis(state, "2026-12-21", 2);
    Scheduler.setAssignment(week, 4, "yer_kat_zemin", tarik.id);
    Scheduler.setAssignmentRed(week, 4, "yer_kat_zemin", true);
    Scheduler.refreshCikis(state, "2026-12-21", 4);
    Scheduler.setAssignment(week, 5, "yer_bahce_kapi", tugba.id);
    Scheduler.setAssignmentRed(week, 5, "yer_bahce_kapi", true);
    Scheduler.refreshCikis(state, "2026-12-21", 5);

    assert.equal(exitName(2, "yer_cikis_bahce_kapi"), "HABİBE BAKAN");
    assert.equal(exitName(2, "yer_cikis_kat_2"), "TUĞBA SAY");
    assert.equal(exitName(4, "yer_cikis_bahce_kapi"), "TUĞBA GÜNEŞ");
    assert.equal(exitName(4, "yer_cikis_kat_2"), "TARIK B. ÇALIKOĞLU");
    assert.equal(exitName(5, "yer_cikis_bahce_kapi"), "TUĞBA SAY");
    assert.equal(exitName(5, "yer_cikis_kat_2"), "FATMA A. YAYLA");
    assert.equal(exitName(1, "yer_cikis_bahce_kapi"), "SEMİH TEMEL");
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 2, habibe.id), true);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 5, tugba.id), true);
    assert.equal(Scheduler.isCiftCell(week, 2, "yer_cikis_bahce_kapi", state), false);
  });

  it("iş takvimi yokken 1 Ocak resmi tatil kalır", () => {
    const state = Model.sampleState();
    assert.equal(state.workCalendar, null);
    assert.equal(Model.isHolidayWeekday("2026-12-28", 5), true);
    assert.equal(Model.isHolidayWeekday("2026-12-28", 5, state), true);
    assert.equal(Model.isOfficialHoliday("2027-04-23", state), true);
  });

  it("iş takviminden resmi tatil ve ara tatili okur, arifeyi nöbet günü bırakır", async () => {
    const csv = [
      "Tür;Başlangıç;Bitiş;Açıklama",
      "Resmi tatil;01.01.2027;01.01.2027;Yılbaşı",
      "Arife;28.10.2026;28.10.2026;Cumhuriyet Bayramı arifesi",
      "Ara tatil;08.03.2027;12.03.2027;İkinci dönem ara tatili",
      "Yarıyıl tatili;25.01.2027;05.02.2027;Yarıyıl tatili",
    ].join("\n");
    const calendar = await Calendar.parseCalendarFile("is-takvimi.csv", csv);
    assert.equal(calendar.closedDates.includes("2027-01-01"), true);
    assert.equal(calendar.closedDates.includes("2026-10-28"), false);
    assert.equal(calendar.closedDates.includes("2027-03-08"), true);
    assert.equal(calendar.closedDates.includes("2027-03-12"), true);
    assert.equal(calendar.closedDates.includes("2027-01-25"), true);
    assert.equal(calendar.closedDates.includes("2027-02-05"), true);
    assert.equal(calendar.closedDates.includes("2027-01-30"), false);

    const xlsx = buildCalendarXlsx([
      ["Tür", "Başlangıç", "Bitiş", "Açıklama"],
      ["Resmi tatil", "01.01.2027", "01.01.2027", "Yılbaşı"],
      ["Ara tatil", "08.03.2027", "12.03.2027", "İkinci dönem ara tatili"],
    ]);
    const fromExcel = await Calendar.parseCalendarFile("is-takvimi.xlsx", xlsx);
    assert.equal(fromExcel.closedDates.includes("2027-01-01"), true);
    assert.equal(fromExcel.closedDates.includes("2027-03-10"), true);

    const state = Model.sampleState();
    state.workCalendar = calendar;
    const normalized = Model.normalizeState(state);
    assert.equal(Model.isHolidayWeekday("2026-12-28", 5, normalized), true);
    assert.equal(Model.isHolidayWeekday("2027-03-08", 1, normalized), true);
    assert.equal(Model.isHolidayWeekday("2027-03-15", 1, normalized), false);
    assert.equal(Model.isOfficialHoliday("2026-10-28", normalized), false);

    const ara = Scheduler.generateWeek(normalized, "2027-03-08");
    assert.equal(ara.assignments.length, 0);
    assert.equal(Object.keys(ara.ciftPlaces).length, 0);

    let cursor = "2026-12-28";
    while (cursor < "2027-03-15") {
      const generated = Scheduler.generateWeek(normalized, cursor);
      normalized.weeks[cursor] = {
        weekStart: cursor,
        assignments: generated.assignments,
        warnings: generated.warnings,
        ciftPlaces: generated.ciftPlaces,
        generatedAt: "2026-12-26T08:00:00.000Z",
        keepSampleExits: false,
      };
      const parts = cursor.split("-").map(Number);
      const next = new Date(parts[0], parts[1] - 1, parts[2] + 7);
      cursor = next.getFullYear() + "-" + String(next.getMonth() + 1).padStart(2, "0") + "-" + String(next.getDate()).padStart(2, "0");
    }
    const before = normalized.weeks["2027-03-01"];
    const after = Scheduler.generateWeek(normalized, "2027-03-15");
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    function dayPlaces(week, weekday) {
      return mainPlaces.map((placeId) => {
        const found = week.assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
        return found ? found.teacherId : "";
      });
    }
    const mondayBefore = dayPlaces(before, 1);
    const mondayAfter = dayPlaces(after, 1);
    assert.equal(mondayAfter[0], mondayBefore[4]);
    assert.equal(mondayAfter[1], mondayBefore[0]);
    assert.equal(mondayAfter[2], mondayBefore[1]);
    assert.equal(mondayAfter[3], mondayBefore[2]);
    assert.equal(mondayAfter[4], mondayBefore[3]);
    assert.equal(normalized.weeks["2027-03-08"].assignments.length, 0);
  });

  it("önceki haftayı temel haftanın geri kurallarıyla doldurur", () => {
    const state = Model.normalizeState(Model.sampleState());
    const generated = Scheduler.generateWeek(state, "2026-12-14");
    const week = {
      weekStart: "2026-12-14",
      assignments: generated.assignments,
      warnings: generated.warnings,
      ciftPlaces: generated.ciftPlaces,
      keepSampleExits: false,
    };
    state.weeks["2026-12-14"] = week;
    Scheduler.clearCiftAssignments(week);
    Scheduler.refreshCikis(state, "2026-12-14");
    Scheduler.clearCiftAssignments(week);
    const names = {};
    state.teachers.forEach((teacher) => {
      names[teacher.id] = teacher.name;
    });
    const mainPlaces = ["yer_bahce_kapi", "yer_bahce_ust", "yer_kat_zemin", "yer_kat_1", "yer_kat_2"];
    function dayNames(weekday) {
      return mainPlaces.map((placeId) => {
        const found = week.assignments.find((item) => item.weekday === weekday && item.placeId === placeId);
        return found ? names[found.teacherId] : "";
      });
    }
    assert.deepEqual(Object.keys(week.ciftPlaces).sort(), ["2:yer_bahce_kapi", "4:yer_bahce_ust", "5:yer_kat_2"]);
    assert.deepEqual(dayNames(1), ["SEMİH TEMEL", "ELİF HOROZ", "ŞEYDA A. HAVA", "TARIK B. ÇALIKOĞLU", "ÖMER TAN"]);
    assert.equal(dayNames(2)[0], "");
    assert.equal(dayNames(4)[1], "");
    assert.equal(dayNames(5)[4], "");
    assert.deepEqual(dayNames(2).slice(1), ["YAKUP CİĞERLİ", "KÜBRA S. GÜLEŞ", "TUĞBA SAY", "SİBEL YILDIZ"]);
    assert.deepEqual(dayNames(4), ["M. GAMZE SÜRÜCÜ", "", "EDA TÜRK", "TUĞBA GÜNEŞ", "MELİKE AKYILDIZ"]);
    assert.deepEqual(dayNames(5).slice(0, 4), ["İREM ATABEK", "HABİBE BAKAN", "FATMA A. YAYLA", "BAHRİYE YAŞAR"]);
    const mondayAdmin = week.assignments.find((item) => item.weekday === 1 && item.placeId === "yer_idareci");
    assert.equal(names[mondayAdmin.teacherId], "NURULLAH ATEŞ");
    const mondayOglen = week.assignments.find((item) => item.weekday === 1 && item.placeId === "yer_ana_oglen");
    assert.equal(names[mondayOglen.teacherId], "ZEYNEP E. SEVİMLİ");
    const sampleMonday = state.weeks["2026-12-21"].assignments.find((item) => item.weekday === 1 && item.placeId === "yer_bahce_kapi");
    assert.equal(names[sampleMonday.teacherId], "ÖMER TAN");
    const habibe = state.teachers.find((teacher) => teacher.name === "HABİBE BAKAN");
    Scheduler.setAssignment(week, 2, "yer_bahce_kapi", habibe.id);
    Scheduler.refreshCikis(state, "2026-12-14", 2);
    const tuesdayGate = week.assignments.find((item) => item.weekday === 2 && item.placeId === "yer_cikis_bahce_kapi");
    assert.equal(tuesdayGate.teacherId, habibe.id);
    assert.equal(Scheduler.isDayCiftTeacher(state, week, 2, habibe.id), true);
  });

  it("aynı öğretmen kaydını bir kez tutar", () => {
    const state = Model.sampleState();
    const first = state.teachers[0];
    state.teachers.push(Object.assign({}, first, { id: first.id + "_dup" }));
    state.weeks["2026-12-21"].assignments[0].teacherId = first.id + "_dup";
    const normalized = Model.normalizeState(state);
    const names = normalized.teachers.map((teacher) => teacher.name);
    assert.equal(names.length, new Set(names).size);
    assert.equal(normalized.teachers.filter((teacher) => teacher.name === first.name).length, 1);
    assert.equal(normalized.weeks["2026-12-21"].assignments[0].teacherId, first.id);
  });

  it("haftayı başladığı ayın sekmesine koyar", () => {
    assert.equal(Model.monthTabLabel("2026-11-30"), "Kasım 2026");
    assert.equal(Model.monthTabLabel("2026-12-28"), "Aralık 2026");
    assert.equal(Model.monthTabLabel("2027-01-04"), "Ocak 2027");
    assert.equal(Model.monthTabKey("2026-11-30"), "2026-11");
    assert.equal(Model.monthTabKey("2026-12-28"), "2026-12");
  });

  it("eğitim yılı ve üst çubuk tarih biçimini tutar", () => {
    assert.equal(Model.schoolYearLabel("2026-12-21"), "2026-2027");
    assert.equal(Model.schoolYearLabel("2026-09-14"), "2026-2027");
    assert.equal(Model.formatNowLabel(new Date(2026, 11, 26, 16, 5, 9)), "Cumartesi 26 Aralık 2026 16:05:09");
  });

  it("kullanıcı yazdığı gün ve yeri korur", () => {
    const state = Model.sampleState();
    const week = state.weeks["2026-12-21"];
    const kubra = state.teachers.find((teacher) => teacher.name === "KÜBRA ÇETİN");
    const bahriye = state.teachers.find((teacher) => teacher.name === "BAHRİYE YAŞAR");
    const tuesday = week.assignments.find((item) => item.weekday === 2 && item.placeId === "yer_kat_1");
    const thursday = week.assignments.find((item) => item.weekday === 4 && item.placeId === "yer_kat_2");
    tuesday.teacherId = kubra.id;
    thursday.teacherId = bahriye.id;
    assert.equal(week.assignments.find((item) => item.weekday === 2 && item.placeId === "yer_kat_1").teacherId, kubra.id);
    assert.equal(week.assignments.find((item) => item.weekday === 4 && item.placeId === "yer_kat_2").teacherId, bahriye.id);
  });

  it("pdf iş takviminden tatil aralıklarını okur, taramayı reddeder", async () => {
    const pdf = textPdf([
      "1. Donem Ara Tatil",
      "16-20 Kasim 2026",
      "Yariyil Tatili",
      "25 Ocak-05 Subat 2027",
      "Yilbasi Tatili",
      "01 Ocak 2027 Cuma",
      "Cumhuriyet Bayrami",
      "29 Ekim 2026 Persembe",
      "Ramazan Bayrami",
      "08-11 Mart 2027 (3,5 gun)",
      "Egitim Yilinin Baslangici",
      "14 Eylul 2026 Pazartesi",
    ]);
    const calendar = await Calendar.parseCalendarFile("takvim.pdf", pdf);
    assert.equal(calendar.closedDates.includes("2026-11-16"), true);
    assert.equal(calendar.closedDates.includes("2026-11-20"), true);
    assert.equal(calendar.closedDates.includes("2027-01-25"), true);
    assert.equal(calendar.closedDates.includes("2027-02-05"), true);
    assert.equal(calendar.closedDates.includes("2027-01-01"), true);
    assert.equal(calendar.closedDates.includes("2026-10-29"), true);
    assert.equal(calendar.closedDates.includes("2027-03-08"), false);
    assert.equal(calendar.closedDates.includes("2027-03-09"), true);
    assert.equal(calendar.closedDates.includes("2027-03-11"), true);
    assert.equal(calendar.closedDates.includes("2026-09-14"), false);

    const scanned = Buffer.from("%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 20 20] /Contents 4 0 R >>endobj\n4 0 obj<< /Length 0 >>stream\n\nendstream\nendobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n");
    await assert.rejects(() => Calendar.parseCalendarFile("tarama.pdf", scanned), /tarama gibi görünüyor/);
  });

  it("aynı tatil aralığını bir kez tutar, farklı tür aynı günde kapalı kalır", async () => {
    const pdf = textPdf([
      "16-20 Kasim 2026 ARA TATIL",
      "1. Donem Ara Tatil",
      "16-20 Kasim 2026",
      "25 Ocak-05 Subat 2027 YARIYIL TATILI",
      "Yariyil Tatili",
      "25 Ocak-05 Subat 2027",
      "08-12 Mart 2027 ARA TATIL",
      "2. Donem Ara Tatil",
      "08-12 Mart 2027",
      "Ramazan Bayrami",
      "08-11 Mart 2027 (3,5 gun)",
    ]);
    const calendar = await Calendar.parseCalendarFile("takvim.pdf", pdf);
    const araKasim = calendar.entries.filter((entry) => entry.kind === "ara" && entry.start === "2026-11-16" && entry.end === "2026-11-20");
    const yariyil = calendar.entries.filter((entry) => entry.kind === "yariyil" && entry.start === "2027-01-25" && entry.end === "2027-02-05");
    const araMart = calendar.entries.filter((entry) => entry.kind === "ara" && entry.start === "2027-03-08" && entry.end === "2027-03-12");
    assert.equal(araKasim.length, 1);
    assert.equal(yariyil.length, 1);
    assert.equal(araMart.length, 1);
    assert.equal(calendar.entries.some((entry) => entry.kind === "arife" && entry.start === "2027-03-08"), true);
    assert.equal(calendar.closedDates.filter((day) => day === "2027-03-08").length, 1);
    assert.equal(calendar.closedDates.includes("2027-03-08"), true);
    assert.equal(calendar.closedDates.includes("2026-11-16"), true);
    assert.equal(calendar.closedDates.includes("2027-02-05"), true);

    const state = Model.sampleState();
    state.workCalendar = {
      fileName: "takvim.pdf",
      entries: calendar.entries.concat(calendar.entries),
      closedDates: calendar.closedDates.concat(calendar.closedDates),
      kinds: calendar.kinds,
    };
    const normalized = Model.normalizeState(state);
    assert.equal(normalized.workCalendar.entries.filter((entry) => entry.kind === "ara" && entry.start === "2026-11-16").length, 1);
    assert.equal(normalized.workCalendar.closedDates.filter((day) => day === "2027-03-08").length, 1);
    assert.equal(Model.isHolidayWeekday("2027-03-08", 1, normalized), true);
  });

  it("kaydedilmiş haftadaki gün ve yer değişikliği yeniden açılışta durur", () => {
    const state = Model.sampleState();
    const generated = Scheduler.generateWeek(state, "2026-12-14");
    const week = {
      weekStart: "2026-12-14",
      assignments: generated.assignments,
      warnings: generated.warnings,
      ciftPlaces: generated.ciftPlaces,
      generatedAt: "2026-12-26T08:00:00.000Z",
      keepSampleExits: false,
    };
    const kubra = state.teachers.find((teacher) => teacher.name === "KÜBRA ÇETİN");
    const bahriye = state.teachers.find((teacher) => teacher.name === "BAHRİYE YAŞAR");
    Scheduler.setAssignment(week, 2, "yer_bahce_ust", kubra.id);
    Scheduler.setAssignment(week, 4, "yer_kat_zemin", bahriye.id);
    Scheduler.setAssignment(week, 2, "yer_cikis_bahce_kapi", kubra.id);
    week.ciftPlaces["2:yer_bahce_ust"] = true;
    state.weeks["2026-12-14"] = week;
    state.currentWeekStart = "2026-12-14";
    state.baseWeekListRestored = false;
    const reopened = Model.normalizeState(JSON.parse(JSON.stringify(state)));
    const saved = reopened.weeks["2026-12-14"];
    assert.equal(saved.assignments.find((item) => item.weekday === 2 && item.placeId === "yer_bahce_ust").teacherId, kubra.id);
    assert.equal(saved.assignments.find((item) => item.weekday === 4 && item.placeId === "yer_kat_zemin").teacherId, bahriye.id);
    assert.equal(saved.assignments.find((item) => item.weekday === 2 && item.placeId === "yer_cikis_bahce_kapi").teacherId, kubra.id);
    assert.equal(saved.ciftPlaces["2:yer_bahce_ust"], true);
    assert.equal(reopened.weeks["2026-12-21"].assignments.length, 44);
  });

  it("nöbet kuralları bugünkü varsayılanları tutar ve yeni haftayı etkiler", () => {
    const state = Model.sampleState();
    const rules = Model.dutyRulesOf(state);
    assert.equal(rules.adminFirst, "FATMA KOÇ");
    assert.equal(rules.adminSecond, "NURULLAH ATEŞ");
    assert.equal(rules.morningNames[1], "ESMANUR ÇALIŞKAN");
    assert.equal(rules.afternoonNames[1], "ESANUR EMREM");
    assert.deepEqual(rules.placeOrder, ["BAHÇE KAPI", "BAHÇE ÜST", "KAT ZEMİN", "KAT 1", "KAT 2"]);
    assert.deepEqual(rules.ciftDays, [2, 4, 5]);
    assert.equal(rules.fridayAutoWeek, true);
    const savedMorning = state.weeks["2026-12-21"].assignments.find((item) => item.weekday === 1 && item.placeId === "yer_ana_sabah");
    state.dutyRules = Model.normalizeDutyRules(Object.assign({}, rules, {
      morningNames: Object.assign({}, rules.morningNames, { 1: "VİLDAN KILIÇ" }),
      fridayAutoWeek: false,
    }));
    const generated = Scheduler.generateWeek(state, "2026-12-28");
    const mondayMorning = generated.assignments.find((item) => item.weekday === 1 && item.placeId === "yer_ana_sabah");
    const vildan = state.teachers.find((teacher) => teacher.name === "VİLDAN KILIÇ");
    const esmanur = state.teachers.find((teacher) => teacher.name === "ESMANUR ÇALIŞKAN");
    assert.equal(mondayMorning.teacherId, vildan.id);
    assert.equal(savedMorning.teacherId, esmanur.id);
    assert.equal(state.weeks["2026-12-21"].assignments.find((item) => item.weekday === 1 && item.placeId === "yer_ana_sabah").teacherId, esmanur.id);
    assert.deepEqual(Model.weeksDueForAutoCreate(state, "2026-12-26"), []);
  });
});

function textPdf(lines) {
  const content = ["BT /F1 12 Tf 40 760 Td"];
  lines.forEach((line, index) => {
    const safe = String(line).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    content.push((index ? "0 -16 Td " : "") + "(" + safe + ") Tj");
  });
  content.push("ET");
  const stream = content.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += (index + 1) + " 0 obj\n" + object + "\nendobj\n";
  });
  const xref = Buffer.byteLength(body);
  body += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  offsets.slice(1).forEach((offset) => {
    body += String(offset).padStart(10, "0") + " 00000 n \n";
  });
  body += "trailer<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(body);
}
