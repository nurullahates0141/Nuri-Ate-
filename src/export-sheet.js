(function (root) {
  function xmlEscape(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function teacherName(state, id) {
    const teacher = (state.teachers || []).find(function (t) { return t.id === id; });
    return teacher ? teacher.name : "";
  }

  function assignmentOf(week, weekday, placeId) {
    return ((week && week.assignments) || []).find(function (a) {
      return a.weekday === weekday && a.placeId === placeId;
    }) || null;
  }

  function cellText(state, week, weekday, placeId) {
    const Model = root.NobetModel;
    const assignment = assignmentOf(week, weekday, placeId);
    if (assignment && assignment.teacherId) return teacherName(state, assignment.teacherId);
    if (Model.isHolidayWeekday && week && Model.isHolidayWeekday(week.weekStart || state.currentWeekStart, weekday, state)) {
      return "Resmi tatil";
    }
    return "";
  }

  function cellMark(state, week, weekday, placeId) {
    const Model = root.NobetModel;
    const assignment = assignmentOf(week, weekday, placeId);
    const sampleRed = Boolean(assignment && assignment.red);
    if (Model.isCiftExemptPlaceId && Model.isCiftExemptPlaceId(state, placeId)) {
      const place = Model.placeById ? Model.placeById(state, placeId) : null;
      const cikis = placeId === "yer_cikis_bahce_kapi" || placeId === "yer_cikis_kat_2" || (place && place.section === "cikis");
      const Scheduler = root.NobetScheduler;
      const cikisCiftName = Boolean(
        cikis &&
        assignment &&
        assignment.teacherId &&
        Scheduler &&
        Scheduler.isDayCiftTeacher &&
        Scheduler.isDayCiftTeacher(state, week, weekday, assignment.teacherId)
      );
      return { text: "", cift: false, tab: false, sampleRed: cikisCiftName };
    }
    const cift = week && week.ciftPlaces && week.ciftPlaces[weekday + ":" + placeId];
    return {
      text: "",
      cift: Boolean(cift) || sampleRed,
      tab: cift === "tab",
      sampleRed: sampleRed,
    };
  }

  function currentWeek(state) {
    return (state.weeks || {})[state.currentWeekStart] || { assignments: [], ciftPlaces: {} };
  }

  function instructionsOf(state) {
    const Model = root.NobetModel;
    return state.instructions || Model.DEFAULT_INSTRUCTIONS;
  }

  function sheetRows(state) {
    const Model = root.NobetModel;
    const week = currentWeek(state);
    const days = Model.WEEKDAYS;
    const rows = [];
    rows.push([
      Model.schoolYearLabel(state.currentWeekStart),
      Model.sheetWeekLabel(state.currentWeekStart),
      "",
      "",
      "",
      Model.formatNowLabel(new Date()),
    ]);
    rows.push([Model.sheetWeekLabel(state.currentWeekStart)].concat(days.map(function (d) { return d.header; })));
    Model.placesBySection(state, "main").forEach(function (place) {
      rows.push([place.name].concat(days.map(function (d) { return cellText(state, week, d.id, place.id); })));
    });
    rows.push(["ÇIKIŞ", "", "", "", "", ""]);
    Model.placesBySection(state, "cikis").forEach(function (place) {
      rows.push([place.name].concat(days.map(function (d) { return cellText(state, week, d.id, place.id); })));
    });
    rows.push([]);
    rows.push(["Görev talimatnamesi"]);
    instructionsOf(state).forEach(function (line, index) {
      rows.push([index + 1 + ". " + line]);
    });
    rows.push([]);
    rows.push(["", "", "", "", state.principalName || "Oktay ŞİRİN"]);
    rows.push(["", "", "", "", state.principalTitle || "Okul Müdürü"]);
    return rows;
  }

  function colName(index) {
    return String.fromCharCode(65 + index);
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i += 1) {
      crc ^= bytes[i];
      for (let bit = 0; bit < 8; bit += 1) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipStore(files) {
    const encoder = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    files.forEach(function (file) {
      const name = encoder.encode(file.name);
      const data = typeof file.data === "string" ? encoder.encode(file.data) : file.data;
      const crc = crc32(data);
      const local = new Uint8Array(30 + name.length + data.length);
      const view = new DataView(local.buffer);
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(4, 20, true);
      view.setUint16(6, 0x0800, true);
      view.setUint16(8, 0, true);
      view.setUint32(14, crc, true);
      view.setUint32(18, data.length, true);
      view.setUint32(22, data.length, true);
      view.setUint16(26, name.length, true);
      local.set(name, 30);
      local.set(data, 30 + name.length);
      locals.push(local);

      const central = new Uint8Array(46 + name.length);
      const cview = new DataView(central.buffer);
      cview.setUint32(0, 0x02014b50, true);
      cview.setUint16(4, 20, true);
      cview.setUint16(6, 20, true);
      cview.setUint16(8, 0x0800, true);
      cview.setUint16(10, 0, true);
      cview.setUint32(16, crc, true);
      cview.setUint32(20, data.length, true);
      cview.setUint32(24, data.length, true);
      cview.setUint16(28, name.length, true);
      cview.setUint32(42, offset, true);
      central.set(name, 46);
      centrals.push(central);
      offset += local.length;
    });
    const centralSize = centrals.reduce(function (sum, part) { return sum + part.length; }, 0);
    const end = new Uint8Array(22);
    const eview = new DataView(end.buffer);
    eview.setUint32(0, 0x06054b50, true);
    eview.setUint16(8, files.length, true);
    eview.setUint16(10, files.length, true);
    eview.setUint32(12, centralSize, true);
    eview.setUint32(16, offset, true);
    const total = offset + centralSize + end.length;
    const out = new Uint8Array(total);
    let pos = 0;
    locals.concat(centrals).concat([end]).forEach(function (part) {
      out.set(part, pos);
      pos += part.length;
    });
    return out;
  }

  function xlsxCell(ref, text, style) {
    return (
      '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t>' +
      xmlEscape(text || "") +
      "</t></is></c>"
    );
  }

  function buildExcel(state) {
    const Model = root.NobetModel;
    const week = currentWeek(state);
    const days = Model.WEEKDAYS;
    const style = {
      plain: 0, header: 1, date: 2, gray: 3, yellow: 4, name: 5, cift: 6, tab: 7,
      band: 8, cikisPlace: 9, cikisName: 10, title: 11, instruction: 12, note: 13,
      principal: 14, principalTitle: 15, cikisRed: 16,
    };
    const rows = [];
    const merges = [];
    let rowNumber = 1;

    function addRow(height, cells) {
      rows.push('<row r="' + rowNumber + '" ht="' + height + '" customHeight="1">' + cells.join("") + "</row>");
      rowNumber += 1;
      return rowNumber - 1;
    }

    addRow(24, [
      xlsxCell("A1", Model.schoolYearLabel(state.currentWeekStart), style.date),
      xlsxCell("B1", Model.sheetWeekLabel(state.currentWeekStart), style.header),
      xlsxCell("C1", "", style.header),
      xlsxCell("D1", "", style.header),
      xlsxCell("E1", "", style.header),
      xlsxCell("F1", Model.formatNowLabel(new Date()), style.header),
    ]);
    merges.push("B1:E1");
    addRow(24, [xlsxCell("A2", Model.sheetWeekLabel(state.currentWeekStart), style.date)].concat(
      days.map(function (day, index) { return xlsxCell(colName(index + 1) + "2", day.header, style.header); })
    ));

    function placeRows(section) {
      Model.placesBySection(state, section).forEach(function (place) {
        const placeStyle = section === "cikis" ? style.cikisPlace : place.tone === "gray" ? style.gray : style.yellow;
        const cells = [xlsxCell("A" + rowNumber, place.name, placeStyle)];
        days.forEach(function (day, index) {
          const mark = cellMark(state, week, day.id, place.id);
          const cellStyle = mark.tab ? style.tab : mark.cift && section !== "cikis" ? style.cift : section === "cikis" && mark.sampleRed ? style.cikisRed : section === "cikis" ? style.cikisName : style.name;
          cells.push(xlsxCell(colName(index + 1) + rowNumber, cellText(state, week, day.id, place.id), cellStyle));
        });
        addRow(22, cells);
      });
    }

    placeRows("main");
    addRow(10, []);
    const bandRow = addRow(24, [xlsxCell("A" + rowNumber, "ÇIKIŞ", style.band)].concat(
      [1, 2, 3, 4, 5].map(function (index) { return xlsxCell(colName(index) + rowNumber, "", style.band); })
    ));
    merges.push("A" + bandRow + ":F" + bandRow);
    placeRows("cikis");
    addRow(10, []);
    const titleRow = addRow(22, [xlsxCell("A" + rowNumber, "Görev talimatnamesi", style.title)]);
    merges.push("A" + titleRow + ":F" + titleRow);
    instructionsOf(state).forEach(function (line, index) {
      const noteRow = addRow(20, [xlsxCell("A" + rowNumber, index + 1 + ". " + line, index === 3 ? style.note : style.instruction)]);
      merges.push("A" + noteRow + ":F" + noteRow);
    });
    addRow(16, []);
    const principalRow = addRow(22, [xlsxCell("E" + rowNumber, state.principalName || "Oktay ŞİRİN", style.principal)]);
    merges.push("E" + principalRow + ":F" + principalRow);
    const titleSignRow = addRow(20, [xlsxCell("E" + rowNumber, state.principalTitle || "Okul Müdürü", style.principalTitle)]);
    merges.push("E" + titleSignRow + ":F" + titleSignRow);

    const sheet =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
      '<dimension ref="A1:F' + (rowNumber - 1) + '"/>' +
      '<sheetViews><sheetView workbookViewId="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="18"/>' +
      '<cols><col min="1" max="1" width="22" customWidth="1"/><col min="2" max="6" width="20" customWidth="1"/></cols>' +
      "<sheetData>" + rows.join("") + "</sheetData>" +
      '<mergeCells count="' + merges.length + '">' +
      merges.map(function (ref) { return '<mergeCell ref="' + ref + '"/>'; }).join("") +
      "</mergeCells>" +
      '<pageMargins left="0.3" right="0.3" top="0.3" bottom="0.3" header="0.2" footer="0.2"/>' +
      '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="1" paperSize="9"/>' +
      "</worksheet>";

    const styles =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="8">' +
      '<font><sz val="10"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="11"/><color rgb="FFF4E4B3"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><color rgb="FFFF0000"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="10"/><color rgb="FF7A1212"/><name val="Calibri"/></font>' +
      '<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
      '<font><i/><sz val="10"/><color rgb="FFE36B7A"/><name val="Calibri"/></font>' +
      "</fonts>" +
      '<fills count="10">' +
      '<fill><patternFill patternType="none"/></fill>' +
      '<fill><patternFill patternType="gray125"/></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor rgb="FF1F4E79"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor rgb="FFD9D9D9"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor rgb="FFFFF2CC"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor rgb="FFFFFFFF"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFC6EFCE"/><bgColor rgb="FFC6EFCE"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFF4C7C3"/><bgColor rgb="FFF4C7C3"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFC4A035"/><bgColor rgb="FFC4A035"/></patternFill></fill>' +
      '<fill><patternFill patternType="solid"><fgColor rgb="FFFFF8DC"/><bgColor rgb="FFFFF8DC"/></patternFill></fill>' +
      "</fills>" +
      '<borders count="3">' +
      '<border><left/><right/><top/><bottom/><diagonal/></border>' +
      '<border><left style="thin"><color rgb="FF1F4E79"/></left><right style="thin"><color rgb="FF1F4E79"/></right><top style="thin"><color rgb="FF1F4E79"/></top><bottom style="thin"><color rgb="FF1F4E79"/></bottom><diagonal/></border>' +
      '<border><left style="thin"><color rgb="FFB4B4B4"/></left><right style="thin"><color rgb="FFB4B4B4"/></right><top style="thin"><color rgb="FFB4B4B4"/></top><bottom style="thin"><color rgb="FFB4B4B4"/></bottom><diagonal/></border>' +
      "</borders>" +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="17">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="5" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="6" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="5" fillId="7" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="6" fillId="8" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="9" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      '<xf numFmtId="0" fontId="4" fillId="9" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' +
      "</cellXfs>" +
      "</styleSheet>";

    return zipStore([
      {
        name: "[Content_Types].xml",
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
          "</Types>",
      },
      {
        name: "_rels/.rels",
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          "</Relationships>",
      },
      {
        name: "xl/workbook.xml",
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
          'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Cizelge" sheetId="1" r:id="rId1"/></sheets>' +
          "</workbook>",
      },
      {
        name: "xl/_rels/workbook.xml.rels",
        data:
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
          "</Relationships>",
      },
      { name: "xl/styles.xml", data: styles },
      { name: "xl/worksheets/sheet1.xml", data: sheet },
    ]);
  }

  function drawSheet(state) {
    const Model = root.NobetModel;
    const week = currentWeek(state);
    const canvas = document.createElement("canvas");
    canvas.width = 1754;
    canvas.height = 1240;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const days = Model.WEEKDAYS;
    const main = Model.placesBySection(state, "main");
    const cikis = Model.placesBySection(state, "cikis");
    const left = 36;
    const top = 28;
    const colW = [250, 286, 286, 286, 286, 286];
    const tableW = colW.reduce(function (sum, width) { return sum + width; }, 0);
    const rowH = 42;

    function fitFont(text, maxWidth, startSize, weight) {
      let size = startSize;
      ctx.font = weight + " " + size + "px 'Segoe UI', 'Noto Sans', sans-serif";
      while (size > 10 && ctx.measureText(text).width > maxWidth - 12) {
        size -= 1;
        ctx.font = weight + " " + size + "px 'Segoe UI', 'Noto Sans', sans-serif";
      }
    }

    function drawCentered(text, x, y, w, h, color, size, weight) {
      fitFont(text, w, size, weight || "700");
      ctx.fillStyle = color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x + w / 2, y + h / 2);
    }

    function drawCell(x, y, w, h, fill, text, color, size) {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "#b4b4b4";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      if (text) drawCentered(text, x, y, w, h, color || "#222222", size || 16);
    }

    let y = top;
    let x = left;
    ctx.fillStyle = "#1f4e79";
    ctx.fillRect(left, y, tableW, 40);
    ctx.fillStyle = "#f4e4b3";
    ctx.font = "700 18px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(Model.schoolYearLabel(state.currentWeekStart), left + 16, y + 20);
    ctx.textAlign = "center";
    ctx.fillText(Model.sheetWeekLabel(state.currentWeekStart), left + tableW / 2, y + 20);
    ctx.textAlign = "right";
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 16px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(Model.formatNowLabel(new Date()), left + tableW - 16, y + 20);
    y += 40;
    x = left;
    drawCell(x, y, colW[0], rowH, "#1f4e79", Model.sheetWeekLabel(state.currentWeekStart), "#f4e4b3", 16);
    x += colW[0];
    days.forEach(function (day, index) {
      drawCell(x, y, colW[index + 1], rowH, "#1f4e79", day.header, "#ffffff", 16);
      x += colW[index + 1];
    });
    y += rowH;

    function drawPlaces(places, section) {
      places.forEach(function (place) {
        let cellX = left;
        const placeFill = section === "cikis" || place.tone !== "gray" ? "#fff2cc" : "#d9d9d9";
        drawCell(cellX, y, colW[0], rowH, placeFill, place.name, "#222222", 15);
        cellX += colW[0];
        days.forEach(function (day, index) {
          const mark = cellMark(state, week, day.id, place.id);
          const holiday = Model.isHolidayWeekday && Model.isHolidayWeekday(week.weekStart || state.currentWeekStart, day.id, state) && !assignmentOf(week, day.id, place.id);
          const fill = holiday ? "#f3efe6" : mark.tab ? "#f4c7c3" : mark.cift && section !== "cikis" ? "#c6efce" : section === "cikis" ? "#fff8dc" : "#ffffff";
          const named = Boolean(cellText(state, week, day.id, place.id));
          const color = holiday ? "#5c5346" : mark.tab ? "#7a1212" : (mark.cift || mark.sampleRed) && named ? "#ff0000" : "#222222";
          drawCell(cellX, y, colW[index + 1], rowH, fill, cellText(state, week, day.id, place.id), color, 15);
          cellX += colW[index + 1];
        });
        y += rowH;
      });
    }

    drawPlaces(main, "main");
    y += 18;
    ctx.fillStyle = "#c4a035";
    ctx.fillRect(left, y, tableW, 36);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 18px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("ÇIKIŞ", left + 18, y + 18);
    y += 36;
    drawPlaces(cikis, "cikis");
    y += 28;

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#1d2a24";
    ctx.font = "700 20px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText("Görev talimatnamesi", left, y);
    y += 28;
    instructionsOf(state).forEach(function (line, index) {
      ctx.fillStyle = index === 3 ? "#e36b7a" : "#1d2a24";
      ctx.font = (index === 3 ? "italic " : "") + "16px 'Segoe UI', 'Noto Sans', sans-serif";
      const note = index + 1 + ". " + line;
      ctx.fillText(note, left, y);
      if (index === 3) {
        const noteWidth = ctx.measureText(note).width;
        ctx.strokeStyle = "#e36b7a";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, y + 3);
        ctx.lineTo(left + noteWidth, y + 3);
        ctx.stroke();
      }
      y += 24;
    });

    ctx.fillStyle = "#1d2a24";
    ctx.textAlign = "center";
    ctx.font = "700 20px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(state.principalName || "Oktay ŞİRİN", left + tableW - 120, 1168);
    ctx.font = "16px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(state.principalTitle || "Okul Müdürü", left + tableW - 120, 1194);

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height * 0.48);
    ctx.rotate(-Math.PI / 7);
    ctx.fillStyle = "rgba(150, 150, 150, 0.28)";
    ctx.font = "700 92px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Sayfa 1", 0, 0);
    ctx.restore();

    ctx.strokeStyle = "#5b9bd5";
    ctx.lineWidth = 6;
    ctx.strokeRect(14, 12, canvas.width - 28, canvas.height - 24);
    return canvas;
  }

  function jpegBytes(canvas) {
    const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
    const raw = atob(dataUrl.split(",")[1]);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  function buildPdf(state) {
    const canvas = drawSheet(state);
    const jpeg = jpegBytes(canvas);
    const pageW = 841.89;
    const pageH = 595.28;
    const encoder = new TextEncoder();
    const chunks = [];
    const offsets = [0];
    function add(text) {
      chunks.push(typeof text === "string" ? encoder.encode(text) : text);
    }
    function mark() {
      offsets.push(chunks.reduce(function (n, part) { return n + part.length; }, 0));
    }
    add("%PDF-1.4\n");
    mark();
    add("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
    mark();
    add("2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n");
    mark();
    add(
      "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        pageW +
        " " +
        pageH +
        "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >> endobj\n"
    );
    mark();
    add(
      "4 0 obj << /Type /XObject /Subtype /Image /Width " +
        canvas.width +
        " /Height " +
        canvas.height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        jpeg.length +
        " >> stream\n"
    );
    add(jpeg);
    add("\nendstream endobj\n");
    const content = "q " + pageW + " 0 0 " + pageH + " 0 0 cm /Im0 Do Q\n";
    mark();
    add("5 0 obj << /Length " + content.length + " >> stream\n" + content + "endstream endobj\n");
    const xrefStart = chunks.reduce(function (n, part) { return n + part.length; }, 0);
    let xref = "xref\n0 6\n0000000000 65535 f \n";
    for (let i = 1; i <= 5; i += 1) {
      xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
    }
    add(xref);
    add("trailer << /Size 6 /Root 1 0 R >>\nstartxref\n" + xrefStart + "\n%%EOF");
    const total = chunks.reduce(function (n, part) { return n + part.length; }, 0);
    const out = new Uint8Array(total);
    let pos = 0;
    chunks.forEach(function (part) {
      out.set(part, pos);
      pos += part.length;
    });
    return out;
  }

  root.NobetExport = {
    buildExcel: buildExcel,
    buildPdf: buildPdf,
    sheetRows: sheetRows,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
