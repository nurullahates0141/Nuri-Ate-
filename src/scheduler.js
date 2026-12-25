(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./model"));
  } else {
    root.NobetScheduler = factory(root.NobetModel);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Model) {
  const WEEKDAYS = Model.WEEKDAYS;

  function histCount(state, teacherId, exceptWeek) {
    let n = 0;
    Object.keys(state.weeks || {}).forEach(function (weekStart) {
      if (weekStart === exceptWeek) return;
      const week = state.weeks[weekStart];
      (week.assignments || []).forEach(function (a) {
        if (a.teacherId === teacherId) n += 1;
      });
    });
    return n;
  }

  function eligibleForPlace(teacher, place, pool) {
    if (!teacher.active || teacher.excluded) return false;
    const list = pool || [];
    const hasAdmin = list.some(function (t) { return t.group === "idareci"; });
    const hasKinder = list.some(function (t) { return t.group === "anasinifi"; });
    if (place.role === "idareci") return hasAdmin ? teacher.group === "idareci" : true;
    if (place.role === "anasinifi") return hasKinder ? teacher.group === "anasinifi" : teacher.group !== "idareci";
    if (place.section === "cikis") return teacher.group === "ogretmen" || (!hasAdmin && !hasKinder);
    return teacher.group === "ogretmen" || (!hasAdmin && !hasKinder);
  }

  function normalizeAdminName(name) {
    return String(name || "").toLocaleUpperCase("tr").replace(/\s+/g, " ").trim();
  }

  function adminPair(teachers) {
    const fatma = teachers.find(function (t) { return normalizeAdminName(t.name) === "FATMA KOÇ"; });
    const nurullah = teachers.find(function (t) { return normalizeAdminName(t.name) === "NURULLAH ATEŞ"; });
    if (fatma && nurullah) return [fatma, nurullah];
    const admins = teachers.filter(function (t) { return t.group === "idareci"; });
    return admins.length >= 2 ? admins.slice(0, 2) : null;
  }

  function previousWeekStart(weekStart) {
    return Model.isoDate(Model.addDays(Model.mondayOf(weekStart), -7));
  }

  function startingAdmin(state, weekStart, pair, placeId) {
    const prev = (state.weeks || {})[previousWeekStart(weekStart)];
    const monday = prev && (prev.assignments || []).find(function (a) {
      return a.weekday === 1 && a.placeId === placeId;
    });
    if (monday && monday.teacherId === pair[0].id) return pair[1];
    if (monday && monday.teacherId === pair[1].id) return pair[0];
    return pair[0];
  }

  function generateWeek(state, weekStart) {
    const warnings = [];
    const teachers = Model.poolTeachers(state);
    const places = (state.places || []).slice().sort(function (a, b) { return a.order - b.order; });
    const assignments = [];

    if (!teachers.length) {
      return { assignments: assignments, warnings: ["Havuzda uygun öğretmen yok. Hariç olmayan aktif öğretmen ekleyin."] };
    }
    if (!places.length) {
      return { assignments: assignments, warnings: ["Nöbet yeri yok. Çizelge sekmesinden yer ekleyin."] };
    }

    const cell = {};
    const teacherDays = {};
    const weekCount = {};

    function key(weekday, placeId) {
      return weekday + ":" + placeId;
    }

    function assignedOnDay(teacherId, weekday) {
      return Boolean(teacherDays[teacherId] && teacherDays[teacherId][weekday]);
    }

    function canPlace(teacher, weekday, place) {
      if (cell[key(weekday, place.id)]) return false;
      if (assignedOnDay(teacher.id, weekday) && place.section !== "cikis") return false;
      if (place.section === "cikis" && teacherDays[teacher.id] && teacherDays[teacher.id]["cikis-" + weekday]) return false;
      const pinPlace = state.placePins[teacher.id];
      if (pinPlace && pinPlace !== place.id) {
        const pinned = Model.placeById(state, pinPlace);
        if (!pinned || pinned.section === place.section) return false;
      }
      if (!eligibleForPlace(teacher, place, teachers)) return false;
      return true;
    }

    function assign(teacher, weekday, place) {
      cell[key(weekday, place.id)] = teacher.id;
      teacherDays[teacher.id] = teacherDays[teacher.id] || {};
      if (place.section === "cikis") teacherDays[teacher.id]["cikis-" + weekday] = true;
      else teacherDays[teacher.id][weekday] = true;
      weekCount[teacher.id] = (weekCount[teacher.id] || 0) + 1;
      assignments.push({ weekday: weekday, placeId: place.id, teacherId: teacher.id, red: false });
    }

    function emptyPlaces(weekday, section) {
      return places.filter(function (p) {
        return (p.section || "main") === section && !cell[key(weekday, p.id)];
      });
    }

    function sortCandidates(list, placeId) {
      return list.slice().sort(function (a, b) {
        const wa = weekCount[a.id] || 0;
        const wb = weekCount[b.id] || 0;
        if (wa !== wb) return wa - wb;
        const ha = histCount(state, a.id, weekStart);
        const hb = histCount(state, b.id, weekStart);
        if (ha !== hb) return ha - hb;
        const pa = state.placePins[a.id] === placeId ? 0 : 1;
        const pb = state.placePins[b.id] === placeId ? 0 : 1;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name, "tr");
      });
    }

    function pickForSlot(weekday, place, options) {
      const allowSecond = options && options.allowSecond;
      const allowThird = options && options.allowThird;
      const ignoreDayLock = options && options.ignoreDayLock;
      const candidates = teachers.filter(function (t) {
        if (!canPlace(t, weekday, place)) return false;
        const dayPin = Number(state.dayPins[t.id] || 0);
        if (dayPin && dayPin !== weekday && !ignoreDayLock) return false;
        const count = weekCount[t.id] || 0;
        if (count === 0) return true;
        if (count === 1 && allowSecond) return true;
        if (count >= 2 && allowThird) return true;
        return false;
      });
      return sortCandidates(candidates, place.id)[0] || null;
    }

    function placeByPin(id) {
      return places.find(function (p) { return p.id === id; }) || null;
    }

    const idareciPlace = places.find(function (p) { return p.role === "idareci" || p.id === "yer_idareci"; });
    const admins = adminPair(teachers);
    if (idareciPlace && admins) {
      const start = startingAdmin(state, weekStart, admins, idareciPlace.id);
      const other = start.id === admins[0].id ? admins[1] : admins[0];
      WEEKDAYS.forEach(function (day, index) {
        if (cell[key(day.id, idareciPlace.id)]) return;
        assign(index % 2 === 0 ? start : other, day.id, idareciPlace);
      });
    }

    teachers.forEach(function (teacher) {
      const dayPin = Number(state.dayPins[teacher.id] || 0);
      const placePin = state.placePins[teacher.id];
      if (!dayPin || !placePin) return;
      const place = placeByPin(placePin);
      if (place && canPlace(teacher, dayPin, place)) {
        assign(teacher, dayPin, place);
      } else {
        warnings.push(
          teacher.name +
            " için " +
            Model.weekdayName(dayPin) +
            " / " +
            (place ? place.name : "yer") +
            " sabitlemesi uygulanamadı (çakışma)."
        );
      }
    });

    teachers.forEach(function (teacher) {
      const dayPin = Number(state.dayPins[teacher.id] || 0);
      if (!dayPin) return;
      if (assignedOnDay(teacher.id, dayPin)) return;
      const placePin = state.placePins[teacher.id];
      let place = null;
      if (placePin) {
        const pinned = placeByPin(placePin);
        if (pinned && canPlace(teacher, dayPin, pinned)) place = pinned;
      } else {
        const free = emptyPlaces(dayPin, "main").filter(function (p) { return canPlace(teacher, dayPin, p); });
        place = free[0] || null;
      }
      if (place) assign(teacher, dayPin, place);
      else warnings.push(teacher.name + " " + Model.weekdayName(dayPin) + " gününe sabitlendi ancak boş yer kalmadı.");
    });

    teachers.forEach(function (teacher) {
      const placePin = state.placePins[teacher.id];
      if (!placePin) return;
      if ((weekCount[teacher.id] || 0) > 0) return;
      const pinned = placeByPin(placePin);
      if (!pinned) return;
      const dayPin = Number(state.dayPins[teacher.id] || 0);
      const days = dayPin ? [dayPin] : WEEKDAYS.map(function (d) { return d.id; });
      let placed = false;
      for (let i = 0; i < days.length; i += 1) {
        if (canPlace(teacher, days[i], pinned)) {
          assign(teacher, days[i], pinned);
          placed = true;
          break;
        }
      }
      if (!placed) {
        warnings.push(teacher.name + " " + pinned.name + " yerine sabitlendi ancak bu hafta uygun gün bulunamadı.");
      }
    });

    function fill(options) {
      WEEKDAYS.forEach(function (day) {
        places.forEach(function (place) {
          if (cell[key(day.id, place.id)]) return;
          const teacher = pickForSlot(day.id, place, options);
          if (teacher) assign(teacher, day.id, place);
        });
      });
    }

    fill({ allowSecond: false, allowThird: false, ignoreDayLock: false });
    fill({ allowSecond: true, allowThird: false, ignoreDayLock: false });
    fill({ allowSecond: true, allowThird: true, ignoreDayLock: false });
    fill({ allowSecond: true, allowThird: true, ignoreDayLock: true });

    WEEKDAYS.forEach(function (day) {
      places.forEach(function (place) {
        if (!cell[key(day.id, place.id)]) {
          warnings.push(day.name + " / " + place.name + (place.section === "cikis" ? " (ÇIKIŞ)" : "") + " boş kaldı.");
        }
      });
    });

    const doubles = teachers.filter(function (t) { return (weekCount[t.id] || 0) >= 2; });
    if (doubles.length) {
      warnings.push(doubles.length + " öğretmen bu hafta birden fazla nöbet tutuyor. Çift nöbet sekmesine bakın.");
    }

    assignments.sort(function (a, b) {
      if (a.weekday !== b.weekday) return a.weekday - b.weekday;
      const pa = places.findIndex(function (p) { return p.id === a.placeId; });
      const pb = places.findIndex(function (p) { return p.id === b.placeId; });
      return pa - pb;
    });

    return { assignments: assignments, warnings: warnings, weekCount: weekCount };
  }

  function dutyCountForWeek(week, teacherId) {
    if (!week || !week.assignments) return 0;
    return week.assignments.filter(function (a) { return a.teacherId === teacherId; }).length;
  }

  function isCiftCell(week, weekday, placeId) {
    return Boolean(week && week.ciftPlaces && week.ciftPlaces[Model.cellKey(weekday, placeId)]);
  }

  function toggleCiftCell(week, weekday, placeId) {
    week.ciftPlaces = week.ciftPlaces || {};
    const key = Model.cellKey(weekday, placeId);
    if (week.ciftPlaces[key]) delete week.ciftPlaces[key];
    else week.ciftPlaces[key] = true;
    return Boolean(week.ciftPlaces[key]);
  }

  function ciftEvents(state) {
    const events = [];
    Object.keys(state.weeks || {}).sort().forEach(function (weekStart) {
      const week = state.weeks[weekStart];
      const places = (state.places || []).slice().sort(function (a, b) { return a.order - b.order; });
      Model.WEEKDAYS.forEach(function (day) {
        places.forEach(function (place) {
          if (!isCiftCell(week, day.id, place.id)) return;
          const assignment = ((week && week.assignments) || []).find(function (a) {
            return a.weekday === day.id && a.placeId === place.id;
          });
          events.push({
            weekStart: weekStart,
            weekday: day.id,
            weekdayName: Model.weekdayName(day.id),
            date: Model.dateForWeekday(weekStart, day.id),
            placeId: place.id,
            placeName: place.name + (place.section === "cikis" ? " (ÇIKIŞ)" : ""),
            teacherId: assignment ? assignment.teacherId : "",
          });
        });
      });
    });
    const seen = {};
    events.forEach(function (event) {
      if (!event.teacherId) {
        event.number = 0;
        return;
      }
      seen[event.teacherId] = (seen[event.teacherId] || 0) + 1;
      event.number = seen[event.teacherId];
    });
    return events;
  }

  function ciftCount(state, teacherId) {
    return ciftEvents(state).filter(function (event) { return event.teacherId === teacherId; }).length;
  }

  function ciftNumberAt(state, weekStart, weekday, placeId, teacherId) {
    if (!teacherId) return 0;
    const found = ciftEvents(state).find(function (event) {
      return event.weekStart === weekStart && event.weekday === weekday && event.placeId === placeId && event.teacherId === teacherId;
    });
    return found ? found.number : 0;
  }

  function doubleDutyReport(state, weekStart) {
    const teachers = (state.teachers || []).filter(function (t) { return t.active && !t.excluded; });
    const events = ciftEvents(state);
    const counts = {};
    teachers.forEach(function (teacher) {
      counts[teacher.id] = events.filter(function (event) { return event.teacherId === teacher.id; }).length;
    });
    const minCount = teachers.length
      ? Math.min.apply(null, teachers.map(function (teacher) { return counts[teacher.id] || 0; }))
      : 0;
    const round = minCount + 1;
    const visible = teachers
      .filter(function (teacher) { return (counts[teacher.id] || 0) < round; })
      .map(function (teacher) {
        return {
          teacher: teacher,
          count: counts[teacher.id] || 0,
          records: events.filter(function (event) { return event.teacherId === teacher.id; }),
        };
      })
      .sort(function (a, b) { return a.teacher.name.localeCompare(b.teacher.name, "tr"); });

    const records = events
      .filter(function (event) { return event.teacherId; })
      .slice()
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return a.placeName.localeCompare(b.placeName, "tr");
      });

    return {
      round: round,
      minCount: minCount,
      visible: visible,
      records: records,
      weekRecords: records.filter(function (event) { return event.weekStart === weekStart; }),
    };
  }

  function assignmentMap(week) {
    const map = {};
    ((week && week.assignments) || []).forEach(function (a) {
      map[a.weekday + ":" + a.placeId] = a;
    });
    return map;
  }

  function setAssignment(week, weekday, placeId, teacherId) {
    const previous = (week.assignments || []).find(function (a) {
      return a.weekday === weekday && a.placeId === placeId;
    });
    week.assignments = (week.assignments || []).filter(function (a) {
      return !(a.weekday === weekday && a.placeId === placeId);
    });
    if (teacherId) {
      week.assignments.push({
        weekday: weekday,
        placeId: placeId,
        teacherId: teacherId,
        red: previous && previous.teacherId === teacherId ? Boolean(previous.red) : false,
      });
    }
    return week;
  }

  function setAssignmentRed(week, weekday, placeId, red) {
    const found = (week.assignments || []).find(function (a) {
      return a.weekday === weekday && a.placeId === placeId;
    });
    if (found) found.red = Boolean(red);
    return week;
  }

  function pinViolations(state, weekStart) {
    const week = (state.weeks || {})[weekStart];
    const issues = [];
    if (!week) return issues;
    (state.teachers || []).forEach(function (teacher) {
      const duties = (week.assignments || []).filter(function (a) { return a.teacherId === teacher.id; });
      const placePin = state.placePins[teacher.id];
      const dayPin = Number(state.dayPins[teacher.id] || 0);
      if (placePin) {
        duties.forEach(function (d) {
          const place = Model.placeById(state, d.placeId);
          if (d.placeId !== placePin && place && place.section !== "cikis") {
            const pinned = Model.placeById(state, placePin);
            issues.push(teacher.name + " yer sabitlemesine aykırı: " + (pinned ? pinned.name : "yer") + " dışında görev.");
          }
        });
      }
      if (dayPin) {
        const onDay = duties.some(function (d) { return d.weekday === dayPin; });
        if (duties.length && !onDay) {
          issues.push(teacher.name + " " + Model.weekdayName(dayPin) + " gününe sabit, ancak o gün nöbeti yok.");
        }
      }
    });
    return issues;
  }

  return {
    generateWeek: generateWeek,
    doubleDutyReport: doubleDutyReport,
    assignmentMap: assignmentMap,
    setAssignment: setAssignment,
    setAssignmentRed: setAssignmentRed,
    pinViolations: pinViolations,
    dutyCountForWeek: dutyCountForWeek,
    histCount: histCount,
    isCiftCell: isCiftCell,
    toggleCiftCell: toggleCiftCell,
    ciftEvents: ciftEvents,
    ciftCount: ciftCount,
    ciftNumberAt: ciftNumberAt,
  };
});
