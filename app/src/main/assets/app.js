(function () {
  'use strict';

  // =========================================================================
  // 1. LOCAL DATE & TIME HELPERS
  // =========================================================================
  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function toLocalDateKey(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function toLocalTimeLabel(d) {
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function parseDateKeyToLocal(dateKey) {
    var parts = (dateKey || '').split('-');
    if (parts.length !== 3) return new Date();
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10), 12, 0, 0);
  }

  function buildEpochFromDateAndTime(dateKey, timeLabel) {
    var dParts = (dateKey || toLocalDateKey(new Date())).split('-');
    var tParts = (timeLabel || toLocalTimeLabel(new Date())).split(':');
    var yr = parseInt(dParts[0], 10) || new Date().getFullYear();
    var mo = (parseInt(dParts[1], 10) || 1) - 1;
    var da = parseInt(dParts[2], 10) || 1;
    var hr = parseInt(tParts[0], 10) || 0;
    var mi = parseInt(tParts[1], 10) || 0;
    return new Date(yr, mo, da, hr, mi, 0, 0).getTime();
  }

  function formatFriendlyDate(dateKey) {
    var todayKey = toLocalDateKey(new Date());
    var yest = new Date();
    yest.setDate(yest.getDate() - 1);
    var yestKey = toLocalDateKey(yest);

    var d = parseDateKeyToLocal(dateKey);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var shortStr = days[d.getDay()] + ', ' + months[d.getMonth()] + ' ' + d.getDate();

    if (dateKey === todayKey) return 'Today • ' + shortStr;
    if (dateKey === yestKey) return 'Yesterday • ' + shortStr;
    return shortStr + ', ' + d.getFullYear();
  }

  function format12Hour(timeLabel) {
    if (!timeLabel) return '';
    var parts = timeLabel.split(':');
    var h = parseInt(parts[0], 10);
    var m = parts[1] || '00';
    if (isNaN(h)) return timeLabel;
    var suffix = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ':' + m + ' ' + suffix;
  }

  function formatCountdown(totalSecs) {
    var s = Math.max(0, Math.floor(totalSecs));
    var hrs = Math.floor(s / 3600);
    var mins = Math.floor((s % 3600) / 60);
    var secs = s % 60;
    if (hrs > 0) {
      return pad2(hrs) + ':' + pad2(mins) + ':' + pad2(secs);
    }
    return pad2(mins) + ':' + pad2(secs);
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function computeNextTriggerJs(scheduleType, hourOfDay, minuteOfHour, intervalMinutes, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    var safeHour = Math.max(0, Math.min(23, parseInt(hourOfDay, 10) || 0));
    var safeMin = Math.max(0, Math.min(59, parseInt(minuteOfHour, 10) || 0));

    var anchor = new Date(now);
    anchor.setHours(safeHour, safeMin, 0, 0);
    var anchorMs = anchor.getTime();

    if (String(scheduleType).toUpperCase() === 'INTERVAL') {
      var intervalMs = Math.max(5, parseInt(intervalMinutes, 10) || 120) * 60000;
      if (anchorMs > now + 2000) {
        return anchorMs;
      }
      var elapsed = (now + 2000) - anchorMs;
      var steps = Math.floor(elapsed / intervalMs) + 1;
      return anchorMs + steps * intervalMs;
    }

    if (anchorMs <= now + 2000) {
      var tomorrow = new Date(anchorMs);
      tomorrow.setDate(tomorrow.getDate() + 1);
      return tomorrow.getTime();
    }
    return anchorMs;
  }

  function formatSchedulePreviewChain(startTimeStr, intervalMins) {
    var parts = (startTimeStr || '08:00').split(':');
    var sh = parseInt(parts[0], 10);
    var sm = parseInt(parts[1], 10);
    if (isNaN(sh)) sh = 8;
    if (isNaN(sm)) sm = 0;
    var stepMins = Math.max(5, parseInt(intervalMins, 10) || 120);

    var samples = [];
    var baseMins = sh * 60 + sm;
    for (var i = 0; i < 4; i++) {
      var tot = (baseMins + i * stepMins) % (24 * 60);
      var hh = Math.floor(tot / 60);
      var mm = tot % 60;
      samples.push(format12Hour(pad2(hh) + ':' + pad2(mm)));
    }
    return '🕒 Starting from ' + samples[0] + ' → alerts at ' + samples.join(', ') + '...';
  }

  function formatNextTriggerShort(epochMs) {
    if (!epochMs || epochMs <= 0) return '';
    var d = new Date(epochMs);
    if (isNaN(d.getTime())) return '';
    var todayK = toLocalDateKey(new Date());
    var targetK = toLocalDateKey(d);
    var tStr = format12Hour(toLocalTimeLabel(d));
    return (todayK === targetK ? 'Today ' : 'Next day ') + tStr;
  }

  // WebAudio fallback beeper for browser preview & testing
  var BrowserWebBeeper = (function () {
    var timerId = null;
    var active = false;
    var activeTitle = '';

    function playChime() {
      try {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        var ctx = new Ctx();
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.18, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
        setTimeout(function () { try { ctx.close(); } catch (e) {} }, 400);
      } catch (e) {}
    }

    return {
      start: function (title, enabled) {
        this.stop();
        if (enabled === false) return;
        active = true;
        activeTitle = title || 'Mom Care Alert';
        playChime();
        timerId = setInterval(playChime, 2200);
        if (window.__onNativeBeeperState) {
          window.__onNativeBeeperState({ beeping: true, title: activeTitle });
        }
      },
      stop: function () {
        var was = active;
        active = false;
        activeTitle = '';
        if (timerId) {
          clearInterval(timerId);
          timerId = null;
        }
        if (was && window.__onNativeBeeperState) {
          window.__onNativeBeeperState({ beeping: false, title: '' });
        }
      },
      isBeeping: function () { return active; },
      getTitle: function () { return activeTitle; }
    };
  })();

  function formatNum(n) {
    return Number(n || 0).toLocaleString();
  }

  // =========================================================================
  // 2. DATA LAYER: NATIVE ANDROID SQLITE BRIDGE + BROWSER FALLBACK
  // =========================================================================
  var hasNativeSqlite = typeof window.AndroidCare !== 'undefined';

  var BrowserFallbackStore = (function () {
    var KEY_LOGS = 'sandi_care_sqlite_mirror_logs_v2';
    var KEY_SETTINGS = 'sandi_care_sqlite_mirror_settings_v2';
    var KEY_REMINDERS = 'sandi_care_sqlite_mirror_rems_v2';
    var KEY_TIMERS = 'sandi_care_sqlite_mirror_timers_v2';
    var KEY_DOC_NOTES = 'sandi_care_sqlite_mirror_doc_notes_v1';

    function loadSettings() {
      var defaults = {
        girl_name: 'Sandi',
        mom_name: 'Mom',
        partner_signature: 'Forever Yours 💖',
        max_water_limit_ml: '1500',
        theme_style: 'sakura_rose',
        dark_mode: 'false',
        beeper_enabled: 'true',
        custom_love_note: 'Chooty Manika, watching how gently and patiently you care for Mom fills my heart with pride. Even on tiring days, remember you are my strongest good girl, my baby, my some, my cute bunny—and I love you endlessly! 💖',
        cloud_provider: 'google_drive_pending',
        cloud_auto_sync: 'false',
        last_local_backup: '',
        last_cloud_backup: ''
      };
      try {
        var raw = localStorage.getItem(KEY_SETTINGS);
        if (raw) {
          var parsed = JSON.parse(raw);
          for (var k in parsed) {
            if (Object.prototype.hasOwnProperty.call(parsed, k)) defaults[k] = parsed[k];
          }
        }
      } catch (e) {}
      var logs = loadLogs();
      defaults.total_records = logs.length;
      defaults.unsynced_count = logs.length;
      return defaults;
    }

    function saveSettings(incoming) {
      var cur = loadSettings();
      for (var k in incoming) {
        if (Object.prototype.hasOwnProperty.call(incoming, k)) cur[k] = String(incoming[k]);
      }
      try { localStorage.setItem(KEY_SETTINGS, JSON.stringify(cur)); } catch (e) {}
      return loadSettings();
    }

    function loadLogs() {
      try {
        var raw = localStorage.getItem(KEY_LOGS);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [];
    }

    function persistLogs(list) {
      try { localStorage.setItem(KEY_LOGS, JSON.stringify(list)); } catch (e) {}
    }

    function loadReminders() {
      try {
        var raw = localStorage.getItem(KEY_REMINDERS);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [];
    }

    function persistReminders(list) {
      try { localStorage.setItem(KEY_REMINDERS, JSON.stringify(list)); } catch (e) {}
    }

    function loadTimers() {
      try {
        var raw = localStorage.getItem(KEY_TIMERS);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [];
    }

    function persistTimers(list) {
      try { localStorage.setItem(KEY_TIMERS, JSON.stringify(list)); } catch (e) {}
    }

    function loadDocNotes() {
      try {
        var raw = localStorage.getItem(KEY_DOC_NOTES);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [];
    }

    function persistDocNotes(list) {
      list.sort(function (a, b) {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
      });
      try { localStorage.setItem(KEY_DOC_NOTES, JSON.stringify(list)); } catch (e) {}
    }

    function summarizeDate(dateKey) {
      var s = loadSettings();
      var maxLimit = parseInt(s.max_water_limit_ml, 10) || 1500;
      var all = loadLogs().filter(function (x) { return x.dateKey === dateKey; });
      all.sort(function (a, b) { return a.loggedAt - b.loggedAt; });

      var waterTotal = 0, urineTotal = 0, waterCount = 0, urineCount = 0;
      var hourlyWater = new Array(24).fill(0);
      var hourlyUrine = new Array(24).fill(0);

      all.forEach(function (item) {
        var hr = parseInt((item.timeLabel || '12:00').split(':')[0], 10);
        if (isNaN(hr) || hr < 0 || hr > 23) hr = 12;
        if (item.logType === 'URINE') {
          urineTotal += item.amountMl;
          urineCount++;
          hourlyUrine[hr] += item.amountMl;
        } else {
          waterTotal += item.amountMl;
          waterCount++;
          hourlyWater[hr] += item.amountMl;
        }
      });

      var exceeded = waterTotal > maxLimit;
      var pct = maxLimit > 0 ? Math.round((waterTotal * 1000.0) / maxLimit) / 10 : 0;

      return {
        dateKey: dateKey,
        waterTotalMl: waterTotal,
        urineTotalMl: urineTotal,
        netBalanceMl: waterTotal - urineTotal,
        waterCount: waterCount,
        urineCount: urineCount,
        maxWaterLimitMl: maxLimit,
        isLimitExceeded: exceeded,
        exceededByMl: exceeded ? (waterTotal - maxLimit) : 0,
        remainingMl: exceeded ? 0 : (maxLimit - waterTotal),
        limitPercentage: pct,
        hourlyWater: hourlyWater,
        hourlyUrine: hourlyUrine,
        logs: all
      };
    }

    return {
      getSettings: function () { return { ok: true, data: loadSettings(), notifGranted: true }; },
      saveSettings: function (obj) { return { ok: true, data: saveSettings(obj) }; },
      addFluidLog: function (logType, amountMl, loggedAt, dateKey, timeLabel, subType, note) {
        var list = loadLogs();
        var id = Date.now() + Math.floor(Math.random() * 1000);
        list.push({
          id: id,
          logType: logType === 'URINE' ? 'URINE' : 'WATER',
          amountMl: Math.max(1, amountMl),
          loggedAt: loggedAt,
          dateKey: dateKey,
          timeLabel: timeLabel,
          subType: subType || '',
          note: note || '',
          synced: false
        });
        persistLogs(list);
        return { ok: true, insertedId: id, daily: summarizeDate(dateKey) };
      },
      updateFluidLog: function (id, logType, amountMl, loggedAt, dateKey, timeLabel, subType, note) {
        var list = loadLogs();
        for (var i = 0; i < list.length; i++) {
          if (Number(list[i].id) === Number(id)) {
            list[i].logType = logType === 'URINE' ? 'URINE' : 'WATER';
            list[i].amountMl = Math.max(1, amountMl);
            list[i].loggedAt = loggedAt;
            list[i].dateKey = dateKey;
            list[i].timeLabel = timeLabel;
            list[i].subType = subType || '';
            list[i].note = note || '';
            break;
          }
        }
        persistLogs(list);
        return { ok: true, daily: summarizeDate(dateKey) };
      },
      deleteFluidLog: function (id, currentDateKey) {
        var list = loadLogs().filter(function (x) { return Number(x.id) !== Number(id); });
        persistLogs(list);
        return { ok: true, daily: summarizeDate(currentDateKey) };
      },
      getDailyDashboard: function (dateKey) { return { ok: true, daily: summarizeDate(dateKey) }; },
      getMultiDayOverview: function (keys) {
        var days = keys.map(function (k) {
          var s = summarizeDate(k);
          return {
            dateKey: k,
            waterTotalMl: s.waterTotalMl,
            urineTotalMl: s.urineTotalMl,
            netBalanceMl: s.netBalanceMl,
            entryCount: s.waterCount + s.urineCount,
            maxWaterLimitMl: s.maxWaterLimitMl,
            isExceeded: s.isLimitExceeded
          };
        });
        return { ok: true, days: days };
      },
      getHistoryDays: function () {
        var all = loadLogs();
        var map = {};
        all.forEach(function (l) { map[l.dateKey] = true; });
        var keys = Object.keys(map).sort().reverse();
        var out = keys.map(function (k) {
          var s = summarizeDate(k);
          return {
            dateKey: k,
            waterTotalMl: s.waterTotalMl,
            urineTotalMl: s.urineTotalMl,
            netBalanceMl: s.netBalanceMl,
            entryCount: s.waterCount + s.urineCount,
            maxWaterLimitMl: s.maxWaterLimitMl,
            isExceeded: s.isLimitExceeded
          };
        });
        return { ok: true, days: out };
      },
      getRemindersAndTimers: function () {
        var now = Date.now();
        var s = loadSettings();
        var activeTimers = loadTimers().filter(function (t) { return t.targetAt > now; });
        persistTimers(activeTimers);
        return {
          ok: true,
          notifGranted: true,
          beeperEnabled: String(s.beeper_enabled) !== 'false',
          beeping: BrowserWebBeeper.isBeeping(),
          activeAlertTitle: BrowserWebBeeper.getTitle(),
          reminders: loadReminders(),
          timers: activeTimers
        };
      },
      addReminder: function (title, category, scheduleType, hr, min, intervalMins) {
        var list = loadReminders();
        var nextAt = computeNextTriggerJs(scheduleType, hr, min, intervalMins);
        list.push({
          id: Date.now() + Math.floor(Math.random() * 1000),
          title: title,
          category: category,
          scheduleType: scheduleType,
          hourOfDay: hr,
          minuteOfHour: min,
          intervalMinutes: intervalMins,
          enabled: true,
          nextTriggerAt: nextAt
        });
        persistReminders(list);
        return { ok: true, reminders: list };
      },
      updateReminder: function (id, title, category, scheduleType, hr, min, intervalMins) {
        var list = loadReminders();
        var nextAt = computeNextTriggerJs(scheduleType, hr, min, intervalMins);
        for (var i = 0; i < list.length; i++) {
          if (Number(list[i].id) === Number(id)) {
            list[i].title = title;
            list[i].category = category;
            list[i].scheduleType = scheduleType;
            list[i].hourOfDay = hr;
            list[i].minuteOfHour = min;
            list[i].intervalMinutes = intervalMins;
            list[i].enabled = true;
            list[i].nextTriggerAt = nextAt;
            break;
          }
        }
        persistReminders(list);
        return { ok: true, reminders: list };
      },
      toggleReminder: function (id, enabled) {
        var list = loadReminders();
        list.forEach(function (r) {
          if (Number(r.id) === Number(id)) {
            r.enabled = enabled;
            r.nextTriggerAt = enabled ? computeNextTriggerJs(r.scheduleType, r.hourOfDay, r.minuteOfHour, r.intervalMinutes) : 0;
          }
        });
        persistReminders(list);
        return { ok: true, reminders: list };
      },
      deleteReminder: function (id) {
        var list = loadReminders().filter(function (r) { return Number(r.id) !== Number(id); });
        persistReminders(list);
        return { ok: true, reminders: list };
      },
      startTimer: function (label, secs) {
        var list = loadTimers().filter(function (t) { return t.targetAt > Date.now(); });
        list.push({
          id: Date.now(),
          label: label,
          durationSeconds: secs,
          targetAt: Date.now() + secs * 1000,
          status: 'RUNNING'
        });
        persistTimers(list);
        return { ok: true, timers: list };
      },
      cancelTimer: function (id) {
        var list = loadTimers().filter(function (t) { return Number(t.id) !== Number(id); });
        persistTimers(list);
        return { ok: true, timers: list };
      },
      getDoctorNotes: function () {
        return { ok: true, notes: loadDocNotes() };
      },
      addDoctorNote: function (title, noteText, refDate, refTime, isPinned) {
        var list = loadDocNotes();
        var now = Date.now();
        list.push({
          id: now + Math.floor(Math.random() * 1000),
          title: title || '',
          noteText: noteText,
          refDate: refDate || '',
          refTime: refTime || '',
          isPinned: Boolean(isPinned),
          createdAt: now,
          updatedAt: now
        });
        persistDocNotes(list);
        return { ok: true, notes: loadDocNotes() };
      },
      updateDoctorNote: function (id, title, noteText, refDate, refTime, isPinned) {
        var list = loadDocNotes();
        for (var i = 0; i < list.length; i++) {
          if (Number(list[i].id) === Number(id)) {
            list[i].title = title || '';
            list[i].noteText = noteText;
            list[i].refDate = refDate || '';
            list[i].refTime = refTime || '';
            list[i].isPinned = Boolean(isPinned);
            list[i].updatedAt = Date.now();
            break;
          }
        }
        persistDocNotes(list);
        return { ok: true, notes: loadDocNotes() };
      },
      togglePinDoctorNote: function (id, isPinned) {
        var list = loadDocNotes();
        for (var i = 0; i < list.length; i++) {
          if (Number(list[i].id) === Number(id)) {
            list[i].isPinned = Boolean(isPinned);
            list[i].updatedAt = Date.now();
            break;
          }
        }
        persistDocNotes(list);
        return { ok: true, notes: loadDocNotes() };
      },
      deleteDoctorNote: function (id) {
        var list = loadDocNotes().filter(function (n) { return Number(n.id) !== Number(id); });
        persistDocNotes(list);
        return { ok: true, notes: loadDocNotes() };
      },
      exportJson: function () {
        return JSON.stringify({
          app: 'SandiMomCare',
          schemaVersion: 4,
          exportedAt: Date.now(),
          settings: loadSettings(),
          reminders: loadReminders(),
          doctorNotes: loadDocNotes(),
          logs: loadLogs()
        }, null, 2);
      },
      importJson: function (raw) {
        var parsed = JSON.parse(raw);
        if (parsed.settings) saveSettings(parsed.settings);
        if (Array.isArray(parsed.logs)) persistLogs(parsed.logs);
        return Array.isArray(parsed.logs) ? parsed.logs.length : 0;
      }
    };
  })();

  var CareDB = {
    getSettings: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getSettings());
      return BrowserFallbackStore.getSettings();
    },
    saveSettings: function (obj) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.saveSettings(JSON.stringify(obj)));
      return BrowserFallbackStore.saveSettings(obj);
    },
    setDarkModeNative: function (isDark) {
      if (hasNativeSqlite && window.AndroidCare.setDarkModeNative) {
        window.AndroidCare.setDarkModeNative(Boolean(isDark));
      } else {
        BrowserFallbackStore.saveSettings({ dark_mode: isDark ? 'true' : 'false' });
      }
    },
    addLog: function (logType, amountMl, loggedAt, dateKey, timeLabel, subType, note) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.addFluidLog(logType, amountMl, loggedAt, dateKey, timeLabel, subType, note));
      }
      return BrowserFallbackStore.addFluidLog(logType, amountMl, loggedAt, dateKey, timeLabel, subType, note);
    },
    updateLog: function (id, logType, amountMl, loggedAt, dateKey, timeLabel, subType, note) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.updateFluidLog(id, logType, amountMl, loggedAt, dateKey, timeLabel, subType, note));
      }
      return BrowserFallbackStore.updateFluidLog(id, logType, amountMl, loggedAt, dateKey, timeLabel, subType, note);
    },
    deleteLog: function (id, dateKey) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.deleteFluidLog(id, dateKey));
      return BrowserFallbackStore.deleteFluidLog(id, dateKey);
    },
    getDaily: function (dateKey) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getDailyDashboard(dateKey));
      return BrowserFallbackStore.getDailyDashboard(dateKey);
    },
    getMultiDay: function (dateKeysArr) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getMultiDayOverview(JSON.stringify(dateKeysArr)));
      return BrowserFallbackStore.getMultiDayOverview(dateKeysArr);
    },
    getHistoryDays: function (limit) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getHistoryDays(limit || 30));
      return BrowserFallbackStore.getHistoryDays();
    },
    getRemindersAndTimers: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getRemindersAndTimers());
      return BrowserFallbackStore.getRemindersAndTimers();
    },
    addReminder: function (title, category, scheduleType, hr, min, intervalMins) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.addCareReminder(title, category, scheduleType, hr, min, intervalMins));
      }
      return BrowserFallbackStore.addReminder(title, category, scheduleType, hr, min, intervalMins);
    },
    updateReminder: function (id, title, category, scheduleType, hr, min, intervalMins) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.updateCareReminder(id, title, category, scheduleType, hr, min, intervalMins));
      }
      return BrowserFallbackStore.updateReminder(id, title, category, scheduleType, hr, min, intervalMins);
    },
    toggleReminder: function (id, enabled) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.toggleCareReminder(id, enabled));
      return BrowserFallbackStore.toggleReminder(id, enabled);
    },
    deleteReminder: function (id) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.deleteCareReminder(id));
      return BrowserFallbackStore.deleteReminder(id);
    },
    startTimer: function (label, secs) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.startCareTimer(label, secs));
      return BrowserFallbackStore.startTimer(label, secs);
    },
    cancelTimer: function (id) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.cancelCareTimer(id));
      return BrowserFallbackStore.cancelTimer(id);
    },
    getDoctorNotes: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getDoctorNotes());
      return BrowserFallbackStore.getDoctorNotes();
    },
    addDoctorNote: function (title, noteText, refDate, refTime, isPinned) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.addDoctorNote(title, noteText, refDate, refTime, Boolean(isPinned)));
      }
      return BrowserFallbackStore.addDoctorNote(title, noteText, refDate, refTime, isPinned);
    },
    updateDoctorNote: function (id, title, noteText, refDate, refTime, isPinned) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.updateDoctorNote(id, title, noteText, refDate, refTime, Boolean(isPinned)));
      }
      return BrowserFallbackStore.updateDoctorNote(id, title, noteText, refDate, refTime, isPinned);
    },
    togglePinDoctorNote: function (id, isPinned) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.togglePinDoctorNote(id, Boolean(isPinned)));
      }
      return BrowserFallbackStore.togglePinDoctorNote(id, isPinned);
    },
    deleteDoctorNote: function (id) {
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.deleteDoctorNote(id));
      }
      return BrowserFallbackStore.deleteDoctorNote(id);
    },
    hasNotifPermission: function () {
      if (hasNativeSqlite) return Boolean(window.AndroidCare.hasNotificationPermission());
      return true;
    },
    requestNotifPermission: function () {
      if (hasNativeSqlite && window.AndroidCare.requestNotificationPermission) {
        window.AndroidCare.requestNotificationPermission();
      }
    },
    sendTestPush: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.sendTestPushNotification());
      var s = BrowserFallbackStore.getSettings().data;
      var en = String(s.beeper_enabled) !== 'false';
      BrowserWebBeeper.start('🔔 Care Beeper Test!', en);
      return { ok: true, beeping: en };
    },
    dismissBeeper: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.dismissActiveBeeper());
      BrowserWebBeeper.stop();
      return { ok: true };
    },
    setBeeperEnabled: function (enabled) {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.setBeeperEnabled(Boolean(enabled)));
      BrowserFallbackStore.saveSettings({ beeper_enabled: enabled ? 'true' : 'false' });
      if (!enabled) BrowserWebBeeper.stop();
      return { ok: true, beeperEnabled: Boolean(enabled) };
    },
    getCloudStatus: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.getCloudBackupStatus());
      var s = BrowserFallbackStore.getSettings().data;
      return {
        ok: true,
        status: {
          cloudConnected: false,
          selectedProvider: s.cloud_provider || 'google_drive_pending',
          unsyncedRecords: s.unsynced_count || 0,
          totalRecords: s.total_records || 0,
          lastLocalBackup: s.last_local_backup || '',
          architectureReady: true
        }
      };
    },
    triggerCloudSync: function () {
      if (hasNativeSqlite) return JSON.parse(window.AndroidCare.triggerCloudSync());
      return {
        ok: false,
        pendingSetup: true,
        message: 'Cloud sync slot is pre-wired for our next update! You can save a Backup File right now below.'
      };
    },
    haptic: function () {
      if (hasNativeSqlite && window.AndroidCare.hapticTap) window.AndroidCare.hapticTap();
    }
  };

  // =========================================================================
  // 3. PET NAMES, MEDICAL CARE NOTES & APP STATE
  // =========================================================================
  var PET_NAMES = [
    'Chooty Manika',
    'Sandia',
    'My Some',
    'My Baby',
    'Bunny'
  ];

  var petCursor = 0;
  function nextPetName() {
    var p = PET_NAMES[petCursor % PET_NAMES.length];
    petCursor++;
    return p;
  }

  var HOME_MEDICAL_TIPS = [
    'Pacing small sips across morning and afternoon prevents dry mouth better than large glasses at once when managing a daily fluid limit.',
    'Compare 24-hour Water Input vs. Urine Output: if input stays much higher than output for 1–2 days, check Mom\'s ankles or feet for mild swelling and note it for her doctor.',
    'Soups, broths, tea, milk, juice, and water sips with tablets all count toward Mom\'s daily fluid intake total.',
    'Urine shade check: pale straw to light yellow usually shows comfortable balance, while dark amber or unusually low volume is worth noting for medical review.',
    'Giving most of Mom\'s allowed water during daytime hours helps reduce nighttime bathroom wake-ups so both of you rest better.',
    'Small 50–100 ml medicine sips add up across 4–5 daily doses — logging them keeps Mom\'s fluid chart medically accurate.',
    'Ice chips or a cool rinse sip can soothe thirst gently when Mom is close to her daily maximum water consumption limit.',
    'Before doctor appointments, tap "Share" on the Timeline to send a clean 24-hour Input/Output summary straight to WhatsApp or notes.'
  ];

  var WATER_RECORD_TIPS = [
    'Include warm water, soup broth, milk, tea, and medicine sips — every liquid contributes to Mom\'s daily fluid limit.',
    'Standard cup guide: a small tea cup is ~100–120 ml, a regular drinking glass is ~200–250 ml, and a small water bottle is ~500 ml.',
    'Spreading water intake evenly every 2–3 hours keeps hydration gentle on the heart and kidneys.'
  ];

  var URINE_RECORD_TIPS = [
    'Using a marked measuring jug (in ml) makes urine output checks fast, clean, and reliable for Mom\'s doctor.',
    'Normal adult daytime urine checks are often 150–350 ml per void depending on fluid restriction and diuretic tablets.',
    'If Mom takes a water-pill (diuretic) in the morning, higher urine output over the next 4–6 hours is expected and healthy to record.'
  ];

  var CHART_MEDICAL_TIPS = [
    'Healthy fluid balance depends on Mom\'s prescription (some doctors target Input ≈ Output, or slightly higher output if reducing fluid retention).',
    'Notice the dashed pink Max Limit line: keeping the blue cumulative curve below or near that line helps avoid fluid overload.',
    'Consistent multi-day trends matter much more to doctors than a single unusual hour — your daily tracking builds a clear clinical picture.'
  ];

  var state = {
    activeTab: 'page-home',
    activeDateKey: toLocalDateKey(new Date()),
    settings: {
      girl_name: 'Sandi',
      mom_name: 'Mom',
      max_water_limit_ml: '1500',
      theme_style: 'sakura_rose',
      dark_mode: 'false',
      custom_love_note: '',
      cloud_provider: 'google_drive_pending'
    },
    notifGranted: true,
    beeperEnabled: true,
    isBeeping: false,
    activeBeeperTitle: '',
    dailyData: null,
    activeTimers: [],
    reminders: [],
    doctorNotes: [],
    docNoteForm: {
      editingId: null,
      isPinned: true
    },
    remBuilder: {
      editingId: null,
      category: 'WATER',
      mode: 'DAILY'
    },
    form: {
      editingId: null,
      editingOriginalWaterMl: 0,
      editingOriginalDateKey: '',
      logType: 'WATER',
      amountMl: 200,
      subType: 'Pure Water',
      isTimeAutoNow: true,
      selectedOffsetTag: 'now'
    },
    wavePhase: 0,
    targetWavePct: 0,
    displayedWavePct: 0,
    homeTipIdx: 0,
    logTipIdx: 0,
    chartTipIdx: 0,
    loveNoteIndex: 0,
    toastTimer: null
  };

  var WATER_PRESETS = [
    { ml: 50, icon: '🥄', desc: 'Sip' },
    { ml: 100, icon: '🍵', desc: 'Tea Cup' },
    { ml: 150, icon: '🥛', desc: 'Half Cup' },
    { ml: 200, icon: '💧', desc: 'Glass' },
    { ml: 250, icon: '🥤', desc: 'Full Cup' },
    { ml: 300, icon: '🫗', desc: 'Tall' },
    { ml: 400, icon: '🍼', desc: 'Bottle' },
    { ml: 500, icon: '🧴', desc: '500 ml' }
  ];

  var URINE_PRESETS = [
    { ml: 50, icon: '🌼', desc: 'Small' },
    { ml: 100, icon: '🌼', desc: 'Light' },
    { ml: 150, icon: '💛', desc: 'Modest' },
    { ml: 200, icon: '💛', desc: 'Normal' },
    { ml: 250, icon: '✨', desc: 'Good' },
    { ml: 300, icon: '✨', desc: 'Full' },
    { ml: 400, icon: '🌟', desc: 'High' },
    { ml: 500, icon: '🌟', desc: 'Large' }
  ];

  var WATER_SUBTYPES = [
    '💧 Pure Water',
    '🫖 Warm Water',
    '💊 Medicine Sip',
    '🥣 Soup / Broth',
    '🧃 Juice / Milk',
    '🍵 Tea'
  ];

  var URINE_SUBTYPES = [
    '✨ Pale Straw',
    '💛 Light Yellow',
    '🌼 Normal Yellow',
    '🍯 Amber / Dark',
    '🌸 Not Checked'
  ];

  function getMomName() {
    return (state.settings.mom_name || 'Mom').trim() || 'Mom';
  }

  function getMaxLimit() {
    return parseInt(state.settings.max_water_limit_ml, 10) || 1500;
  }

  function isDarkMode() {
    return String(state.settings.dark_mode) === 'true';
  }

  function getRomanticLetters() {
    var m = getMomName();
    var list = [];
    if (state.settings.custom_love_note && state.settings.custom_love_note.trim()) {
      list.push(state.settings.custom_love_note.trim());
    }
    list.push('Chooty Manika, whenever you feel tired or demotivated, remember whose good girl you are. Seeing how lovingly you take care of ' + m + ' makes me so proud of you! 💖');
    list.push('My Baby, you have the softest, kindest heart in the world. ' + m + ' feels safe and cared for every day because of my cute Bunny! 🌸');
    list.push('Hey Sandia 💕 Take a deep breath and smile for me. One little step at a time — you are doing an amazing job and I\'m cheering for you always!');
    list.push('My Some, every careful reading you log for ' + m + ' shows how devoted and precious you are. I\'m endlessly proud of my good girl! ✨');
    list.push('My cute Bunny 🐰💖 Even on long days, never forget how deeply I love you and how proud I am of everything you do for ' + m + '!');
    return list;
  }

  function showFloatingToast(emoji, title, subtitle) {
    var toast = document.getElementById('floatingToast');
    document.getElementById('toastEmoji').textContent = emoji;
    document.getElementById('toastTitle').textContent = title;
    document.getElementById('toastSub').textContent = subtitle;
    toast.classList.add('visible');

    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () {
      toast.classList.remove('visible');
    }, 3300);
  }

  function triggerCompactWhisper(textId, boxId, msg) {
    var el = document.getElementById(textId);
    var box = document.getElementById(boxId);
    if (!el) return;
    el.textContent = msg;
    if (box) {
      box.classList.remove('pop');
      void box.offsetWidth;
      box.classList.add('pop');
    }
  }

  // =========================================================================
  // 4. INITIALIZATION, THEME (DARK / LIGHT) & NAVIGATION
  // =========================================================================
  function initApp() {
    var sRes = CareDB.getSettings();
    if (sRes && sRes.ok && sRes.data) {
      state.settings = sRes.data;
      if (typeof sRes.notifGranted === 'boolean') {
        state.notifGranted = sRes.notifGranted;
      }
    }

    applyAccentTheme(state.settings.theme_style || 'sakura_rose');
    applyDarkMode(isDarkMode(), false);
    syncPersonalizedText();

    bindHeaderAndToast();
    bindNavigation();
    bindDateNavigator();
    bindMedicalNoteRotators();
    bindRecordForm();
    bindDoctorNotes();
    bindRemindersAndTimers();
    bindSettingsAndVault();
    bindModals();
    bindSplashAndPupuuWelcome();

    refreshAllViews();
    refreshDoctorNotes();
    var rtInit = CareDB.getRemindersAndTimers();
    if (rtInit && rtInit.ok) {
      if (typeof rtInit.beeperEnabled === 'boolean') state.beeperEnabled = rtInit.beeperEnabled;
      updateActiveBeeperBannerUI(Boolean(rtInit.beeping), rtInit.activeAlertTitle || '');
      syncBeeperToggleUI();
    }
    startLiquidWaveAnimation();
    startAutoCurrentTimeTicker();
    startActiveTimersCountdownTicker();
  }

  function applyAccentTheme(themeKey) {
    document.body.classList.remove('theme-strawberry', 'theme-lavender');
    if (themeKey === 'strawberry') document.body.classList.add('theme-strawberry');
    else if (themeKey === 'lavender') document.body.classList.add('theme-lavender');

    var pills = document.querySelectorAll('.theme-pill');
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.toggle('active', pills[i].getAttribute('data-theme') === themeKey);
    }
  }

  function applyDarkMode(dark, persistToDb) {
    state.settings.dark_mode = dark ? 'true' : 'false';
    document.body.classList.toggle('dark-mode', dark);

    var quickBtn = document.getElementById('quickThemeToggleBtn');
    if (quickBtn) quickBtn.textContent = dark ? '☀️' : '🌙';

    var lightBtn = document.getElementById('setLightModeBtn');
    var darkBtn = document.getElementById('setDarkModeBtn');
    if (lightBtn) lightBtn.classList.toggle('active', !dark);
    if (darkBtn) darkBtn.classList.toggle('active', dark);

    if (persistToDb) {
      CareDB.setDarkModeNative(dark);
    }
    if (state.activeTab === 'page-charts') {
      renderAllCharts();
    }
  }

  function getTimeOfDayGreeting() {
    var hr = new Date().getHours();
    if (hr >= 5 && hr < 12) return { text: 'Good Morning', icon: '☀️' };
    if (hr >= 12 && hr < 17) return { text: 'Good Afternoon', icon: '🌸' };
    return { text: 'Good Evening', icon: '🌙' };
  }

  function syncPersonalizedText() {
    var m = getMomName();
    var todObj = getTimeOfDayGreeting();
    var hr = new Date().getHours();
    var pet = PET_NAMES[hr % PET_NAMES.length];

    document.getElementById('greetingTitle').textContent = todObj.text + ', ' + pet + ' 💖';

    var momSpans = document.querySelectorAll('.mom-name-span');
    for (var i = 0; i < momSpans.length; i++) {
      momSpans[i].textContent = m;
    }

    document.getElementById('setMaxLimitInput').value = getMaxLimit();
    document.getElementById('setGirlNameInput').value = state.settings.girl_name || 'Sandi';
    document.getElementById('setMomNameInput').value = m;
    document.getElementById('setLoveNoteInput').value = state.settings.custom_love_note || '';

    var providerCards = document.querySelectorAll('.provider-option');
    for (var j = 0; j < providerCards.length; j++) {
      var p = providerCards[j].getAttribute('data-provider');
      providerCards[j].classList.toggle('selected', p === (state.settings.cloud_provider || 'google_drive_pending'));
    }
  }

  function bindHeaderAndToast() {
    document.getElementById('floatingToast').addEventListener('click', function () {
      this.classList.remove('visible');
    });

    document.getElementById('quickThemeToggleBtn').addEventListener('click', function () {
      CareDB.haptic();
      var nextDark = !isDarkMode();
      applyDarkMode(nextDark, true);
      var pet = nextPetName();
      showFloatingToast(
        nextDark ? '🌙' : '☀️',
        (nextDark ? 'Dark Mode On, ' : 'Light Mode On, ') + pet + '!',
        nextDark ? 'Soft velvet dark view for comfortable night checks 💖' : 'Bright pastel view ready 🌸'
      );
    });
  }

  function bindMedicalNoteRotators() {
    state.homeTipIdx = Math.floor(Math.random() * HOME_MEDICAL_TIPS.length);
    document.getElementById('homeMedTipText').textContent = HOME_MEDICAL_TIPS[state.homeTipIdx];

    document.getElementById('nextHomeMedTipBtn').addEventListener('click', function () {
      CareDB.haptic();
      state.homeTipIdx = (state.homeTipIdx + 1) % HOME_MEDICAL_TIPS.length;
      document.getElementById('homeMedTipText').textContent = HOME_MEDICAL_TIPS[state.homeTipIdx];
    });

    document.getElementById('nextLogMedTipBtn').addEventListener('click', function () {
      CareDB.haptic();
      var pool = state.form.logType === 'URINE' ? URINE_RECORD_TIPS : WATER_RECORD_TIPS;
      state.logTipIdx = (state.logTipIdx + 1) % pool.length;
      document.getElementById('logMedTipText').textContent = pool[state.logTipIdx];
    });

    document.getElementById('nextChartMedTipBtn').addEventListener('click', function () {
      CareDB.haptic();
      state.chartTipIdx = (state.chartTipIdx + 1) % (CHART_MEDICAL_TIPS.length + 1);
      updateChartMedicalInsight();
    });

    // Gentle automatic medical note rotation every 22 seconds
    setInterval(function () {
      if (state.activeTab === 'page-home') {
        state.homeTipIdx = (state.homeTipIdx + 1) % HOME_MEDICAL_TIPS.length;
        var el = document.getElementById('homeMedTipText');
        if (el) el.textContent = HOME_MEDICAL_TIPS[state.homeTipIdx];
      }
    }, 22000);
  }

  function switchTab(targetId) {
    CareDB.haptic();
    state.activeTab = targetId;
    var pages = document.querySelectorAll('.page-section');
    for (var i = 0; i < pages.length; i++) {
      pages[i].classList.toggle('active', pages[i].id === targetId);
    }
    var tabs = document.querySelectorAll('.nav-tab');
    for (var j = 0; j < tabs.length; j++) {
      tabs[j].classList.toggle('active', tabs[j].getAttribute('data-target') === targetId);
    }

    var hideDateNav = (targetId === 'page-vault' || targetId === 'page-alerts');
    document.getElementById('sharedDateNav').style.display = hideDateNav ? 'none' : 'flex';

    if (targetId === 'page-log' && !state.form.editingId) {
      if (state.form.isTimeAutoNow) snapTimeToCurrentNow(false);
      updateFormLivePreviewAndWhisper(null);
    } else if (targetId === 'page-alerts') {
      refreshRemindersAndTimersView();
    } else if (targetId === 'page-charts') {
      renderAllCharts();
    } else if (targetId === 'page-vault') {
      refreshVaultStatus();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindNavigation() {
    var tabs = document.querySelectorAll('.nav-tab');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-target'));
      });
    }

    document.getElementById('quickGoWaterBtn').addEventListener('click', function () {
      resetEditMode();
      setFormLogType('WATER', false);
      snapTimeToCurrentNow(false);
      switchTab('page-log');
    });

    document.getElementById('quickGoUrineBtn').addEventListener('click', function () {
      resetEditMode();
      setFormLogType('URINE', false);
      snapTimeToCurrentNow(false);
      switchTab('page-log');
    });

    document.getElementById('viewFullChartsBtn').addEventListener('click', function () {
      switchTab('page-charts');
    });
  }

  // =========================================================================
  // 5. DATE NAVIGATOR
  // =========================================================================
  function bindDateNavigator() {
    var picker = document.getElementById('activeDatePicker');
    picker.value = state.activeDateKey;

    document.getElementById('prevDayBtn').addEventListener('click', function () {
      CareDB.haptic();
      var d = parseDateKeyToLocal(state.activeDateKey);
      d.setDate(d.getDate() - 1);
      setActiveDateKey(toLocalDateKey(d));
    });

    document.getElementById('nextDayBtn').addEventListener('click', function () {
      CareDB.haptic();
      var d = parseDateKeyToLocal(state.activeDateKey);
      d.setDate(d.getDate() + 1);
      setActiveDateKey(toLocalDateKey(d));
    });

    picker.addEventListener('change', function () {
      if (this.value) {
        CareDB.haptic();
        setActiveDateKey(this.value);
      }
    });
  }

  function setActiveDateKey(newKey) {
    state.activeDateKey = newKey;
    document.getElementById('activeDatePicker').value = newKey;
    if (!state.form.editingId) {
      document.getElementById('logDateInput').value = newKey;
    }
    refreshAllViews();
  }

  // =========================================================================
  // 6. HOME DASHBOARD, LIQUID LIMIT GAUGE & TIMELINE
  // =========================================================================
  function refreshAllViews() {
    var todayKey = toLocalDateKey(new Date());
    document.getElementById('activeDateDisplay').textContent = formatFriendlyDate(state.activeDateKey);
    document.getElementById('activeDateSub').textContent =
      (state.activeDateKey === todayKey) ? 'Today • Tap to pick any date' : ('Viewing ' + state.activeDateKey);

    var res = CareDB.getDaily(state.activeDateKey);
    if (res && res.ok && res.daily) {
      state.dailyData = res.daily;
      renderHomeDashboard(res.daily);
    }

    if (state.activeTab === 'page-charts') renderAllCharts();
    else if (state.activeTab === 'page-alerts') refreshRemindersAndTimersView();
    else if (state.activeTab === 'page-vault') refreshVaultStatus();

    updateFormLivePreviewAndWhisper(null);
  }

  function renderHomeDashboard(d) {
    var m = getMomName();
    var pet = PET_NAMES[(d.waterCount + d.urineCount) % PET_NAMES.length];
    var water = d.waterTotalMl || 0;
    var urine = d.urineTotalMl || 0;
    var maxLim = d.maxWaterLimitMl || getMaxLimit();
    var pct = maxLim > 0 ? Math.round((water * 100) / maxLim) : 0;
    var isExceeded = water > maxLim;
    var exceededBy = isExceeded ? (water - maxLim) : 0;
    var remaining = isExceeded ? 0 : (maxLim - water);

    state.targetWavePct = maxLim > 0 ? ((water * 100.0) / maxLim) : 0;

    var limitCard = document.getElementById('homeLimitCard');
    limitCard.classList.toggle('exceeded-card-glow', isExceeded);

    document.getElementById('homeWaterCurrent').textContent = formatNum(water);
    document.getElementById('homeWaterMax').textContent = formatNum(maxLim);
    document.getElementById('vesselPctText').textContent = pct + '%';
    document.getElementById('vesselSubTag').textContent = isExceeded ? 'OVER MAX' : 'of limit';
    document.getElementById('exceedCrownBadge').style.display = isExceeded ? 'block' : 'none';

    var waveFront = document.getElementById('liquidWaveFront');
    var chip = document.getElementById('homeLimitStatusChip');
    var detail = document.getElementById('homeLimitDetailText');
    var alertBanner = document.getElementById('exceedAlertBanner');

    if (isExceeded) {
      waveFront.setAttribute('fill', 'url(#waterGradExceed)');
      chip.className = 'limit-status-chip exceeded';
      chip.textContent = '⚠️ +' + formatNum(exceededBy) + ' ml Over Limit';
      detail.textContent = m + ' is +' + formatNum(exceededBy) + ' ml past today\'s limit. Great careful tracking, ' + pet + '!';
      alertBanner.style.display = 'flex';
      document.getElementById('exceedAlertHeadline').textContent =
        'Water Limit Exceeded by +' + formatNum(exceededBy) + ' ml (' + pct + '%)';
      document.getElementById('exceedAlertSub').textContent =
        'All extra water is recorded accurately so you can pace ' + m + '\'s fluids safely.';
    } else if (pct >= 80) {
      waveFront.setAttribute('fill', 'url(#waterGradNear)');
      chip.className = 'limit-status-chip near';
      chip.textContent = (pct === 100) ? '✨ At Exact Limit' : '🌸 Near Daily Limit';
      detail.textContent = (remaining === 0)
        ? ('Right at ' + m + '\'s ' + formatNum(maxLim) + ' ml limit. Good job, ' + pet + '!')
        : (formatNum(remaining) + ' ml left before limit. Doing great, ' + pet + '!');
      alertBanner.style.display = 'none';
    } else {
      waveFront.setAttribute('fill', 'url(#waterGradSafe)');
      chip.className = 'limit-status-chip safe';
      chip.textContent = '✨ Safe Within Limit';
      detail.textContent = formatNum(remaining) + ' ml remaining today. Doing amazing, ' + pet + '! 💕';
      alertBanner.style.display = 'none';
    }

    var normalBar = document.getElementById('dualMeterNormal');
    var overflowBar = document.getElementById('dualMeterOverflow');
    var marker = document.getElementById('dualMeterMarker');
    document.getElementById('dualMeterMidLabel').textContent = 'Limit: ' + formatNum(maxLim) + ' ml';
    document.getElementById('dualMeterRightLabel').textContent = isExceeded
      ? ('+' + formatNum(exceededBy) + ' ml')
      : (pct + '%');

    if (!isExceeded) {
      normalBar.style.width = Math.min(100, Math.max(0, state.targetWavePct)) + '%';
      overflowBar.style.width = '0%';
      marker.style.display = 'none';
    } else {
      var baseRatio = (maxLim / water) * 100;
      var overRatio = 100 - baseRatio;
      normalBar.style.width = baseRatio.toFixed(1) + '%';
      overflowBar.style.width = overRatio.toFixed(1) + '%';
      marker.style.display = 'block';
      marker.style.left = baseRatio.toFixed(1) + '%';
    }

    document.getElementById('trioWaterVal').textContent = formatNum(water) + ' ml';
    document.getElementById('trioWaterCount').textContent = (d.waterCount || 0) + (d.waterCount === 1 ? ' entry' : ' entries');
    document.getElementById('trioUrineVal').textContent = formatNum(urine) + ' ml';
    document.getElementById('trioUrineCount').textContent = (d.urineCount || 0) + (d.urineCount === 1 ? ' check' : ' checks');

    var net = water - urine;
    document.getElementById('trioBalanceVal').textContent = (net > 0 ? '+' : '') + formatNum(net) + ' ml';
    document.getElementById('trioRatioText').textContent = water > 0 ? (Math.round((urine * 100) / water) + '% out/in') : 'In − Out';

    var maxCompare = Math.max(maxLim, water, urine, 100);
    document.getElementById('snapWaterLabel').textContent = formatNum(water) + ' ml';
    document.getElementById('snapUrineLabel').textContent = formatNum(urine) + ' ml';
    document.getElementById('snapWaterBar').style.width = Math.min(100, (water / maxCompare) * 100).toFixed(1) + '%';
    document.getElementById('snapUrineBar').style.width = Math.min(100, (urine / maxCompare) * 100).toFixed(1) + '%';

    var logs = (d.logs || []).slice().reverse();
    document.getElementById('timelineCountBadge').textContent = logs.length;
    var listEl = document.getElementById('homeTimelineList');

    if (logs.length === 0) {
      listEl.innerHTML =
        '<div class="empty-cute-state">' +
        '<div style="font-size:28px; margin-bottom:4px;">💧🌼</div>' +
        '<div style="font-weight:800; font-size:13px; color:var(--text-main);">No logs for this day yet</div>' +
        '<div style="font-size:11.5px; margin-top:3px;">Tap <strong>+ Log Water</strong> or <strong>+ Log Urine</strong> above, ' + escapeHtml(pet) + ' 💖</div>' +
        '</div>';
    } else {
      var html = '';
      for (var i = 0; i < logs.length; i++) {
        var item = logs[i];
        var isUrine = item.logType === 'URINE';
        var rowCls = isUrine ? 'urine-row' : 'water-row';
        var icon = isUrine ? '🌼' : '💧';
        var typeTitle = isUrine ? 'Urine Out' : 'Water In';
        var sub = item.subType ? (' • ' + escapeHtml(item.subType)) : '';
        var notePart = item.note ? (' — "' + escapeHtml(item.note) + '"') : '';

        html +=
          '<div class="log-row ' + rowCls + '">' +
            '<div class="log-icon-bubble">' + icon + '</div>' +
            '<div class="log-info">' +
              '<div class="log-top-line">' +
                '<span class="log-amount">' + (isUrine ? '' : '+') + formatNum(item.amountMl) + ' ml</span>' +
                '<span class="log-subtype">' + typeTitle + sub + '</span>' +
              '</div>' +
              '<div class="log-meta-line">🕒 ' + escapeHtml(format12Hour(item.timeLabel)) + notePart + '</div>' +
            '</div>' +
            '<div class="log-actions">' +
              '<button class="icon-mini-btn edit-log-btn" data-id="' + item.id + '" title="Edit">✏️</button>' +
              '<button class="icon-mini-btn del-log-btn" data-id="' + item.id + '" title="Delete">🗑️</button>' +
            '</div>' +
          '</div>';
      }
      listEl.innerHTML = html;

      var editBtns = listEl.querySelectorAll('.edit-log-btn');
      for (var e = 0; e < editBtns.length; e++) {
        editBtns[e].addEventListener('click', function () {
          startEditingLog(Number(this.getAttribute('data-id')));
        });
      }

      var delBtns = listEl.querySelectorAll('.del-log-btn');
      for (var x = 0; x < delBtns.length; x++) {
        delBtns[x].addEventListener('click', function () {
          handleDeleteLog(Number(this.getAttribute('data-id')));
        });
      }
    }
  }

  function startLiquidWaveAnimation() {
    var frontEl = document.getElementById('liquidWaveFront');
    var backEl = document.getElementById('liquidWaveBack');

    function frame() {
      state.wavePhase += 0.065;
      state.displayedWavePct += (state.targetWavePct - state.displayedWavePct) * 0.1;

      var clampedPct = Math.max(0, Math.min(104, state.displayedWavePct));
      var topY = 141 - (clampedPct / 100.0) * (141 - 28);
      var amp = clampedPct <= 0.5 ? 0 : 3.4;

      if (frontEl) frontEl.setAttribute('d', buildWavePath(topY, amp, state.wavePhase));
      if (backEl) backEl.setAttribute('d', buildWavePath(topY - 2, amp * 1.1, -state.wavePhase + 1.4));

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function buildWavePath(baseY, amp, phase) {
    if (baseY >= 140.5) return 'M0,145 L130,145 L130,150 L0,150 Z';
    var pts = ['M 0 ' + baseY.toFixed(1)];
    for (var x = 0; x <= 130; x += 10) {
      var y = baseY + Math.sin((x / 22.0) + phase) * amp;
      pts.push('L ' + x + ' ' + y.toFixed(1));
    }
    pts.push('L 130 150 L 0 150 Z');
    return pts.join(' ');
  }

  // =========================================================================
  // 7. RECORD FORM (FAST, CLUTTER-FREE, PET-NAME FEEDBACK ON ALL INPUTS)
  // =========================================================================
  function bindRecordForm() {
    document.getElementById('switchWaterBtn').addEventListener('click', function () {
      CareDB.haptic();
      setFormLogType('WATER', true);
    });

    document.getElementById('switchUrineBtn').addEventListener('click', function () {
      CareDB.haptic();
      setFormLogType('URINE', true);
    });

    document.getElementById('switchDoctorBtn').addEventListener('click', function () {
      CareDB.haptic();
      setFormLogType('DOCTOR', true);
    });

    var mlInput = document.getElementById('amountMlInput');
    var slider = document.getElementById('amountSlider');

    mlInput.addEventListener('input', function () {
      var v = parseInt(this.value, 10);
      if (!isNaN(v) && v > 0) {
        state.form.amountMl = v;
        slider.value = Math.min(800, Math.max(10, v));
        highlightSelectedPreset();
        updateFormLivePreviewAndWhisper('amount');
      }
    });

    slider.addEventListener('input', function () {
      var v = parseInt(this.value, 10) || 200;
      state.form.amountMl = v;
      mlInput.value = v;
      highlightSelectedPreset();
      updateFormLivePreviewAndWhisper('amount');
    });

    document.getElementById('minusMlBtn').addEventListener('click', function () {
      CareDB.haptic();
      var next = Math.max(10, (parseInt(mlInput.value, 10) || 200) - 25);
      state.form.amountMl = next;
      mlInput.value = next;
      slider.value = Math.min(800, next);
      highlightSelectedPreset();
      updateFormLivePreviewAndWhisper('amount');
    });

    document.getElementById('plusMlBtn').addEventListener('click', function () {
      CareDB.haptic();
      var next = Math.min(3000, (parseInt(mlInput.value, 10) || 200) + 25);
      state.form.amountMl = next;
      mlInput.value = next;
      slider.value = Math.min(800, next);
      highlightSelectedPreset();
      updateFormLivePreviewAndWhisper('amount');
    });

    var timePills = document.querySelectorAll('#page-log .time-quick-pill');
    for (var i = 0; i < timePills.length; i++) {
      timePills[i].addEventListener('click', function () {
        CareDB.haptic();
        handleTimeQuickSelect(this.getAttribute('data-offset'));
      });
    }

    document.getElementById('logTimeInput').addEventListener('input', function () {
      state.form.isTimeAutoNow = false;
      state.form.selectedOffsetTag = 'custom';
      syncTimePillsUI();
      updateFormLivePreviewAndWhisper('time');
    });

    document.getElementById('logDateInput').addEventListener('input', function () {
      state.form.isTimeAutoNow = false;
      state.form.selectedOffsetTag = 'custom';
      syncTimePillsUI();
      updateFormLivePreviewAndWhisper('time');
    });

    document.getElementById('logNoteInput').addEventListener('input', function () {
      if (this.value.trim().length > 0) updateFormLivePreviewAndWhisper('note');
    });

    document.getElementById('cancelEditBtn').addEventListener('click', function () {
      CareDB.haptic();
      resetEditMode();
      updateFormLivePreviewAndWhisper(null);
    });

    document.getElementById('saveFluidLogBtn').addEventListener('click', function () {
      handleSaveFluidLog();
    });

    setFormLogType('WATER', false);
    snapTimeToCurrentNow(false);
  }

  function setFormLogType(type, showWhisper) {
    state.form.logType = type;
    var isUrine = type === 'URINE';
    var isDoctor = type === 'DOCTOR';
    var isWater = !isUrine && !isDoctor;

    document.getElementById('switchWaterBtn').className = 'type-switch-btn' + (isWater ? ' active-water' : '');
    document.getElementById('switchUrineBtn').className = 'type-switch-btn' + (isUrine ? ' active-urine' : '');
    document.getElementById('switchDoctorBtn').className = 'type-switch-btn' + (isDoctor ? ' active-doctor' : '');

    document.getElementById('fluidRecordPanel').style.display = isDoctor ? 'none' : 'block';
    document.getElementById('doctorNoteRecordPanel').style.display = isDoctor ? 'block' : 'none';

    if (isDoctor) {
      document.getElementById('logMedTipText').textContent =
        'Doctor\'s Notes are saved globally across all days (never hidden by date). Today\'s date is recorded purely as a reference!';
      if (!state.docNoteForm.editingId && !document.getElementById('docNoteRefDateInput').value) {
        document.getElementById('docNoteRefDateInput').value = toLocalDateKey(new Date());
      }
      refreshDoctorNotes();
      if (showWhisper) {
        triggerCompactWhisper('liveWhisperText', 'liveWhisperBox',
          'Keeping doctor\'s instructions handy for ' + getMomName() + ' — good girl, ' + nextPetName() + '! 🩺💖');
      }
      return;
    }

    // Contextual medical note on Record tab
    var medPool = isUrine ? URINE_RECORD_TIPS : WATER_RECORD_TIPS;
    document.getElementById('logMedTipText').textContent = medPool[state.logTipIdx % medPool.length];

    var presets = isUrine ? URINE_PRESETS : WATER_PRESETS;
    var pContainer = document.getElementById('presetChipsContainer');
    var pHtml = '';
    for (var i = 0; i < presets.length; i++) {
      var p = presets[i];
      var sel = (p.ml === state.form.amountMl) ? ' selected' : '';
      pHtml +=
        '<div class="preset-chip' + sel + '" data-ml="' + p.ml + '">' +
          '<span class="preset-chip-icon">' + p.icon + '</span>' +
          '<span class="preset-chip-ml">' + p.ml + ' ml</span>' +
          '<span class="preset-chip-desc">' + p.desc + '</span>' +
        '</div>';
    }
    pContainer.innerHTML = pHtml;
    var pEls = pContainer.querySelectorAll('.preset-chip');
    for (var j = 0; j < pEls.length; j++) {
      pEls[j].addEventListener('click', function () {
        CareDB.haptic();
        var ml = parseInt(this.getAttribute('data-ml'), 10) || 200;
        state.form.amountMl = ml;
        document.getElementById('amountMlInput').value = ml;
        document.getElementById('amountSlider').value = Math.min(800, ml);
        highlightSelectedPreset();
        updateFormLivePreviewAndWhisper('preset');
      });
    }

    var subtypes = isUrine ? URINE_SUBTYPES : WATER_SUBTYPES;
    if (!state.form.editingId) state.form.subType = stripLeadingEmoji(subtypes[0]);
    document.getElementById('subtypeGroupLabel').textContent =
      isUrine ? '🌼 Urine Shade (Clinical Helper)' : '🌸 Drink Type (Optional)';

    var sContainer = document.getElementById('subtypeChipsContainer');
    var sHtml = '';
    for (var k = 0; k < subtypes.length; k++) {
      var clean = stripLeadingEmoji(subtypes[k]);
      var act = (clean === state.form.subType) ? ' active' : '';
      sHtml += '<button type="button" class="subtype-pill' + act + '" data-sub="' + escapeHtml(clean) + '">' + subtypes[k] + '</button>';
    }
    sContainer.innerHTML = sHtml;
    var sEls = sContainer.querySelectorAll('.subtype-pill');
    for (var n = 0; n < sEls.length; n++) {
      sEls[n].addEventListener('click', function () {
        CareDB.haptic();
        state.form.subType = this.getAttribute('data-sub');
        var allP = sContainer.querySelectorAll('.subtype-pill');
        for (var z = 0; z < allP.length; z++) {
          allP[z].classList.toggle('active', allP[z].getAttribute('data-sub') === state.form.subType);
        }
        if (state.form.subType.indexOf('Amber') >= 0) {
          document.getElementById('logMedTipText').textContent =
            'Clinical note: Dark/amber urine can indicate concentrated urine or mild dehydration — helpful to share with Mom\'s doctor if it persists.';
        }
        updateFormLivePreviewAndWhisper('subtype');
      });
    }

    updateSaveButtonLabel();
    updateFormLivePreviewAndWhisper(showWhisper ? 'switch' : null);
  }

  function stripLeadingEmoji(label) {
    var idx = label.indexOf(' ');
    return idx > 0 ? label.substring(idx + 1).trim() : label;
  }

  function highlightSelectedPreset() {
    var chips = document.querySelectorAll('#presetChipsContainer .preset-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('selected', parseInt(chips[i].getAttribute('data-ml'), 10) === state.form.amountMl);
    }
  }

  function updateSaveButtonLabel() {
    var isUrine = state.form.logType === 'URINE';
    var prefix = state.form.editingId ? 'Update ' : 'Save ';
    document.getElementById('saveFluidBtnLabel').textContent = prefix + (isUrine ? 'Urine Output' : 'Water Intake');
  }

  function snapTimeToCurrentNow(showWhisper) {
    var now = new Date();
    state.form.isTimeAutoNow = true;
    state.form.selectedOffsetTag = 'now';
    document.getElementById('logTimeInput').value = toLocalTimeLabel(now);
    var todayKey = toLocalDateKey(now);
    document.getElementById('logDateInput').value =
      (state.activeDateKey && state.activeDateKey !== todayKey) ? state.activeDateKey : todayKey;
    syncTimePillsUI();
    if (showWhisper) updateFormLivePreviewAndWhisper('time_now');
  }

  function handleTimeQuickSelect(offsetTag) {
    if (offsetTag === 'now') {
      snapTimeToCurrentNow(true);
      return;
    }
    if (offsetTag === 'custom') {
      state.form.isTimeAutoNow = false;
      state.form.selectedOffsetTag = 'custom';
      syncTimePillsUI();
      document.getElementById('logTimeInput').focus();
      updateFormLivePreviewAndWhisper('time');
      return;
    }
    var mins = parseInt(offsetTag, 10) || 0;
    var dt = new Date(Date.now() + mins * 60 * 1000);
    state.form.isTimeAutoNow = false;
    state.form.selectedOffsetTag = offsetTag;
    document.getElementById('logTimeInput').value = toLocalTimeLabel(dt);
    document.getElementById('logDateInput').value = toLocalDateKey(dt);
    syncTimePillsUI();
    updateFormLivePreviewAndWhisper('time');
  }

  function syncTimePillsUI() {
    var pills = document.querySelectorAll('#page-log .time-quick-pill');
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.toggle('active', pills[i].getAttribute('data-offset') === state.form.selectedOffsetTag);
    }
    var badge = document.getElementById('timeModeBadge');
    badge.className = 'time-mode-badge' + (state.form.isTimeAutoNow ? '' : ' custom');
    badge.textContent = state.form.isTimeAutoNow ? 'Default: Current Time' : 'Custom Time Set';
  }

  function startAutoCurrentTimeTicker() {
    setInterval(function () {
      if (state.form.isTimeAutoNow && !state.form.editingId) {
        var tInput = document.getElementById('logTimeInput');
        if (tInput && document.activeElement !== tInput) {
          tInput.value = toLocalTimeLabel(new Date());
        }
      }
    }, 15000);
  }

  function updateFormLivePreviewAndWhisper(triggerReason) {
    var m = getMomName();
    var amt = parseInt(document.getElementById('amountMlInput').value, 10) || state.form.amountMl || 0;
    var previewEl = document.getElementById('liveLimitPreview');

    var targetDate = document.getElementById('logDateInput').value || state.activeDateKey;
    var daySummary = (targetDate === state.activeDateKey && state.dailyData)
      ? state.dailyData
      : CareDB.getDaily(targetDate).daily;

    var maxLim = getMaxLimit();

    if (state.form.logType === 'WATER') {
      var baseWater = (daySummary ? daySummary.waterTotalMl : 0);
      if (state.form.editingId && state.form.editingOriginalDateKey === targetDate) {
        baseWater = Math.max(0, baseWater - state.form.editingOriginalWaterMl);
      }
      var projected = baseWater + amt;
      var pct = maxLim > 0 ? Math.round((projected * 100) / maxLim) : 0;

      if (projected > maxLim) {
        previewEl.className = 'limit-preview-line warn';
        previewEl.textContent = '⚠️ Projected: ' + formatNum(projected) + ' / ' + formatNum(maxLim) + ' ml (+' + formatNum(projected - maxLim) + ' ml over limit)';
      } else {
        previewEl.className = 'limit-preview-line';
        previewEl.textContent = '💧 Projected: ' + formatNum(projected) + ' / ' + formatNum(maxLim) + ' ml (' + pct + '% of daily limit)';
      }
    } else {
      var baseUrine = (daySummary ? daySummary.urineTotalMl : 0);
      previewEl.className = 'limit-preview-line';
      previewEl.textContent = '🌼 Logging ' + formatNum(amt) + ' ml Urine Output (Day so far: ' + formatNum(baseUrine) + ' ml)';
    }

    if (!triggerReason) return;

    var pet = nextPetName();
    var msg = '';
    if (triggerReason === 'amount' || triggerReason === 'preset') {
      msg = 'Good girl, ' + pet + '! Measuring ' + formatNum(amt) + ' ml carefully — I\'m so proud of you! 💖';
    } else if (triggerReason === 'time') {
      msg = 'Logging the exact time (' + format12Hour(document.getElementById('logTimeInput').value) + ') — so attentive, ' + pet + '! 🕒💕';
    } else if (triggerReason === 'time_now') {
      msg = 'Set to right now for you, ' + pet + '! Doing amazing with ' + m + '! ✨';
    } else if (triggerReason === 'subtype') {
      msg = 'Added "' + state.form.subType + '" — good girl, ' + pet + ', proud of your thoroughness! 🌸';
    } else if (triggerReason === 'note') {
      msg = 'Helpful care note added — you\'re taking wonderful care of ' + m + ', ' + pet + '! 📝💖';
    } else if (triggerReason === 'switch') {
      msg = 'Ready to log ' + (state.form.logType === 'URINE' ? 'urine output' : 'water intake') + ', ' + pet + ' — proud of you! 💕';
    }

    if (msg) triggerCompactWhisper('liveWhisperText', 'liveWhisperBox', msg);
  }

  function handleSaveFluidLog() {
    var pet = nextPetName();
    var m = getMomName();
    var amt = parseInt(document.getElementById('amountMlInput').value, 10);
    if (isNaN(amt) || amt <= 0) {
      triggerCompactWhisper('liveWhisperText', 'liveWhisperBox', 'Enter an amount above 0 ml, ' + pet + '! 💕');
      return;
    }

    var dateKey = document.getElementById('logDateInput').value || toLocalDateKey(new Date());
    var timeLabel = document.getElementById('logTimeInput').value || toLocalTimeLabel(new Date());
    var loggedAt = buildEpochFromDateAndTime(dateKey, timeLabel);
    var subType = state.form.subType || '';
    var note = document.getElementById('logNoteInput').value.trim();
    var logType = state.form.logType;

    var wasEdit = Boolean(state.form.editingId);
    var res = wasEdit
      ? CareDB.updateLog(state.form.editingId, logType, amt, loggedAt, dateKey, timeLabel, subType, note)
      : CareDB.addLog(logType, amt, loggedAt, dateKey, timeLabel, subType, note);

    if (res && res.ok) {
      state.activeDateKey = dateKey;
      document.getElementById('activeDatePicker').value = dateKey;
      document.getElementById('logNoteInput').value = '';
      resetEditMode();
      snapTimeToCurrentNow(false);
      refreshAllViews();

      var daily = res.daily || state.dailyData;
      var isExceeded = daily && daily.isLimitExceeded;

      launchHeartConfetti(10);

      if (logType === 'WATER' && isExceeded) {
        showFloatingToast(
          '⚠️💖',
          'Good girl for logging accurately, ' + pet + '!',
          '+' + formatNum(amt) + ' ml saved • Note: ' + m + ' is +' + formatNum(daily.exceededByMl) + ' ml over limit'
        );
      } else {
        showFloatingToast(
          logType === 'URINE' ? '🌼💖' : '💧💖',
          'Good girl, ' + pet + '! So proud of you!',
          (wasEdit ? 'Updated ' : 'Logged ') + formatNum(amt) + ' ml ' + (logType === 'URINE' ? 'Urine Output' : 'Water Intake') + ' at ' + format12Hour(timeLabel)
        );
      }
      switchTab('page-home');
    }
  }

  function startEditingLog(logId) {
    if (!state.dailyData || !state.dailyData.logs) return;
    var target = null;
    for (var i = 0; i < state.dailyData.logs.length; i++) {
      if (Number(state.dailyData.logs[i].id) === Number(logId)) {
        target = state.dailyData.logs[i];
        break;
      }
    }
    if (!target) return;

    CareDB.haptic();
    state.form.editingId = target.id;
    state.form.editingOriginalWaterMl = (target.logType === 'WATER') ? target.amountMl : 0;
    state.form.editingOriginalDateKey = target.dateKey;
    state.form.amountMl = target.amountMl;
    state.form.subType = target.subType || '';
    state.form.isTimeAutoNow = false;
    state.form.selectedOffsetTag = 'custom';

    document.getElementById('amountMlInput').value = target.amountMl;
    document.getElementById('amountSlider').value = Math.min(800, target.amountMl);
    document.getElementById('logDateInput').value = target.dateKey;
    document.getElementById('logTimeInput').value = target.timeLabel;
    document.getElementById('logNoteInput').value = target.note || '';
    document.getElementById('cancelEditBtn').style.display = 'inline-block';
    document.getElementById('recordFormTitle').textContent = '✏️ Edit Entry for ' + getMomName();

    setFormLogType(target.logType, false);
    syncTimePillsUI();
    switchTab('page-log');
    triggerCompactWhisper('liveWhisperText', 'liveWhisperBox',
      'Keeping the chart accurate — good girl, ' + nextPetName() + '! 💖');
  }

  function resetEditMode() {
    state.form.editingId = null;
    state.form.editingOriginalWaterMl = 0;
    state.form.editingOriginalDateKey = '';
    document.getElementById('cancelEditBtn').style.display = 'none';
    document.getElementById('recordFormTitle').innerHTML = '💖 Record <span class="mom-name-span">' + escapeHtml(getMomName()) + '</span>\'s Fluid';
    updateSaveButtonLabel();
  }

  function handleDeleteLog(logId) {
    CareDB.haptic();
    if (!confirm('Delete this entry from ' + getMomName() + '\'s timeline?')) return;
    var res = CareDB.deleteLog(logId, state.activeDateKey);
    if (res && res.ok) refreshAllViews();
  }

  // =========================================================================
  // 7B. GLOBAL DOCTOR'S NOTES (TOP BAR + RECORD SECTION, DATE AS REFERENCE)
  // =========================================================================
  function bindDoctorNotes() {
    var refDateEl = document.getElementById('docNoteRefDateInput');
    if (refDateEl && !refDateEl.value) {
      refDateEl.value = toLocalDateKey(new Date());
    }

    var topBar = document.getElementById('topDoctorNoteBar');
    if (topBar) {
      topBar.addEventListener('click', function () {
        CareDB.haptic();
        setFormLogType('DOCTOR', false);
        switchTab('page-log');
      });
    }

    var pinBtn = document.getElementById('docNotePinToggleBtn');
    if (pinBtn) {
      pinBtn.addEventListener('click', function () {
        CareDB.haptic();
        state.docNoteForm.isPinned = !state.docNoteForm.isPinned;
        syncDocNotePinButtonUI();
      });
    }

    document.getElementById('cancelDocNoteEditBtn').addEventListener('click', function () {
      CareDB.haptic();
      resetDoctorNoteEditMode();
    });

    document.getElementById('saveDoctorNoteBtn').addEventListener('click', function () {
      var titleEl = document.getElementById('docNoteTitleInput');
      var textEl = document.getElementById('docNoteTextInput');
      var dateEl = document.getElementById('docNoteRefDateInput');

      var title = titleEl.value.trim();
      var noteText = textEl.value.trim();
      var refDate = dateEl.value || toLocalDateKey(new Date());
      var refTime = toLocalTimeLabel(new Date());

      if (!noteText) {
        triggerCompactWhisper('liveWhisperText', 'liveWhisperBox',
          'Write the doctor\'s note or instruction first, ' + nextPetName() + '! 🩺');
        return;
      }

      var wasEdit = Boolean(state.docNoteForm.editingId);
      var res = wasEdit
        ? CareDB.updateDoctorNote(state.docNoteForm.editingId, title, noteText, refDate, refTime, state.docNoteForm.isPinned)
        : CareDB.addDoctorNote(title, noteText, refDate, refTime, state.docNoteForm.isPinned);

      if (res && res.ok) {
        titleEl.value = '';
        textEl.value = '';
        resetDoctorNoteEditMode();
        state.doctorNotes = res.notes || [];
        renderDoctorNotesUI();
        launchHeartConfetti(8);
        showFloatingToast(
          '🩺💖',
          (wasEdit ? 'Doctor\'s Note Updated, ' : 'Doctor\'s Note Saved, ') + nextPetName() + '!',
          'Ref Date: ' + refDate + ' • Visible across all days!'
        );
      }
    });
  }

  function syncDocNotePinButtonUI() {
    var pinBtn = document.getElementById('docNotePinToggleBtn');
    if (!pinBtn) return;
    pinBtn.classList.toggle('active', Boolean(state.docNoteForm.isPinned));
    pinBtn.textContent = state.docNoteForm.isPinned ? '📌 Pinned at Top' : '📌 Normal Note';
  }

  function resetDoctorNoteEditMode() {
    state.docNoteForm.editingId = null;
    state.docNoteForm.isPinned = true;
    syncDocNotePinButtonUI();
    document.getElementById('docNoteRefDateInput').value = toLocalDateKey(new Date());
    document.getElementById('saveDoctorNoteBtnLabel').textContent = 'Save Doctor\'s Note';
    document.getElementById('cancelDocNoteEditBtn').style.display = 'none';
  }

  function refreshDoctorNotes() {
    var res = CareDB.getDoctorNotes();
    if (res && res.ok) {
      state.doctorNotes = res.notes || [];
      renderDoctorNotesUI();
    }
  }

  function renderDoctorNotesUI() {
    var list = state.doctorNotes || [];
    var previewEl = document.getElementById('topDocBarPreview');
    var refBadgeEl = document.getElementById('topDocBarRefBadge');
    var countPillEl = document.getElementById('topDocBarCountPill');

    if (list.length === 0) {
      if (previewEl) previewEl.textContent = 'Tap to add doctor\'s instructions for ' + getMomName() + ' (always accessible)';
      if (refBadgeEl) refBadgeEl.textContent = '';
      if (countPillEl) countPillEl.textContent = '+ Note';
    } else {
      var top = list[0];
      var headline = top.title ? (top.title + ': ') : '';
      if (previewEl) previewEl.textContent = (top.isPinned ? '📌 ' : '') + headline + top.noteText;
      if (refBadgeEl) refBadgeEl.textContent = top.refDate ? ('• Ref: ' + top.refDate) : '';
      if (countPillEl) countPillEl.textContent = list.length + (list.length === 1 ? ' Note' : ' Notes');
    }

    var countSpan = document.getElementById('docNotesListCount');
    if (countSpan) countSpan.textContent = list.length;

    var container = document.getElementById('doctorNotesListContainer');
    if (!container) return;

    if (list.length === 0) {
      container.innerHTML =
        '<div class="empty-cute-state" style="padding:12px;">' +
        'No doctor\'s notes saved yet. Add instructions above — they stay visible regardless of which date you view! 🩺' +
        '</div>';
      return;
    }

    var html = '';
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      var pinCls = n.isPinned ? ' pinned' : '';
      var titleText = n.title ? escapeHtml(n.title) : 'Doctor\'s Instruction';
      var refLabel = n.refDate ? ('Ref Date: ' + escapeHtml(n.refDate)) : 'Reference Note';
      if (n.refTime) refLabel += ' (' + escapeHtml(format12Hour(n.refTime)) + ')';

      html +=
        '<div class="doc-note-card' + pinCls + '">' +
          '<div class="doc-note-head">' +
            '<div style="flex:1; min-width:0;">' +
              '<div class="doc-note-title">' + (n.isPinned ? '📌 ' : '🩺 ') + titleText + '</div>' +
              '<div class="doc-note-ref">📅 ' + refLabel + '</div>' +
            '</div>' +
            '<div class="log-actions">' +
              '<button type="button" class="icon-mini-btn pin-doc-btn" data-id="' + n.id + '" data-pin="' + (n.isPinned ? '1' : '0') + '" title="Pin/Unpin">' + (n.isPinned ? '📌' : '📍') + '</button>' +
              '<button type="button" class="icon-mini-btn edit-doc-btn" data-id="' + n.id + '" title="Edit">✏️</button>' +
              '<button type="button" class="icon-mini-btn del-doc-btn" data-id="' + n.id + '" title="Delete">🗑️</button>' +
            '</div>' +
          '</div>' +
          '<div class="doc-note-body">' + escapeHtml(n.noteText) + '</div>' +
        '</div>';
    }
    container.innerHTML = html;

    var pinBtns = container.querySelectorAll('.pin-doc-btn');
    for (var p = 0; p < pinBtns.length; p++) {
      pinBtns[p].addEventListener('click', function () {
        var id = Number(this.getAttribute('data-id'));
        var cur = this.getAttribute('data-pin') === '1';
        var res = CareDB.togglePinDoctorNote(id, !cur);
        if (res && res.ok) {
          state.doctorNotes = res.notes || [];
          renderDoctorNotesUI();
        }
      });
    }

    var editBtns = container.querySelectorAll('.edit-doc-btn');
    for (var e = 0; e < editBtns.length; e++) {
      editBtns[e].addEventListener('click', function () {
        var id = Number(this.getAttribute('data-id'));
        var found = null;
        for (var k = 0; k < (state.doctorNotes || []).length; k++) {
          if (Number(state.doctorNotes[k].id) === id) { found = state.doctorNotes[k]; break; }
        }
        if (!found) return;
        CareDB.haptic();
        state.docNoteForm.editingId = found.id;
        state.docNoteForm.isPinned = Boolean(found.isPinned);
        document.getElementById('docNoteTitleInput').value = found.title || '';
        document.getElementById('docNoteTextInput').value = found.noteText || '';
        document.getElementById('docNoteRefDateInput').value = found.refDate || toLocalDateKey(new Date());
        syncDocNotePinButtonUI();
        document.getElementById('saveDoctorNoteBtnLabel').textContent = 'Update Doctor\'s Note';
        document.getElementById('cancelDocNoteEditBtn').style.display = 'inline-flex';
      });
    }

    var delBtns = container.querySelectorAll('.del-doc-btn');
    for (var d = 0; d < delBtns.length; d++) {
      delBtns[d].addEventListener('click', function () {
        if (!confirm('Delete this Doctor\'s Note?')) return;
        var res = CareDB.deleteDoctorNote(Number(this.getAttribute('data-id')));
        if (res && res.ok) {
          state.doctorNotes = res.notes || [];
          renderDoctorNotesUI();
        }
      });
    }
  }

  // =========================================================================
  // 8. REMINDERS, STARTING-FROM-TIME INTERVALS & DISMISSIBLE BEEPER
  // =========================================================================
  function bindRemindersAndTimers() {
    // Global Dismiss Active Beeper Button (works on any screen!)
    document.getElementById('dismissActiveBeeperBtn').addEventListener('click', function () {
      CareDB.dismissBeeper();
      updateActiveBeeperBannerUI(false, '');
      showFloatingToast('🔇💖', 'Beeper Dismissed, ' + nextPetName() + '!', 'Alert silenced cleanly!');
    });

    // Beeper Sound Enable/Disable Toggle
    document.getElementById('beeperEnableSwitch').addEventListener('click', function () {
      var nextVal = !state.beeperEnabled;
      var res = CareDB.setBeeperEnabled(nextVal);
      if (res && res.ok) {
        state.beeperEnabled = nextVal;
        syncBeeperToggleUI();
        showFloatingToast(
          nextVal ? '🔊💖' : '🔇',
          nextVal ? ('Audible Beeper ON, ' + nextPetName() + '!') : 'Beeper Muted',
          nextVal ? 'Reminders & timers will beep until dismissed!' : 'Silent push notifications only'
        );
      }
    });

    document.getElementById('enableNotifPermBtn').addEventListener('click', function () {
      CareDB.requestNotifPermission();
    });

    document.getElementById('testPushNotifBtn').addEventListener('click', function () {
      var res = CareDB.sendTestPush();
      if (res && res.ok) {
        if (res.beeping) {
          updateActiveBeeperBannerUI(true, '🔔 Care Beeper Test');
        }
        showFloatingToast('🔊💖', 'Beeper Ringing, ' + nextPetName() + '!',
          res.beeping ? 'Tap "🔇 Dismiss" on the banner or push notification to stop!' : 'Push sent (beeper muted)');
      } else if (res && res.message) {
        showFloatingToast('🔔', 'Allow Notifications', res.message);
      }
    });

    // Quick Countdown Timer Presets (15m, 30m, 45m, 1h, 2h)
    var tBtns = document.querySelectorAll('.timer-quick-btn');
    for (var i = 0; i < tBtns.length; i++) {
      tBtns[i].addEventListener('click', function () {
        var mins = parseInt(this.getAttribute('data-mins'), 10) || 30;
        startCountdownMinutes(mins);
      });
    }

    document.getElementById('startCustomTimerBtn').addEventListener('click', function () {
      var inp = document.getElementById('customTimerMinsInput');
      var mins = parseInt(inp.value, 10);
      if (isNaN(mins) || mins <= 0) {
        showFloatingToast('⏱️', 'Pick Minutes, ' + nextPetName(), 'Enter minutes (e.g. 20) to start your countdown!');
        return;
      }
      inp.value = '';
      startCountdownMinutes(mins);
    });

    // Dedicated Quick "Every 2 Hours — Starting From Time" Box!
    var q2StartInput = document.getElementById('quick2HrStartTimeInput');
    function refreshQuick2HrHint() {
      document.getElementById('quick2HrScheduleHint').textContent =
        formatSchedulePreviewChain(q2StartInput.value || '08:00', 120);
    }
    q2StartInput.addEventListener('input', refreshQuick2HrHint);
    refreshQuick2HrHint();

    document.getElementById('addQuick2HrBtn').addEventListener('click', function () {
      var tVal = q2StartInput.value || '08:00';
      var parts = tVal.split(':');
      var sh = parseInt(parts[0], 10);
      var sm = parseInt(parts[1], 10);
      if (isNaN(sh)) sh = 8;
      if (isNaN(sm)) sm = 0;

      var title = 'Every 2-Hr Fluid & Output Check';
      var res = CareDB.addReminder(title, 'WATER', 'INTERVAL', sh, sm, 120);
      if (res && res.ok) {
        state.reminders = res.reminders || [];
        renderRemindersList();
        launchHeartConfetti(8);
        showFloatingToast(
          '🔁💖',
          '2-Hr Reminder Set, ' + nextPetName() + '!',
          'Every 2 hours starting from ' + format12Hour(pad2(sh) + ':' + pad2(sm))
        );
      }
    });

    // 1-Tap Daily Templates
    var tplBtns = document.querySelectorAll('.quick-rem-tpl');
    for (var j = 0; j < tplBtns.length; j++) {
      tplBtns[j].addEventListener('click', function () {
        var title = this.getAttribute('data-title');
        var cat = this.getAttribute('data-cat') || 'WATER';
        var mode = this.getAttribute('data-mode') || 'DAILY';
        var hr = parseInt(this.getAttribute('data-hr'), 10) || 8;
        var mn = parseInt(this.getAttribute('data-min'), 10) || 0;
        var iv = parseInt(this.getAttribute('data-int'), 10) || 120;

        var res = CareDB.addReminder(title, cat, mode, hr, mn, iv);
        if (res && res.ok) {
          state.reminders = res.reminders || [];
          renderRemindersList();
          showFloatingToast('⏰💖', 'Reminder Set, ' + nextPetName() + '!', '"' + title + '" beeper scheduled!');
        }
      });
    }

    // Custom Reminder Category Pills
    var catBtns = document.querySelectorAll('#remCategoryPills .subtype-pill');
    for (var c = 0; c < catBtns.length; c++) {
      catBtns[c].addEventListener('click', function () {
        CareDB.haptic();
        setReminderBuilderCategory(this.getAttribute('data-cat'));
      });
    }

    // Daily vs Interval Mode + Starting From Time Live Hint
    var dailyBtn = document.getElementById('remModeDailyBtn');
    var intBtn = document.getElementById('remModeIntervalBtn');
    var intSelect = document.getElementById('remIntervalSelect');
    var intStartInput = document.getElementById('remIntervalStartTimeInput');

    function refreshCustomIntervalHint() {
      var ivMins = parseInt(intSelect.value, 10) || 120;
      document.getElementById('customIntervalScheduleHint').textContent =
        formatSchedulePreviewChain(intStartInput.value || '08:00', ivMins);
    }
    intSelect.addEventListener('change', refreshCustomIntervalHint);
    intStartInput.addEventListener('input', refreshCustomIntervalHint);
    refreshCustomIntervalHint();

    dailyBtn.addEventListener('click', function () {
      CareDB.haptic();
      setReminderBuilderMode('DAILY');
    });

    intBtn.addEventListener('click', function () {
      CareDB.haptic();
      setReminderBuilderMode('INTERVAL');
      refreshCustomIntervalHint();
    });

    document.getElementById('cancelRemEditBtn').addEventListener('click', function () {
      CareDB.haptic();
      resetReminderEditMode();
    });

    document.getElementById('addReminderBtn').addEventListener('click', function () {
      var titleEl = document.getElementById('remTitleInput');
      var title = titleEl.value.trim();
      if (!title) {
        var defaultMap = {
          WATER: 'Give ' + getMomName() + ' Water Sip',
          URINE: 'Check ' + getMomName() + '\'s Urine Output',
          MEDS: getMomName() + '\'s Medicine & Sip',
          CHECK: 'Fluid Balance Care Check'
        };
        title = defaultMap[state.remBuilder.category] || 'Mom Care Check';
      }

      var rawTime = (state.remBuilder.mode === 'INTERVAL')
        ? (document.getElementById('remIntervalStartTimeInput').value || '08:00')
        : (document.getElementById('remTimeInput').value || '09:00');
      var tParts = rawTime.split(':');
      var hr = parseInt(tParts[0], 10);
      var mn = parseInt(tParts[1], 10);
      if (isNaN(hr)) hr = 8;
      if (isNaN(mn)) mn = 0;
      var iv = parseInt(document.getElementById('remIntervalSelect').value, 10) || 120;

      var wasEdit = Boolean(state.remBuilder.editingId);
      var res = wasEdit
        ? CareDB.updateReminder(state.remBuilder.editingId, title, state.remBuilder.category, state.remBuilder.mode, hr, mn, iv)
        : CareDB.addReminder(title, state.remBuilder.category, state.remBuilder.mode, hr, mn, iv);

      if (res && res.ok) {
        titleEl.value = '';
        resetReminderEditMode();
        state.reminders = res.reminders || [];
        renderRemindersList();
        launchHeartConfetti(8);
        var subMsg = (state.remBuilder.mode === 'INTERVAL')
          ? ('Starts from ' + format12Hour(pad2(hr) + ':' + pad2(mn)) + ' with dismissible beeper!')
          : ('Daily at ' + format12Hour(pad2(hr) + ':' + pad2(mn)) + ' with dismissible beeper!');
        showFloatingToast('🔔💖', (wasEdit ? 'Reminder Updated, ' : 'Reminder Saved, ') + nextPetName() + '!', subMsg);
      }
    });
  }

  function setReminderBuilderCategory(cat) {
    state.remBuilder.category = cat || 'WATER';
    var catBtns = document.querySelectorAll('#remCategoryPills .subtype-pill');
    for (var z = 0; z < catBtns.length; z++) {
      catBtns[z].classList.toggle('active', catBtns[z].getAttribute('data-cat') === state.remBuilder.category);
    }
  }

  function setReminderBuilderMode(mode) {
    var isInt = mode === 'INTERVAL';
    state.remBuilder.mode = isInt ? 'INTERVAL' : 'DAILY';
    document.getElementById('remModeDailyBtn').classList.toggle('active', !isInt);
    document.getElementById('remModeIntervalBtn').classList.toggle('active', isInt);
    document.getElementById('remDailyTimeBox').style.display = isInt ? 'none' : 'block';
    document.getElementById('remIntervalBox').style.display = isInt ? 'block' : 'none';
  }

  function startEditingReminder(remId) {
    var target = null;
    for (var i = 0; i < (state.reminders || []).length; i++) {
      if (Number(state.reminders[i].id) === Number(remId)) {
        target = state.reminders[i];
        break;
      }
    }
    if (!target) return;

    CareDB.haptic();
    state.remBuilder.editingId = target.id;
    document.getElementById('remTitleInput').value = target.title || '';
    setReminderBuilderCategory(target.category || 'WATER');
    setReminderBuilderMode(target.scheduleType || 'DAILY');

    var tFormatted = pad2(target.hourOfDay || 0) + ':' + pad2(target.minuteOfHour || 0);
    if (target.scheduleType === 'INTERVAL') {
      document.getElementById('remIntervalStartTimeInput').value = tFormatted;
      var sel = document.getElementById('remIntervalSelect');
      sel.value = String(target.intervalMinutes || 120);
      if (!sel.value) sel.value = '120';
      document.getElementById('customIntervalScheduleHint').textContent =
        formatSchedulePreviewChain(tFormatted, target.intervalMinutes || 120);
    } else {
      document.getElementById('remTimeInput').value = tFormatted;
    }

    document.getElementById('remFormCardTitle').textContent = '✏️ Edit Reminder Schedule';
    document.getElementById('cancelRemEditBtn').style.display = 'inline-block';
    document.getElementById('addReminderBtnLabel').textContent = '💖 Update Push Reminder';
    document.getElementById('customReminderFormBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function resetReminderEditMode() {
    state.remBuilder.editingId = null;
    document.getElementById('remFormCardTitle').textContent = '⏰ Daily & Interval Reminders';
    document.getElementById('cancelRemEditBtn').style.display = 'none';
    document.getElementById('addReminderBtnLabel').textContent = '🔔 Save Push Reminder';
  }

  function syncBeeperToggleUI() {
    var sw = document.getElementById('beeperEnableSwitch');
    if (sw) sw.classList.toggle('on', Boolean(state.beeperEnabled));
  }

  function updateActiveBeeperBannerUI(isBeeping, alertTitle) {
    state.isBeeping = Boolean(isBeeping);
    state.activeBeeperTitle = alertTitle || 'Mom Care Alert';
    var banner = document.getElementById('activeBeeperBanner');
    var titleEl = document.getElementById('activeBeeperTitle');
    if (!banner) return;
    if (state.isBeeping) {
      if (titleEl) titleEl.textContent = state.activeBeeperTitle;
      banner.classList.add('ringing');
    } else {
      banner.classList.remove('ringing');
    }
  }

  window.__onNativeBeeperState = function (payload) {
    if (!payload) return;
    updateActiveBeeperBannerUI(Boolean(payload.beeping), payload.title || '');
  };

  function startCountdownMinutes(mins) {
    var label = document.getElementById('timerLabelInput').value.trim() || ('Check ' + getMomName() + '\'s Care');
    var res = CareDB.startTimer(label, mins * 60);
    if (res && res.ok) {
      state.activeTimers = res.timers || [];
      renderActiveTimers();
      showFloatingToast('⏱️💖', mins + 'm Timer Started, ' + nextPetName() + '!',
        'You\'ll get a push alert even if the phone is locked!');
    }
  }

  function refreshRemindersAndTimersView() {
    var res = CareDB.getRemindersAndTimers();
    if (res && res.ok) {
      state.notifGranted = Boolean(res.notifGranted);
      if (typeof res.beeperEnabled === 'boolean') state.beeperEnabled = res.beeperEnabled;
      updateActiveBeeperBannerUI(Boolean(res.beeping), res.activeAlertTitle || '');
      syncBeeperToggleUI();
      state.reminders = res.reminders || [];
      state.activeTimers = res.timers || [];
      updateNotifPermissionStrip();
      renderActiveTimers();
      renderRemindersList();
    }
  }

  function updateNotifPermissionStrip() {
    var dot = document.getElementById('notifStatusDot');
    var txt = document.getElementById('notifStatusText');
    var btn = document.getElementById('enableNotifPermBtn');

    if (state.notifGranted) {
      dot.textContent = '🟢';
      txt.textContent = 'Push Notifications Active';
      btn.style.display = 'none';
    } else {
      dot.textContent = '🟠';
      txt.textContent = 'Notifications Blocked — Tap Allow';
      btn.style.display = 'inline-block';
    }
  }

  window.__onNotifPermissionChanged = function (granted) {
    state.notifGranted = Boolean(granted);
    updateNotifPermissionStrip();
  };

  function renderActiveTimers() {
    var box = document.getElementById('activeTimersContainer');
    var now = Date.now();
    var running = (state.activeTimers || []).filter(function (t) { return t.targetAt > now; });

    if (running.length === 0) {
      box.innerHTML = '';
      return;
    }

    var html = '';
    for (var i = 0; i < running.length; i++) {
      var t = running[i];
      var remSecs = Math.max(0, Math.ceil((t.targetAt - now) / 1000));
      html +=
        '<div class="active-timer-card" data-tid="' + t.id + '">' +
          '<div>' +
            '<div style="font-size:12px; font-weight:800; color:var(--text-main);">⏱️ ' + escapeHtml(t.label) + '</div>' +
            '<div class="timer-countdown-digits" data-target="' + t.targetAt + '">' + formatCountdown(remSecs) + '</div>' +
          '</div>' +
          '<button type="button" class="mini-action-pill cancel-timer-btn" data-id="' + t.id + '">✖ Cancel</button>' +
        '</div>';
    }
    box.innerHTML = html;

    var cBtns = box.querySelectorAll('.cancel-timer-btn');
    for (var j = 0; j < cBtns.length; j++) {
      cBtns[j].addEventListener('click', function () {
        var id = Number(this.getAttribute('data-id'));
        var res = CareDB.cancelTimer(id);
        if (res && res.ok) {
          state.activeTimers = res.timers || [];
          renderActiveTimers();
        }
      });
    }
  }

  function startActiveTimersCountdownTicker() {
    setInterval(function () {
      if (!state.activeTimers || state.activeTimers.length === 0) return;
      var now = Date.now();
      var digits = document.querySelectorAll('.timer-countdown-digits');
      var anyExpired = false;

      for (var i = 0; i < digits.length; i++) {
        var target = Number(digits[i].getAttribute('data-target'));
        var left = Math.ceil((target - now) / 1000);
        if (left <= 0) {
          anyExpired = true;
          digits[i].textContent = '00:00';
        } else {
          digits[i].textContent = formatCountdown(left);
        }
      }

      if (anyExpired) {
        var expiredLabel = (state.activeTimers[0] && state.activeTimers[0].label) ? state.activeTimers[0].label : 'Care Timer';
        state.activeTimers = state.activeTimers.filter(function (t) { return t.targetAt > now; });
        renderActiveTimers();
        if (!hasNativeSqlite) {
          BrowserWebBeeper.start('⏱️ ' + expiredLabel, state.beeperEnabled);
          showFloatingToast('⏱️💖', 'Timer Finished, ' + nextPetName() + '!', 'Tap "🔇 Dismiss" to silence beeper!');
        }
      }
    }, 1000);
  }

  function renderRemindersList() {
    var box = document.getElementById('remindersListContainer');
    var list = state.reminders || [];

    if (list.length === 0) {
      box.innerHTML =
        '<div class="empty-cute-state" style="padding:12px;">' +
        'No scheduled reminders yet — tap any quick preset above or add your own, ' + escapeHtml(PET_NAMES[0]) + '! 🔔' +
        '</div>';
      return;
    }

    var catIcons = { WATER: '💧', URINE: '🌼', MEDS: '💊', CHECK: '🩺' };
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var icon = catIcons[r.category] || '💧';
      var schedText = '';
      var startStr = format12Hour(pad2(r.hourOfDay) + ':' + pad2(r.minuteOfHour));
      var nextStr = r.enabled && r.nextTriggerAt ? (' • Next: ' + formatNextTriggerShort(r.nextTriggerAt)) : '';

      if (r.scheduleType === 'INTERVAL') {
        var hrs = Math.round((r.intervalMinutes || 120) / 60 * 10) / 10;
        var intLbl = hrs >= 1 ? (hrs + (hrs === 1 ? ' hr' : ' hrs')) : (r.intervalMinutes + 'm');
        schedText = '🔁 Every ' + intLbl + ' • From ' + startStr + nextStr;
      } else {
        schedText = '🕒 Daily at ' + startStr + nextStr;
      }

      html +=
        '<div class="reminder-item-card">' +
          '<div style="flex:1; min-width:0;">' +
            '<div style="font-size:13px; font-weight:800; color:var(--text-main);">' + icon + ' ' + escapeHtml(r.title) + '</div>' +
            '<div style="font-size:10.8px; font-weight:700; color:var(--text-muted); margin-top:2px;">' + escapeHtml(schedText) + '</div>' +
          '</div>' +
          '<div style="display:flex; align-items:center; gap:6px;">' +
            '<button type="button" class="rem-switch' + (r.enabled ? ' on' : '') + '" data-id="' + r.id + '" data-en="' + (r.enabled ? '1' : '0') + '">' +
              '<span class="rem-switch-knob"></span>' +
            '</button>' +
            '<button type="button" class="icon-mini-btn edit-rem-btn" data-id="' + r.id + '" title="Edit Schedule">✏️</button>' +
            '<button type="button" class="icon-mini-btn del-rem-btn" data-id="' + r.id + '" title="Delete">🗑️</button>' +
          '</div>' +
        '</div>';
    }
    box.innerHTML = html;

    var toggles = box.querySelectorAll('.rem-switch');
    for (var t = 0; t < toggles.length; t++) {
      toggles[t].addEventListener('click', function () {
        var id = Number(this.getAttribute('data-id'));
        var cur = this.getAttribute('data-en') === '1';
        var res = CareDB.toggleReminder(id, !cur);
        if (res && res.ok) {
          state.reminders = res.reminders || [];
          renderRemindersList();
        }
      });
    }

    var edits = box.querySelectorAll('.edit-rem-btn');
    for (var e = 0; e < edits.length; e++) {
      edits[e].addEventListener('click', function () {
        startEditingReminder(Number(this.getAttribute('data-id')));
      });
    }

    var dels = box.querySelectorAll('.del-rem-btn');
    for (var d = 0; d < dels.length; d++) {
      dels[d].addEventListener('click', function () {
        var id = Number(this.getAttribute('data-id'));
        var res = CareDB.deleteReminder(id);
        if (res && res.ok) {
          state.reminders = res.reminders || [];
          renderRemindersList();
        }
      });
    }
  }

  // =========================================================================
  // 9. GRAPHICAL CHARTS (DARK-MODE AWARE SVG + CLINICAL INSIGHT)
  // =========================================================================
  function updateChartMedicalInsight() {
    var el = document.getElementById('chartMedInsightText');
    if (!el) return;
    var d = state.dailyData;

    if (state.chartTipIdx === 0 && d && (d.waterTotalMl > 0 || d.urineTotalMl > 0)) {
      var ratio = d.waterTotalMl > 0 ? Math.round((d.urineTotalMl * 100) / d.waterTotalMl) : 0;
      var netStr = (d.netBalanceMl > 0 ? '+' : '') + formatNum(d.netBalanceMl) + ' ml';
      el.textContent =
        'Today\'s snapshot: Water In ' + formatNum(d.waterTotalMl) + ' ml vs. Urine Out ' + formatNum(d.urineTotalMl) +
        ' ml (Net ' + netStr + ', Output is ' + ratio + '% of Intake). Share this chart with ' + getMomName() + '\'s doctor during checkups.';
    } else {
      var tip = CHART_MEDICAL_TIPS[(state.chartTipIdx) % CHART_MEDICAL_TIPS.length];
      el.textContent = tip;
    }
  }

  function renderAllCharts() {
    var d = state.dailyData || CareDB.getDaily(state.activeDateKey).daily;
    if (!d) return;
    document.getElementById('chartMaxPill').textContent = 'Limit: ' + formatNum(d.maxWaterLimitMl) + ' ml';

    updateChartMedicalInsight();
    renderCumulativeWaterChart(d);
    renderTimeOfDayBarChart(d);
    renderWeeklyTrendChart();
    renderHistoryDaysList();
  }

  function chartColors() {
    var dark = isDarkMode();
    return {
      grid: dark ? '#3B274F' : '#F2D7E5',
      label: dark ? '#D5B4C7' : '#84536D',
      limitText: dark ? '#FF94BE' : '#D92B6B',
      dotBg: dark ? '#251832' : '#FFFFFF'
    };
  }

  function renderCumulativeWaterChart(d) {
    var box = document.getElementById('cumulativeChartBox');
    var col = chartColors();
    var maxLim = d.maxWaterLimitMl || getMaxLimit();
    var hourly = d.hourlyWater || new Array(24).fill(0);

    var cum = [];
    var running = 0;
    for (var h = 0; h < 24; h++) {
      running += (hourly[h] || 0);
      cum.push(running);
    }

    var peakY = Math.max(maxLim * 1.18, running * 1.12, 500);
    var W = 340, H = 170;
    var padL = 40, padR = 14, padT = 15, padB = 25;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    function xForHour(hr) { return padL + (hr / 23.0) * plotW; }
    function yForVal(val) { return padT + plotH - (Math.min(peakY, Math.max(0, val)) / peakY) * plotH; }

    var limitY = yForVal(maxLim);
    var linePts = [];
    var areaPts = ['M ' + xForHour(0).toFixed(1) + ' ' + (padT + plotH).toFixed(1)];
    for (var i = 0; i < 24; i++) {
      var px = xForHour(i).toFixed(1);
      var py = yForVal(cum[i]).toFixed(1);
      linePts.push(px + ',' + py);
      areaPts.push('L ' + px + ' ' + py);
    }
    areaPts.push('L ' + xForHour(23).toFixed(1) + ' ' + (padT + plotH).toFixed(1) + ' Z');

    var isOver = running > maxLim;
    var strokeColor = isOver ? '#FB7185' : '#38BDF8';

    var svg =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="170">' +
        '<defs>' +
          '<linearGradient id="cumAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="' + (isOver ? '#F43F5E' : '#38BDF8') + '" stop-opacity="0.48" />' +
            '<stop offset="100%" stop-color="' + (isOver ? '#F43F5E' : '#38BDF8') + '" stop-opacity="0.03" />' +
          '</linearGradient>' +
        '</defs>';

    if (limitY > padT + 4) {
      svg += '<rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + (limitY - padT).toFixed(1) + '" fill="rgba(244,63,94,0.10)" rx="4" />';
    }

    var steps = [0, Math.round(maxLim / 2), maxLim];
    for (var s = 0; s < steps.length; s++) {
      var gy = yForVal(steps[s]).toFixed(1);
      var isLim = (steps[s] === maxLim);
      svg += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" ' +
             'stroke="' + (isLim ? '#FF5E9C' : col.grid) + '" stroke-width="' + (isLim ? '2' : '1') + '" ' +
             (isLim ? 'stroke-dasharray="5,3"' : '') + ' />';
      svg += '<text x="' + (padL - 5) + '" y="' + (Number(gy) + 3.5) + '" text-anchor="end" font-size="9.5" font-weight="700" fill="' + (isLim ? col.limitText : col.label) + '">' + steps[s] + '</text>';
    }

    svg += '<path d="' + areaPts.join(' ') + '" fill="url(#cumAreaGrad)" />';
    svg += '<polyline fill="none" stroke="' + strokeColor + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="' + linePts.join(' ') + '" />';

    for (var h2 = 0; h2 < 24; h2++) {
      if ((hourly[h2] || 0) > 0) {
        var cx = xForHour(h2).toFixed(1);
        var cy = yForVal(cum[h2]).toFixed(1);
        var dotCol = cum[h2] > maxLim ? '#FB7185' : '#38BDF8';
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="3.8" fill="' + col.dotBg + '" stroke="' + dotCol + '" stroke-width="2.3" />';
      }
    }

    var xTicks = [{ h: 0, lbl: '12a' }, { h: 6, lbl: '6a' }, { h: 12, lbl: '12p' }, { h: 18, lbl: '6p' }, { h: 23, lbl: '11p' }];
    for (var t = 0; t < xTicks.length; t++) {
      svg += '<text x="' + xForHour(xTicks[t].h).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="9.2" font-weight="700" fill="' + col.label + '">' + xTicks[t].lbl + '</text>';
    }

    svg += '</svg>';
    box.innerHTML = svg;
  }

  function renderTimeOfDayBarChart(d) {
    var box = document.getElementById('hourlyBarChartBox');
    var col = chartColors();
    var hw = d.hourlyWater || new Array(24).fill(0);
    var hu = d.hourlyUrine || new Array(24).fill(0);

    var blocks = [
      { label: 'Early', range: [0, 3] },
      { label: 'Morning', range: [4, 7] },
      { label: 'Midday', range: [8, 11] },
      { label: 'Afternoon', range: [12, 15] },
      { label: 'Evening', range: [16, 19] },
      { label: 'Night', range: [20, 23] }
    ];

    var maxBlockVal = 200;
    blocks.forEach(function (b) {
      var wSum = 0, uSum = 0;
      for (var h = b.range[0]; h <= b.range[1]; h++) {
        wSum += (hw[h] || 0);
        uSum += (hu[h] || 0);
      }
      b.water = wSum;
      b.urine = uSum;
      if (wSum > maxBlockVal) maxBlockVal = wSum;
      if (uSum > maxBlockVal) maxBlockVal = uSum;
    });
    maxBlockVal = Math.ceil(maxBlockVal * 1.18 / 50) * 50;

    var W = 340, H = 170;
    var padL = 34, padR = 10, padT = 16, padB = 26;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var slotW = plotW / blocks.length;

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="170">';

    for (var g = 0; g <= 2; g++) {
      var val = Math.round((maxBlockVal * g) / 2);
      var gy = (padT + plotH - (g / 2.0) * plotH).toFixed(1);
      svg += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="' + col.grid + '" stroke-width="1" />';
      svg += '<text x="' + (padL - 4) + '" y="' + (Number(gy) + 3.5) + '" text-anchor="end" font-size="9" font-weight="700" fill="' + col.label + '">' + val + '</text>';
    }

    for (var i = 0; i < blocks.length; i++) {
      var blk = blocks[i];
      var centerX = padL + i * slotW + slotW / 2;
      var barW = 13;
      var wH = (blk.water / maxBlockVal) * plotH;
      var uH = (blk.urine / maxBlockVal) * plotH;
      var wY = padT + plotH - wH;
      var uY = padT + plotH - uH;

      svg += '<rect x="' + (centerX - barW - 1.5).toFixed(1) + '" y="' + wY.toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, wH).toFixed(1) + '" rx="4" fill="#38BDF8" />';
      if (blk.water > 0) {
        svg += '<text x="' + (centerX - barW / 2 - 1.5).toFixed(1) + '" y="' + (wY - 3).toFixed(1) + '" text-anchor="middle" font-size="8" font-weight="800" fill="#38BDF8">' + blk.water + '</text>';
      }

      svg += '<rect x="' + (centerX + 1.5).toFixed(1) + '" y="' + uY.toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, uH).toFixed(1) + '" rx="4" fill="#F59E0B" />';
      if (blk.urine > 0) {
        svg += '<text x="' + (centerX + barW / 2 + 1.5).toFixed(1) + '" y="' + (uY - 3).toFixed(1) + '" text-anchor="middle" font-size="8" font-weight="800" fill="#FBBF24">' + blk.urine + '</text>';
      }

      svg += '<text x="' + centerX.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="8.8" font-weight="700" fill="' + col.label + '">' + blk.label + '</text>';
    }

    svg += '</svg>';
    box.innerHTML = svg;
  }

  function renderWeeklyTrendChart() {
    var box = document.getElementById('weeklyChartBox');
    var col = chartColors();
    var anchor = parseDateKeyToLocal(state.activeDateKey);
    var keys = [];
    for (var offset = 6; offset >= 0; offset--) {
      var d = new Date(anchor.getTime());
      d.setDate(d.getDate() - offset);
      keys.push(toLocalDateKey(d));
    }

    var res = CareDB.getMultiDay(keys);
    var days = (res && res.ok && res.days) ? res.days : [];
    var maxLim = getMaxLimit();

    var peak = Math.max(maxLim * 1.15, 500);
    days.forEach(function (dy) {
      if (dy.waterTotalMl * 1.12 > peak) peak = dy.waterTotalMl * 1.12;
      if (dy.urineTotalMl * 1.12 > peak) peak = dy.urineTotalMl * 1.12;
    });

    var W = 340, H = 170;
    var padL = 38, padR = 10, padT = 15, padB = 26;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var slotW = plotW / 7;
    var limY = padT + plotH - (maxLim / peak) * plotH;
    var dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="170">';
    svg += '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH) + '" stroke="' + col.grid + '" stroke-width="1.2" />';
    svg += '<line x1="' + padL + '" y1="' + limY.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + limY.toFixed(1) + '" stroke="#FF5E9C" stroke-width="1.8" stroke-dasharray="4,3" />';
    svg += '<text x="' + (padL - 4) + '" y="' + (limY + 3).toFixed(1) + '" text-anchor="end" font-size="8.8" font-weight="800" fill="' + col.limitText + '">' + maxLim + '</text>';

    for (var i = 0; i < days.length; i++) {
      var item = days[i];
      var dt = parseDateKeyToLocal(item.dateKey);
      var lbl = dayNames[dt.getDay()] + ' ' + dt.getDate();
      var cx = padL + i * slotW + slotW / 2;
      var bw = 11;
      var wH = (item.waterTotalMl / peak) * plotH;
      var uH = (item.urineTotalMl / peak) * plotH;
      var wFill = item.waterTotalMl > maxLim ? '#FB7185' : '#38BDF8';

      svg += '<rect x="' + (cx - bw - 1).toFixed(1) + '" y="' + (padT + plotH - wH).toFixed(1) + '" width="' + bw + '" height="' + Math.max(2, wH).toFixed(1) + '" rx="3.5" fill="' + wFill + '" />';
      svg += '<rect x="' + (cx + 1).toFixed(1) + '" y="' + (padT + plotH - uH).toFixed(1) + '" width="' + bw + '" height="' + Math.max(2, uH).toFixed(1) + '" rx="3.5" fill="#F59E0B" />';

      var isSel = item.dateKey === state.activeDateKey;
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="8.4" font-weight="' + (isSel ? '900' : '700') + '" fill="' + (isSel ? col.limitText : col.label) + '">' + lbl + '</text>';
    }

    svg += '</svg>';
    box.innerHTML = svg;
  }

  function renderHistoryDaysList() {
    var container = document.getElementById('historyDaysContainer');
    var res = CareDB.getHistoryDays(30);
    var days = (res && res.ok && res.days) ? res.days : [];

    if (days.length === 0) {
      container.innerHTML = '<div class="empty-cute-state" style="padding:10px;">Recorded days will appear here automatically 💖</div>';
      return;
    }

    var html = '';
    for (var i = 0; i < days.length; i++) {
      var dy = days[i];
      var badge = dy.isExceeded
        ? '<span style="color:var(--exceed-deep); font-weight:800; font-size:10.8px;">⚠️ Over</span>'
        : '<span style="color:var(--water-deep); font-weight:800; font-size:10.8px;">✨ Safe</span>';
      html +=
        '<div class="history-day-item" data-date="' + escapeHtml(dy.dateKey) + '">' +
          '<div>' +
            '<div style="font-weight:800; font-size:13px;">📅 ' + escapeHtml(formatFriendlyDate(dy.dateKey)) + '</div>' +
            '<div style="font-size:11.2px; color:var(--text-muted); font-weight:700; margin-top:2px;">' +
              '💧 ' + formatNum(dy.waterTotalMl) + ' ml • 🌼 ' + formatNum(dy.urineTotalMl) + ' ml (' + dy.entryCount + ')' +
            '</div>' +
          '</div>' +
          '<div>' + badge + ' ▶</div>' +
        '</div>';
    }
    container.innerHTML = html;

    var items = container.querySelectorAll('.history-day-item');
    for (var j = 0; j < items.length; j++) {
      items[j].addEventListener('click', function () {
        CareDB.haptic();
        setActiveDateKey(this.getAttribute('data-date'));
        switchTab('page-home');
      });
    }
  }

  // =========================================================================
  // 10. SETTINGS (DARK / LIGHT MODE, LIMIT, NAMES) & CLOUD BACKUP
  // =========================================================================
  function bindSettingsAndVault() {
    document.getElementById('setLightModeBtn').addEventListener('click', function () {
      CareDB.haptic();
      applyDarkMode(false, true);
      triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Bright cute Light Mode active, ' + nextPetName() + '! ☀️💖');
    });

    document.getElementById('setDarkModeBtn').addEventListener('click', function () {
      CareDB.haptic();
      applyDarkMode(true, true);
      triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Soft Velvet Dark Mode active — gentle on your eyes at night, ' + nextPetName() + '! 🌙💖');
    });

    document.getElementById('setMaxLimitInput').addEventListener('input', function () {
      var val = parseInt(this.value, 10) || 1500;
      triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Setting ' + getMomName() + '\'s water limit to ' + formatNum(val) + ' ml — good girl, ' + nextPetName() + '! 💖');
    });

    document.getElementById('setGirlNameInput').addEventListener('input', function () {
      triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Proud of my good girl, ' + nextPetName() + ' — always! 💕');
    });

    document.getElementById('setMomNameInput').addEventListener('input', function () {
      triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Taking such loving care of Mom, ' + nextPetName() + '! 🌸');
    });

    var themePills = document.querySelectorAll('.theme-pill');
    for (var i = 0; i < themePills.length; i++) {
      themePills[i].addEventListener('click', function () {
        CareDB.haptic();
        var th = this.getAttribute('data-theme');
        state.settings.theme_style = th;
        applyAccentTheme(th);
        CareDB.saveSettings({ theme_style: th });
        triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
          'Cute color accent updated, ' + nextPetName() + '! 🎨💖');
      });
    }

    var provCards = document.querySelectorAll('.provider-option');
    for (var p = 0; p < provCards.length; p++) {
      provCards[p].addEventListener('click', function () {
        CareDB.haptic();
        var chosen = this.getAttribute('data-provider');
        state.settings.cloud_provider = chosen;
        for (var k = 0; k < provCards.length; k++) {
          provCards[k].classList.toggle('selected', provCards[k].getAttribute('data-provider') === chosen);
        }
        CareDB.saveSettings({ cloud_provider: chosen });
        triggerCompactWhisper('settingsWhisperText', 'settingsWhisperBox',
          'Cloud sync slot saved in SQLite, ' + nextPetName() + '! ☁️');
      });
    }

    document.getElementById('saveSettingsBtn').addEventListener('click', function () {
      var maxVal = Math.max(200, parseInt(document.getElementById('setMaxLimitInput').value, 10) || 1500);
      var gName = document.getElementById('setGirlNameInput').value.trim() || 'Sandi';
      var mName = document.getElementById('setMomNameInput').value.trim() || 'Mom';
      var lNote = document.getElementById('setLoveNoteInput').value.trim();

      var res = CareDB.saveSettings({
        max_water_limit_ml: String(maxVal),
        girl_name: gName,
        mom_name: mName,
        theme_style: state.settings.theme_style || 'sakura_rose',
        dark_mode: isDarkMode() ? 'true' : 'false',
        custom_love_note: lNote
      });

      if (res && res.ok) {
        state.settings = res.data;
        syncPersonalizedText();
        refreshAllViews();
        launchHeartConfetti(10);
        showFloatingToast('✨💖', 'Saved, ' + nextPetName() + '!',
          mName + '\'s ' + formatNum(maxVal) + ' ml limit & settings stored safely!');
      }
    });

    document.getElementById('testCloudSyncBtn').addEventListener('click', function () {
      var res = CareDB.triggerCloudSync();
      showFloatingToast('☁️🛡️', 'Cloud Slot Pre-Wired', res.message || 'Ready for future live cloud sync!');
    });

    document.getElementById('exportBackupBtn').addEventListener('click', function () {
      var fileName = 'Sandi_Mom_Care_Backup_' + toLocalDateKey(new Date()) + '.json';
      if (hasNativeSqlite && window.AndroidCare.exportBackupFileToDevice) {
        window.AndroidCare.exportBackupFileToDevice(fileName);
      } else {
        var blob = new Blob([BrowserFallbackStore.exportJson()], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        showFloatingToast('💾💖', 'Backup Saved, ' + nextPetName() + '!', fileName);
      }
    });

    document.getElementById('importBackupBtn').addEventListener('click', function () {
      if (hasNativeSqlite && window.AndroidCare.importBackupFileFromDevice) {
        window.AndroidCare.importBackupFileFromDevice();
      } else {
        var inp = document.createElement('input');
        inp.type = 'file';
        inp.accept = '.json,application/json';
        inp.onchange = function (ev) {
          var f = ev.target.files && ev.target.files[0];
          if (!f) return;
          var reader = new FileReader();
          reader.onload = function () {
            try {
              var cnt = BrowserFallbackStore.importJson(reader.result);
              var s = CareDB.getSettings();
              if (s.ok) state.settings = s.data;
              applyDarkMode(isDarkMode(), false);
              syncPersonalizedText();
              refreshAllViews();
              refreshDoctorNotes();
              showFloatingToast('📂💖', 'Backup Restored, ' + nextPetName() + '!', cnt + ' logs loaded safely');
            } catch (err) {
              alert('Please choose a valid Care JSON backup file.');
            }
          };
          reader.readAsText(f);
        };
        inp.click();
      }
    });

    document.getElementById('shareDailyReportBtn').addEventListener('click', function () {
      shareCurrentDaySummary();
    });
  }

  function refreshVaultStatus() {
    var st = CareDB.getCloudStatus();
    if (st && st.ok && st.status) {
      document.getElementById('vaultTotalRecords').textContent = formatNum(st.status.totalRecords || 0);
      document.getElementById('unsyncedCountSpan').textContent = formatNum(st.status.unsyncedRecords || 0);
      if (st.status.lastLocalBackup) {
        var dt = new Date(parseInt(st.status.lastLocalBackup, 10));
        if (!isNaN(dt.getTime())) {
          document.getElementById('lastBackupStatusLine').textContent =
            'Last Backup Saved: ' + toLocalDateKey(dt) + ' at ' + format12Hour(toLocalTimeLabel(dt)) + ' 💖';
        }
      }
    }
  }

  function shareCurrentDaySummary() {
    var d = state.dailyData;
    if (!d) return;
    var m = getMomName();
    var lines = [];
    lines.push('💖 ' + m + '\'s Daily Fluid Care Report (' + d.dateKey + ')');
    lines.push('──────────────────────');
    lines.push('💧 Water Intake: ' + formatNum(d.waterTotalMl) + ' ml / ' + formatNum(d.maxWaterLimitMl) + ' ml max (' + Math.round(d.limitPercentage) + '%)');
    if (d.isLimitExceeded) {
      lines.push('⚠️ Exceeded daily water limit by +' + formatNum(d.exceededByMl) + ' ml');
    }
    lines.push('🌼 Urine Output: ' + formatNum(d.urineTotalMl) + ' ml');
    lines.push('⚖️ Net Balance: ' + (d.netBalanceMl > 0 ? '+' : '') + formatNum(d.netBalanceMl) + ' ml');
    lines.push('──────────────────────');
    var logs = d.logs || [];
    for (var i = 0; i < logs.length; i++) {
      var l = logs[i];
      var kind = l.logType === 'URINE' ? '🌼 Urine Out' : '💧 Water In';
      var extra = l.subType ? (' (' + l.subType + ')') : '';
      var nt = l.note ? (' - ' + l.note) : '';
      lines.push('• ' + format12Hour(l.timeLabel) + ': ' + kind + ' ' + l.amountMl + ' ml' + extra + nt);
    }

    var reportText = lines.join('\n');
    if (hasNativeSqlite && window.AndroidCare.shareCareReport) {
      window.AndroidCare.shareCareReport(m + ' Fluid Report - ' + d.dateKey, reportText);
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(reportText);
      showFloatingToast('📋💖', 'Report Copied, ' + nextPetName() + '!', 'Ready to paste for ' + m + '\'s doctor!');
    }
  }

  window.__onNativeBackupEvent = function (payload) {
    var s = CareDB.getSettings();
    if (s && s.ok) state.settings = s.data;
    applyDarkMode(isDarkMode(), false);
    syncPersonalizedText();
    refreshAllViews();
    refreshDoctorNotes();
    if (payload && payload.message) {
      showFloatingToast(payload.ok ? '💾💖' : '🌸', payload.ok ? ('Good girl, ' + nextPetName() + '!') : 'Backup Info', payload.message);
    }
  };

  // =========================================================================
  // 11. MODALS (QUICK MAX LIMIT & ON-DEMAND 💌 LOVE NOTE) & BACK BUTTON
  // =========================================================================
  function bindModals() {
    var modalLimitInput = document.getElementById('modalLimitInput');
    document.getElementById('openLimitModalBtn').addEventListener('click', function () {
      CareDB.haptic();
      modalLimitInput.value = getMaxLimit();
      document.getElementById('limitModal').classList.add('open');
    });

    document.getElementById('closeLimitModalBtn').addEventListener('click', function () {
      CareDB.haptic();
      document.getElementById('limitModal').classList.remove('open');
    });

    document.getElementById('limitMinusBtn').addEventListener('click', function () {
      CareDB.haptic();
      modalLimitInput.value = Math.max(200, (parseInt(modalLimitInput.value, 10) || 1500) - 100);
    });

    document.getElementById('limitPlusBtn').addEventListener('click', function () {
      CareDB.haptic();
      modalLimitInput.value = Math.min(6000, (parseInt(modalLimitInput.value, 10) || 1500) + 100);
    });

    var limPresets = document.querySelectorAll('.limit-preset-btn');
    for (var i = 0; i < limPresets.length; i++) {
      limPresets[i].addEventListener('click', function () {
        CareDB.haptic();
        modalLimitInput.value = this.getAttribute('data-limit');
      });
    }

    document.getElementById('saveModalLimitBtn').addEventListener('click', function () {
      var newLim = Math.max(200, parseInt(modalLimitInput.value, 10) || 1500);
      var res = CareDB.saveSettings({ max_water_limit_ml: String(newLim) });
      if (res && res.ok) {
        state.settings = res.data;
        document.getElementById('setMaxLimitInput').value = newLim;
        document.getElementById('limitModal').classList.remove('open');
        refreshAllViews();
        launchHeartConfetti(8);
        showFloatingToast('💧💖', 'Limit Updated, ' + nextPetName() + '!',
          getMomName() + '\'s max water limit set to ' + formatNum(newLim) + ' ml');
      }
    });

    // Optional On-Demand Love Letter Modal
    document.getElementById('openLoveLetterBtn').addEventListener('click', function () {
      CareDB.haptic();
      launchHeartConfetti(10);
      showNextLoveLetter(false);
      document.getElementById('loveModal').classList.add('open');
    });

    document.getElementById('nextLoveNoteBtn').addEventListener('click', function () {
      CareDB.haptic();
      showNextLoveLetter(true);
    });

    document.getElementById('closeLoveModalBtn').addEventListener('click', function () {
      CareDB.haptic();
      document.getElementById('loveModal').classList.remove('open');
    });
  }

  function showNextLoveLetter(advance) {
    var notes = getRomanticLetters();
    if (advance) state.loveNoteIndex = (state.loveNoteIndex + 1) % notes.length;
    var pet = PET_NAMES[state.loveNoteIndex % PET_NAMES.length];
    document.getElementById('loveModalHeadline').textContent = 'For ' + pet + ' 💖';
    document.getElementById('loveModalMessage').textContent = notes[state.loveNoteIndex % notes.length];
  }

  function launchHeartConfetti(count) {
    var layer = document.getElementById('confettiLayer');
    if (!layer) return;
    var symbols = ['💖', '💕', '🌸', '✨', '💗'];
    var total = count || 10;
    for (var i = 0; i < total; i++) {
      var span = document.createElement('span');
      span.className = 'floating-heart';
      span.textContent = symbols[i % symbols.length];
      span.style.left = (10 + Math.random() * 80).toFixed(1) + '%';
      span.style.animationDelay = (Math.random() * 0.25).toFixed(2) + 's';
      layer.appendChild(span);
      (function (el) {
        setTimeout(function () {
          if (el && el.parentNode) el.parentNode.removeChild(el);
        }, 1600);
      })(span);
    }
  }

  // =========================================================================
  // 12. SPLASH SCREEN & "I MISS U PUPUU" RUNAWAY WELCOME CARD
  // =========================================================================
  var RUNAWAY_TEASES = [
    'Hehe too slow Pupuu! 😜💨',
    'Nope! You cannot press that! 😂',
    'Stop pretending Pupuu, u missed me! 🥺💖',
    'Can\'t catch me! Tap the pink button! 🏃‍♂️💨',
    'Nice try Bunny! Admit u missed Manika! 💕'
  ];
  var dodgeCount = 0;
  var browserHiddenAt = 0;

  function bindSplashAndPupuuWelcome() {
    var splash = document.getElementById('appSplashScreen');
    var missedBtn = document.getElementById('missedYouTooBtn');
    var runawayBtn = document.getElementById('runawayDontCareBtn');

    // Update time-of-day badge immediately
    updatePupuuTimeBadge();

    // Smooth splash screen transition -> opens Pupuu Greeting Card (unless an active alarm beeper is ringing!)
    setTimeout(function () {
      if (splash) splash.classList.add('hidden');
      if (!state.isBeeping) {
        openPupuuWelcomeModal();
      }
    }, 1250);

    // Only "I missed u too Manika" can close the greeting!
    missedBtn.addEventListener('click', function () {
      CareDB.haptic();
      document.getElementById('pupuuWelcomeModal').classList.remove('open');
      resetRunawayButtonPosition();
      syncPersonalizedText();
      launchHeartConfetti(16);
      showFloatingToast('🥺💖', 'I missed u even more, Pupuu!', 'Love u endlessly — Yours, Samare 💕');
    });

    // Make "I don't care" 100% UNPRESSABLE — runs away on touch, pointer, hover, focus, or click!
    function blockAndRunAway(ev) {
      if (ev) {
        if (ev.cancelable) ev.preventDefault();
        ev.stopPropagation();
      }
      var px = 0, py = 0;
      if (ev && ev.touches && ev.touches.length > 0) {
        px = ev.touches[0].clientX;
        py = ev.touches[0].clientY;
      } else if (ev && typeof ev.clientX === 'number') {
        px = ev.clientX;
        py = ev.clientY;
      }
      evadeDontCareButton(px, py);
      return false;
    }

    runawayBtn.addEventListener('touchstart', blockAndRunAway, { passive: false });
    runawayBtn.addEventListener('pointerdown', blockAndRunAway);
    runawayBtn.addEventListener('mouseenter', blockAndRunAway);
    runawayBtn.addEventListener('mouseover', blockAndRunAway);
    runawayBtn.addEventListener('click', blockAndRunAway);
    runawayBtn.addEventListener('focus', function () {
      this.blur();
      evadeDontCareButton(0, 0);
    });

    // Re-trigger when returning to app in browser preview as well
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        browserHiddenAt = Date.now();
      } else if (!hasNativeSqlite && browserHiddenAt > 0 && (Date.now() - browserHiddenAt) >= 5000) {
        openPupuuWelcomeModal();
      }
    });
  }

  function updatePupuuTimeBadge() {
    var tod = getTimeOfDayGreeting();
    var badge = document.getElementById('pupuuTodBadge');
    if (badge) {
      badge.textContent = tod.icon + ' ' + tod.text + '!';
    }
  }

  function resetRunawayButtonPosition() {
    dodgeCount = 0;
    var btn = document.getElementById('runawayDontCareBtn');
    var slot = document.getElementById('runawayHomeSlot');
    var missedBtn = document.getElementById('missedYouTooBtn');
    var sub = document.getElementById('pupuuTeaseSub');
    if (btn) {
      if (slot && btn.parentNode !== slot) {
        slot.appendChild(btn);
      }
      btn.style.position = 'static';
      btn.style.left = '';
      btn.style.top = '';
      btn.style.zIndex = '';
      btn.textContent = '😒 I don\'t care';
    }
    if (missedBtn) {
      missedBtn.style.transform = 'scale(1)';
    }
    if (sub) {
      sub.textContent = '— Yours, Samare 💕';
    }
  }

  function openPupuuWelcomeModal() {
    syncPersonalizedText();
    updatePupuuTimeBadge();
    resetRunawayButtonPosition();
    var modal = document.getElementById('pupuuWelcomeModal');
    if (modal) modal.classList.add('open');
  }

  function evadeDontCareButton(pointerX, pointerY) {
    CareDB.haptic();
    var btn = document.getElementById('runawayDontCareBtn');
    var missedBtn = document.getElementById('missedYouTooBtn');
    var sub = document.getElementById('pupuuTeaseSub');
    if (!btn) return;

    var vw = Math.max(window.innerWidth || 360, 300);
    var vh = Math.max(window.innerHeight || 640, 480);
    var bw = btn.offsetWidth || 136;
    var bh = btn.offsetHeight || 42;

    var marginX = 20;
    var marginTop = 36;
    var marginBottom = 42;
    var maxX = Math.max(marginX + 10, vw - bw - marginX);
    var maxY = Math.max(marginTop + 10, vh - bh - marginBottom);

    var safeRect = missedBtn ? missedBtn.getBoundingClientRect() : null;
    var curRect = btn.getBoundingClientRect();

    var bestX = marginX;
    var bestY = marginTop;
    var bestScore = -1;

    for (var attempt = 0; attempt < 28; attempt++) {
      var candX = marginX + Math.random() * (maxX - marginX);
      var candY = marginTop + Math.random() * (maxY - marginTop);

      // Never cover the "I missed u too Manika" button!
      if (safeRect) {
        var pad = 20;
        var overlapsMissed =
          (candX + bw > safeRect.left - pad) &&
          (candX < safeRect.right + pad) &&
          (candY + bh > safeRect.top - pad) &&
          (candY < safeRect.bottom + pad);
        if (overlapsMissed) continue;
      }

      var centerX = candX + bw / 2;
      var centerY = candY + bh / 2;
      var distFromFinger = Math.hypot(centerX - (pointerX || vw / 2), centerY - (pointerY || vh / 2));
      var distFromPrev = Math.hypot(candX - curRect.left, candY - curRect.top);
      var score = Math.min(distFromFinger, 220) + Math.min(distFromPrev, 180);

      if (score > bestScore) {
        bestScore = score;
        bestX = candX;
        bestY = candY;
      }
    }

    if (btn.parentNode !== document.body) {
      document.body.appendChild(btn);
    }
    btn.style.position = 'fixed';
    btn.style.zIndex = '230';
    btn.style.left = Math.round(bestX) + 'px';
    btn.style.top = Math.round(bestY) + 'px';

    if (sub) {
      sub.textContent = RUNAWAY_TEASES[dodgeCount % RUNAWAY_TEASES.length];
    }
    var btnLabels = ['😒 I don\'t care', '🏃‍♂️ Too slow!', '😜 Nope!', '🙈 Can\'t touch!', '😒 I don\'t care'];
    btn.textContent = btnLabels[(dodgeCount + 1) % btnLabels.length];

    dodgeCount++;
    if (missedBtn) {
      var grow = Math.min(1.07, 1 + dodgeCount * 0.015);
      missedBtn.style.transform = 'scale(' + grow.toFixed(3) + ')';
    }
  }

  // Native Android hook called whenever she re-opens the app from background!
  window.__onAppReopened = function () {
    var splash = document.getElementById('appSplashScreen');
    if (splash) splash.classList.add('hidden');
    openPupuuWelcomeModal();
  };

  window.__handleBackPress = function () {
    var pupuuModal = document.getElementById('pupuuWelcomeModal');
    if (pupuuModal && pupuuModal.classList.contains('open')) {
      CareDB.haptic();
      var card = document.getElementById('pupuuWelcomeCard');
      var sub = document.getElementById('pupuuTeaseSub');
      if (sub) sub.textContent = 'Hehe no escaping! Tap "I missed u too Manika" 💖';
      if (card) {
        card.classList.remove('wiggle');
        void card.offsetWidth;
        card.classList.add('wiggle');
      }
      return true;
    }
    var modals = ['limitModal', 'loveModal'];
    for (var i = 0; i < modals.length; i++) {
      var m = document.getElementById(modals[i]);
      if (m && m.classList.contains('open')) {
        m.classList.remove('open');
        return true;
      }
    }
    if (state.activeTab !== 'page-home') {
      switchTab('page-home');
      return true;
    }
    return false;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
