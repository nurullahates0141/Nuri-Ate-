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
    const hasSabah = list.some(function (t) { return t.group === "anasinifi_sabah" || t.group === "anasinifi"; });
    const hasOglen = list.some(function (t) { return t.group === "anasinifi_oglen" || t.group === "anasinifi"; });
    const special = hasAdmin || hasSabah || hasOglen;
    if (place.role === "idareci" || place.id === "yer_idareci") return hasAdmin ? teacher.group === "idareci" : true;
    if (place.role === "anasinifi_sabah" || place.id === "yer_ana_sabah") {
      return hasSabah ? teacher.group === "anasinifi_sabah" || teacher.group === "anasinifi" : teacher.group !== "idareci";
    }
    if (place.role === "anasinifi_oglen" || place.id === "yer_ana_oglen") {
      return hasOglen ? teacher.group === "anasinifi_oglen" || teacher.group === "anasinifi" : teacher.group !== "idareci";
    }
    if (place.section === "cikis") return Boolean(teacher.ortaokul);
    return teacher.group === "ogretmen" || !special;
  }

  function reservedPlaceOwner(state, weekday, placeId) {
    const teachers = (state && state.teachers) || [];
    for (let i = 0; i < teachers.length; i += 1) {
      const teacher = teachers[i];
      if (!teacher || teacher.excluded || teacher.active === false) continue;
      if (!state.placePins || state.placePins[teacher.id] !== placeId) continue;
      const dayPin = Number((state.dayPins && state.dayPins[teacher.id]) || 0);
      if (dayPin && dayPin !== Number(weekday)) continue;
      return teacher.id;
    }
    return "";
  }

  function isReservedPlace(state, weekday, placeId) {
    return Boolean(reservedPlaceOwner(state, weekday, placeId));
  }

  function selectableForPlace(teacher, place, pool) {
    if (!teacher || !teacher.active || teacher.excluded) return false;
    if (place && place.section === "cikis") {
      return teacher.group === "ogretmen" || Boolean(teacher.ortaokul);
    }
    return eligibleForPlace(teacher, place, pool);
  }

  function normalizeAdminName(name) {
    return String(name || "").toLocaleUpperCase("tr").replace(/\s+/g, " ").trim();
  }

  function adminPair(teachers, state) {
    const rules = Model.dutyRulesOf(state);
    const first = teachers.find(function (t) { return normalizeAdminName(t.name) === normalizeAdminName(rules.adminFirst); });
    const second = teachers.find(function (t) { return normalizeAdminName(t.name) === normalizeAdminName(rules.adminSecond); });
    if (first && second) return [first, second];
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
    if (!Model.dutyRulesOf(state).adminAlternateWeeks) return pair[0];
    if (monday && monday.teacherId === pair[0].id) return pair[1];
    if (monday && monday.teacherId === pair[1].id) return pair[0];
    const nextStart = Model.isoDate(Model.addDays(Model.mondayOf(weekStart), 7));
    const next = (state.weeks || {})[nextStart];
    const nextMonday = next && (next.assignments || []).find(function (a) {
      return a.weekday === 1 && a.placeId === placeId;
    });
    if (nextMonday && nextMonday.teacherId === pair[0].id) return pair[1];
    if (nextMonday && nextMonday.teacherId === pair[1].id) return pair[0];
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
    const fixedDays = {};
    let ciftCells = {};

    function isPlannedCift(weekday, placeId) {
      return Boolean(ciftCells[weekday + ":" + placeId]);
    }

    function referenceWeek() {
      const weeks = state.weeks || {};
      const earlier = Object.keys(weeks).filter(function (key) {
        return key < weekStart && weeks[key] && (weeks[key].assignments || []).length;
      }).sort();
      let sample = null;
      earlier.forEach(function (key) {
        const week = weeks[key];
        if (week.generatedAt === "2026-12-21T08:00:00.000Z" || week.keepSampleExits) sample = week;
      });
      if (sample) return sample;
      return earlier.length ? weeks[earlier[0]] : null;
    }

    function isReferenceCift(week, weekday, placeId) {
      return Boolean(week && week.ciftPlaces && week.ciftPlaces[weekday + ":" + placeId]);
    }

    function mainDutyWeekdayMap(week) {
      const map = {};
      ((week && week.assignments) || []).forEach(function (assignment) {
        const place = places.find(function (item) { return item.id === assignment.placeId; });
        if (!place || place.section === "cikis") return;
        if (place.role === "idareci" || place.role === "anasinifi_sabah" || place.role === "anasinifi_oglen") return;
        if (isReferenceCift(week, assignment.weekday, assignment.placeId)) return;
        if (!map[assignment.teacherId]) map[assignment.teacherId] = assignment.weekday;
      });
      return map;
    }

    function followingWeek() {
      const weeks = state.weeks || {};
      const later = Object.keys(weeks).filter(function (key) {
        return key > weekStart && weeks[key] && (weeks[key].assignments || []).length;
      }).sort();
      return later.length ? weeks[later[0]] : null;
    }

    const following = followingWeek();
    const reverse = Boolean(following && following.weekStart && weekStart < following.weekStart && !referenceWeek());
    const reference = reverse ? following : referenceWeek();
    const previous = (state.weeks || {})[previousWeekStart(weekStart)];
    const currentStored = (state.weeks || {})[weekStart];
    if (reference && reference.weekStart && weekStart > reference.weekStart) {
      if (previous && previous.ciftPlaces && Object.keys(previous.ciftPlaces).length) {
        ciftCells = rotateCiftPlaces(state, previous.ciftPlaces);
      } else if (reference.ciftPlaces && Object.keys(reference.ciftPlaces).length) {
        ciftCells = rotateCiftPlacesBy(state, reference.ciftPlaces, weekDistance(reference.weekStart, weekStart));
      }
    } else if (reference && reference.ciftPlaces && Object.keys(reference.ciftPlaces).length) {
      ciftCells = copyCiftPlaces(reference.ciftPlaces);
    } else if (currentStored && currentStored.ciftPlaces && Object.keys(currentStored.ciftPlaces).length) {
      ciftCells = copyCiftPlaces(currentStored.ciftPlaces);
    }
    if (reverse && following && following.ciftPlaces) {
      ciftCells = rotateCiftPlacesBack(state, following.ciftPlaces);
    } else if (reference && reference.weekStart && weekStart > reference.weekStart) {
      ciftCells = plannedCiftPlaces(state, reference, weekStart);
    }
    ciftCells = mainCiftPlaces(state, ciftCells);
    Object.keys(ciftCells).forEach(function (cellKey) {
      const weekday = Number(String(cellKey).split(":")[0]);
      if (Model.holidayBlocksDuty(weekStart, weekday, state)) delete ciftCells[cellKey];
    });
    applyCiftDayRules(state, ciftCells, weekStart);
    const dutyPlaceIds = dutyPlacesInOrder(state).map(function (place) { return place.id; });
    Object.keys(ciftCells).forEach(function (cellKey) {
      const weekday = Number(String(cellKey).split(":")[0]);
      let placeId = String(cellKey).split(":")[1] || "";
      if (!isReservedPlace(state, weekday, placeId)) return;
      delete ciftCells[cellKey];
      let guard = 0;
      while (guard < dutyPlaceIds.length && isReservedPlace(state, weekday, placeId)) {
        const index = dutyPlaceIds.indexOf(placeId);
        placeId = dutyPlaceIds[(index < 0 ? 0 : index + 1) % dutyPlaceIds.length];
        guard += 1;
      }
      if (!isReservedPlace(state, weekday, placeId)) ciftCells[weekday + ":" + placeId] = true;
    });
    if (reference && Model.dutyRulesOf(state).fixedDays) {
      const days = mainDutyWeekdayMap(reference);
      Object.keys(days).forEach(function (teacherId) {
        fixedDays[teacherId] = days[teacherId];
      });
    }
    Object.keys(state.dayPins || {}).forEach(function (teacherId) {
      const pinnedDay = Number(state.dayPins[teacherId] || 0);
      if (pinnedDay) fixedDays[teacherId] = pinnedDay;
    });

    function key(weekday, placeId) {
      return weekday + ":" + placeId;
    }

    function assignedOnDay(teacherId, weekday) {
      return Boolean(teacherDays[teacherId] && teacherDays[teacherId][weekday]);
    }

    function canPlace(teacher, weekday, place) {
      if (Model.holidayBlocksDuty(weekStart, weekday, state)) return false;
      if (isPlannedCift(weekday, place.id)) return false;
      if (cell[key(weekday, place.id)]) return false;
      if (assignedOnDay(teacher.id, weekday) && place.section !== "cikis") return false;
      if (place.section !== "cikis") {
        const owner = reservedPlaceOwner(state, weekday, place.id);
        if (owner && owner !== teacher.id) return false;
      }
      const fixedDay = fixedDays[teacher.id];
      const dayPin = Number(state.dayPins[teacher.id] || 0);
      const lockedDay = dayPin || fixedDay;
      if (lockedDay && place.section !== "cikis" && lockedDay !== weekday) return false;
      if (place.section === "cikis" && teacherDays[teacher.id] && teacherDays[teacher.id]["cikis-" + weekday]) return false;
      const pinPlace = state.placePins[teacher.id];
      if (pinPlace && pinPlace !== place.id) {
        const pinned = placeByPin(pinPlace);
        const mainPinAllowsCikis = place.section === "cikis" && pinned && pinned.section !== "cikis";
        if (!mainPinAllowsCikis) return false;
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

    function unassign(weekday, place) {
      const teacherId = cell[key(weekday, place.id)];
      if (!teacherId) return null;
      delete cell[key(weekday, place.id)];
      if (teacherDays[teacherId]) {
        if (place.section === "cikis") delete teacherDays[teacherId]["cikis-" + weekday];
        else delete teacherDays[teacherId][weekday];
      }
      weekCount[teacherId] = Math.max(0, (weekCount[teacherId] || 1) - 1);
      for (let i = assignments.length - 1; i >= 0; i -= 1) {
        if (assignments[i].weekday === weekday && assignments[i].placeId === place.id) {
          assignments.splice(i, 1);
          break;
        }
      }
      return teachers.find(function (t) { return t.id === teacherId; }) || null;
    }

    function ensureOrtaokulCoverage() {
      const ortaokul = teachers.filter(function (t) { return t.ortaokul && t.active && !t.excluded; });
      const need = Math.min(2, ortaokul.length);
      if (!need) return;
      WEEKDAYS.forEach(function (day) {
        let guard = 0;
        while (guard < 12) {
          guard += 1;
          const present = ortaokul.filter(function (t) { return assignedOnDay(t.id, day.id); });
          if (present.length >= need) break;
          const candidate = ortaokul
            .filter(function (t) { return !assignedOnDay(t.id, day.id); })
            .sort(function (a, b) {
              return (weekCount[a.id] || 0) - (weekCount[b.id] || 0) || a.name.localeCompare(b.name, "tr");
            })[0];
          if (!candidate) break;
          if (fixedDays[candidate.id] && fixedDays[candidate.id] !== day.id) break;
          const slot = places.find(function (place) {
            if ((place.section || "main") !== "main") return false;
            if (place.role === "idareci" || place.role === "anasinifi_sabah" || place.role === "anasinifi_oglen") return false;
            if (isPlannedCift(day.id, place.id)) return false;
            const occupantId = cell[key(day.id, place.id)];
            if (!occupantId) return canPlace(candidate, day.id, place);
            const occupant = teachers.find(function (t) { return t.id === occupantId; });
            if (!occupant || occupant.ortaokul) return false;
            if (state.placePins[occupant.id] === place.id || Number(state.dayPins[occupant.id] || 0) === day.id) return false;
            return true;
          });
          if (!slot) break;
          const displaced = unassign(day.id, slot);
          if (displaced && fixedDays[displaced.id] === day.id) {
            const moved = dutyPlaces.find(function (place) {
              return place.id !== slot.id && canPlace(displaced, day.id, place);
            });
            if (moved) assign(displaced, day.id, moved);
            else {
              assign(displaced, day.id, slot);
              break;
            }
          }
          if (canPlace(candidate, day.id, slot)) assign(candidate, day.id, slot);
          else if (displaced && !assignedOnDay(displaced.id, day.id)) assign(displaced, day.id, slot);
          else break;
        }
      });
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
        const lockedDay = dayPin || fixedDays[t.id];
        if (lockedDay && lockedDay !== weekday) return false;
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

    function teacherNamed(name) {
      const wanted = normalizeAdminName(name);
      return teachers.find(function (t) { return normalizeAdminName(t.name) === wanted; }) || null;
    }

    function assignNamedRow(placeId, namesByDay) {
      const place = places.find(function (p) { return p.id === placeId; });
      if (!place) return;
      WEEKDAYS.forEach(function (day) {
        if (cell[key(day.id, place.id)]) return;
        const teacher = teacherNamed(namesByDay[day.id]);
        if (teacher && canPlace(teacher, day.id, place)) assign(teacher, day.id, place);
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
            (place ? Model.placeLabel(place) : "yer") +
            " sabitlemesi uygulanamadı (çakışma)."
        );
      }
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
        warnings.push(teacher.name + " " + Model.placeLabel(pinned) + " yerine sabitlendi ancak bu hafta uygun gün bulunamadı.");
      }
    });

    const sabahPlace = places.find(function (p) { return p.id === "yer_ana_sabah"; });
    const oglenPlace = places.find(function (p) { return p.id === "yer_ana_oglen"; });
    const rules = Model.dutyRulesOf(state);
    if (sabahPlace) {
      assignNamedRow("yer_ana_sabah", kindergartenRow(state, weekStart, "morning"));
    }
    if (oglenPlace) {
      const sampleOglen = rules.afternoonNames;
      const prev = (state.weeks || {})[previousWeekStart(weekStart)];
      const prevRow = {};
      let hasPrev = false;
      if (prev && oglenPlace) {
        WEEKDAYS.forEach(function (day) {
          const found = (prev.assignments || []).find(function (a) {
            return a.weekday === day.id && a.placeId === oglenPlace.id;
          });
          if (found) {
            const teacher = teachers.find(function (t) { return t.id === found.teacherId; });
            if (teacher) {
              prevRow[day.id] = teacher.name;
              hasPrev = true;
            }
          }
        });
      }
      if (prev && oglenPlace) {
        const expectedPrev = oglenRowForWeek(prev.weekStart, state);
        WEEKDAYS.forEach(function (day) {
          if (prevRow[day.id]) return;
          if (!Model.holidayBlocksDuty(prev.weekStart, day.id, state)) return;
          prevRow[day.id] = expectedPrev[day.id];
          hasPrev = true;
        });
      }
      const source = hasPrev && prevRow[1] && prevRow[2] && prevRow[3] && prevRow[4] && prevRow[5] ? prevRow : sampleOglen;
      let rotated = hasPrev && source === prevRow && rules.afternoonRotate
        ? { 1: source[5], 2: source[1], 3: source[2], 4: source[3], 5: source[4] }
        : (hasPrev && source === prevRow ? source : sampleOglen);
      if (reverse && following) {
        const nextRow = {};
        WEEKDAYS.forEach(function (day) {
          const found = (following.assignments || []).find(function (a) {
            return a.weekday === day.id && a.placeId === oglenPlace.id;
          });
          const teacher = found && teachers.find(function (t) { return t.id === found.teacherId; });
          if (teacher) nextRow[day.id] = teacher.name;
        });
        if (nextRow[1] && nextRow[2] && nextRow[3] && nextRow[4] && nextRow[5]) {
          rotated = { 1: nextRow[2], 2: nextRow[3], 3: nextRow[4], 4: nextRow[5], 5: nextRow[1] };
        }
      }
      assignNamedRow("yer_ana_oglen", rotated);
    }

    const idareciPlace = places.find(function (p) { return p.role === "idareci" || p.id === "yer_idareci"; });
    const admins = adminPair(teachers, state);
    if (idareciPlace && admins) {
      const start = startingAdmin(state, weekStart, admins, idareciPlace.id);
      const other = start.id === admins[0].id ? admins[1] : admins[0];
      WEEKDAYS.forEach(function (day, index) {
        if (cell[key(day.id, idareciPlace.id)]) return;
        const preferred = rules.adminAlternateDays ? (index % 2 === 0 ? start : other) : start;
        const fallback = preferred.id === start.id ? other : start;
        if (canPlace(preferred, day.id, idareciPlace)) assign(preferred, day.id, idareciPlace);
        else if (canPlace(fallback, day.id, idareciPlace)) assign(fallback, day.id, idareciPlace);
      });
    }

    teachers.forEach(function (teacher) {
      const dayPin = Number(state.dayPins[teacher.id] || 0);
      if (!dayPin) return;
      if (reference && Object.keys(fixedDays).length) return;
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

    function previousMainPlace(teacherId) {
      if (reverse && following) {
        const found = ((following.assignments) || []).find(function (item) {
          if (item.teacherId !== teacherId) return false;
          if (Model.dutyRulesOf(state).holidayKeepPlaces && Model.holidayBlocksDuty(following.weekStart, item.weekday, state)) return false;
          const place = places.find(function (entry) { return entry.id === item.placeId; });
          if (isReferenceCift(following, item.weekday, item.placeId)) return false;
          return place && place.section !== "cikis" && place.role !== "idareci" && place.role !== "anasinifi_sabah" && place.role !== "anasinifi_oglen";
        });
        return found ? found.placeId : "";
      }
      const weeks = state.weeks || {};
      const keys = Object.keys(weeks).filter(function (key) { return key < weekStart; }).sort().reverse();
      for (let i = 0; i < keys.length; i += 1) {
        const source = weeks[keys[i]];
        const found = ((source && source.assignments) || []).find(function (item) {
          if (item.teacherId !== teacherId) return false;
          if (Model.dutyRulesOf(state).holidayKeepPlaces && Model.holidayBlocksDuty(keys[i], item.weekday, state)) return false;
          const place = places.find(function (entry) { return entry.id === item.placeId; });
          if (isReferenceCift(source, item.weekday, item.placeId)) return false;
          return place && place.section !== "cikis" && place.role !== "idareci" && place.role !== "anasinifi_sabah" && place.role !== "anasinifi_oglen";
        });
        if (found) return found.placeId;
      }
      if (!reference) return "";
      const fallback = (reference.assignments || []).find(function (item) {
        if (item.teacherId !== teacherId) return false;
        const place = places.find(function (entry) { return entry.id === item.placeId; });
        if (isReferenceCift(reference, item.weekday, item.placeId)) return false;
        return place && place.section !== "cikis" && place.role !== "idareci" && place.role !== "anasinifi_sabah" && place.role !== "anasinifi_oglen";
      });
      return fallback ? fallback.placeId : "";
    }

    const dutyPlaces = dutyPlacesInOrder(state);

    function nextDutyPlace(placeId, weekday) {
      if (!dutyPlaces.length) return null;
      if (!rules.placeRotate) {
        return dutyPlaces.find(function (place) { return place.id === placeId; }) || dutyPlaces[0];
      }
      const index = dutyPlaces.findIndex(function (place) { return place.id === placeId; });
      const dir = reverse ? -1 : 1;
      let cursor = (index < 0 ? 0 : index + dir + dutyPlaces.length) % dutyPlaces.length;
      for (let step = 0; step < dutyPlaces.length; step += 1) {
        const place = dutyPlaces[cursor];
        if (!weekday || !isReservedPlace(state, weekday, place.id)) return place;
        cursor = (cursor + dir + dutyPlaces.length) % dutyPlaces.length;
      }
      return dutyPlaces[(index < 0 ? 0 : index + dir + dutyPlaces.length) % dutyPlaces.length];
    }

    if (reference && Object.keys(fixedDays).length) {
      WEEKDAYS.forEach(function (day) {
        const locked = teachers.filter(function (teacher) { return fixedDays[teacher.id] === day.id; });
        locked.sort(function (a, b) {
          const left = dutyPlaces.findIndex(function (place) { return place.id === previousMainPlace(a.id); });
          const right = dutyPlaces.findIndex(function (place) { return place.id === previousMainPlace(b.id); });
          return left - right;
        });
        locked.forEach(function (teacher) {
          if (Model.holidayBlocksDuty(weekStart, day.id, state)) return;
          if (assignedOnDay(teacher.id, day.id)) return;
          const previousId = previousMainPlace(teacher.id);
          const pin = state.placePins[teacher.id];
          let chosen = null;
          if (pin) {
            const pinned = placeByPin(pin);
            if (pinned && canPlace(teacher, day.id, pinned)) chosen = pinned;
          } else if (dutyPlaces.length) {
            let cursor = nextDutyPlace(previousId, day.id);
            for (let step = 0; step < dutyPlaces.length && cursor; step += 1) {
              if (cursor.id !== previousId && canPlace(teacher, day.id, cursor)) {
                chosen = cursor;
                break;
              }
              cursor = nextDutyPlace(cursor.id, day.id);
            }
            if (!chosen) {
              const same = placeByPin(previousId);
              if (same && canPlace(teacher, day.id, same)) chosen = same;
            }
          }
          if (chosen) assign(teacher, day.id, chosen);
          else warnings.push(teacher.name + " " + day.name + " gününde kalır, ancak bu hafta uygun yer kalmadı.");
        });
      });
    }

    function fill(options) {
      WEEKDAYS.forEach(function (day) {
        places.forEach(function (place) {
          if ((place.section || "main") === "cikis") return;
          if (cell[key(day.id, place.id)]) return;
          const teacher = pickForSlot(day.id, place, options);
          if (teacher) assign(teacher, day.id, place);
        });
      });
    }

    fill({ allowSecond: false, allowThird: false, ignoreDayLock: false });
    fill({ allowSecond: true, allowThird: false, ignoreDayLock: false });
    fill({ allowSecond: true, allowThird: true, ignoreDayLock: false });

    ensureOrtaokulCoverage();

    function ortaokulOnMain(weekday) {
      return teachers.filter(function (teacher) {
        if (!teacher.ortaokul) return false;
        return dutyPlaces.some(function (place) { return cell[key(weekday, place.id)] === teacher.id; });
      }).length;
    }

    function fillOpenOrdinaryCells() {
      WEEKDAYS.forEach(function (day) {
        dutyPlaces.forEach(function (place) {
          if (cell[key(day.id, place.id)] || isPlannedCift(day.id, place.id)) return;
          const waiting = teachers.filter(function (teacher) {
            return fixedDays[teacher.id] === day.id && !(weekCount[teacher.id] || 0) && canPlace(teacher, day.id, place);
          });
          if (waiting.length) {
            assign(sortCandidates(waiting, place.id)[0], day.id, place);
            return;
          }
          const freeSameDay = teachers.filter(function (teacher) {
            if (assignedOnDay(teacher.id, day.id)) return false;
            if (!canPlace(teacher, day.id, place)) return false;
            const lockedDay = Number(state.dayPins[teacher.id] || 0) || fixedDays[teacher.id];
            if (lockedDay && lockedDay !== day.id) return false;
            return true;
          });
          const needOrtaokul = ortaokulOnMain(day.id) < 2;
          const preferred = needOrtaokul ? freeSameDay.filter(function (teacher) { return teacher.ortaokul; }) : [];
          const chosen = sortCandidates(preferred.length ? preferred : freeSameDay, place.id)[0];
          if (chosen) assign(chosen, day.id, place);
        });
      });
    }

    fillOpenOrdinaryCells();

    teachers.forEach(function (teacher) {
      const day = fixedDays[teacher.id];
      if (!day || assignedOnDay(teacher.id, day)) return;
      if (Model.holidayBlocksDuty(weekStart, day, state)) return;
      const previousId = previousMainPlace(teacher.id);
      let chosen = null;
      const pin = state.placePins[teacher.id];
      if (pin) {
        const pinned = places.find(function (place) { return place.id === pin; });
        if (pinned && canPlace(teacher, day, pinned)) chosen = pinned;
      }
      let cursor = nextDutyPlace(previousId, day);
      for (let step = 0; !chosen && step < dutyPlaces.length && cursor; step += 1) {
        if (canPlace(teacher, day, cursor)) {
          chosen = cursor;
          break;
        }
        cursor = nextDutyPlace(cursor.id, day);
      }
      if (chosen) assign(teacher, day, chosen);
      else warnings.push(teacher.name + " " + Model.weekdayName(day) + " gününde kalır, ancak bu hafta uygun yer kalmadı.");
    });
    fillOpenOrdinaryCells();

    assignCikisFromMain(state, {
      places: places,
      teachers: teachers,
      getMainTeacher: function (weekday, placeId) {
        return cell[key(weekday, placeId)] || "";
      },
      getCikisTeacher: function (weekday, placeId) {
        return cell[key(weekday, placeId)] || "";
      },
      setCikisTeacher: function (weekday, place, teacher) {
        if (teacher) assign(teacher, weekday, place);
      },
      warnings: warnings,
    });

    WEEKDAYS.forEach(function (day) {
      places.forEach(function (place) {
        if (place.section === "cikis") return;
        if (Model.holidayBlocksDuty(weekStart, day.id, state)) return;
        if (!cell[key(day.id, place.id)] && !isPlannedCift(day.id, place.id)) {
          warnings.push(day.name + " / " + Model.placeLabel(place) + " boş kaldı.");
        }
      });
    });


    assignments.sort(function (a, b) {
      if (a.weekday !== b.weekday) return a.weekday - b.weekday;
      const pa = places.findIndex(function (p) { return p.id === a.placeId; });
      const pb = places.findIndex(function (p) { return p.id === b.placeId; });
      return pa - pb;
    });

    return { assignments: assignments, warnings: warnings, weekCount: weekCount, ciftPlaces: mainCiftPlaces(state, ciftCells) };
  }

  function dutyPlacesInOrder(state) {
    const places = Model.placesBySection(state, "main").filter(function (place) {
      return place.role !== "idareci" && place.role !== "anasinifi_sabah" && place.role !== "anasinifi_oglen";
    });
    const order = Model.dutyRulesOf(state).placeOrder.map(function (name) {
      return String(name || "").toLocaleUpperCase("tr");
    });
    return places.slice().sort(function (a, b) {
      const left = order.indexOf(String(a.name || "").toLocaleUpperCase("tr"));
      const right = order.indexOf(String(b.name || "").toLocaleUpperCase("tr"));
      const leftRank = left < 0 ? order.length + a.order : left;
      const rightRank = right < 0 ? order.length + b.order : right;
      return leftRank - rightRank;
    });
  }

  function kindergartenRow(state, weekStart, kind) {
    const rules = Model.dutyRulesOf(state);
    const base = kind === "morning" ? rules.morningNames : rules.afternoonNames;
    const rotate = kind === "morning" ? rules.morningRotate : rules.afternoonRotate;
    if (!rotate) return base;
    const steps = Math.max(0, weekDistance("2026-12-21", weekStart));
    let row = {
      1: base[1],
      2: base[2],
      3: base[3],
      4: base[4],
      5: base[5],
    };
    for (let step = 0; step < steps; step += 1) {
      row = { 1: row[5], 2: row[1], 3: row[2], 4: row[3], 5: row[4] };
    }
    return row;
  }

  function placeDistance(state, fromPlaceId, toPlaceId) {
    const main = dutyPlacesInOrder(state);
    const from = main.findIndex(function (p) { return p.id === fromPlaceId; });
    const to = main.findIndex(function (p) { return p.id === toPlaceId; });
    if (from < 0 || to < 0) return 999;
    return Math.abs(from - to);
  }

  function targetMainPlace(state, cikisPlace) {
    return dutyPlacesInOrder(state).find(function (p) { return p.name === cikisPlace.name; }) || null;
  }

  function sameDayDutyPlace(state, ctx, teacherId, weekday) {
    let dutyPlaceId = "";
    dutyPlacesInOrder(state).forEach(function (mainPlace) {
      if (ctx.getMainTeacher(weekday, mainPlace.id) === teacherId) dutyPlaceId = mainPlace.id;
    });
    return dutyPlaceId;
  }

  function rankCikisCandidates(candidates, targetId, state) {
    return candidates.slice().sort(function (a, b) {
      const left = placeDistance(state, a.dutyPlaceId, targetId);
      const right = placeDistance(state, b.dutyPlaceId, targetId);
      if (Model.dutyRulesOf(state).exitProximity && left !== right) return left - right;
      return a.teacher.name.localeCompare(b.teacher.name, "tr");
    });
  }

  function assignCikisFromMain(state, ctx) {
    const places = ctx.places || state.places || [];
    const teachers = ctx.teachers || Model.poolTeachers(state);
    const cikisPlaces = places
      .filter(function (p) { return p.section === "cikis"; })
      .slice()
      .sort(function (a, b) { return a.order - b.order; });
    const warnings = ctx.warnings || [];

    WEEKDAYS.forEach(function (day) {
      const taken = {};
      const candidates = [];
      teachers.forEach(function (teacher) {
        if (!teacher.ortaokul || !teacher.active || teacher.excluded) return;
        const dutyPlaceId = sameDayDutyPlace(state, ctx, teacher.id, day.id);
        if (!dutyPlaceId) return;
        candidates.push({ teacher: teacher, dutyPlaceId: dutyPlaceId });
      });

      cikisPlaces.forEach(function (cikisPlace) {
        const pinned = teachers.find(function (teacher) {
          return state.placePins[teacher.id] === cikisPlace.id && teacher.ortaokul && teacher.active && !teacher.excluded;
        });
        const pinnedOnDuty = pinned && sameDayDutyPlace(state, ctx, pinned.id, day.id);
        if (pinnedOnDuty && !ctx.getCikisTeacher(day.id, cikisPlace.id) && !taken[pinned.id]) {
          ctx.setCikisTeacher(day.id, cikisPlace, pinned);
        }
        const currentId = ctx.getCikisTeacher(day.id, cikisPlace.id);
        if (currentId) taken[currentId] = true;
      });

      const openPlaces = cikisPlaces.filter(function (cikisPlace) {
        return !ctx.getCikisTeacher(day.id, cikisPlace.id);
      });
      const available = candidates.filter(function (candidate) { return !taken[candidate.teacher.id]; });
      const gatePlace = openPlaces.find(function (place) { return place.name === "BAHÇE KAPI"; }) || null;
      const katPlace = openPlaces.find(function (place) { return place.name === "KAT 2"; }) || null;
      const gateTarget = gatePlace ? targetMainPlace(state, gatePlace) : null;
      const katTarget = katPlace ? targetMainPlace(state, katPlace) : null;
      if (gatePlace && !gateTarget) {
        warnings.push(day.name + " / " + Model.placeLabel(gatePlace) + " için ana tabloda eşleşen yer yok.");
      }
      if (katPlace && !katTarget) {
        warnings.push(day.name + " / " + Model.placeLabel(katPlace) + " için ana tabloda eşleşen yer yok.");
      }

      let gateChoice = null;
      let katChoice = null;
      if (gateTarget && katTarget && available.length) {
        const gateRank = rankCikisCandidates(available, gateTarget.id, state);
        const katRank = rankCikisCandidates(available, katTarget.id, state);
        if (gateRank[0].teacher.id !== katRank[0].teacher.id) {
          gateChoice = gateRank[0];
          katChoice = katRank[0];
        } else {
          const only = gateRank[0];
          const gateDistance = placeDistance(state, only.dutyPlaceId, gateTarget.id);
          const katDistance = placeDistance(state, only.dutyPlaceId, katTarget.id);
          if (katDistance < gateDistance) {
            katChoice = only;
            gateChoice = gateRank[1] || null;
          } else {
            gateChoice = only;
            katChoice = katRank[1] || null;
          }
        }
      } else if (gateTarget && available.length) {
        gateChoice = rankCikisCandidates(available, gateTarget.id, state)[0];
      } else if (katTarget && available.length) {
        katChoice = rankCikisCandidates(available, katTarget.id, state)[0];
      }

      if (gatePlace && gateChoice) {
        ctx.setCikisTeacher(day.id, gatePlace, gateChoice.teacher);
        taken[gateChoice.teacher.id] = true;
      }
      if (katPlace && katChoice && !taken[katChoice.teacher.id]) {
        ctx.setCikisTeacher(day.id, katPlace, katChoice.teacher);
      }

      openPlaces.forEach(function (cikisPlace) {
        if (ctx.getCikisTeacher(day.id, cikisPlace.id)) return;
        if (cikisPlace === gatePlace || cikisPlace === katPlace) return;
        const target = targetMainPlace(state, cikisPlace);
        if (!target) {
          warnings.push(day.name + " / " + Model.placeLabel(cikisPlace) + " için ana tabloda eşleşen yer yok.");
          return;
        }
        const ranked = rankCikisCandidates(available.filter(function (candidate) {
          return !taken[candidate.teacher.id];
        }), target.id, state);
        if (!ranked.length) return;
        ctx.setCikisTeacher(day.id, cikisPlace, ranked[0].teacher);
        taken[ranked[0].teacher.id] = true;
      });
    });
  }

  function ciftTeachersOnDay(state, week, weekday) {
    const found = [];
    dutyPlacesInOrder(state).forEach(function (place) {
      if (!isCiftTrackedCell(week, weekday, place.id, state)) return;
      const assignment = (week.assignments || []).find(function (item) {
        return item.weekday === weekday && item.placeId === place.id;
      });
      if (!assignment || !assignment.teacherId) return;
      const teacher = (state.teachers || []).find(function (item) { return item.id === assignment.teacherId; });
      if (!teacher || !teacher.ortaokul || !teacher.active || teacher.excluded) return;
      found.push({ teacher: teacher, dutyPlaceId: place.id });
    });
    return found;
  }

  function placeCiftTeachersOnExits(state, week, weekday) {
    const gate = (state.places || []).find(function (place) { return place.section === "cikis" && place.name === "BAHÇE KAPI"; });
    const kat = (state.places || []).find(function (place) { return place.section === "cikis" && place.name === "KAT 2"; });
    if (!gate || !kat) return;
    const gateTarget = targetMainPlace(state, gate);
    const katTarget = targetMainPlace(state, kat);
    if (!gateTarget || !katTarget) return;
    function exitTeacher(placeId) {
      const assignment = (week.assignments || []).find(function (item) {
        return item.weekday === weekday && item.placeId === placeId;
      });
      return assignment ? assignment.teacherId : "";
    }
    function writeExit(placeId, teacherId) {
      week.assignments = (week.assignments || []).filter(function (item) {
        return !(item.weekday === weekday && item.placeId === placeId);
      });
      week.assignments.push({ weekday: weekday, placeId: placeId, teacherId: teacherId, red: false });
    }
    ciftTeachersOnDay(state, week, weekday).forEach(function (candidate) {
      const already = exitTeacher(gate.id) === candidate.teacher.id || exitTeacher(kat.id) === candidate.teacher.id;
      if (already) return;
      const gateDistance = placeDistance(state, candidate.dutyPlaceId, gateTarget.id);
      const katDistance = placeDistance(state, candidate.dutyPlaceId, katTarget.id);
      const gateOpen = !exitTeacher(gate.id);
      const katOpen = !exitTeacher(kat.id);
      let target = null;
      if (gateDistance < katDistance) target = gateOpen ? gate : (katOpen ? kat : null);
      else if (katDistance < gateDistance) target = katOpen ? kat : (gateOpen ? gate : null);
      else if (katOpen) target = kat;
      else if (gateOpen) target = gate;
      if (target) writeExit(target.id, candidate.teacher.id);
    });
  }

  function refreshCikis(state, weekStart, weekday) {
    const week = (state.weeks || {})[weekStart];
    if (!week) return week;
    if (week.keepSampleExits && !weekday) return week;
    if (week.keepSampleExits && weekday) {
      if (!Model.holidayBlocksDuty(weekStart, Number(weekday), state)) {
        placeCiftTeachersOnExits(state, week, Number(weekday));
      }
      return week;
    }
    const cikisIds = {};
    (state.places || []).forEach(function (place) {
      if (place.section === "cikis") cikisIds[place.id] = true;
    });
    const keptManual = {};
    (week.assignments || []).forEach(function (a) {
      if (!cikisIds[a.placeId]) return;
      if (weekday && a.weekday !== Number(weekday)) return;
      const teacher = (state.teachers || []).find(function (item) { return item.id === a.teacherId; });
      if (teacher && !teacher.ortaokul) keptManual[a.weekday + ":" + a.placeId] = a;
    });
    week.assignments = (week.assignments || []).filter(function (a) {
      if (!cikisIds[a.placeId]) return true;
      if (weekday && a.weekday !== Number(weekday)) return true;
      return false;
    });
    const mainByDayPlace = {};
    const cikisByDayPlace = {};
    (week.assignments || []).forEach(function (a) {
      const stamp = a.weekday + ":" + a.placeId;
      if (cikisIds[a.placeId]) cikisByDayPlace[stamp] = a.teacherId;
      else mainByDayPlace[stamp] = a.teacherId;
    });
    assignCikisFromMain(state, {
      places: state.places,
      teachers: Model.poolTeachers(state),
      getMainTeacher: function (day, placeId) {
        if (weekday && day !== Number(weekday)) return mainByDayPlace[day + ":" + placeId] || "";
        return mainByDayPlace[day + ":" + placeId] || "";
      },
      getCikisTeacher: function (day, placeId) {
        return cikisByDayPlace[day + ":" + placeId] || "";
      },
      setCikisTeacher: function (day, place, teacher) {
        if (weekday && day !== Number(weekday)) return;
        if (Model.holidayBlocksDuty(weekStart, day, state)) return;
        week.assignments.push({ weekday: day, placeId: place.id, teacherId: teacher.id, red: false });
        cikisByDayPlace[day + ":" + place.id] = teacher.id;
      },
      warnings: week.warnings || [],
    });
    Object.keys(keptManual).forEach(function (stamp) {
      if (cikisByDayPlace[stamp]) return;
      const saved = keptManual[stamp];
      if (Model.holidayBlocksDuty(weekStart, saved.weekday, state)) return;
      week.assignments.push({
        weekday: saved.weekday,
        placeId: saved.placeId,
        teacherId: saved.teacherId,
        red: false,
      });
    });
    week.assignments = (week.assignments || []).filter(function (assignment) {
      return !Model.holidayBlocksDuty(weekStart, assignment.weekday, state);
    });
    if (weekday) placeCiftTeachersOnExits(state, week, Number(weekday));
    else {
      WEEKDAYS.forEach(function (day) {
        if (!Model.holidayBlocksDuty(weekStart, day.id, state)) placeCiftTeachersOnExits(state, week, day.id);
      });
    }
    return week;
  }

  function oglenRowForWeek(weekStart, state) {
    return kindergartenRow(state, weekStart, "afternoon");
  }

  function applyCiftDayRules(state, ciftCells, weekStart) {
    const rules = Model.dutyRulesOf(state);
    const allowed = {};
    rules.ciftDays.forEach(function (day) { allowed[day] = true; });
    Object.keys(ciftCells).forEach(function (cellKey) {
      const weekday = Number(String(cellKey).split(":")[0]);
      if (!allowed[weekday]) delete ciftCells[cellKey];
    });
    const duty = dutyPlacesInOrder(state);
    rules.ciftDays.forEach(function (day) {
      if (Model.holidayBlocksDuty(weekStart, day, state)) return;
      const hasDay = Object.keys(ciftCells).some(function (cellKey) {
        return Number(String(cellKey).split(":")[0]) === day;
      });
      if (hasDay || !duty.length) return;
      let placeId = duty[0].id;
      let guard = 0;
      while (guard < duty.length && isReservedPlace(state, day, placeId)) {
        placeId = duty[(duty.findIndex(function (place) { return place.id === placeId; }) + 1) % duty.length].id;
        guard += 1;
      }
      if (!isReservedPlace(state, day, placeId)) ciftCells[day + ":" + placeId] = true;
    });
  }

  function plannedCiftPlaces(state, reference, weekStart) {
    let byDay = {};
    Object.keys((reference && reference.ciftPlaces) || {}).forEach(function (key) {
      if (!reference.ciftPlaces[key]) return;
      const weekday = String(key).split(":")[0];
      const placeId = String(key).split(":").slice(1).join(":");
      if (weekday && placeId) byDay[weekday] = placeId;
    });
    let cursor = Model.isoDate(Model.addDays(Model.mondayOf(reference.weekStart), 7));
    const end = Model.isoDate(Model.mondayOf(weekStart));
    while (cursor <= end) {
      const rotated = rotateCiftPlaces(state, (function () {
        const map = {};
        Object.keys(byDay).forEach(function (weekday) {
          map[weekday + ":" + byDay[weekday]] = true;
        });
        return map;
      })());
      const next = {};
      Object.keys(byDay).forEach(function (weekday) {
        if (Model.holidayBlocksDuty(cursor, Number(weekday), state)) {
          next[weekday] = byDay[weekday];
          return;
        }
        const hit = Object.keys(rotated).find(function (key) { return key.split(":")[0] === weekday; });
        next[weekday] = hit ? hit.split(":").slice(1).join(":") : byDay[weekday];
      });
      byDay = next;
      cursor = Model.isoDate(Model.addDays(cursor, 7));
    }
    const places = {};
    Object.keys(byDay).forEach(function (weekday) {
      if (Model.holidayBlocksDuty(weekStart, Number(weekday), state)) return;
      places[weekday + ":" + byDay[weekday]] = true;
    });
    return places;
  }

  function dutyCountForWeek(week, teacherId) {
    if (!week || !week.assignments) return 0;
    return week.assignments.filter(function (a) { return a.teacherId === teacherId; }).length;
  }

  function isCiftTrackPlace(state, placeId) {
    return !Model.isCiftExemptPlaceId(state, placeId);
  }

  function copyCiftPlaces(ciftPlaces) {
    const next = {};
    Object.keys(ciftPlaces || {}).forEach(function (key) {
      if (ciftPlaces[key]) next[key] = true;
    });
    return next;
  }

  function mainCiftPlaces(state, ciftPlaces) {
    const next = {};
    Object.keys(ciftPlaces || {}).forEach(function (key) {
      if (!ciftPlaces[key]) return;
      const placeId = String(key).split(":")[1] || "";
      if (Model.isCiftExemptPlaceId(state, placeId)) return;
      next[key] = ciftPlaces[key] === "tab" ? "tab" : true;
    });
    return next;
  }

  function weekDistance(from, to) {
    const start = Model.parseIsoDate(from);
    const end = Model.parseIsoDate(to);
    return Math.round((end.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000));
  }

  function nextPlaceIn(list, placeId) {
    const index = list.findIndex(function (place) { return place.id === placeId; });
    if (index < 0 || !list.length) return placeId;
    return list[(index + 1) % list.length].id;
  }

  function rotateCiftPlaces(state, ciftPlaces) {
    const places = (state.places || []).slice().sort(function (a, b) { return a.order - b.order; });
    const dutyPlaces = dutyPlacesInOrder(state);
    const rotate = Model.dutyRulesOf(state).ciftPlaceRotate;
    const next = {};
    Object.keys(ciftPlaces || {}).forEach(function (key) {
      if (!ciftPlaces[key]) return;
      const split = String(key).indexOf(":");
      if (split < 0) return;
      const weekday = String(key).slice(0, split);
      const placeId = String(key).slice(split + 1);
      const place = places.find(function (item) { return item.id === placeId; });
      if (!weekday || !place || place.section === "cikis") return;
      if (place.role === "idareci" || place.role === "anasinifi_sabah" || place.role === "anasinifi_oglen") return;
      let rotated = rotate ? nextPlaceIn(dutyPlaces, placeId) : placeId;
      let guard = 0;
      while (guard < dutyPlaces.length && isReservedPlace(state, weekday, rotated)) {
        rotated = nextPlaceIn(dutyPlaces, rotated);
        guard += 1;
      }
      next[weekday + ":" + rotated] = true;
    });
    return next;
  }

  function previousPlaceIn(list, placeId) {
    const index = list.findIndex(function (place) { return place.id === placeId; });
    if (index < 0 || !list.length) return placeId;
    return list[(index - 1 + list.length) % list.length].id;
  }

  function rotateCiftPlacesBack(state, ciftPlaces) {
    const places = (state.places || []).slice().sort(function (a, b) { return a.order - b.order; });
    const dutyPlaces = dutyPlacesInOrder(state);
    const rotate = Model.dutyRulesOf(state).ciftPlaceRotate;
    const next = {};
    Object.keys(ciftPlaces || {}).forEach(function (key) {
      if (!ciftPlaces[key]) return;
      const split = String(key).indexOf(":");
      if (split < 0) return;
      const weekday = String(key).slice(0, split);
      const placeId = String(key).slice(split + 1);
      const place = places.find(function (item) { return item.id === placeId; });
      if (!weekday || !place || place.section === "cikis") return;
      if (place.role === "idareci" || place.role === "anasinifi_sabah" || place.role === "anasinifi_oglen") return;
      let rotated = rotate ? previousPlaceIn(dutyPlaces, placeId) : placeId;
      let guard = 0;
      while (guard < dutyPlaces.length && isReservedPlace(state, weekday, rotated)) {
        rotated = previousPlaceIn(dutyPlaces, rotated);
        guard += 1;
      }
      next[weekday + ":" + rotated] = true;
    });
    return next;
  }

  function rotateCiftPlacesBy(state, ciftPlaces, steps) {
    let current = copyCiftPlaces(ciftPlaces);
    const count = Math.max(0, Number(steps) || 0);
    for (let step = 0; step < count; step += 1) current = rotateCiftPlaces(state, current);
    return current;
  }

  function clearCiftAssignments(week) {
    const places = (week && week.ciftPlaces) || {};
    week.assignments = ((week && week.assignments) || []).filter(function (assignment) {
      return !places[assignment.weekday + ":" + assignment.placeId];
    });
    return week;
  }

  function isCiftCell(week, weekday, placeId, state) {
    if (Model.isCiftExemptPlaceId(state, placeId)) return false;
    return Boolean(week && week.ciftPlaces && week.ciftPlaces[Model.cellKey(weekday, placeId)]);
  }

  function isWeekCiftTeacher(state, week, teacherId) {
    return isDayCiftTeacher(state, week, 0, teacherId);
  }

  function isDayCiftTeacher(state, week, weekday, teacherId) {
    if (!teacherId || !week) return false;
    const places = week.ciftPlaces || {};
    return Object.keys(places).some(function (key) {
      if (!places[key]) return false;
      const day = Number(String(key).split(":")[0]);
      if (weekday && day !== Number(weekday)) return false;
      const placeId = String(key).split(":").slice(1).join(":");
      if (!isCiftTrackedCell(week, day, placeId, state)) return false;
      const assignment = (week.assignments || []).find(function (item) {
        return item.weekday === day && item.placeId === placeId;
      });
      return Boolean(assignment && assignment.teacherId === teacherId);
    });
  }

  function isCiftTrackedCell(week, weekday, placeId, state) {
    return isCiftTrackPlace(state, placeId) && isCiftCell(week, weekday, placeId, state);
  }

  function toggleCiftCell(week, weekday, placeId, state) {
    if (!isCiftTrackPlace(state, placeId)) return false;
    if (state && week && week.weekStart && Model.holidayBlocksDuty(week.weekStart, weekday, state)) return false;
    if (state && isReservedPlace(state, weekday, placeId)) return false;
    week.ciftPlaces = week.ciftPlaces || {};
    const key = Model.cellKey(weekday, placeId);
    if (week.ciftPlaces[key]) delete week.ciftPlaces[key];
    else week.ciftPlaces[key] = true;
    return Boolean(week.ciftPlaces[key]);
  }

  function ciftEvents(state) {
    const cells = [];
    Object.keys(state.weeks || {}).sort().forEach(function (weekStart) {
      const week = state.weeks[weekStart];
      const places = (state.places || []).slice().sort(function (a, b) { return a.order - b.order; });
      Model.WEEKDAYS.forEach(function (day) {
        places.forEach(function (place) {
          if (!isCiftTrackedCell(week, day.id, place.id, state)) return;
          const assignment = ((week && week.assignments) || []).find(function (a) {
            return a.weekday === day.id && a.placeId === place.id;
          });
          if (!assignment || !assignment.teacherId) return;
          cells.push({
            weekStart: weekStart,
            weekday: day.id,
            weekdayName: Model.weekdayName(day.id),
            date: Model.dateForWeekday(weekStart, day.id),
            placeId: place.id,
            placeName: Model.placeLabel(place),
            teacherId: assignment.teacherId,
          });
        });
      });
    });
    const events = [];
    const groupIndex = {};
    cells.forEach(function (cell) {
      const key = cell.weekStart + ":" + cell.teacherId;
      if (groupIndex[key] == null) {
        groupIndex[key] = events.length;
        events.push({
          weekStart: cell.weekStart,
          weekday: cell.weekday,
          weekdayName: cell.weekdayName,
          date: cell.date,
          placeId: cell.placeId,
          placeName: cell.placeName,
          teacherId: cell.teacherId,
          cells: [cell],
        });
        return;
      }
      const event = events[groupIndex[key]];
      event.cells.push(cell);
      const dayNames = [];
      const placeNames = [];
      event.cells.forEach(function (item) {
        if (dayNames.indexOf(item.weekdayName) < 0) dayNames.push(item.weekdayName);
        if (placeNames.indexOf(item.placeName) < 0) placeNames.push(item.placeName);
      });
      event.weekdayName = dayNames.join(" / ");
      event.placeName = placeNames.join(" / ");
    });
    const seen = {};
    events.forEach(function (event) {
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
      if (event.weekStart !== weekStart || event.teacherId !== teacherId) return false;
      return (event.cells || []).some(function (cell) {
        return cell.weekday === weekday && cell.placeId === placeId;
      });
    });
    return found ? found.number : 0;
  }

  function doubleDutyReport(state, weekStart) {
    const teachers = (state.teachers || []).filter(function (t) {
      if (!t.active || t.excluded) return false;
      return t.group !== "idareci" && t.group !== "anasinifi_sabah" && t.group !== "anasinifi_oglen" && t.group !== "anasinifi";
    });
    const events = ciftEvents(state);
    const counts = {};
    teachers.forEach(function (teacher) {
      counts[teacher.id] = events.filter(function (event) { return event.teacherId === teacher.id; }).length;
    });
    const minCount = teachers.length
      ? Math.min.apply(null, teachers.map(function (teacher) { return counts[teacher.id] || 0; }))
      : 0;
    const round = minCount + 1;
    const hideFinished = Model.dutyRulesOf(state).ciftRound;
    const visible = teachers
      .filter(function (teacher) { return !hideFinished || (counts[teacher.id] || 0) < round; })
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
          if (place && place.section === "cikis") return;
          if (d.placeId !== placePin) {
            const pinned = Model.placeById(state, placePin);
            issues.push(teacher.name + " yer sabitlemesine aykırı: " + (pinned ? Model.placeLabel(pinned) : "yer") + " dışında görev.");
          }
        });
      }
      if (dayPin) {
        duties.forEach(function (d) {
          const place = Model.placeById(state, d.placeId);
          if (place && place.section === "cikis") return;
          if (d.weekday !== dayPin) {
            issues.push(teacher.name + " " + Model.weekdayName(dayPin) + " gününe sabit, ancak " + Model.weekdayName(d.weekday) + " gününe yazılmış.");
          }
        });
      }
      const mainDays = {};
      duties.forEach(function (d) {
        const place = Model.placeById(state, d.placeId);
        if (!place || place.section === "cikis") return;
        if (place.role === "idareci" || place.role === "anasinifi_sabah" || place.role === "anasinifi_oglen") return;
        const stamp = String(d.weekday);
        if (mainDays[stamp]) {
          issues.push(teacher.name + " " + Model.weekdayName(d.weekday) + " gününde iki ana yere yazılmış.");
        }
        mainDays[stamp] = true;
      });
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
    isWeekCiftTeacher: isWeekCiftTeacher,
    isDayCiftTeacher: isDayCiftTeacher,
    isCiftTrackedCell: isCiftTrackedCell,
    isCiftTrackPlace: isCiftTrackPlace,
    toggleCiftCell: toggleCiftCell,
    ciftEvents: ciftEvents,
    ciftCount: ciftCount,
    ciftNumberAt: ciftNumberAt,
    eligibleForPlace: eligibleForPlace,
    selectableForPlace: selectableForPlace,
    isReservedPlace: isReservedPlace,
    refreshCikis: refreshCikis,
    copyCiftPlaces: copyCiftPlaces,
    mainCiftPlaces: mainCiftPlaces,
    rotateCiftPlaces: rotateCiftPlaces,
    rotateCiftPlacesBack: rotateCiftPlacesBack,
    plannedCiftPlaces: plannedCiftPlaces,
    clearCiftAssignments: clearCiftAssignments,
    placeDistance: placeDistance,
  };
});
