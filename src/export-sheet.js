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

  function cellText(state, week, weekday, placeId) {
    const assignment = ((week && week.assignments) || []).find(function (a) {
      return a.weekday === weekday && a.placeId === placeId;
    });
    if (!assignment || !assignment.teacherId) return "";
    return teacherName(state, assignment.teacherId);
  }

  function sheetRows(state) {
    const Model = root.NobetModel;
    const week = (state.weeks || {})[state.currentWeekStart] || { assignments: [], ciftPlaces: {} };
    const days = Model.WEEKDAYS;
    const rows = [];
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
    (state.instructions || Model.DEFAULT_INSTRUCTIONS).forEach(function (line, index) {
      rows.push([index + 1 + ". " + line]);
    });
    rows.push([]);
    rows.push(["", "", "", "", state.principalName || "Oktay ŞİRİN"]);
    rows.push(["", "", "", "", state.principalTitle || "Okul Müdürü"]);
    return rows;
  }

  function buildExcel(state) {
    const rows = sheetRows(state);
    const body = rows
      .map(function (row) {
        const cells = [];
        for (let i = 0; i < 6; i += 1) {
          cells.push('<Cell><Data ss:Type="String">' + xmlEscape(row[i] || "") + "</Data></Cell>");
        }
        return "<Row>" + cells.join("") + "</Row>";
      })
      .join("");
    return (
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<?mso-application progid="Excel.Sheet"?>\n' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      '<Worksheet ss:Name="Cizelge"><Table>' +
      body +
      "</Table></Worksheet></Workbook>"
    );
  }

  function drawSheet(state) {
    const Model = root.NobetModel;
    const week = (state.weeks || {})[state.currentWeekStart] || { assignments: [], ciftPlaces: {} };
    const canvas = document.createElement("canvas");
    canvas.width = 1754;
    canvas.height = 1240;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1d2a24";
    ctx.font = "700 28px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(state.schoolName || "Nöbet Çizelgesi", 48, 52);

    const days = Model.WEEKDAYS;
    const main = Model.placesBySection(state, "main");
    const cikis = Model.placesBySection(state, "cikis");
    const left = 48;
    const top = 78;
    const colW = [280, 275, 275, 275, 275, 275];
    const rowH = 36;

    function drawTable(startY, places, headerLabel, headerFill, skipHeader) {
      let y = startY;
      if (!skipHeader) {
        ctx.fillStyle = headerFill;
        ctx.fillRect(left, y, colW.reduce(function (a, b) { return a + b; }, 0), rowH);
        ctx.fillStyle = "#ffffff";
        ctx.font = "700 16px 'Segoe UI', 'Noto Sans', sans-serif";
        ctx.fillText(headerLabel, left + 10, y + 24);
        days.forEach(function (day, index) {
          const x = left + colW[0] + index * colW[index + 1];
          ctx.fillText(day.header, x + 12, y + 24);
        });
        y += rowH;
      }
      places.forEach(function (place) {
        let x = left;
        ctx.fillStyle = place.tone === "gray" ? "#ececec" : "#fff3c4";
        ctx.fillRect(x, y, colW[0], rowH);
        ctx.strokeStyle = "#c8c8c8";
        ctx.strokeRect(x, y, colW[0], rowH);
        ctx.fillStyle = "#1d2a24";
        ctx.font = "700 14px 'Segoe UI', 'Noto Sans', sans-serif";
        ctx.fillText(place.name, x + 8, y + 23);
        x += colW[0];
        days.forEach(function (day, index) {
          const text = cellText(state, week, day.id, place.id);
          const cift = week.ciftPlaces && week.ciftPlaces[day.id + ":" + place.id];
          ctx.fillStyle = cift === "tab" ? "#f4c7c3" : cift ? "#c6efce" : "#ffffff";
          ctx.fillRect(x, y, colW[index + 1], rowH);
          ctx.strokeRect(x, y, colW[index + 1], rowH);
          ctx.fillStyle = cift ? "#ff0000" : "#222222";
          ctx.font = "700 13px 'Segoe UI', 'Noto Sans', sans-serif";
          ctx.fillText(text, x + 8, y + 23);
          x += colW[index + 1];
        });
        y += rowH;
      });
      return y;
    }

    let y = drawTable(top, main, Model.sheetWeekLabel(state.currentWeekStart), "#1f4e79");
    y += 16;
    ctx.fillStyle = "#c4a035";
    ctx.fillRect(left, y, colW.reduce(function (a, b) { return a + b; }, 0), 32);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 16px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText("ÇIKIŞ", left + 760, y + 22);
    y += 32;
    y = drawTable(y, cikis, "", "#1f4e79", true);
    y += 28;
    ctx.fillStyle = "#1d2a24";
    ctx.font = "700 18px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText("Görev talimatnamesi", left, y);
    y += 26;
    ctx.font = "15px 'Segoe UI', 'Noto Sans', sans-serif";
    (state.instructions || Model.DEFAULT_INSTRUCTIONS).forEach(function (line, index) {
      ctx.fillStyle = index === 3 ? "#e36b7a" : "#1d2a24";
      ctx.fillText(index + 1 + ". " + line, left, y);
      y += 22;
    });
    ctx.fillStyle = "#1d2a24";
    ctx.font = "700 18px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(state.principalName || "Oktay ŞİRİN", 1380, 1160);
    ctx.font = "16px 'Segoe UI', 'Noto Sans', sans-serif";
    ctx.fillText(state.principalTitle || "Okul Müdürü", 1405, 1186);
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
