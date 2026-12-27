(function () {
  const Model = window.NobetModel;
  const Calendar = window.NobetCalendar;
  const Schedule = window.NobetSchedule;
  const Scheduler = window.NobetScheduler;
  const Storage = window.NobetStorage;

  let state = Model.emptyState();
  let config = Model.emptyConfig();
  let saveTimer = null;
  let openProgramTeacherId = "";

  const $ = (id) => document.getElementById(id);

  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
  }

  function persist() {
    Model.touch(state);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      Storage.saveState(state);
    }, 80);
    render();
  }

  function persistNow() {
    Model.touch(state);
    return Storage.saveState(state);
  }

  function currentWeek() {
    const key = state.currentWeekStart;
    if (!state.weeks[key]) {
      state.weeks[key] = { weekStart: key, generatedAt: null, assignments: [], warnings: [] };
    }
    return state.weeks[key];
  }

  function weekIsCreated(week) {
    return Boolean(week && ((week.assignments && week.assignments.length) || week.generatedAt));
  }

  function createdWeekStarts() {
    return Object.keys(state.weeks || {})
      .filter((key) => weekIsCreated(state.weeks[key]))
      .sort();
  }

  function lastCreatedWeekStart() {
    const keys = createdWeekStarts();
    return keys.length ? keys[keys.length - 1] : null;
  }

  function setWeekStart(iso) {
    state.currentWeekStart = Model.isoDate(Model.mondayOf(iso));
  }

  function setTab(name) {
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === name);
    });
    document.querySelectorAll(".panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === "panel-" + name);
    });
  }

  let openSettingsTab = "okul";

  function setSettingsTab(name) {
    const next = name || openSettingsTab || "okul";
    openSettingsTab = next;
    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      const open = btn.dataset.settingsTab === next;
      btn.classList.toggle("is-open", open);
      btn.setAttribute("aria-selected", open ? "true" : "false");
    });
    document.querySelectorAll("[data-settings-panel]").forEach((panel) => {
      panel.classList.toggle("is-open", panel.dataset.settingsPanel === next);
    });
  }

  let openCellMenu = null;

  function closeCellMenu() {
    if (openCellMenu) {
      openCellMenu.remove();
      openCellMenu = null;
    }
  }

  function teacherOptionNumber(teacher, weekday, placeId) {
    const week = currentWeek();
    if (!Scheduler.isCiftTrackedCell(week, weekday, placeId, state)) return "";
    const assigned = Scheduler.ciftNumberAt(state, state.currentWeekStart, weekday, placeId, teacher.id);
    if (assigned) return " " + assigned + ".";
    const weekRecord = Scheduler.ciftEvents(state).find(function (event) {
      return event.weekStart === state.currentWeekStart && event.teacherId === teacher.id;
    });
    if (weekRecord) return " " + weekRecord.number + ".";
    const count = Scheduler.ciftCount(state, teacher.id);
    return count ? " " + count + "." : "";
  }

  function openSheetSelect(select) {
    closeCellMenu();
    const weekday = Number(select.dataset.weekday);
    const placeId = select.dataset.place;
    const menu = document.createElement("div");
    menu.className = "cell-menu";
    menu.setAttribute("data-testid", "cell-menu");
    Array.from(select.options).forEach((opt) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "cell-menu-item" + (opt.value === select.value ? " is-selected" : "");
      item.setAttribute("data-value", opt.value);
      if (!opt.value) {
        item.textContent = "—";
      } else {
        const teacher = Model.teacherById(state, opt.value);
        item.textContent = teacher ? teacher.name + teacherOptionNumber(teacher, weekday, placeId) : opt.textContent;
      }
      item.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        select.value = opt.value;
        closeCellMenu();
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      menu.appendChild(item);
    });
    document.body.appendChild(menu);
    const rect = select.getBoundingClientRect();
    const menuWidth = Math.max(rect.width, 180);
    let left = rect.left;
    let top = rect.bottom + 2;
    if (left + menuWidth > window.innerWidth - 8) left = window.innerWidth - menuWidth - 8;
    if (top + menu.offsetHeight > window.innerHeight - 8) top = Math.max(8, rect.top - menu.offsetHeight - 2);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    menu.style.minWidth = menuWidth + "px";
    openCellMenu = menu;
  }

  function teacherOptions(selectedId, place, weekday) {
    const opts = ['<option value="">—</option>'];
    const pool = Model.poolTeachers(state);
    const week = currentWeek();
    const ciftCell = Boolean(place && weekday && Scheduler.isCiftCell(week, weekday, place.id, state));
    pool
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, "tr"))
      .filter((t) => !place || Scheduler.selectableForPlace(t, place, pool) || t.id === selectedId)
      .filter((t) => !ciftCell || t.id === selectedId || Model.teacherSuitableOnDay(state, t.id, weekday))
      .forEach((t) => {
        opts.push(
          '<option value="' + t.id + '"' + (t.id === selectedId ? " selected" : "") + ">" + escapeHtml(t.name) + "</option>"
        );
      });
    const selected = Model.teacherById(state, selectedId);
    if (selected && (selected.excluded || !selected.active) && !opts.some((html) => html.indexOf('value="' + selected.id + '"') >= 0)) {
      opts.push('<option value="' + selected.id + '" selected>' + escapeHtml(selected.name) + "</option>");
    }
    return opts.join("");
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function groupLabel(group) {
    if (group === "idareci") return "İdareci";
    if (group === "anasinifi_sabah" || group === "anasinifi") return "Anasınıfı Sabah";
    if (group === "anasinifi_oglen") return "Anasınıfı Öğlen";
    return "Öğretmen";
  }

  function updateSheetClock() {
    const top = $("topNow");
    if (top) top.textContent = Model.formatNowLabel(new Date());
  }

  function renderHeader() {
    $("schoolTitle").textContent = state.schoolName || "Nöbet Çizelgesi";
    const ready = config.workerUrl && config.syncKey && config.syncToken;
    $("syncBadge").textContent = ready
      ? config.lastSyncedAt
        ? "Senkron hazır"
        : "Senkron ayarlı"
      : "Yerel kayıt";
    $("syncStatusText").textContent = config.lastSyncStatus || "";
  }

  function sheetHeaderHtml() {
    return (
      "<tr>" +
      '<th class="sheet-date" data-testid="sheet-week-header">' +
      escapeHtml(Model.sheetWeekLabel(state.currentWeekStart)) +
      "</th>" +
      Model.WEEKDAYS.map((d) => "<th>" + d.header + "</th>").join("") +
      "</tr>"
    );
  }

  function assignmentOf(map, weekday, placeId) {
    return map[weekday + ":" + placeId] || null;
  }

  function cellHtml(day, place, map) {
    const week = currentWeek();
    const assignment = assignmentOf(map, day.id, place.id);
    if (Model.holidayBlocksDuty(state.currentWeekStart, day.id, state) && !(assignment && assignment.teacherId)) {
      return (
        '<td class="name-cell is-holiday" data-testid="sheet-cell-' +
        day.id +
        "-" +
        place.id +
        '" data-weekday="' +
        day.id +
        '" data-place="' +
        place.id +
        '"><span class="holiday-label">Resmi tatil</span></td>'
      );
    }
    const selected = assignment ? assignment.teacherId : "";
    const teacher = Model.teacherById(state, selected);
    const cift = Scheduler.isCiftCell(week, day.id, place.id, state);
    const fromTab = cift && week.ciftPlaces && week.ciftPlaces[day.id + ":" + place.id] === "tab";
    const cikisCiftName = Boolean(
      teacher &&
      place.section === "cikis" &&
      Scheduler.isDayCiftTeacher(state, week, day.id, teacher.id)
    );
    const red = Boolean((cift && teacher) || (assignment && assignment.red && teacher && place.section !== "cikis") || cikisCiftName);
    return (
      '<td class="name-cell' +
      (cift && !fromTab ? " is-cift" : "") +
      (fromTab ? " is-cift-tab" : "") +
      (red ? " is-red" : "") +
      '" data-testid="sheet-cell-' +
      day.id +
      "-" +
      place.id +
      '" data-weekday="' +
      day.id +
      '" data-place="' +
      place.id +
      '"><select data-testid="cell-' +
      day.id +
      "-" +
      place.id +
      '" data-weekday="' +
      day.id +
      '" data-place="' +
      place.id +
      '">' +
      teacherOptions(selected, place, day.id) +
      "</select>" +
      "</td>"
    );
  }

  function renderSheetTable(table, places, map, header) {
    table.querySelector("thead").innerHTML = header;
    table.querySelector("tbody").innerHTML = places
      .map((place) => {
        const cells = Model.WEEKDAYS.map((day) => cellHtml(day, place, map)).join("");
        return (
          '<tr><th class="place-cell tone-' +
          (place.tone || "yellow") +
          '" data-place-name="' +
          escapeHtml(place.name) +
          '">' +
          escapeHtml(place.name) +
          "</th>" +
          cells +
          "</tr>"
        );
      })
      .join("");
  }

  let openMonthKey = "";
  let openMonthWeek = "";

  function renderWeekList() {
    const box = $("weekList");
    if (!box) return;
    const weeks = createdWeekStarts();
    const currentMonth = Model.monthTabKey(state.currentWeekStart);
    if (openMonthWeek !== state.currentWeekStart) {
      openMonthKey = currentMonth;
      openMonthWeek = state.currentWeekStart;
    }
    const groups = [];
    weeks.forEach((weekStart) => {
      const key = Model.monthTabKey(weekStart);
      let group = groups.find((item) => item.key === key);
      if (!group) {
        group = { key: key, label: Model.monthTabLabel(weekStart), weeks: [] };
        groups.push(group);
      }
      group.weeks.push(weekStart);
    });
    if (!groups.some((group) => group.key === openMonthKey)) openMonthKey = currentMonth;
    const tabs = groups
      .map((group) => {
        const open = group.key === openMonthKey ? " is-open" : "";
        return (
          '<button type="button" class="month-tab' +
          open +
          '" data-testid="month-tab" data-month="' +
          group.key +
          '">' +
          escapeHtml(group.label) +
          "</button>"
        );
      })
      .join("");
    const openGroup = groups.find((group) => group.key === openMonthKey);
    const buttons = (openGroup ? openGroup.weeks : [])
      .map((weekStart) => {
        const current = weekStart === state.currentWeekStart ? " is-current" : "";
        return (
          '<button type="button" class="' +
          current.trim() +
          '" data-testid="week-range" data-week="' +
          weekStart +
          '">' +
          escapeHtml(Model.weekLabel(weekStart)) +
          "</button>"
        );
      })
      .join("");
    box.innerHTML = weeks.length
      ? '<div class="month-tabs" data-testid="month-tabs">' + tabs + "</div>" + '<div class="month-weeks">' + buttons + "</div>"
      : "";
  }

  function renderSchedule() {
    $("weekLabel").textContent = Model.weekLabel(state.currentWeekStart);
    updateSheetClock();
    renderWeekList();
    const lastCreated = lastCreatedWeekStart();
    const firstWrap = $("firstWeekWrap");
    const dateInput = $("firstWeekDate");
    if (createdWeekStarts().length > 1) {
      firstWrap.classList.add("hidden");
    } else {
      firstWrap.classList.remove("hidden");
      if (document.activeElement !== dateInput) {
        dateInput.value = createdWeekStarts()[0] || state.currentWeekStart;
      }
    }
    const newWeekBar = $("newWeekBar");
    if (lastCreated && state.currentWeekStart === lastCreated) newWeekBar.classList.remove("hidden");
    else newWeekBar.classList.add("hidden");
    const deleteButton = $("btnDeleteWeek");
    if (deleteButton) deleteButton.classList.toggle("hidden", !weekIsCreated(currentWeek()));
    const week = currentWeek();
    const map = Scheduler.assignmentMap(week);
    const mainPlaces = Model.placesBySection(state, "main");
    const cikisPlaces = Model.placesBySection(state, "cikis");

    renderSheetTable($("scheduleTable"), mainPlaces, map, sheetHeaderHtml());
    renderSheetTable(
      $("cikisTable"),
      cikisPlaces,
      map,
      '<tr><th class="cikis-band" colspan="6" data-testid="cikis-band">ÇIKIŞ</th></tr>'
    );

    $("instructionList").innerHTML = (state.instructions || Model.DEFAULT_INSTRUCTIONS)
      .map((line, index) => {
        return "<li" + (index === 3 ? ' class="instruction-note"' : "") + ">" + escapeHtml(line) + "</li>";
      })
      .join("");

    $("principalName").textContent = state.principalName || "Oktay ŞİRİN";
    $("principalTitle").textContent = state.principalTitle || "Okul Müdürü";

    $("placeList").innerHTML = state.places
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((place) => {
        return (
          '<li class="chip" data-place-id="' +
          place.id +
          '"><span>' +
          escapeHtml(Model.placeLabel(place)) +
          '</span><button type="button" class="btn ghost small" data-rename-place="' +
          place.id +
          '">Ad</button><button type="button" class="btn ghost small" data-delete-place="' +
          place.id +
          '">Sil</button></li>'
        );
      })
      .join("");
  }

  function renderTeachers() {
    const q = ($("teacherSearch").value || "").toLocaleLowerCase("tr");
    const rows = uniqueTeachers(state.teachers)
      .filter((t) => !q || (t.name + " " + t.branch).toLocaleLowerCase("tr").includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, "tr"));
    const tbody = $("teacherTable").querySelector("tbody");
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty">Henüz öğretmen yok.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .map((t) => {
        const status = t.excluded ? "Hariç" : t.active ? "Aktif" : "Pasif";
        return (
          "<tr data-teacher-id=\"" +
          t.id +
          "\"><td>" +
          escapeHtml(t.name) +
          "</td><td>" +
          escapeHtml(t.branch || "—") +
          "</td><td>" +
          groupLabel(t.group) +
          '</td><td><label class="check"><input type="checkbox" data-testid="ortaokul-' +
          t.id +
          '" data-ortaokul="' +
          t.id +
          '"' +
          (t.ortaokul ? " checked" : "") +
          " /> Ortaokul</label>" +
          "</td><td>" +
          status +
          '</td><td><button type="button" class="btn ghost small" data-edit-teacher="' +
          t.id +
          '">Düzenle</button> <button type="button" class="btn danger small" data-delete-teacher="' +
          t.id +
          '">Sil</button></td></tr>'
        );
      })
      .join("");
  }

  function uniqueTeachers(list) {
    const seenId = {};
    const seenName = {};
    return list.filter((teacher) => {
      const nameKey = String(teacher.name || "").toLocaleUpperCase("tr");
      if (!teacher.id || seenId[teacher.id] || seenName[nameKey]) return false;
      seenId[teacher.id] = true;
      seenName[nameKey] = true;
      return true;
    });
  }

  function renderPins() {
    const teachers = uniqueTeachers(state.teachers).sort((a, b) => a.name.localeCompare(b.name, "tr"));
    const body = $("pinTable").querySelector("tbody");
    if (!teachers.length) {
      body.innerHTML = '<tr><td colspan="4" class="empty">Önce öğretmen ekleyin.</td></tr>';
      return;
    }
    const places = state.places.slice().sort((a, b) => a.order - b.order);
    body.innerHTML = teachers
      .map((t) => {
        const selectedPlace = state.placePins[t.id] || "";
        const selectedDay = String(state.dayPins[t.id] || "");
        const placeOptions =
          '<option value="">Sabit değil</option>' +
          places
            .map((p) => {
              return (
                '<option value="' +
                p.id +
                '"' +
                (p.id === selectedPlace ? " selected" : "") +
                ">" +
                escapeHtml(Model.placeLabel(p)) +
                "</option>"
              );
            })
            .join("");
        const dayOptions =
          '<option value="">Sabit değil</option>' +
          Model.WEEKDAYS.map(
            (d) =>
              '<option value="' +
              d.id +
              '"' +
              (String(d.id) === selectedDay ? " selected" : "") +
              ">" +
              d.name +
              "</option>"
          ).join("");
        return (
          "<tr data-testid=\"pin-row\"><td>" +
          escapeHtml(t.name) +
          "</td><td>" +
          escapeHtml(t.branch || "—") +
          '</td><td><select data-testid="place-pin-' +
          t.id +
          '" data-place-pin="' +
          t.id +
          '">' +
          placeOptions +
          '</select></td><td><select data-testid="day-pin-' +
          t.id +
          '" data-day-pin="' +
          t.id +
          '">' +
          dayOptions +
          "</select></td></tr>"
        );
      })
      .join("");
  }

  function renderDouble() {
    const report = Scheduler.doubleDutyReport(state, state.currentWeekStart);
    const box = $("doubleCurrent");
    $("ciftRoundLabel").textContent = report.round + ". tur";
    if (!report.visible.length) {
      box.innerHTML = '<p class="empty" data-testid="double-empty">Bu turda bekleyen öğretmen yok.</p>';
    } else {
      box.innerHTML = report.visible
        .map((row) => {
          const countLabel = report.round > 1 ? " · " + row.count : "";
          return (
            '<div class="double-item" data-testid="double-row"><strong>' +
            escapeHtml(row.teacher.name) +
            countLabel +
            "</strong><span>" +
            (row.count ? row.count + ". çift nöbet tamamlandı" : "Henüz çift nöbet tutmadı") +
            "</span></div>"
          );
        })
        .join("");
    }

    const teacherSelect = $("ciftTeacher");
    const daySelect = $("ciftDay");
    const placeSelect = $("ciftPlace");
    if (daySelect && !daySelect.options.length) {
      daySelect.innerHTML = Model.WEEKDAYS.map((d) => '<option value="' + d.id + '">' + d.name + "</option>").join("");
    }
    if (placeSelect && document.activeElement !== placeSelect) {
      const previousPlace = placeSelect.value;
      placeSelect.innerHTML = state.places
        .slice()
        .sort((a, b) => a.order - b.order)
        .filter((p) => Scheduler.isCiftTrackPlace(state, p.id))
        .map((p) => '<option value="' + p.id + '">' + escapeHtml(Model.placeLabel(p)) + "</option>")
        .join("");
      if (previousPlace && Array.from(placeSelect.options).some((opt) => opt.value === previousPlace)) {
        placeSelect.value = previousPlace;
      } else if (Array.from(placeSelect.options).some((opt) => opt.value === "yer_bahce_kapi")) {
        placeSelect.value = "yer_bahce_kapi";
      }
    }
    if (teacherSelect && document.activeElement !== teacherSelect) {
      const previousTeacher = teacherSelect.value;
      const place = Model.placeById(state, placeSelect && placeSelect.value);
      const pool = Model.poolTeachers(state);
      const weekday = Number(daySelect && daySelect.value) || 0;
      const eligible = report.visible.filter((row) => {
        if (place && !Scheduler.eligibleForPlace(row.teacher, place, pool)) return false;
        if (weekday && !Model.teacherSuitableOnDay(state, row.teacher.id, weekday)) return false;
        return true;
      });
      teacherSelect.innerHTML = eligible
        .map((row) => '<option value="' + row.teacher.id + '">' + escapeHtml(row.teacher.name) + "</option>")
        .join("");
      if (!eligible.length) teacherSelect.innerHTML = '<option value="">Öğretmen yok</option>';
      else if (previousTeacher && eligible.some((row) => row.teacher.id === previousTeacher)) {
        teacherSelect.value = previousTeacher;
      }
    }

    const tbody = $("doubleHistory").querySelector("tbody");
    if (!report.records.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty">Henüz kayıtlı çift nöbet yok.</td></tr>';
    } else {
      tbody.innerHTML = report.records
        .map((row) => {
          const teacher = Model.teacherById(state, row.teacherId);
          return (
            "<tr data-testid=\"cift-record\"><td>" +
            escapeHtml(Model.formatTrDate(row.date)) +
            "</td><td>" +
            escapeHtml(row.weekdayName) +
            "</td><td>" +
            escapeHtml(row.placeName) +
            "</td><td>" +
            escapeHtml(teacher ? teacher.name : "—") +
            "</td><td>" +
            row.number +
            ".</td></tr>"
          );
        })
        .join("");
    }
  }

  function instructionValues() {
    const defaults = Model.DEFAULT_INSTRUCTIONS;
    const saved = state.instructions || defaults;
    return [0, 1, 2, 3].map((index) => (saved[index] != null ? saved[index] : defaults[index]));
  }

  function renderSettings() {
    if (!$("panel-ayarlar")) return;
    const active = document.activeElement;
    if (active !== $("schoolNameInput")) $("schoolNameInput").value = state.schoolName || "Okul Nöbet Çizelgesi";
    if (active !== $("principalNameInput")) $("principalNameInput").value = state.principalName || "Oktay ŞİRİN";
    if (active !== $("principalTitleInput")) $("principalTitleInput").value = state.principalTitle || "Okul Müdürü";
    instructionValues().forEach((line, index) => {
      const field = $("instruction" + (index + 1));
      if (active !== field) field.value = line;
    });
    if (active !== $("workerUrl")) $("workerUrl").value = config.workerUrl || "";
    if (active !== $("syncKey")) $("syncKey").value = config.syncKey || "";
    if (active !== $("syncToken")) $("syncToken").value = config.syncToken || "";
    $("syncStatusText").textContent = config.lastSyncStatus || "";
    renderCalendar();

    const teachers = uniqueTeachers(state.teachers).sort((a, b) => a.name.localeCompare(b.name, "tr"));
    $("settingsTeacherTable").querySelector("tbody").innerHTML = teachers
      .map((t) => {
        return (
          "<tr><td>" +
          escapeHtml(t.name) +
          '</td><td><select data-settings-group="' +
          t.id +
          '">' +
          ["ogretmen", "idareci", "anasinifi_sabah", "anasinifi_oglen"]
            .map((group) => '<option value="' + group + '"' + (t.group === group ? " selected" : "") + ">" + groupLabel(group) + "</option>")
            .join("") +
          "</select></td>" +
          '<td><input type="checkbox" data-settings-active="' +
          t.id +
          '"' +
          (t.active ? " checked" : "") +
          " /></td>" +
          '<td><input type="checkbox" data-settings-excluded="' +
          t.id +
          '"' +
          (t.excluded ? " checked" : "") +
          " /></td>" +
          '<td><input type="checkbox" data-settings-ortaokul="' +
          t.id +
          '"' +
          (t.ortaokul ? " checked" : "") +
          " /></td></tr>"
        );
      })
      .join("");

    const places = state.places.slice().sort((a, b) => a.order - b.order);
    renderDutyRules();

    $("settingsPinTable").querySelector("tbody").innerHTML = teachers
      .map((t) => {
        const placeOptions =
          '<option value="">Sabit değil</option>' +
          places
            .map((p) => '<option value="' + p.id + '"' + (state.placePins[t.id] === p.id ? " selected" : "") + ">" + escapeHtml(Model.placeLabel(p)) + "</option>")
            .join("");
        const dayOptions =
          '<option value="">Sabit değil</option>' +
          Model.WEEKDAYS.map((d) => '<option value="' + d.id + '"' + (Number(state.dayPins[t.id] || 0) === d.id ? " selected" : "") + ">" + d.name + "</option>").join("");
        return (
          "<tr><td>" +
          escapeHtml(t.name) +
          '</td><td><select data-settings-place-pin="' +
          t.id +
          '">' +
          placeOptions +
          '</select></td><td><select data-settings-day-pin="' +
          t.id +
          '">' +
          dayOptions +
          "</select></td></tr>"
        );
      })
      .join("");
  }

  function dayNameInputs(prefix, names) {
    return Model.WEEKDAYS.map((day) => {
      return (
        "<label>" +
        day.name +
        '<input data-rule-day="' +
        prefix +
        "-" +
        day.id +
        '" data-testid="rule-' +
        prefix +
        "-" +
        day.id +
        '" type="text" maxlength="60" value="' +
        escapeHtml(names[day.id] || "") +
        '" /></label>'
      );
    }).join("");
  }

  function renderDutyRules() {
    if (!$("ruleAdminFirst")) return;
    const rules = Model.dutyRulesOf(state);
    const active = document.activeElement;
    if (active !== $("ruleAdminFirst")) $("ruleAdminFirst").value = rules.adminFirst;
    if (active !== $("ruleAdminSecond")) $("ruleAdminSecond").value = rules.adminSecond;
    $("ruleAdminAlternateDays").checked = rules.adminAlternateDays;
    $("ruleAdminAlternateWeeks").checked = rules.adminAlternateWeeks;
    if (!$("ruleMorningDays").contains(active)) $("ruleMorningDays").innerHTML = dayNameInputs("morning", rules.morningNames);
    $("ruleMorningRotate").checked = rules.morningRotate;
    if (!$("ruleAfternoonDays").contains(active)) $("ruleAfternoonDays").innerHTML = dayNameInputs("afternoon", rules.afternoonNames);
    $("ruleAfternoonRotate").checked = rules.afternoonRotate;
    if (active !== $("rulePlaceOrder")) $("rulePlaceOrder").value = rules.placeOrder.join("\n");
    $("rulePlaceRotate").checked = rules.placeRotate;
    $("ruleFixedDays").checked = rules.fixedDays;
    if (!$("ruleCiftDays").contains(active)) {
      $("ruleCiftDays").innerHTML = Model.WEEKDAYS.map((day) => {
        return (
          '<label class="check"><input type="checkbox" data-rule-cift-day="' +
          day.id +
          '" data-testid="rule-cift-day-' +
          day.id +
          '"' +
          (rules.ciftDays.indexOf(day.id) >= 0 ? " checked" : "") +
          " /> " +
          day.name +
          "</label>"
        );
      }).join("");
    }
    $("ruleCiftPlaceRotate").checked = rules.ciftPlaceRotate;
    $("ruleCiftRound").checked = rules.ciftRound;
    $("ruleExitProximity").checked = rules.exitProximity;
    $("ruleHolidayEmpty").checked = rules.holidayEmpty;
    $("ruleHolidayKeepPlaces").checked = rules.holidayKeepPlaces;
    $("ruleFridayAutoWeek").checked = rules.fridayAutoWeek;
  }

  function readDayNames(prefix) {
    const names = {};
    Model.WEEKDAYS.forEach((day) => {
      const field = document.querySelector('[data-rule-day="' + prefix + "-" + day.id + '"]');
      names[day.id] = field ? field.value : "";
    });
    return names;
  }

  function applyDutyRules() {
    if (!$("ruleAdminFirst")) return;
    const ciftDays = [];
    document.querySelectorAll("[data-rule-cift-day]").forEach((field) => {
      if (field.checked) ciftDays.push(Number(field.getAttribute("data-rule-cift-day")));
    });
    state.dutyRules = Model.normalizeDutyRules({
      adminFirst: $("ruleAdminFirst").value,
      adminSecond: $("ruleAdminSecond").value,
      adminAlternateDays: $("ruleAdminAlternateDays").checked,
      adminAlternateWeeks: $("ruleAdminAlternateWeeks").checked,
      morningNames: readDayNames("morning"),
      morningRotate: $("ruleMorningRotate").checked,
      afternoonNames: readDayNames("afternoon"),
      afternoonRotate: $("ruleAfternoonRotate").checked,
      placeOrder: $("rulePlaceOrder").value,
      placeRotate: $("rulePlaceRotate").checked,
      fixedDays: $("ruleFixedDays").checked,
      ciftDays: ciftDays,
      ciftPlaceRotate: $("ruleCiftPlaceRotate").checked,
      ciftRound: $("ruleCiftRound").checked,
      exitProximity: $("ruleExitProximity").checked,
      holidayEmpty: $("ruleHolidayEmpty").checked,
      holidayKeepPlaces: $("ruleHolidayKeepPlaces").checked,
      fridayAutoWeek: $("ruleFridayAutoWeek").checked,
    });
  }

  function applySettingsFields() {
    state.schoolName = $("schoolNameInput").value.trim() || "Okul Nöbet Çizelgesi";
    state.principalName = $("principalNameInput").value.trim() || "Oktay ŞİRİN";
    state.principalTitle = $("principalTitleInput").value.trim() || "Okul Müdürü";
    state.instructions = [1, 2, 3, 4].map((n) => $("instruction" + n).value.trim());
    applyDutyRules();
    config.workerUrl = $("workerUrl").value.trim();
    config.syncKey = $("syncKey").value.trim();
    config.syncToken = $("syncToken").value.trim();
  }

  function render() {
    closeCellMenu();
    renderHeader();
    renderSchedule();
    renderTeachers();
    renderPins();
    renderDouble();
    renderLessonSchedules();
    renderProgramDetail();
    renderSettings();
  }

  function scheduleSummary(record) {
    if (!record || !record.fileName) return "PDF yüklenmedi.";
    if (!record.daysRead) return record.fileName + " okundu. Gün ve ders saati bulunamadı; uygun günleri elle işaretleyin.";
    const dayNames = (record.suggestedDays || []).map((day) => Model.weekdayName(day)).join(", ");
    const hours = [];
    (record.slots || []).forEach((slot) => {
      const label = Model.weekdayName(slot.weekday) + " " + slot.time;
      if (slot.time && hours.indexOf(label) < 0) hours.push(label);
    });
    if (!record.hoursRead) return record.fileName + " · önerilen günler: " + dayNames + ". Ders saati okunamadı.";
    return record.fileName + " · önerilen günler: " + dayNames + " · " + hours.slice(0, 8).join(", ") + (hours.length > 8 ? " …" : "");
  }

  function renderLessonSchedules(force) {
    const table = $("scheduleProgramTable");
    if (!table) return;
    const panel = $("panel-program");
    if (!force && panel && panel.contains(document.activeElement) && document.activeElement !== document.body) return;
    const teachers = uniqueTeachers(state.teachers)
      .sort((a, b) => a.name.localeCompare(b.name, "tr"));
    const schedules = state.lessonSchedules || {};
    table.querySelector("tbody").innerHTML = teachers.map((teacher) => {
      const record = schedules[teacher.id] || {};
      const marked = record.saved ? record.suitableDays || [] : record.suggestedDays || [];
      const days = Model.WEEKDAYS.map((day) => {
        const checked = marked.indexOf(day.id) >= 0 ? " checked" : "";
        return '<label><input type="checkbox" data-program-day="' + teacher.id + '" data-day="' + day.id + '" data-testid="program-day-' + teacher.id + "-" + day.id + '"' + checked + " /> " + day.short + "</label>";
      }).join("");
      return (
        '<tr data-teacher-id="' + teacher.id + '">' +
        '<td><button type="button" class="program-open" data-program-open="' + teacher.id + '" data-testid="program-open-' + teacher.id + '">' + escapeHtml(teacher.name) + "</button></td>" +
        '<td><input class="program-file" type="file" accept=".pdf,application/pdf" data-program-file="' + teacher.id + '" data-testid="program-file-' + teacher.id + '" />' +
        '<div class="program-read">' + escapeHtml(record.fileName || "PDF seçilmedi") + "</div></td>" +
        '<td class="program-read" data-testid="program-read-' + teacher.id + '">' + escapeHtml(scheduleSummary(record.fileName ? record : null)) + "</td>" +
        '<td><div class="program-days">' + days + "</div></td>" +
        '<td><button type="button" class="btn small" data-program-save="' + teacher.id + '" data-testid="program-save-' + teacher.id + '">Kaydet</button></td>' +
        "</tr>"
      );
    }).join("") || '<tr><td colspan="5" class="empty">Öğretmen yok.</td></tr>';
  }

  function readProgramDays(teacherId) {
    const days = [];
    document.querySelectorAll('[data-program-day="' + teacherId + '"]').forEach((field) => {
      if (field.checked) days.push(Number(field.getAttribute("data-day")));
    });
    return days;
  }

  function saveProgramDays(teacherId) {
    state.lessonSchedules = state.lessonSchedules || {};
    const current = state.lessonSchedules[teacherId] || {
      fileName: "",
      slots: [],
      suggestedDays: [],
      daysRead: false,
      hoursRead: false,
    };
    current.suitableDays = readProgramDays(teacherId);
    current.saved = true;
    state.lessonSchedules[teacherId] = current;
  }

  const PROGRAM_TIMES = ["08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00"];

  function programTimes(record) {
    const slotTimes = [];
    (record && record.slots || []).forEach((slot) => {
      if (slot.time && slotTimes.indexOf(slot.time) < 0) slotTimes.push(slot.time);
    });
    const extraHours = slotTimes.some((time) => PROGRAM_TIMES.indexOf(time) < 0);
    if (extraHours) return slotTimes.sort();
    const times = PROGRAM_TIMES.slice();
    slotTimes.forEach((time) => {
      if (times.indexOf(time) < 0) times.push(time);
    });
    return times.sort();
  }

  function programCellText(record, weekday, time) {
    const texts = [];
    ((record && record.slots) || []).forEach((item) => {
      if (Number(item.weekday) !== weekday || item.time !== time) return;
      const text = String(item.text || "").trim();
      if (text && texts.indexOf(text) < 0) texts.push(text);
    });
    return texts.join(" · ");
  }

  function renderProgramDetail(force) {
    const box = $("programDetail");
    if (!box) return;
    if (!openProgramTeacherId) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    if (!force && box.contains(document.activeElement) && document.activeElement !== document.body) return;
    const teacher = Model.teacherById(state, openProgramTeacherId);
    if (!teacher) {
      openProgramTeacherId = "";
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    const record = (state.lessonSchedules || {})[teacher.id] || {};
    const times = programTimes(record);
    const head = "<tr><th>Gün</th>" + times.map((time, index) => "<th>" + (index + 1) + "<br>" + escapeHtml(time) + "</th>").join("") + "</tr>";
    const body = Model.WEEKDAYS.map((day) => {
      const cells = times.map((time) => {
        const value = programCellText(record, day.id, time);
        return '<td><input data-program-cell="' + teacher.id + '" data-weekday="' + day.id + '" data-time="' + time + '" data-testid="program-cell-' + teacher.id + "-" + day.id + "-" + time.replace(":", "") + '" value="' + escapeHtml(value) + '" /></td>';
      }).join("");
      return "<tr><th>" + escapeHtml(day.name) + "</th>" + cells + "</tr>";
    }).join("");
    box.classList.remove("hidden");
    box.innerHTML =
      "<h2>" + escapeHtml(teacher.name) + " ders programı</h2>" +
      '<p class="muted">Sınıf ve dersi değiştirip kaydedin. Boş hücre o saatte ders olmadığını gösterir. Uygun günler ders olan günlerden gelir; üstteki işaretleri ayrıca değiştirebilirsiniz.</p>' +
      '<div class="table-wrap"><table class="program-grid" data-testid="program-grid">' + head + body + "</table></div>" +
      '<div class="program-detail-actions">' +
      '<button type="button" class="btn" id="btnProgramClassesSave" data-testid="btn-program-classes-save">Sınıfları kaydet</button>' +
      '<button type="button" class="btn ghost" id="btnProgramDetailClose" data-testid="btn-program-detail-close">Kapat</button>' +
      "</div>";
  }

  function sameDayList(left, right) {
    const a = (left || []).slice().map(Number).sort((x, y) => x - y);
    const b = (right || []).slice().map(Number).sort((x, y) => x - y);
    return a.join(",") === b.join(",");
  }

  function saveProgramClasses(teacherId) {
    const box = $("programDetail");
    if (!box || !teacherId) return;
    state.lessonSchedules = state.lessonSchedules || {};
    const current = state.lessonSchedules[teacherId] || {
      fileName: "",
      slots: [],
      suggestedDays: [],
      suitableDays: [],
      daysRead: false,
      hoursRead: false,
      saved: false,
    };
    const previousSuggested = (current.suggestedDays || []).slice();
    const slots = [];
    box.querySelectorAll('[data-program-cell="' + teacherId + '"]').forEach((field) => {
      const text = field.value.trim();
      if (!text) return;
      const weekday = Number(field.getAttribute("data-weekday"));
      const time = field.getAttribute("data-time");
      const previous = (current.slots || []).find((slot) => Number(slot.weekday) === weekday && slot.time === time);
      const next = {
        weekday: weekday,
        time: time,
        text: text,
      };
      if (previous && previous.source) next.source = previous.source;
      slots.push(next);
    });
    const suggested = Schedule.daysFromSlots(slots);
    const followProgram = !current.saved || sameDayList(current.suitableDays, previousSuggested);
    current.slots = slots;
    current.suggestedDays = suggested;
    current.daysRead = suggested.length > 0;
    current.hoursRead = slots.length > 0;
    if (followProgram) current.suitableDays = suggested.slice();
    current.saved = true;
    if (!current.fileName) current.fileName = "Elle düzenlendi";
    state.lessonSchedules[teacherId] = current;
  }

  function applyLessonSchedule(teacherId, fileName, parsed) {
    state.lessonSchedules = state.lessonSchedules || {};
    state.lessonSchedules[teacherId] = Schedule.mergeTeacherSchedule(state.lessonSchedules[teacherId], fileName, parsed);
  }

  function readPdfFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result));
      reader.onerror = () => reject(new Error("PDF dosyası okunamadı."));
      reader.readAsArrayBuffer(file);
    });
  }

  function pickTeacherSchedule(parsed, teacher) {
    const pages = parsed.teachers || [];
    if (pages.length === 1 && !pages[0].teacherName) return pages[0];
    const named = pages.find((page) => Schedule.matchTeacherName(page.teacherName, [teacher]));
    if (named) return named;
    if (pages.length === 1) return pages[0];
    return null;
  }

  async function uploadTeacherProgram(teacherId, file) {
    const teacher = Model.teacherById(state, teacherId);
    if (!teacher || !file) return;
    try {
      const bytes = await readPdfFile(file);
      const parsed = await Schedule.parseLessonPdf(file.name, bytes);
      const page = pickTeacherSchedule(parsed, teacher);
      if (!page) {
        toast("Bu PDF’de " + teacher.name + " için ders programı bulunamadı.");
        return;
      }
      applyLessonSchedule(teacherId, file.name, page);
      persist();
      renderLessonSchedules(true);
      renderDouble();
      toast(teacher.name + " ders programı okundu. Uygun günleri düzeltebilirsiniz.");
    } catch (error) {
      toast(error && error.message ? error.message : "Ders programı okunamadı.");
    }
  }

  async function uploadBulkProgram(file) {
    if (!file) return;
    const status = $("programBulkStatus");
    try {
      const bytes = await readPdfFile(file);
      const parsed = await Schedule.parseLessonPdf(file.name, bytes);
      const pages = parsed.teachers || [];
      const matched = [];
      const unmatched = [];
      pages.forEach((page) => {
        const teacher = page.teacherName ? Schedule.matchTeacherName(page.teacherName, state.teachers) : null;
        if (teacher) {
          applyLessonSchedule(teacher.id, file.name, page);
          matched.push(teacher.name);
        } else if (page.teacherName) {
          unmatched.push(page.teacherName);
        }
      });
      if (!matched.length && pages.length === 1 && !pages[0].teacherName) {
        toast("Bu PDF tek program içeriyor. Öğretmen satırından yükleyin.");
        return;
      }
      if (!matched.length) {
        toast("PDF okundu ama listedeki öğretmenlerle eşleşmedi. Boş program kaydedilmedi.");
        if (status) status.textContent = file.name + " okundu. Eşleşen öğretmen yok.";
        return;
      }
      persist();
      renderLessonSchedules(true);
      renderDouble();
      const extra = unmatched.length ? " Listede olmayanlar: " + unmatched.join(", ") + "." : "";
      const message = file.name + " yüklendi. " + matched.length + " öğretmenin uygun günleri önerildi." + extra;
      if (status) status.textContent = message;
      toast(matched.length + " öğretmenin ders programı yüklendi.");
    } catch (error) {
      const message = error && error.message ? error.message : "Ders programı okunamadı.";
      if (status) status.textContent = message;
      toast(message);
    }
  }

  function resetTeacherForm() {
    $("teacherFormTitle").textContent = "Öğretmen ekle";
    $("teacherId").value = "";
    $("teacherName").value = "";
    $("teacherBranch").value = "";
    $("teacherGroup").value = "ogretmen";
    $("teacherOrtaokul").checked = false;
    $("teacherActive").checked = true;
    $("teacherExcluded").checked = false;
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function sheetFileStem() {
    return "nobet-cizelgesi-" + state.currentWeekStart;
  }

  async function saveBinary(filename, bytes, mime) {
    if (window.nobetAPI && window.nobetAPI.saveBinary) {
      return window.nobetAPI.saveBinary({
        defaultPath: filename,
        data: Array.from(bytes),
      });
    }
    downloadBlob(filename, new Blob([bytes], { type: mime }));
    return { ok: true };
  }

  function preparePrintFit() {
    const sheet = $("rosterSheet");
    sheet.style.transform = "";
    sheet.style.width = "";
    const pageW = 1060;
    const pageH = 740;
    const rect = sheet.getBoundingClientRect();
    const scale = Math.min(1, pageW / Math.max(rect.width, 1), pageH / Math.max(rect.height, 1));
    if (scale < 1) {
      sheet.style.transformOrigin = "top left";
      sheet.style.transform = "scale(" + scale + ")";
    }
  }

  async function printSheet() {
    setTab("cizelge");
    preparePrintFit();
    if (window.nobetAPI && window.nobetAPI.printPage) {
      await window.nobetAPI.printPage();
    } else {
      window.print();
    }
  }

  async function saveAll() {
    if ($("panel-ayarlar")) applySettingsFields();
    if ($("scheduleProgramTable")) {
      document.querySelectorAll("[data-program-save]").forEach((button) => {
        saveProgramDays(button.getAttribute("data-program-save"));
      });
    }
    if (openProgramTeacherId && $("programDetail") && !$("programDetail").classList.contains("hidden")) {
      saveProgramClasses(openProgramTeacherId);
    }
    config.lastSyncStatus = config.workerUrl
      ? "Ayarlar kaydedildi. Senkron isteğe bağlıdır."
      : "Senkron kapalı. Uygulama çevrimdışı çalışır.";
    await persistNow();
    await Storage.saveConfig(config);
    render();
    toast("Kaydedildi.");
  }

  function loadSample() {
    const savedWeeks = state.weeks || {};
    const hasSavedWeek = Object.keys(savedWeeks).some((key) => weekIsCreated(savedWeeks[key]));
    if (hasSavedWeek) {
      if (!savedWeeks["2026-12-21"] || !weekIsCreated(savedWeeks["2026-12-21"])) {
        const fresh = Model.sampleState();
        state.weeks["2026-12-21"] = fresh.weeks["2026-12-21"];
      }
      setWeekStart("2026-12-21");
      persist();
      toast("Kayıtlı haftalar duruyor.");
      return;
    }
    const calendar = state.workCalendar;
    state = Model.normalizeState(Model.sampleState());
    if (calendar) state.workCalendar = calendar;
    state = Model.normalizeState(state);
    persist();
    toast("Örnek çizelge yüklendi.");
  }

  function renderCalendar() {
    const status = $("calendarStatus");
    const list = $("calendarList");
    if (!status || !list) return;
    const calendar = state.workCalendar;
    if (!calendar) {
      status.textContent = "İş takvimi yüklenmedi. 1 Ocak ve diğer sabit resmi tatiller geçerlidir.";
      list.innerHTML = "";
      return;
    }
    status.textContent = (calendar.fileName || "İş takvimi") + " yüklendi. " + calendar.closedDates.length + " iş günü tatil.";
    list.innerHTML = (calendar.entries || []).map((entry) => {
      const kind = entry.kind === "ara" ? "Ara tatil" : entry.kind === "yariyil" ? "Yarıyıl tatili" : entry.kind === "arife" ? "Arife" : "Resmi tatil";
      const span = entry.start === entry.end ? entry.start : entry.start + " – " + entry.end;
      return "<li>" + escapeHtml(kind + ": " + span + (entry.label ? " · " + entry.label : "")) + "</li>";
    }).join("");
  }

  async function applyCalendar(calendar) {
    state.workCalendar = calendar;
    state = Model.normalizeState(state);
    persist();
    render();
  }

  async function uploadCalendar() {
    const input = $("calendarFile");
    const file = input && input.files && input.files[0];
    if (!file) {
      toast("Önce iş takvimi dosyasını seçin.");
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const calendar = await Calendar.parseCalendarFile(file.name, new Uint8Array(buffer));
      await applyCalendar(calendar);
      toast("İş takvimi yüklendi.");
    } catch (err) {
      toast(err && err.message ? err.message : "İş takvimi okunamadı.");
    }
  }

  async function generate(weekStart, options) {
    const silent = Boolean(options && options.silent);
    if (!Model.poolTeachers(state).length) {
      if (!silent) toast("Önce havuza öğretmen ekleyin.");
      setTab("ogretmenler");
      return;
    }
    if (weekStart) setWeekStart(weekStart);
    const week = currentWeek();
    if (silent && weekIsCreated(week)) return false;
    const result = Scheduler.generateWeek(state, state.currentWeekStart);
    week.assignments = result.assignments;
    week.warnings = result.warnings || [];
    week.ciftPlaces = Scheduler.mainCiftPlaces(state, result.ciftPlaces || week.ciftPlaces || {});
    Scheduler.clearCiftAssignments(week);
    week.keepSampleExits = false;
    Scheduler.refreshCikis(state, state.currentWeekStart);
    Scheduler.clearCiftAssignments(week);
    week.warnings = week.warnings.filter((warning) => {
      return !Model.WEEKDAYS.some((day) =>
        state.places.some((place) => {
          if (!week.ciftPlaces[day.id + ":" + place.id]) return false;
          return warning === day.name + " / " + Model.placeLabel(place) + " boş kaldı.";
        })
      );
    });
    week.assignments = (week.assignments || []).filter((assignment) => !Model.holidayBlocksDuty(state.currentWeekStart, assignment.weekday, state));
    Object.keys(week.ciftPlaces || {}).forEach((cellKey) => {
      if (Model.holidayBlocksDuty(state.currentWeekStart, Number(String(cellKey).split(":")[0]), state)) delete week.ciftPlaces[cellKey];
    });
    week.generatedAt = new Date().toISOString();
    persist();
    const allHoliday = Model.WEEKDAYS.every((day) => Model.holidayBlocksDuty(state.currentWeekStart, day.id, state));
    if (!week.assignments.length && !allHoliday) {
      if (!silent) toast("Çizelge doldurulamadı.");
      return false;
    }
    if (!silent) toast("Çizelge oluşturuldu.");
    return true;
  }

  let autoCreateBusy = false;

  async function autoCreateEndedWeeks() {
    if (autoCreateBusy) return;
    const due = Model.weeksDueForAutoCreate(state, new Date());
    if (!due.length) return;
    autoCreateBusy = true;
    const stay = state.currentWeekStart;
    let created = 0;
    try {
      for (let i = 0; i < due.length; i += 1) {
        const weekStart = due[i];
        const existing = state.weeks[weekStart];
        if (existing && ((existing.assignments && existing.assignments.length) || existing.generatedAt)) continue;
        const filled = await generate(weekStart, { silent: true });
        if (filled) created += 1;
      }
    } finally {
      setWeekStart(stay);
      autoCreateBusy = false;
    }
    if (created) {
      persist();
      toast(created === 1 ? "Sonraki haftanın nöbeti oluşturuldu." : created + " haftanın nöbeti oluşturuldu.");
    } else {
      render();
    }
  }

  async function createNextWeek() {
    const last = lastCreatedWeekStart();
    if (!last) {
      toast("Önce ilk nöbet haftasını seçip çizelgeyi oluşturun.");
      return;
    }
    const next = Model.isoDate(Model.addDays(Model.mondayOf(last), 7));
    const existing = state.weeks[next];
    if (existing && weekIsCreated(existing)) {
      setWeekStart(next);
      persist();
      render();
      return;
    }
    const filled = await generate(next);
    if (filled) toast("Yeni hafta oluşturuldu.");
  }

  async function pullRemote(force) {
    const res = await Storage.syncPull(config);
    if (res.error) {
      config.lastSyncStatus = res.error;
      await Storage.saveConfig(config);
      renderHeader();
      toast(res.error);
      return;
    }
    if (res.status === 401) {
      toast("Jeton geçersiz.");
      return;
    }
    if (res.status !== 200) {
      toast((res.body && res.body.error) || "Buluttan alma başarısız.");
      return;
    }
    if (res.body.empty || !res.body.data) {
      toast("Bulutta henüz kayıt yok.");
      return;
    }
    if (!force && state.revision > (config.lastRemoteRevision || 0) && config.lastSyncedAt) {
      const ok = window.confirm("Yerel kayıt da değişmiş olabilir. Buluttaki çizelge yüklensin mi?");
      if (!ok) return;
    }
    state = Model.normalizeState(res.body.data);
    config.lastRemoteRevision = res.body.revision || 0;
    config.lastSyncedAt = new Date().toISOString();
    config.lastSyncStatus = "Buluttan alındı · " + new Date().toLocaleString("tr-TR");
    await Storage.saveState(state);
    await Storage.saveConfig(config);
    render();
    toast("Buluttaki çizelge yüklendi.");
  }

  async function pushRemote(force) {
    await persistNow();
    const payload = {
      revision: config.lastRemoteRevision || 0,
      updatedAt: state.updatedAt,
      data: Model.publicSyncPayload(state),
      force: Boolean(force),
    };
    const res = await Storage.syncPush(config, payload);
    if (res.error) {
      toast(res.error);
      return;
    }
    if (res.status === 409) {
      const overwrite = window.confirm(
        "Bulutta daha yeni bir kayıt var. Yine de bu bilgisayardaki çizelgeyle üzerine yazılsın mı?"
      );
      if (overwrite) return pushRemote(true);
      const download = window.confirm("Buluttaki kayıt indirilsin mi?");
      if (download) return pullRemote(true);
      return;
    }
    if (res.status !== 200) {
      toast((res.body && res.body.error) || "Buluta gönderme başarısız.");
      return;
    }
    config.lastRemoteRevision = res.body.revision || 0;
    config.lastSyncedAt = new Date().toISOString();
    config.lastSyncStatus = "Buluta gönderildi · " + new Date().toLocaleString("tr-TR");
    await Storage.saveConfig(config);
    renderHeader();
    toast("Çizelge buluta gönderildi.");
  }

  function bindSheetEvents(table) {
    table.addEventListener("mousedown", (event) => {
      const select = event.target.closest("select[data-weekday]");
      if (!select) return;
      event.preventDefault();
    });
    table.addEventListener("click", (event) => {
      const select = event.target.closest("select[data-weekday]");
      if (!select) return;
      event.preventDefault();
      openSheetSelect(select);
    });
    table.addEventListener("keydown", (event) => {
      const select = event.target.closest("select[data-weekday]");
      if (!select) return;
      if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
        event.preventDefault();
        openSheetSelect(select);
      }
      if (event.key === "Escape") closeCellMenu();
    });
    table.addEventListener("change", (event) => {
      const select = event.target.closest("select[data-weekday]");
      if (!select) return;
      const week = currentWeek();
      Scheduler.setAssignment(week, Number(select.dataset.weekday), select.dataset.place, select.value);
      const place = Model.placeById(state, select.dataset.place);
      if (place && place.section !== "cikis") {
        Scheduler.refreshCikis(state, state.currentWeekStart, Number(select.dataset.weekday));
      }
      week.warnings = Scheduler.pinViolations(state, state.currentWeekStart);
      persist();
    });
    table.addEventListener("contextmenu", (event) => {
      const cell = event.target.closest("td.name-cell[data-place]");
      if (!cell) return;
      event.preventDefault();
      const week = currentWeek();
      const placeId = cell.dataset.place;
      if (!Scheduler.isCiftTrackPlace(state, placeId)) {
        toast("Bu yer çift nöbete girmez.");
        return;
      }
      const weekday = Number(cell.dataset.weekday);
      if (Model.holidayBlocksDuty(state.currentWeekStart, weekday, state)) {
        toast("Resmi tatil gününe nöbet yazılmaz.");
        return;
      }
      if (Scheduler.isReservedPlace(state, weekday, placeId)) {
        toast("Yeri sabit öğretmenin yerine dokunulmaz.");
        return;
      }
      const on = Scheduler.toggleCiftCell(week, weekday, placeId, state);
      Scheduler.refreshCikis(state, state.currentWeekStart, weekday);
      persist();
      toast(on ? "Hücre çift nöbet yeri oldu." : "Çift nöbet yeri kaldırıldı.");
    });
  }

  function bind() {
    document.addEventListener("mousedown", (event) => {
      if (!openCellMenu) return;
      if (event.target.closest(".cell-menu") || event.target.closest("select[data-weekday]")) return;
      closeCellMenu();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeCellMenu();
    });
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });

    $("btnPrevWeek").addEventListener("click", async () => {
      const prev = Model.isoDate(Model.addDays(Model.mondayOf(state.currentWeekStart), -7));
      setWeekStart(prev);
      const week = currentWeek();
      if (!weekIsCreated(week)) {
        await generate();
        return;
      }
      persist();
      render();
    });
    $("btnNextWeek").addEventListener("click", async () => {
      const next = Model.isoDate(Model.addDays(Model.mondayOf(state.currentWeekStart), 7));
      setWeekStart(next);
      const week = currentWeek();
      if (!weekIsCreated(week)) {
        await generate();
        return;
      }
      persist();
    });
    $("btnThisWeek").addEventListener("click", () => {
      setWeekStart(new Date());
      persist();
    });
    $("firstWeekDate").addEventListener("change", () => {
      if (createdWeekStarts().length > 1) return;
      const value = $("firstWeekDate").value;
      if (!value) return;
      const previousFirst = createdWeekStarts()[0];
      setWeekStart(value);
      if (previousFirst && previousFirst !== state.currentWeekStart && state.weeks[previousFirst]) {
        const moved = state.weeks[previousFirst];
        delete state.weeks[previousFirst];
        moved.weekStart = state.currentWeekStart;
        state.weeks[state.currentWeekStart] = moved;
      }
      persist();
    });
    $("btnNewWeek").addEventListener("click", () => {
      createNextWeek();
    });
    $("btnDeleteWeek").addEventListener("click", () => {
      const week = currentWeek();
      if (!weekIsCreated(week)) {
        toast("Silinecek oluşturulmuş çizelge yok.");
        return;
      }
      const label = Model.weekLabel(state.currentWeekStart);
      if (!window.confirm(label + " çizelgesi silinsin mi?")) return;
      delete state.weeks[state.currentWeekStart];
      const remaining = createdWeekStarts();
      if (remaining.length) setWeekStart(remaining[remaining.length - 1]);
      persist();
      toast(label + " silindi.");
    });
    $("weekList").addEventListener("click", async (event) => {
      const month = event.target.closest("button[data-month]");
      if (month) {
        openMonthKey = month.dataset.month;
        openMonthWeek = state.currentWeekStart;
        renderWeekList();
        return;
      }
      const button = event.target.closest("button[data-week]");
      if (!button) return;
      setWeekStart(button.dataset.week);
      await fillEmptyEarlierWeek();
      persist();
    });
    $("btnSampleWeek").addEventListener("click", () => {
      if (!window.confirm("Örnek 21-25 Aralık 2026 çizelgesi yüklensin mi?")) return;
      loadSample();
    });
    $("btnGenerate").addEventListener("click", () => generate());
    $("btnPrint").addEventListener("click", () => {
      printSheet();
    });
    $("btnExcel").addEventListener("click", async () => {
      const bytes = window.NobetExport.buildExcel(state);
      await saveBinary(
        sheetFileStem() + ".xlsx",
        bytes,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      toast("Excel dosyası indirildi.");
    });
    $("btnPdf").addEventListener("click", async () => {
      const bytes = window.NobetExport.buildPdf(state);
      await saveBinary(sheetFileStem() + ".pdf", bytes, "application/pdf");
      toast("PDF dosyası indirildi.");
    });
    $("btnSaveAll").addEventListener("click", () => {
      saveAll();
    });

    bindSheetEvents($("scheduleTable"));
    bindSheetEvents($("cikisTable"));

    $("ciftPlace").addEventListener("change", () => {
      renderDouble();
    });
    $("ciftDay").addEventListener("change", () => {
      renderDouble();
    });
    if ($("programBulkFile")) {
      $("programBulkFile").addEventListener("change", () => {
        if ($("programBulkFile").files && $("programBulkFile").files[0]) uploadBulkProgram($("programBulkFile").files[0]);
      });
    }
    if ($("scheduleProgramTable")) {
      $("scheduleProgramTable").addEventListener("change", (event) => {
        const teacherId = event.target.getAttribute("data-program-file");
        if (teacherId && event.target.files && event.target.files[0]) uploadTeacherProgram(teacherId, event.target.files[0]);
      });
      $("scheduleProgramTable").addEventListener("click", (event) => {
        const openId = event.target.getAttribute("data-program-open");
        if (openId) {
          openProgramTeacherId = openId;
          renderProgramDetail(true);
          const detail = $("programDetail");
          if (detail) detail.scrollIntoView({ block: "start" });
          return;
        }
        const teacherId = event.target.getAttribute("data-program-save");
        if (!teacherId) return;
        saveProgramDays(teacherId);
        persist();
        renderLessonSchedules(true);
        renderDouble();
        toast("Uygun günler kaydedildi.");
      });
    }
    if ($("programDetail")) {
      $("programDetail").addEventListener("click", (event) => {
        if (event.target.id === "btnProgramDetailClose") {
          openProgramTeacherId = "";
          renderProgramDetail(true);
          return;
        }
        if (event.target.id !== "btnProgramClassesSave") return;
        saveProgramClasses(openProgramTeacherId);
        persist();
        renderLessonSchedules(true);
        renderProgramDetail(true);
        renderDouble();
        toast("Sınıflar kaydedildi.");
      });
    }

    $("ciftAssignForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const teacherId = $("ciftTeacher").value;
      const weekday = Number($("ciftDay").value);
      const placeId = $("ciftPlace").value;
      if (!teacherId || !weekday || !placeId) {
        toast("Öğretmen, gün ve yer seçin.");
        return;
      }
      const teacher = Model.teacherById(state, teacherId);
      const place = Model.placeById(state, placeId);
      if (!Scheduler.isCiftTrackPlace(state, placeId)) {
        toast("Bu yer çift nöbete girmez.");
        return;
      }
      if (!teacher || !place || !Scheduler.eligibleForPlace(teacher, place, Model.poolTeachers(state))) {
        toast("Bu öğretmen bu yere yazılamaz.");
        return;
      }
      if (!Model.teacherSuitableOnDay(state, teacherId, weekday)) {
        toast("Bu öğretmen bu gün için uygun işaretli değil.");
        return;
      }
      const week = currentWeek();
      Scheduler.setAssignment(week, weekday, placeId, teacherId);
      Scheduler.setAssignmentRed(week, weekday, placeId, true);
      week.ciftPlaces = week.ciftPlaces || {};
      week.ciftPlaces[Model.cellKey(weekday, placeId)] = "tab";
      if (place.section !== "cikis") {
        Scheduler.refreshCikis(state, state.currentWeekStart, weekday);
        week.ciftPlaces[Model.cellKey(weekday, placeId)] = "tab";
      }
      persist();
      toast("Çift nöbet kaydedildi.");
    });

    $("placeForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const name = $("placeName").value.trim().toLocaleUpperCase("tr");
      if (!name) return;
      const mainCount = Model.placesBySection(state, "main").length;
      state.places.push({
        id: Model.uid("yer"),
        name: name,
        order: mainCount,
        section: "main",
        tone: mainCount < 3 ? "gray" : "yellow",
        role: "ogretmen",
      });
      Model.placesBySection(state, "cikis").forEach((p, index) => {
        p.order = mainCount + 1 + index;
      });
      $("placeName").value = "";
      persist();
      toast("Yer eklendi.");
    });

    $("placeList").addEventListener("click", (event) => {
      const renameId = event.target.getAttribute("data-rename-place");
      const deleteId = event.target.getAttribute("data-delete-place");
      if (renameId) {
        const place = Model.placeById(state, renameId);
        const next = window.prompt("Yeni yer adı", place ? place.name : "");
        if (next && next.trim() && place) {
          place.name = next.trim().toLocaleUpperCase("tr");
          persist();
        }
      }
      if (deleteId) {
        if (state.places.length <= 1) {
          toast("En az bir nöbet yeri kalmalı.");
          return;
        }
        if (!window.confirm("Bu yer silinsin mi? Sabitlemeler ve çizelge hücreleri temizlenir.")) return;
        state.places = state.places.filter((p) => p.id !== deleteId);
        Object.keys(state.placePins).forEach((tid) => {
          if (state.placePins[tid] === deleteId) delete state.placePins[tid];
        });
        Object.keys(state.weeks).forEach((ws) => {
          state.weeks[ws].assignments = (state.weeks[ws].assignments || []).filter((a) => a.placeId !== deleteId);
        });
        persist();
      }
    });

    $("teacherForm").addEventListener("submit", (event) => {
      event.preventDefault();
      const name = $("teacherName").value.trim();
      if (!name) return;
      const id = $("teacherId").value;
      if (id) {
        const teacher = Model.teacherById(state, id);
        if (teacher) {
          teacher.name = name;
          teacher.branch = $("teacherBranch").value.trim();
          teacher.group = $("teacherGroup").value;
          teacher.ortaokul = $("teacherOrtaokul").checked;
          teacher.active = $("teacherActive").checked;
          teacher.excluded = $("teacherExcluded").checked;
        }
        toast("Öğretmen güncellendi.");
      } else {
        state.teachers.push({
          id: Model.uid("ogr"),
          name: name,
          branch: $("teacherBranch").value.trim(),
          group: $("teacherGroup").value,
          ortaokul: $("teacherOrtaokul").checked,
          active: $("teacherActive").checked,
          excluded: $("teacherExcluded").checked,
        });
        toast("Öğretmen eklendi.");
      }
      resetTeacherForm();
      persist();
    });

    $("btnTeacherReset").addEventListener("click", resetTeacherForm);
    $("teacherSearch").addEventListener("input", renderTeachers);
    $("btnSample").addEventListener("click", () => {
      if (state.teachers.length && !window.confirm("Mevcut kayıt örnek çizelgeyle değiştirilsin mi?")) return;
      loadSample();
    });

    $("teacherTable").addEventListener("change", (event) => {
      const box = event.target.closest("input[data-ortaokul]");
      if (!box) return;
      const teacher = Model.teacherById(state, box.dataset.ortaokul);
      if (!teacher) return;
      teacher.ortaokul = box.checked;
      if (state.weeks[state.currentWeekStart]) {
        Scheduler.refreshCikis(state, state.currentWeekStart);
      }
      persist();
    });

    $("teacherTable").addEventListener("click", (event) => {
      const editId = event.target.getAttribute("data-edit-teacher");
      const deleteId = event.target.getAttribute("data-delete-teacher");
      if (editId) {
        const teacher = Model.teacherById(state, editId);
        if (!teacher) return;
        $("teacherFormTitle").textContent = "Öğretmeni düzenle";
        $("teacherId").value = teacher.id;
        $("teacherName").value = teacher.name;
        $("teacherBranch").value = teacher.branch;
        $("teacherGroup").value = teacher.group || "ogretmen";
        $("teacherOrtaokul").checked = Boolean(teacher.ortaokul);
        $("teacherActive").checked = teacher.active;
        $("teacherExcluded").checked = Boolean(teacher.excluded);
      }
      if (deleteId) {
        if (!window.confirm("Öğretmen silinsin mi?")) return;
        state.teachers = state.teachers.filter((t) => t.id !== deleteId);
        delete state.placePins[deleteId];
        delete state.dayPins[deleteId];
        if (state.lessonSchedules) delete state.lessonSchedules[deleteId];
        Object.keys(state.weeks).forEach((ws) => {
          state.weeks[ws].assignments = (state.weeks[ws].assignments || []).filter((a) => a.teacherId !== deleteId);
        });
        persist();
        toast("Öğretmen silindi.");
      }
    });

    $("pinTable").addEventListener("change", (event) => {
      const placeSelect = event.target.closest("select[data-place-pin]");
      const daySelect = event.target.closest("select[data-day-pin]");
      if (placeSelect) {
        const teacherId = placeSelect.dataset.placePin;
        if (placeSelect.value) state.placePins[teacherId] = placeSelect.value;
        else delete state.placePins[teacherId];
        state.placePinsUserOwned = true;
        persist();
      }
      if (daySelect) {
        const teacherId = daySelect.dataset.dayPin;
        if (daySelect.value) state.dayPins[teacherId] = Number(daySelect.value);
        else delete state.dayPins[teacherId];
        persist();
      }
    });

    $("btnSettings").addEventListener("click", () => setTab("ayarlar"));
    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setSettingsTab(btn.dataset.settingsTab));
    });
    setSettingsTab(openSettingsTab);
    ["schoolNameInput", "principalNameInput", "principalTitleInput", "instruction1", "instruction2", "instruction3", "instruction4"].forEach((id) => {
      $(id).addEventListener("change", () => {
        applySettingsFields();
        persist();
      });
    });
    $("panel-ayarlar").addEventListener("change", (event) => {
      if (!event.target.closest(".rules-card")) return;
      applySettingsFields();
      persist();
    });
    $("settingsTeacherTable").addEventListener("change", (event) => {
      const groupId = event.target.getAttribute("data-settings-group");
      const activeId = event.target.getAttribute("data-settings-active");
      const excludedId = event.target.getAttribute("data-settings-excluded");
      const ortaokulId = event.target.getAttribute("data-settings-ortaokul");
      const teacher = Model.teacherById(state, groupId || activeId || excludedId || ortaokulId);
      if (!teacher) return;
      if (groupId) teacher.group = event.target.value;
      if (activeId) teacher.active = event.target.checked;
      if (excludedId) teacher.excluded = event.target.checked;
      if (ortaokulId) {
        teacher.ortaokul = event.target.checked;
        if (state.weeks[state.currentWeekStart]) Scheduler.refreshCikis(state, state.currentWeekStart);
      }
      persist();
    });
    $("settingsPinTable").addEventListener("change", (event) => {
      const placeId = event.target.getAttribute("data-settings-place-pin");
      const dayId = event.target.getAttribute("data-settings-day-pin");
      if (placeId) {
        if (event.target.value) state.placePins[placeId] = event.target.value;
        else delete state.placePins[placeId];
        state.placePinsUserOwned = true;
      }
      if (dayId) {
        if (event.target.value) state.dayPins[dayId] = Number(event.target.value);
        else delete state.dayPins[dayId];
      }
      persist();
    });
    $("btnCalendarUpload").addEventListener("click", () => {
      uploadCalendar();
    });
    $("calendarFile").addEventListener("change", () => {
      if ($("calendarFile").files && $("calendarFile").files[0]) uploadCalendar();
    });
    $("btnCalendarClear").addEventListener("click", async () => {
      if (!state.workCalendar) {
        toast("Yüklü iş takvimi yok.");
        return;
      }
      await applyCalendar(null);
      if ($("calendarFile")) $("calendarFile").value = "";
      toast("İş takvimi kaldırıldı. Sabit resmi tatiller geçerlidir.");
    });
    $("btnSampleSettings").addEventListener("click", () => {
      if (state.teachers.length && !window.confirm("Mevcut kayıt örnek çizelgeyle değiştirilsin mi?")) return;
      loadSample();
    });

    $("btnHealth").addEventListener("click", async () => {
      config.workerUrl = $("workerUrl").value.trim();
      const res = await Storage.syncHealth(config);
      if (res.error) toast(res.error);
      else if (res.status === 200) toast("Worker yanıt verdi.");
      else toast("Worker yanıtı: " + res.status);
    });

    $("btnPull").addEventListener("click", () => pullRemote(false));
    $("btnPush").addEventListener("click", () => pushRemote(false));
    $("btnExport").addEventListener("click", async () => {
      await persistNow();
      const res = await Storage.exportState(state);
      if (res && res.ok) toast("Yedek dosyası hazırlandı.");
    });
    $("btnImport").addEventListener("click", async () => {
      const res = await Storage.importState();
      if (!res || res.canceled) return;
      if (res.error) {
        toast(res.error);
        return;
      }
      state = Model.normalizeState(res.data);
      await Storage.saveState(state);
      render();
      toast("Yedek yüklendi.");
    });
  }

  async function fillEmptyEarlierWeek() {
    const week = currentWeek();
    if (weekIsCreated(week)) return;
    const later = createdWeekStarts().some((key) => key > state.currentWeekStart);
    if (!later) return;
    await generate(state.currentWeekStart, { silent: true });
  }

  async function boot() {
    const saved = await Storage.loadState();
    const savedConfig = await Storage.loadConfig();
    state = Model.normalizeState(saved || Model.sampleState());
    config = Object.assign(Model.emptyConfig(), savedConfig || {});
    bind();
    await fillEmptyEarlierWeek();
    render();
    await Storage.saveState(state);
    await autoCreateEndedWeeks();
    setInterval(autoCreateEndedWeeks, 30 * 60 * 1000);
    setInterval(updateSheetClock, 1000);
  }

  boot();
})();
