const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Model = require("../src/model");
const Schedule = require("../src/schedule");

const uploadedPdf = path.join(__dirname, "fixtures", "ogretmenler.pdf");
const blackWhitePdf = path.join(__dirname, "fixtures", "ogretmen-siyah-beyaz.pdf");
const elementaryPdf = path.join(__dirname, "fixtures", "dc.pdf");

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

function scanPdf() {
  const stream = "q 10 0 0 10 0 0 cm /Im0 Do Q";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream",
    "<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\nX\nendstream",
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

describe("ders programı", () => {
  it("satır satır PDF gün ve saat okur", async () => {
    const parsed = await Schedule.parseLessonPdf("program.pdf", textPdf([
      "Pazartesi 08:00 Matematik",
      "Carsamba 10:00 Turkce",
    ]));
    assert.equal(parsed.daysRead, true);
    assert.equal(parsed.hoursRead, true);
    assert.deepEqual(parsed.suggestedDays, [1, 3]);
  });

  it("tarama PDF uyarı verir ve boş program üretmez", async () => {
    await assert.rejects(
      () => Schedule.parseLessonPdf("tarama.pdf", scanPdf()),
      /tarama gibi görünüyor/
    );
  });

  it("yüklenen öğretmen PDF’sinden ders olan günleri önerir", async () => {
    const parsed = await Schedule.parseLessonPdf("ÖĞRETMENLER.pdf", fs.readFileSync(uploadedPdf));
    assert.equal(parsed.teachers.length, 18);
    const state = Model.sampleState();
    const byName = {};
    parsed.teachers.forEach((page) => {
      const teacher = Schedule.matchTeacherName(page.teacherName, state.teachers);
      if (teacher) byName[teacher.name] = page;
    });
    assert.deepEqual(byName["FATMA A. YAYLA"].suggestedDays, [2, 3, 4, 5]);
    assert.deepEqual(byName["TUĞBA GÜNEŞ"].suggestedDays, [1, 3, 4, 5]);
    assert.deepEqual(byName["HABİBE BAKAN"].suggestedDays, [1, 2, 4, 5]);
    assert.deepEqual(byName["İREM ATABEK"].suggestedDays, [2, 3, 4, 5]);
    assert.deepEqual(byName["YAKUP CİĞERLİ"].suggestedDays, [1, 2, 3, 4]);
    assert.equal(byName["TUĞBA GÜNEŞ"].hoursRead, true);
    assert.ok(byName["TUĞBA GÜNEŞ"].slots.some((slot) => slot.weekday === 1 && slot.time));
    assert.equal(byName["TUĞBA GÜNEŞ"].slots.some((slot) => slot.weekday === 2), false);
  });

  it("uygun gün kaydı çift nöbet listesini süzer ve kayıtlı haftayı ezmez", async () => {
    const state = Model.sampleState();
    const weekBefore = JSON.stringify(state.weeks);
    const parsed = await Schedule.parseLessonPdf("ÖĞRETMENLER.pdf", fs.readFileSync(uploadedPdf));
    const tugba = state.teachers.find((teacher) => teacher.name === "TUĞBA GÜNEŞ");
    const yakup = state.teachers.find((teacher) => teacher.name === "YAKUP CİĞERLİ");
    const unsaved = state.teachers.find((teacher) => teacher.name === "ÖMER TAN");
    parsed.teachers.forEach((page) => {
      const teacher = Schedule.matchTeacherName(page.teacherName, state.teachers);
      if (!teacher) return;
      state.lessonSchedules[teacher.id] = {
        fileName: "ÖĞRETMENLER.pdf",
        slots: page.slots,
        suggestedDays: page.suggestedDays,
        suitableDays: page.suggestedDays.slice(),
        daysRead: page.daysRead,
        hoursRead: page.hoursRead,
        saved: true,
      };
    });
    state.lessonSchedules[tugba.id].suitableDays = [1, 3, 4];
    const normalized = Model.normalizeState(state);
    assert.equal(Model.teacherSuitableOnDay(normalized, tugba.id, 2), false);
    assert.equal(Model.teacherSuitableOnDay(normalized, tugba.id, 4), true);
    assert.equal(Model.teacherSuitableOnDay(normalized, yakup.id, 5), false);
    assert.equal(Model.teacherSuitableOnDay(normalized, yakup.id, 2), true);
    assert.equal(Model.teacherSuitableOnDay(normalized, unsaved.id, 2), true);
    assert.equal(JSON.stringify(normalized.weeks), weekBefore);
  });

  it("siyah beyaz toplu PDF listedeki öğretmenlerle eşleşir", async () => {
    const parsed = await Schedule.parseLessonPdf("ÖĞRETMEN SİYAH BEYAZ.pdf", fs.readFileSync(blackWhitePdf));
    assert.equal(parsed.teachers.length, 18);
    const state = Model.sampleState();
    const matched = [];
    const byName = {};
    parsed.teachers.forEach((page) => {
      const teacher = Schedule.matchTeacherName(page.teacherName, state.teachers);
      if (!teacher) return;
      matched.push(teacher.name);
      byName[teacher.name] = page;
    });
    assert.equal(matched.length, 11);
    assert.deepEqual(byName["FATMA A. YAYLA"].suggestedDays, [2, 3, 4, 5]);
    assert.deepEqual(byName["TUĞBA GÜNEŞ"].suggestedDays, [2, 3, 4]);
    assert.deepEqual(byName["FATMA KOÇ"].suggestedDays, [2, 3, 5]);
    assert.ok(byName["FATMA A. YAYLA"].slots.some((slot) => /5A/.test(slot.text) && /TRK/.test(slot.text)));
    const edited = byName["TUĞBA GÜNEŞ"].slots.filter((slot) => slot.weekday !== 2);
    assert.deepEqual(Schedule.daysFromSlots(edited), [3, 4]);
  });

  it("ilkokul sınıf çizelgesi listedeki öğretmenlerle eşleşir ve kayıtlı haftayı ezmez", async () => {
    const parsed = await Schedule.parseLessonPdf("dc.PDF", fs.readFileSync(elementaryPdf));
    const state = Model.sampleState();
    const weekBefore = JSON.stringify(state.weeks);
    const matched = [];
    const byName = {};
    parsed.teachers.forEach((page) => {
      const teacher = Schedule.matchTeacherName(page.teacherName, state.teachers);
      if (!teacher) return;
      matched.push(teacher.name);
      byName[teacher.name] = page;
      state.lessonSchedules[teacher.id] = {
        fileName: "dc.PDF",
        slots: page.slots,
        suggestedDays: page.suggestedDays,
        suitableDays: page.suggestedDays.slice(),
        daysRead: page.daysRead,
        hoursRead: page.hoursRead,
        saved: true,
      };
    });
    assert.equal(matched.length, 13);
    assert.deepEqual(byName["DERYA EREKLİ"].suggestedDays, [1, 2, 3, 4, 5]);
    assert.ok(byName["DERYA EREKLİ"].slots.some((slot) => slot.weekday === 1 && slot.time === "09:00" && /1A/.test(slot.text) && /HAYAT BİLGİSİ/.test(slot.text)));
    assert.ok(byName["EDA TÜRK"].slots.some((slot) => /1B/.test(slot.text)));
    assert.ok(byName["ŞEYDA A. HAVA"].slots.some((slot) => /4A/.test(slot.text)));
    assert.ok(byName["M. GAMZE SÜRÜCÜ"].slots.some((slot) => /3C/.test(slot.text)));
    assert.equal(byName["ÖZGÜ GÜNGÖR"].slots.every((slot) => /YABANCI DİL/.test(slot.text)), true);
    const edited = byName["EDA TÜRK"].slots.map((slot) => slot.weekday === 1 && slot.time === "09:00" ? Object.assign({}, slot, { text: "1B MATEMATİK" }) : slot);
    assert.equal(edited.find((slot) => slot.weekday === 1 && slot.time === "09:00").text, "1B MATEMATİK");
    const normalized = Model.normalizeState(state);
    assert.equal(JSON.stringify(normalized.weeks), weekBefore);
    const blackWhite = await Schedule.parseLessonPdf("ÖĞRETMEN SİYAH BEYAZ.pdf", fs.readFileSync(blackWhitePdf));
    const blackMatched = blackWhite.teachers.filter((page) => Schedule.matchTeacherName(page.teacherName, state.teachers));
    assert.equal(blackMatched.length, 11);
  });

  it("ilkokul ve ortaokul toplu PDF birbirinin programını silmez", async () => {
    const state = Model.sampleState();
    const weekBefore = JSON.stringify(state.weeks);
    const elementary = await Schedule.parseLessonPdf("dc.PDF", fs.readFileSync(elementaryPdf));
    const blackWhite = await Schedule.parseLessonPdf("ÖĞRETMEN SİYAH BEYAZ.pdf", fs.readFileSync(blackWhitePdf));
    function applyAll(parsed, fileName) {
      parsed.teachers.forEach((page) => {
        const teacher = Schedule.matchTeacherName(page.teacherName, state.teachers);
        if (!teacher) return;
        state.lessonSchedules[teacher.id] = Schedule.mergeTeacherSchedule(state.lessonSchedules[teacher.id], fileName, page);
      });
    }
    applyAll(blackWhite, "ÖĞRETMEN SİYAH BEYAZ.pdf");
    applyAll(elementary, "dc.PDF");
    const derya = state.teachers.find((teacher) => teacher.name === "DERYA EREKLİ");
    const yayla = state.teachers.find((teacher) => teacher.name === "FATMA A. YAYLA");
    const tugba = state.teachers.find((teacher) => teacher.name === "TUĞBA GÜNEŞ");
    assert.match(state.lessonSchedules[derya.id].fileName, /dc\.PDF/);
    assert.match(state.lessonSchedules[yayla.id].fileName, /ÖĞRETMEN SİYAH BEYAZ\.pdf/);
    assert.ok(state.lessonSchedules[derya.id].slots.some((slot) => /1A/.test(slot.text) && /HAYAT BİLGİSİ/.test(slot.text)));
    assert.ok(state.lessonSchedules[yayla.id].slots.some((slot) => /5A/.test(slot.text) && /TRK/.test(slot.text)));
    assert.ok(state.lessonSchedules[tugba.id].slots.some((slot) => /4A/.test(slot.text)));
    assert.ok(state.lessonSchedules[tugba.id].slots.some((slot) => /DKAB|AHLAK|PEYGAMBER/.test(slot.text)));
    const edited = state.lessonSchedules[derya.id].slots.map((slot) => (
      slot.weekday === 1 && slot.time === "09:00" ? Object.assign({}, slot, { text: "1A MATEMATİK" }) : slot
    ));
    state.lessonSchedules[derya.id].slots = edited;
    const normalized = Model.normalizeState(state);
    assert.equal(normalized.lessonSchedules[derya.id].slots.find((slot) => slot.weekday === 1 && slot.time === "09:00").text, "1A MATEMATİK");
    assert.ok(normalized.lessonSchedules[yayla.id].slots.some((slot) => /5A/.test(slot.text)));
    assert.equal(JSON.stringify(normalized.weeks), weekBefore);
  });
});
