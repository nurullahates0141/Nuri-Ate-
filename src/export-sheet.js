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
    const assignment = assignmentOf(week, weekday, placeId);
    if (!assignment || !assignment.teacherId) return "";
    return teacherName(state, assignment.teacherId);
  }

  function cellMark(state, week, weekday, placeId) {
    const Model = root.NobetModel;
    if (Model.isCiftExemptPlaceId && Model.isCiftExemptPlaceId(state, placeId)) {
      return { text: "", cift: false, tab: false };
    }
    const assignment = assignmentOf(week, weekday, placeId);
    const cift = week && week.ciftPlaces && week.ciftPlaces[weekday + ":" + placeId];
    return {
      text: "",
      cift: Boolean(cift && assignment && assignment.teacherId),
      tab: cift === "tab",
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

  function excelCell(text, style, mergeAcross) {
    const merge = mergeAcross ? ' ss:MergeAcross="' + mergeAcross + '"' : "";
    return '<Cell ss:StyleID="' + style + '"' + merge + '><Data ss:Type="String">' + xmlEscape(text || "") + "</Data></Cell>";
  }

  function buildExcel(state) {
    const Model = root.NobetModel;
    const week = currentWeek(state);
    const days = Model.WEEKDAYS;
    const rows = [];

    rows.push(
      "<Row ss:Height=\"24\">" +
        excelCell(Model.sheetWeekLabel(state.currentWeekStart), "date") +
        days.map(function (day) { return excelCell(day.header, "header"); }).join("") +
      "</Row>"
    );

    function placeRows(section) {
      Model.placesBySection(state, section).forEach(function (place) {
        const placeStyle = section === "cikis" ? "cikisPlace" : place.tone === "gray" ? "gray" : "yellow";
        const cells = [excelCell(place.name, placeStyle)];
        days.forEach(function (day) {
          const mark = cellMark(state, week, day.id, place.id);
          const style = mark.tab ? "tab" : mark.cift ? "cift" : section === "cikis" ? "cikisName" : "name";
          cells.push(excelCell(cellText(state, week, day.id, place.id), style));
        });
        rows.push('<Row ss:Height="22">' + cells.join("") + "</Row>");
      });
    }

    placeRows("main");
    rows.push('<Row ss:Height="10"></Row>');
    rows.push('<Row ss:Height="24">' + excelCell("ÇIKIŞ", "bandLeft", 5) + "</Row>");
    placeRows("cikis");
    rows.push('<Row ss:Height="10"></Row>');
    rows.push('<Row ss:Height="22">' + excelCell("Görev talimatnamesi", "title", 5) + "</Row>");
    instructionsOf(state).forEach(function (line, index) {
      rows.push('<Row ss:Height="20">' + excelCell(index + 1 + ". " + line, index === 3 ? "note" : "instruction", 5) + "</Row>");
    });
    rows.push('<Row ss:Height="16"></Row>');
    rows.push('<Row ss:Height="22">' + excelCell("", "plain", 3) + excelCell(state.principalName || "Oktay ŞİRİN", "principal", 1) + "</Row>");
    rows.push('<Row ss:Height="20">' + excelCell("", "plain", 3) + excelCell(state.principalTitle || "Okul Müdürü", "principalTitle", 1) + "</Row>");

    return (
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<?mso-application progid="Excel.Sheet"?>\n' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
      'xmlns:o="urn:schemas-microsoft-com:office:office" ' +
      'xmlns:x="urn:schemas-microsoft-com:office:excel" ' +
      'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n' +
      "<Styles>" +
      '<Style ss:ID="plain"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>' +
      '<Style ss:ID="header"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="11"/><Interior ss:Color="#1F4E79" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/></Borders></Style>' +
      '<Style ss:ID="date"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#F4E4B3" ss:Size="11"/><Interior ss:Color="#1F4E79" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#1F4E79"/></Borders></Style>' +
      '<Style ss:ID="gray"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10"/><Interior ss:Color="#D9D9D9" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="yellow"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10"/><Interior ss:Color="#FFF2CC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="name"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10"/><Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="cift"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10" ss:Color="#FF0000"/><Interior ss:Color="#C6EFCE" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="tab"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10" ss:Color="#7A1212"/><Interior ss:Color="#F4C7C3" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="band"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="12"/><Interior ss:Color="#C4A035" ss:Pattern="Solid"/></Style>' +
      '<Style ss:ID="bandLeft"><Alignment ss:Horizontal="Left" ss:Vertical="Center" ss:Indent="1"/><Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="12"/><Interior ss:Color="#C4A035" ss:Pattern="Solid"/></Style>' +
      '<Style ss:ID="cikisPlace"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10"/><Interior ss:Color="#FFF2CC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="cikisName"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="10"/><Interior ss:Color="#FFF8DC" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#B4B4B4"/></Borders></Style>' +
      '<Style ss:ID="title"><Alignment ss:Horizontal="Left" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="12"/></Style>' +
      '<Style ss:ID="instruction"><Alignment ss:Horizontal="Left" ss:Vertical="Center"/><Font ss:Size="10"/></Style>' +
      '<Style ss:ID="note"><Alignment ss:Horizontal="Left" ss:Vertical="Center"/><Font ss:Size="10" ss:Color="#E36B7A" ss:Italic="1"/></Style>' +
      '<Style ss:ID="principal"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="12"/></Style>' +
      '<Style ss:ID="principalTitle"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:Size="11"/></Style>' +
      "</Styles>\n" +
      '<Worksheet ss:Name="Cizelge"><Table>' +
      '<Column ss:Width="130"/><Column ss:Width="120"/><Column ss:Width="120"/><Column ss:Width="120"/><Column ss:Width="120"/><Column ss:Width="120"/>' +
      rows.join("") +
      "</Table>" +
      '<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">' +
      "<PageSetup><Layout x:Orientation=\"Landscape\"/><Header x:Margin=\"0.2\"/><Footer x:Margin=\"0.2\"/>" +
      '<PageMargins x:Bottom="0.3" x:Left="0.3" x:Right="0.3" x:Top="0.3"/></PageSetup>' +
      "<FitToPage/><Print><FitWidth>1</FitWidth><FitHeight>1</FitHeight><ValidPrinterInfo/></Print>" +
      "</WorksheetOptions>" +
      "</Worksheet></Workbook>"
    );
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
          const fill = mark.tab ? "#f4c7c3" : mark.cift ? "#c6efce" : section === "cikis" ? "#fff8dc" : "#ffffff";
          const color = mark.tab ? "#7a1212" : mark.cift ? "#ff0000" : "#222222";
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
