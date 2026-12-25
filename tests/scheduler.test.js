const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const Model = require("../src/model");
const Scheduler = require("../src/scheduler");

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

  it("örnek hafta ızgarasını ve çift nöbet hücrelerini yükler", () => {
    const state = Model.sampleState();
    assert.equal(state.currentWeekStart, "2026-12-21");
    assert.equal(Model.sheetWeekLabel(state.currentWeekStart), "21 - 25 ARALIK 2026");
    const week = state.weeks["2026-12-21"];
    assert.equal(week.assignments.length, 50);
    assert.equal(Object.keys(week.ciftPlaces).length, 6);
    const names = state.teachers.map((t) => t.name);
    assert.ok(names.includes("NURULLAH ATEŞ"));
    assert.ok(names.includes("TUĞBA SAY"));
    const fridayGate = week.assignments.find((a) => a.placeId === "yer_bahce_kapi" && a.weekday === 5);
    const teacher = state.teachers.find((t) => t.id === fridayGate.teacherId);
    assert.equal(teacher.name, "TUĞBA SAY");
    assert.equal(Scheduler.isCiftCell(week, 5, "yer_bahce_kapi"), true);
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
      return state.teachers.find((t) => t.id === assignment.teacherId).name;
    });
    assert.deepEqual(secondRow, ["NURULLAH ATEŞ", "FATMA KOÇ", "NURULLAH ATEŞ", "FATMA KOÇ", "NURULLAH ATEŞ"]);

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
    state.weeks[weekStart].assignments.push({ weekday: 3, placeId: "yer_kat_2", teacherId: "t1" });
    Scheduler.toggleCiftCell(state.weeks[weekStart], 3, "yer_kat_2");
    state.weeks[weekStart].assignments.push({ weekday: 4, placeId: "yer_bahce_ust", teacherId: "t2" });
    Scheduler.toggleCiftCell(state.weeks[weekStart], 4, "yer_bahce_ust");

    report = Scheduler.doubleDutyReport(state, weekStart);
    assert.equal(report.round, 2);
    assert.deepEqual(report.visible.map((row) => row.teacher.id).sort(), ["t1", "t2"]);
    assert.equal(report.visible.find((row) => row.teacher.id === "t1").count, 1);
    assert.equal(Scheduler.ciftNumberAt(state, weekStart, 2, "yer_kat_1", "t0"), 2);
  });
});
