(function () {
  'use strict';

  // =========================================================================
  // 1. LOCAL DATE & TIME HELPERS (Timezone-safe for +05:30 and everywhere!)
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

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNum(n) {
    return Number(n || 0).toLocaleString();
  }

  // =========================================================================
  // 2. DATA LAYER: NATIVE ANDROID SQLITE BRIDGE + BROWSER PREVIEW FALLBACK
  // =========================================================================
  var hasNativeSqlite = typeof window.AndroidCare !== 'undefined';

  var BrowserFallbackStore = (function () {
    var KEY_LOGS = 'sandi_care_sqlite_mirror_logs_v1';
    var KEY_SETTINGS = 'sandi_care_sqlite_mirror_settings_v1';

    function loadSettings() {
      var defaults = {
        girl_name: 'Sandi',
        mom_name: 'Mom',
        partner_signature: 'Forever Yours 💖',
        max_water_limit_ml: '1500',
        theme_style: 'sakura_rose',
        custom_love_note: 'My sweet Sandi, watching how tenderly and patiently you take care of Mom fills my heart with so much pride. Even on tiring days, remember you are my strongest, sweetest good girl—and I love you more than words can ever say! 💖',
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
            if (Object.prototype.hasOwnProperty.call(parsed, k)) {
              defaults[k] = parsed[k];
            }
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
        if (Object.prototype.hasOwnProperty.call(incoming, k)) {
          cur[k] = String(incoming[k]);
        }
      }
      try {
        localStorage.setItem(KEY_SETTINGS, JSON.stringify(cur));
      } catch (e) {}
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
      try {
        localStorage.setItem(KEY_LOGS, JSON.stringify(list));
      } catch (e) {}
    }

    function summarizeDate(dateKey) {
      var s = loadSettings();
      var maxLimit = parseInt(s.max_water_limit_ml, 10) || 1500;
      var all = loadLogs().filter(function (x) { return x.dateKey === dateKey; });
      all.sort(function (a, b) { return a.loggedAt - b.loggedAt; });

      var waterTotal = 0;
      var urineTotal = 0;
      var waterCount = 0;
      var urineCount = 0;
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
      getSettings: function () { return { ok: true, data: loadSettings() }; },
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
      getDailyDashboard: function (dateKey) {
        return { ok: true, daily: summarizeDate(dateKey) };
      },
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
      exportJson: function () {
        return JSON.stringify({
          app: 'SandiMomCare',
          schemaVersion: 1,
          exportedAt: Date.now(),
          settings: loadSettings(),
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
      if (hasNativeSqlite) {
        return JSON.parse(window.AndroidCare.deleteFluidLog(id, dateKey));
      }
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
        message: 'Cloud sync slot is pre-wired and ready for our next update! You can download a backup file right now using Backup Now below. 💖'
      };
    },
    haptic: function () {
      if (hasNativeSqlite && window.AndroidCare.hapticTap) {
        window.AndroidCare.hapticTap();
      }
    }
  };

  // =========================================================================
  // 3. APP STATE & PRESETS
  // =========================================================================
  var state = {
    activeTab: 'page-home',
    activeDateKey: toLocalDateKey(new Date()),
    settings: {
      girl_name: 'Sandi',
      mom_name: 'Mom',
      max_water_limit_ml: '1500',
      theme_style: 'sakura_rose',
      custom_love_note: '',
      cloud_provider: 'google_drive_pending'
    },
    dailyData: null,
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
    loveNoteIndex: 0
  };

  var WATER_PRESETS = [
    { ml: 50, icon: '🥄', desc: 'Small Sip' },
    { ml: 100, icon: '🍵', desc: 'Tea Cup' },
    { ml: 150, icon: '🥛', desc: 'Half Glass' },
    { ml: 200, icon: '💧', desc: 'Glass' },
    { ml: 250, icon: '🥤', desc: 'Full Cup' },
    { ml: 300, icon: '🫗', desc: 'Tall Glass' },
    { ml: 400, icon: '🍼', desc: 'Small Bottle' },
    { ml: 500, icon: '🧴', desc: '500ml Flask' }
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
    '💊 Medicine Water',
    '🥣 Soup / Broth',
    '🧃 Juice / Milk',
    '🍵 Herbal Tea'
  ];

  var URINE_SUBTYPES = [
    '✨ Pale Straw',
    '💛 Light Yellow',
    '🌼 Normal Yellow',
    '🍯 Amber / Dark',
    '🌸 Not Checked'
  ];

  // Romantic & Encouraging Messages Tailored Specifically for Sandi!
  function getGirlName() {
    return (state.settings.girl_name || 'Sandi').trim() || 'Sandi';
  }

  function getMomName() {
    return (state.settings.mom_name || 'Mom').trim() || 'Mom';
  }

  function getMaxLimit() {
    return parseInt(state.settings.max_water_limit_ml, 10) || 1500;
  }

  function getRomanticLetters() {
    var g = getGirlName();
    var m = getMomName();
    var list = [];
    if (state.settings.custom_love_note && state.settings.custom_love_note.trim()) {
      list.push(state.settings.custom_love_note.trim());
    }
    list.push('My sweet ' + g + ', whenever you feel tired or demotivated, remember whose good girl you are. Seeing how lovingly you take care of ' + m + ' makes me the proudest boyfriend in the whole world! 💖');
    list.push(g + ', my love, you have the softest, kindest heart I have ever known. ' + m + ' is healing and comforted every day because of YOU. You are doing an extraordinary job, my precious girl! 🌸');
    list.push('Hey my pretty girl ' + g + '! Take a deep breath and smile for me. You don\'t have to be perfect—just being your loving self makes you the best daughter ever. I am SO proud of you! 💕');
    list.push('To my favorite person, ' + g + ': Every little glass of water and every careful log you record is an act of pure love for ' + m + '. You\'re such a good girl and I adore you endlessly! 💍✨');
    list.push('Even on long, exhausting days, ' + g + ', never forget that I am right beside you cheering for you. I love you so, so much, my sweet good girl! 🌹💖');
    return list;
  }

  function pickCelebrationPraise(contextType, amountMl, isExceeded, exceededByMl) {
    var g = getGirlName();
    var m = getMomName();

    if (contextType === 'WATER' && isExceeded) {
      var exceedPraises = [
        {
          emoji: '👑🚨💖',
          headline: 'Good Girl for Logging Honestly, ' + g + '!',
          body: 'I am SO proud of how attentive and honest you are, ' + g + '! Because you logged every drop carefully, we can clearly see ' + m + ' is +' + formatNum(exceededByMl) + ' ml over today\'s water limit so you can watch her gently. Such a smart, caring good girl!'
        },
        {
          emoji: '🌸⚠️💕',
          headline: 'So Proud of Your Careful Tracking, ' + g + '!',
          body: 'You\'re doing such an amazing job, my good girl ' + g + '! ' + m + ' has passed today\'s max water limit by +' + formatNum(exceededByMl) + ' ml—thank goodness she has you keeping watch with so much love!'
        }
      ];
      return exceedPraises[Math.floor(Math.random() * exceedPraises.length)];
    }

    if (contextType === 'WATER') {
      var waterPraises = [
        {
          emoji: '👑💧💖',
          headline: 'Such a Good Girl, ' + g + '!',
          body: 'Look how wonderfully you\'re keeping ' + m + ' hydrated within her safe limit! You\'re doing so well, my love—I could not be prouder of you!'
        },
        {
          emoji: '🌸🥰💕',
          headline: 'I\'m So Proud of You, My Sweet ' + g + '!',
          body: 'Another ' + formatNum(amountMl) + ' ml logged with pure love! ' + m + ' is so blessed to have my precious good girl taking care of her every day!'
        },
        {
          emoji: '✨💝👑',
          headline: 'Amazing Job, My Good Girl ' + g + '!',
          body: 'Every single input shows how devoted and gentle you are with ' + m + '. You\'re doing better than you even realize, ' + g + ', and I love you so much!'
        }
      ];
      return waterPraises[Math.floor(Math.random() * waterPraises.length)];
    }

    if (contextType === 'URINE') {
      var urinePraises = [
        {
          emoji: '🌼👑💖',
          headline: 'My Sweet, Caring Good Girl ' + g + '!',
          body: 'Tracking ' + m + '\'s urine output takes real patience and love, and you do it effortlessly! I am endlessly proud of how amazing you\'re doing, ' + g + '!'
        },
        {
          emoji: '✨💛🥰',
          headline: 'So Proud of My Good Girl ' + g + '!',
          body: 'You recorded ' + formatNum(amountMl) + ' ml right into ' + m + '\'s chart! Doctors love accurate records like yours—you are taking world-class care of ' + m + ', my love!'
        },
        {
          emoji: '🌸💕👑',
          headline: 'You\'re Doing Wonderfully, ' + g + '!',
          body: 'Never doubt yourself for a second, my sweet ' + g + '. Look how dedicated and loving you are with ' + m + '—I\'m the proudest man alive because of you!'
        }
      ];
      return urinePraises[Math.floor(Math.random() * urinePraises.length)];
    }

    return {
      emoji: '💝👑✨',
      headline: 'Good Girl, My Precious ' + g + '!',
      body: 'Everything is saved safely for ' + m + '! I am so proud of how thoughtful, organized, and loving you are, ' + g + '—I love you with all my heart!'
    };
  }

  // Live Feedback Whisper Helper (Responds immediately at EVERY input!)
  function triggerLiveWhisper(targetId, boxId, customMsg) {
    var el = document.getElementById(targetId);
    var box = document.getElementById(boxId);
    if (!el) return;
    el.textContent = customMsg;
    if (box) {
      box.classList.remove('pop');
      void box.offsetWidth;
      box.classList.add('pop');
    }
  }

  // =========================================================================
  // 4. INITIALIZATION & NAVIGATION
  // =========================================================================
  function initApp() {
    var sRes = CareDB.getSettings();
    if (sRes && sRes.ok && sRes.data) {
      state.settings = sRes.data;
    }

    applyTheme(state.settings.theme_style || 'sakura_rose');
    syncPersonalizedText();
    bindNavigation();
    bindDateNavigator();
    bindRecordForm();
    bindSettingsAndVault();
    bindModals();

    refreshAllViews();
    startLiquidWaveAnimation();
    startAutoCurrentTimeTicker();
  }

  function applyTheme(themeKey) {
    document.body.classList.remove('theme-strawberry', 'theme-lavender');
    if (themeKey === 'strawberry') {
      document.body.classList.add('theme-strawberry');
    } else if (themeKey === 'lavender') {
      document.body.classList.add('theme-lavender');
    }
    var pills = document.querySelectorAll('.theme-pill');
    for (var i = 0; i < pills.length; i++) {
      pills[i].classList.toggle('active', pills[i].getAttribute('data-theme') === themeKey);
    }
  }

  function syncPersonalizedText() {
    var g = getGirlName();
    var m = getMomName();
    var hr = new Date().getHours();
    var tod = hr < 12 ? 'Good Morning' : (hr < 17 ? 'Good Afternoon' : 'Good Evening');

    document.getElementById('headerGirlBadge').textContent = g;
    document.getElementById('greetingTitle').textContent = tod + ', My Sweet ' + g + ' 💖';
    document.getElementById('loveModalGirlName').textContent = g;

    var momSpans = document.querySelectorAll('.mom-name-span');
    for (var i = 0; i < momSpans.length; i++) {
      momSpans[i].textContent = m;
    }

    document.getElementById('homeLoveNote').textContent =
      'To my sweet ' + g + ': Every sip of water and every gentle check you do for ' + m +
      ' shows your pure, golden heart. You\'re my precious good girl and I am SO proud of you! 💖';

    // Populate settings inputs
    document.getElementById('setMaxLimitInput').value = getMaxLimit();
    document.getElementById('setGirlNameInput').value = g;
    document.getElementById('setMomNameInput').value = m;
    document.getElementById('setLoveNoteInput').value = state.settings.custom_love_note || '';

    var providerCards = document.querySelectorAll('.provider-option');
    for (var j = 0; j < providerCards.length; j++) {
      var p = providerCards[j].getAttribute('data-provider');
      providerCards[j].classList.toggle('selected', p === (state.settings.cloud_provider || 'google_drive_pending'));
    }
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

    // Hide date navigator on Vault/Settings page for cleaner look
    document.getElementById('sharedDateNav').style.display = (targetId === 'page-vault') ? 'none' : 'flex';

    if (targetId === 'page-log' && !state.form.editingId) {
      if (state.form.isTimeAutoNow) {
        snapTimeToCurrentNow(false);
      }
      updateFormLivePreviewAndWhisper(null);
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
  // 6. REFRESH DASHBOARD, LIQUID LIMIT GAUGE & TIMELINE
  // =========================================================================
  function refreshAllViews() {
    var todayKey = toLocalDateKey(new Date());
    document.getElementById('activeDateDisplay').textContent = formatFriendlyDate(state.activeDateKey);
    document.getElementById('activeDateSub').textContent =
      (state.activeDateKey === todayKey) ? 'Live Today • Tap to pick another day' : ('Viewing ' + state.activeDateKey + ' • Tap to change');

    var res = CareDB.getDaily(state.activeDateKey);
    if (res && res.ok && res.daily) {
      state.dailyData = res.daily;
      renderHomeDashboard(res.daily);
    }

    if (state.activeTab === 'page-charts') {
      renderAllCharts();
    } else if (state.activeTab === 'page-vault') {
      refreshVaultStatus();
    }
    updateFormLivePreviewAndWhisper(null);
  }

  function renderHomeDashboard(d) {
    var g = getGirlName();
    var m = getMomName();
    var water = d.waterTotalMl || 0;
    var urine = d.urineTotalMl || 0;
    var maxLim = d.maxWaterLimitMl || getMaxLimit();
    var pct = maxLim > 0 ? Math.round((water * 100) / maxLim) : 0;
    var isExceeded = water > maxLim;
    var exceededBy = isExceeded ? (water - maxLim) : 0;
    var remaining = isExceeded ? 0 : (maxLim - water);

    // Update target wave percentage for smooth animation
    state.targetWavePct = maxLim > 0 ? ((water * 100.0) / maxLim) : 0;

    // Limit Card numbers & styling
    var limitCard = document.getElementById('homeLimitCard');
    limitCard.classList.toggle('exceeded-card-glow', isExceeded);

    document.getElementById('homeWaterCurrent').textContent = formatNum(water);
    document.getElementById('homeWaterMax').textContent = formatNum(maxLim);
    document.getElementById('vesselPctText').textContent = pct + '%';
    document.getElementById('vesselSubTag').textContent = isExceeded ? 'OVER MAX!' : 'of limit';
    document.getElementById('exceedCrownBadge').style.display = isExceeded ? 'block' : 'none';

    var waveFront = document.getElementById('liquidWaveFront');
    var chip = document.getElementById('homeLimitStatusChip');
    var detail = document.getElementById('homeLimitDetailText');
    var alertBanner = document.getElementById('exceedAlertBanner');

    if (isExceeded) {
      waveFront.setAttribute('fill', 'url(#waterGradExceed)');
      chip.className = 'limit-status-chip exceeded';
      chip.textContent = '⚠️ Exceeded by +' + formatNum(exceededBy) + ' ml';
      detail.textContent = m + ' drank +' + formatNum(exceededBy) + ' ml above the ' + formatNum(maxLim) + ' ml limit. Proud of you for tracking accurately, ' + g + '!';
      alertBanner.style.display = 'flex';
      document.getElementById('exceedAlertHeadline').textContent =
        'Daily Water Limit Exceeded by +' + formatNum(exceededBy) + ' ml (' + pct + '%)!';
      document.getElementById('exceedAlertSub').textContent =
        'Extra water can still be logged anytime. Good girl ' + g + ' for keeping ' + m + '\'s exact numbers so clear! 💖';
    } else if (pct >= 80) {
      waveFront.setAttribute('fill', 'url(#waterGradNear)');
      chip.className = 'limit-status-chip near';
      chip.textContent = (pct === 100) ? '✨ Right at Daily Limit!' : '🌸 Approaching Limit';
      detail.textContent = (remaining === 0)
        ? ('Right at ' + m + '\'s ' + formatNum(maxLim) + ' ml limit! Great monitoring, ' + g + '! 💖')
        : (formatNum(remaining) + ' ml remaining before ' + m + '\'s limit. Such careful work, ' + g + '! 💕');
      alertBanner.style.display = 'none';
    } else {
      waveFront.setAttribute('fill', 'url(#waterGradSafe)');
      chip.className = 'limit-status-chip safe';
      chip.textContent = '✨ Safe Within Limit';
      detail.textContent = formatNum(remaining) + ' ml remaining today. You\'re taking such sweet care of ' + m + ', ' + g + '! 💖';
      alertBanner.style.display = 'none';
    }

    // Dual Progress & Overflow Graphical Bar
    var normalBar = document.getElementById('dualMeterNormal');
    var overflowBar = document.getElementById('dualMeterOverflow');
    var marker = document.getElementById('dualMeterMarker');
    document.getElementById('dualMeterMidLabel').textContent = 'Max Limit: ' + formatNum(maxLim) + ' ml';
    document.getElementById('dualMeterRightLabel').textContent = isExceeded
      ? ('+' + formatNum(exceededBy) + ' ml over')
      : (pct + '%');

    if (!isExceeded) {
      normalBar.style.width = Math.min(100, Math.max(0, state.targetWavePct)) + '%';
      overflowBar.style.width = '0%';
      marker.style.display = 'none';
    } else {
      // Scale total width to waterTotal so both [Base Limit] and [+Overflow] segments are proportionally visible!
      var baseRatio = (maxLim / water) * 100;
      var overRatio = 100 - baseRatio;
      normalBar.style.width = baseRatio.toFixed(1) + '%';
      overflowBar.style.width = overRatio.toFixed(1) + '%';
      marker.style.display = 'block';
      marker.style.left = baseRatio.toFixed(1) + '%';
    }

    // Trio Summary Boxes
    document.getElementById('trioWaterVal').textContent = formatNum(water) + ' ml';
    document.getElementById('trioWaterCount').textContent = (d.waterCount || 0) + (d.waterCount === 1 ? ' entry' : ' entries');

    document.getElementById('trioUrineVal').textContent = formatNum(urine) + ' ml';
    document.getElementById('trioUrineCount').textContent = (d.urineCount || 0) + (d.urineCount === 1 ? ' check' : ' checks');

    var net = water - urine;
    var netPrefix = net > 0 ? '+' : '';
    document.getElementById('trioBalanceVal').textContent = netPrefix + formatNum(net) + ' ml';
    var outRatio = water > 0 ? Math.round((urine * 100) / water) + '% out/in' : 'In − Out';
    document.getElementById('trioRatioText').textContent = outRatio;

    // Mini Snapshot Proportional Bars
    var maxCompare = Math.max(maxLim, water, urine, 100);
    document.getElementById('snapWaterLabel').textContent = formatNum(water) + ' ml';
    document.getElementById('snapUrineLabel').textContent = formatNum(urine) + ' ml';
    document.getElementById('snapWaterBar').style.width = Math.min(100, (water / maxCompare) * 100).toFixed(1) + '%';
    document.getElementById('snapUrineBar').style.width = Math.min(100, (urine / maxCompare) * 100).toFixed(1) + '%';

    // Timeline Logs (Show newest at top)
    var logs = (d.logs || []).slice().reverse();
    document.getElementById('timelineCountBadge').textContent = logs.length;
    var listEl = document.getElementById('homeTimelineList');

    if (logs.length === 0) {
      listEl.innerHTML =
        '<div class="empty-cute-state">' +
        '<div class="big-icon">🌸💧🌼</div>' +
        '<div style="font-weight:800; font-size:13.5px; color:var(--text-main);">No entries recorded for this day yet</div>' +
        '<div style="font-size:12px; margin-top:4px;">Tap <strong>+ Log Water</strong> or <strong>+ Log Urine</strong> above, my sweet ' + escapeHtml(g) + '! 💖</div>' +
        '</div>';
    } else {
      var html = '';
      for (var i = 0; i < logs.length; i++) {
        var item = logs[i];
        var isUrine = item.logType === 'URINE';
        var rowCls = isUrine ? 'urine-row' : 'water-row';
        var icon = isUrine ? '🌼' : '💧';
        var typeTitle = isUrine ? 'Urine Output' : 'Water Intake';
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
          var id = Number(this.getAttribute('data-id'));
          startEditingLog(id);
        });
      }

      var delBtns = listEl.querySelectorAll('.del-log-btn');
      for (var x = 0; x < delBtns.length; x++) {
        delBtns[x].addEventListener('click', function () {
          var id = Number(this.getAttribute('data-id'));
          handleDeleteLog(id);
        });
      }
    }
  }

  // Smooth 60fps Liquid Sine Wave Animation Inside Crystal Heart-Cup!
  function startLiquidWaveAnimation() {
    var frontEl = document.getElementById('liquidWaveFront');
    var backEl = document.getElementById('liquidWaveBack');

    function frame() {
      state.wavePhase += 0.065;
      var diff = state.targetWavePct - state.displayedWavePct;
      state.displayedWavePct += diff * 0.1;

      var clampedPct = Math.max(0, Math.min(104, state.displayedWavePct));
      // y=141 is empty bottom, y=28 is 100% Max Limit rim, y=23 is overflowing crown!
      var topY = 141 - (clampedPct / 100.0) * (141 - 28);
      var amp = clampedPct <= 0.5 ? 0 : 3.6;

      var dFront = buildWavePath(topY, amp, state.wavePhase);
      var dBack = buildWavePath(topY - 2, amp * 1.1, -state.wavePhase + 1.4);

      if (frontEl) frontEl.setAttribute('d', dFront);
      if (backEl) backEl.setAttribute('d', dBack);

      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function buildWavePath(baseY, amp, phase) {
    if (baseY >= 140.5) {
      return 'M0,145 L130,145 L130,150 L0,150 Z';
    }
    var pts = ['M 0 ' + baseY.toFixed(1)];
    for (var x = 0; x <= 130; x += 10) {
      var y = baseY + Math.sin((x / 22.0) + phase) * amp;
      pts.push('L ' + x + ' ' + y.toFixed(1));
    }
    pts.push('L 130 150 L 0 150 Z');
    return pts.join(' ');
  }

  // =========================================================================
  // 7. RECORD FORM: WATER & URINE, DEFAULT CURRENT TIME + CUSTOM TIME, PRAISE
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

    // Time Quick Pills (Default: Right Now, or -15m, -30m, -60m, or Custom!)
    var timePills = document.querySelectorAll('#page-log .time-quick-pill');
    for (var i = 0; i < timePills.length; i++) {
      timePills[i].addEventListener('click', function () {
        CareDB.haptic();
        var offset = this.getAttribute('data-offset');
        handleTimeQuickSelect(offset);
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
      if (this.value.trim().length > 0) {
        updateFormLivePreviewAndWhisper('note');
      }
    });

    document.getElementById('cancelEditBtn').addEventListener('click', function () {
      CareDB.haptic();
      resetEditMode();
      updateFormLivePreviewAndWhisper(null);
    });

    document.getElementById('saveFluidLogBtn').addEventListener('click', function () {
      handleSaveFluidLog();
    });

    // Initial render of presets, subtypes & default current time
    setFormLogType('WATER', false);
    snapTimeToCurrentNow(false);
  }

  function setFormLogType(type, showWhisper) {
    state.form.logType = type;
    var isUrine = type === 'URINE';

    var wBtn = document.getElementById('switchWaterBtn');
    var uBtn = document.getElementById('switchUrineBtn');
    wBtn.className = 'type-switch-btn' + (!isUrine ? ' active-water' : '');
    uBtn.className = 'type-switch-btn' + (isUrine ? ' active-urine' : '');

    // Render presets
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

    // Render subtypes
    var subtypes = isUrine ? URINE_SUBTYPES : WATER_SUBTYPES;
    if (!state.form.editingId) {
      state.form.subType = stripLeadingEmoji(subtypes[0]);
    }
    document.getElementById('subtypeGroupLabel').textContent =
      isUrine ? '🌼 Urine Shade (Optional Helpful Detail)' : '🌸 Drink Kind (Optional)';

    var sContainer = document.getElementById('subtypeChipsContainer');
    var sHtml = '';
    for (var k = 0; k < subtypes.length; k++) {
      var clean = stripLeadingEmoji(subtypes[k]);
      var act = (clean === state.form.subType) ? ' active' : '';
      sHtml += '<button type="button" class="subtype-pill' + act + '" data-sub="' + escapeHtml(clean) + '">' + subtypes[k] + '</button>';
    }
    sContainer.innerHTML = sHtml;
    var sEls = sContainer.querySelectorAll('.subtype-pill');
    for (var m = 0; m < sEls.length; m++) {
      sEls[m].addEventListener('click', function () {
        CareDB.haptic();
        state.form.subType = this.getAttribute('data-sub');
        var allP = sContainer.querySelectorAll('.subtype-pill');
        for (var z = 0; z < allP.length; z++) {
          allP[z].classList.toggle('active', allP[z].getAttribute('data-sub') === state.form.subType);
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
      var ml = parseInt(chips[i].getAttribute('data-ml'), 10);
      chips[i].classList.toggle('selected', ml === state.form.amountMl);
    }
  }

  function updateSaveButtonLabel() {
    var m = getMomName();
    var isUrine = state.form.logType === 'URINE';
    var prefix = state.form.editingId ? 'Update ' : 'Save ';
    var noun = isUrine ? 'Urine Output' : 'Water Intake';
    document.getElementById('saveFluidBtnLabel').textContent = prefix + noun + ' for ' + m;
  }

  function snapTimeToCurrentNow(showWhisper) {
    var now = new Date();
    state.form.isTimeAutoNow = true;
    state.form.selectedOffsetTag = 'now';
    document.getElementById('logTimeInput').value = toLocalTimeLabel(now);
    // Use activeDateKey if user navigated to another date, otherwise today
    var todayKey = toLocalDateKey(now);
    document.getElementById('logDateInput').value =
      (state.activeDateKey && state.activeDateKey !== todayKey) ? state.activeDateKey : todayKey;
    syncTimePillsUI();
    if (showWhisper) {
      updateFormLivePreviewAndWhisper('time_now');
    }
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
    if (state.form.isTimeAutoNow) {
      badge.className = 'time-mode-badge';
      badge.textContent = 'Default: Current Time ✨';
    } else {
      badge.className = 'time-mode-badge custom';
      badge.textContent = 'Custom Time Set ✏️';
    }
  }

  function startAutoCurrentTimeTicker() {
    setInterval(function () {
      if (state.form.isTimeAutoNow && !state.form.editingId) {
        var now = new Date();
        var tInput = document.getElementById('logTimeInput');
        if (tInput && document.activeElement !== tInput) {
          tInput.value = toLocalTimeLabel(now);
        }
      }
    }, 15000);
  }

  function updateFormLivePreviewAndWhisper(triggerReason) {
    var g = getGirlName();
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
        var over = projected - maxLim;
        previewEl.className = 'limit-preview-line warn';
        previewEl.textContent = '⚠️ After this +' + formatNum(amt) + ' ml: ' + formatNum(projected) + ' / ' + formatNum(maxLim) + ' ml (+' + formatNum(over) + ' ml over limit — allowed & highlighted!)';
      } else {
        previewEl.className = 'limit-preview-line';
        previewEl.textContent = '💧 After this +' + formatNum(amt) + ' ml: ' + formatNum(projected) + ' / ' + formatNum(maxLim) + ' ml (' + pct + '% of ' + m + '\'s max limit)';
      }
    } else {
      var baseUrine = (daySummary ? daySummary.urineTotalMl : 0);
      previewEl.className = 'limit-preview-line';
      previewEl.textContent = '🌼 Recording ' + formatNum(amt) + ' ml Urine Output (Today so far: ' + formatNum(baseUrine) + ' ml)';
    }

    if (!triggerReason) return;

    var msg = '';
    if (triggerReason === 'amount' || triggerReason === 'preset') {
      if (state.form.logType === 'WATER') {
        msg = 'Good girl, ' + g + '! Measuring ' + formatNum(amt) + ' ml for ' + m + ' so carefully—I am SO proud of how loving and attentive you are! 💖';
      } else {
        msg = 'Such a good girl, ' + g + '! Checking ' + formatNum(amt) + ' ml of ' + m + '\'s output helps her care so much—I\'m endlessly proud of you! 🌼💕';
      }
    } else if (triggerReason === 'time') {
      var tVal = document.getElementById('logTimeInput').value;
      msg = 'Aww ' + g + ', adjusting the exact log time to ' + format12Hour(tVal) + ' shows how responsible and caring you are! Good girl! 🕒💖';
    } else if (triggerReason === 'time_now') {
      msg = 'Synced right to current time for you, my sweet ' + g + '! You\'re doing amazing taking care of ' + m + '! ✨💕';
    } else if (triggerReason === 'subtype') {
      msg = 'Look at my smart good girl ' + g + ' adding "' + state.form.subType + '" details! ' + m + ' couldn\'t ask for a better daughter! 🌸💖';
    } else if (triggerReason === 'note') {
      msg = 'Writing gentle care notes for ' + m + ' too?! ' + g + ', you are truly an angel and I\'m SO proud of you! 💌👑';
    } else if (triggerReason === 'switch') {
      msg = (state.form.logType === 'URINE')
        ? ('Ready to record ' + m + '\'s urine output, my sweet good girl ' + g + '! You\'re doing such an awesome job! 🌼💖')
        : ('Ready to record ' + m + '\'s water intake, my precious ' + g + '! So proud of you every single step! 💧💖');
    }

    if (msg) {
      triggerLiveWhisper('liveWhisperText', 'liveWhisperBox', msg);
    }
  }

  function handleSaveFluidLog() {
    var g = getGirlName();
    var m = getMomName();
    var amt = parseInt(document.getElementById('amountMlInput').value, 10);
    if (isNaN(amt) || amt <= 0) {
      triggerLiveWhisper('liveWhisperText', 'liveWhisperBox',
        'Sweetheart ' + g + ', enter a number above 0 ml so I can save it for ' + m + '! 💕');
      return;
    }

    var dateKey = document.getElementById('logDateInput').value || toLocalDateKey(new Date());
    var timeLabel = document.getElementById('logTimeInput').value || toLocalTimeLabel(new Date());
    var loggedAt = buildEpochFromDateAndTime(dateKey, timeLabel);
    var subType = state.form.subType || '';
    var note = document.getElementById('logNoteInput').value.trim();
    var logType = state.form.logType;

    var res;
    var wasEdit = Boolean(state.form.editingId);
    if (wasEdit) {
      res = CareDB.updateLog(state.form.editingId, logType, amt, loggedAt, dateKey, timeLabel, subType, note);
    } else {
      res = CareDB.addLog(logType, amt, loggedAt, dateKey, timeLabel, subType, note);
    }

    if (res && res.ok) {
      state.activeDateKey = dateKey;
      document.getElementById('activeDatePicker').value = dateKey;
      document.getElementById('logNoteInput').value = '';
      resetEditMode();
      snapTimeToCurrentNow(false);
      refreshAllViews();

      var daily = res.daily || state.dailyData;
      var isExceeded = daily && daily.isLimitExceeded;
      var exceededBy = daily ? daily.exceededByMl : 0;

      launchHeartConfetti();
      var praise = pickCelebrationPraise(logType, amt, isExceeded, exceededBy);
      var summaryLine = (wasEdit ? 'Updated: ' : 'Saved: ') +
        formatNum(amt) + ' ml ' + (logType === 'URINE' ? 'Urine Output 🌼' : 'Water Intake 💧') +
        ' at ' + format12Hour(timeLabel);
      if (logType === 'WATER' && daily) {
        summaryLine += ' • Day Total: ' + formatNum(daily.waterTotalMl) + ' / ' + formatNum(daily.maxWaterLimitMl) + ' ml';
      }

      showPraiseModal(praise.emoji, praise.headline, praise.body, summaryLine, logType === 'WATER' && isExceeded);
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
    triggerLiveWhisper('liveWhisperText', 'liveWhisperBox',
      'Editing carefully to keep ' + getMomName() + '\'s chart 100% accurate—such a thorough good girl, ' + getGirlName() + '! 💖');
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
    if (!confirm('Remove this entry from ' + getMomName() + '\'s log, sweet ' + getGirlName() + '?')) {
      return;
    }
    var res = CareDB.deleteLog(logId, state.activeDateKey);
    if (res && res.ok) {
      refreshAllViews();
    }
  }

  // =========================================================================
  // 8. GRAPHICAL DAILY RESULTS (SVG CHARTS: CUMULATIVE, TIME BLOCKS, 7-DAY)
  // =========================================================================
  function renderAllCharts() {
    var d = state.dailyData || CareDB.getDaily(state.activeDateKey).daily;
    if (!d) return;
    document.getElementById('chartMaxPill').textContent = 'Limit: ' + formatNum(d.maxWaterLimitMl) + ' ml';

    renderCumulativeWaterChart(d);
    renderTimeOfDayBarChart(d);
    renderWeeklyTrendChart();
    renderHistoryDaysList();
  }

  function renderCumulativeWaterChart(d) {
    var box = document.getElementById('cumulativeChartBox');
    var maxLim = d.maxWaterLimitMl || getMaxLimit();
    var hourly = d.hourlyWater || new Array(24).fill(0);

    var cum = [];
    var running = 0;
    for (var h = 0; h < 24; h++) {
      running += (hourly[h] || 0);
      cum.push(running);
    }

    var peakY = Math.max(maxLim * 1.18, running * 1.12, 500);
    var W = 340, H = 175;
    var padL = 40, padR = 14, padT = 16, padB = 26;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    function xForHour(hr) {
      return padL + (hr / 23.0) * plotW;
    }
    function yForVal(val) {
      return padT + plotH - (Math.min(peakY, Math.max(0, val)) / peakY) * plotH;
    }

    var limitY = yForVal(maxLim);

    // Build polyline & area path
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
    var strokeColor = isOver ? '#F43F5E' : '#0284C7';

    var svg =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="175">' +
        '<defs>' +
          '<linearGradient id="cumAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="' + (isOver ? '#FDA4AF' : '#7DD3FC') + '" stop-opacity="0.65" />' +
            '<stop offset="100%" stop-color="#FFF0F6" stop-opacity="0.1" />' +
          '</linearGradient>' +
        '</defs>';

    // Exceeded Zone Shading Above Max Limit Line
    if (limitY > padT + 4) {
      svg += '<rect x="' + padL + '" y="' + padT + '" width="' + plotW + '" height="' + (limitY - padT).toFixed(1) + '" fill="rgba(244,63,94,0.08)" rx="4" />';
    }

    // Horizontal grid lines
    var steps = [0, Math.round(maxLim / 2), maxLim];
    for (var s = 0; s < steps.length; s++) {
      var gy = yForVal(steps[s]).toFixed(1);
      var isLim = (steps[s] === maxLim);
      svg += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" ' +
             'stroke="' + (isLim ? '#FF4D8D' : '#F3D8E6') + '" stroke-width="' + (isLim ? '2' : '1') + '" ' +
             (isLim ? 'stroke-dasharray="5,3"' : '') + ' />';
      svg += '<text x="' + (padL - 5) + '" y="' + (Number(gy) + 3.5) + '" text-anchor="end" font-size="9.5" font-weight="700" fill="' + (isLim ? '#D92B6B' : '#9C6B84') + '">' + steps[s] + '</text>';
    }

    // Area + Curve
    svg += '<path d="' + areaPts.join(' ') + '" fill="url(#cumAreaGrad)" />';
    svg += '<polyline fill="none" stroke="' + strokeColor + '" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" points="' + linePts.join(' ') + '" />';

    // Highlight key hour dots where intake increased
    for (var h2 = 0; h2 < 24; h2++) {
      if ((hourly[h2] || 0) > 0) {
        var cx = xForHour(h2).toFixed(1);
        var cy = yForVal(cum[h2]).toFixed(1);
        var dotCol = cum[h2] > maxLim ? '#E11D48' : '#0284C7';
        svg += '<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="#FFFFFF" stroke="' + dotCol + '" stroke-width="2.5" />';
      }
    }

    // X-Axis Time Labels
    var xTicks = [
      { h: 0, lbl: '12a' },
      { h: 6, lbl: '6a' },
      { h: 12, lbl: '12p' },
      { h: 18, lbl: '6p' },
      { h: 23, lbl: '11p' }
    ];
    for (var t = 0; t < xTicks.length; t++) {
      var tx = xForHour(xTicks[t].h).toFixed(1);
      svg += '<text x="' + tx + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="#8C5873">' + xTicks[t].lbl + '</text>';
    }

    svg += '</svg>';
    box.innerHTML = svg;
  }

  function renderTimeOfDayBarChart(d) {
    var box = document.getElementById('hourlyBarChartBox');
    var hw = d.hourlyWater || new Array(24).fill(0);
    var hu = d.hourlyUrine || new Array(24).fill(0);

    // Group 24 hours into 6 intuitive 4-hour blocks for crystal-clear mobile readability!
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

    var W = 340, H = 175;
    var padL = 34, padR = 10, padT = 18, padB = 28;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var slotW = plotW / blocks.length;

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="175">';

    // Grid lines
    for (var g = 0; g <= 2; g++) {
      var val = Math.round((maxBlockVal * g) / 2);
      var gy = (padT + plotH - (g / 2.0) * plotH).toFixed(1);
      svg += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (W - padR) + '" y2="' + gy + '" stroke="#F5DCE8" stroke-width="1" />';
      svg += '<text x="' + (padL - 4) + '" y="' + (Number(gy) + 3.5) + '" text-anchor="end" font-size="9" font-weight="700" fill="#9C6B84">' + val + '</text>';
    }

    for (var i = 0; i < blocks.length; i++) {
      var blk = blocks[i];
      var centerX = padL + i * slotW + slotW / 2;
      var barW = 13;

      var wH = (blk.water / maxBlockVal) * plotH;
      var uH = (blk.urine / maxBlockVal) * plotH;

      var wY = padT + plotH - wH;
      var uY = padT + plotH - uH;

      // Water Bar
      svg += '<rect x="' + (centerX - barW - 1.5).toFixed(1) + '" y="' + wY.toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, wH).toFixed(1) + '" rx="4" fill="#38BDF8" />';
      if (blk.water > 0) {
        svg += '<text x="' + (centerX - barW / 2 - 1.5).toFixed(1) + '" y="' + (wY - 3).toFixed(1) + '" text-anchor="middle" font-size="8" font-weight="800" fill="#0284C7">' + blk.water + '</text>';
      }

      // Urine Bar
      svg += '<rect x="' + (centerX + 1.5).toFixed(1) + '" y="' + uY.toFixed(1) + '" width="' + barW + '" height="' + Math.max(2, uH).toFixed(1) + '" rx="4" fill="#F59E0B" />';
      if (blk.urine > 0) {
        svg += '<text x="' + (centerX + barW / 2 + 1.5).toFixed(1) + '" y="' + (uY - 3).toFixed(1) + '" text-anchor="middle" font-size="8" font-weight="800" fill="#D97706">' + blk.urine + '</text>';
      }

      // Block Label
      svg += '<text x="' + centerX.toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="9" font-weight="700" fill="#7D4964">' + blk.label + '</text>';
    }

    svg += '</svg>';
    box.innerHTML = svg;
  }

  function renderWeeklyTrendChart() {
    var box = document.getElementById('weeklyChartBox');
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

    var W = 340, H = 175;
    var padL = 38, padR = 10, padT = 16, padB = 28;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;
    var slotW = plotW / 7;

    var limY = padT + plotH - (maxLim / peak) * plotH;
    var dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="175">';

    // Base line + Max Limit dashed line
    svg += '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH) + '" stroke="#F3D8E6" stroke-width="1.2" />';
    svg += '<line x1="' + padL + '" y1="' + limY.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + limY.toFixed(1) + '" stroke="#FF4D8D" stroke-width="1.8" stroke-dasharray="4,3" />';
    svg += '<text x="' + (padL - 4) + '" y="' + (limY + 3).toFixed(1) + '" text-anchor="end" font-size="8.8" font-weight="800" fill="#D92B6B">' + maxLim + '</text>';

    for (var i = 0; i < days.length; i++) {
      var item = days[i];
      var dt = parseDateKeyToLocal(item.dateKey);
      var lbl = dayNames[dt.getDay()] + ' ' + dt.getDate();
      var cx = padL + i * slotW + slotW / 2;
      var bw = 11;

      var wH = (item.waterTotalMl / peak) * plotH;
      var uH = (item.urineTotalMl / peak) * plotH;

      var wFill = item.waterTotalMl > maxLim ? '#F43F5E' : '#38BDF8';
      svg += '<rect x="' + (cx - bw - 1).toFixed(1) + '" y="' + (padT + plotH - wH).toFixed(1) + '" width="' + bw + '" height="' + Math.max(2, wH).toFixed(1) + '" rx="3.5" fill="' + wFill + '" />';
      svg += '<rect x="' + (cx + 1).toFixed(1) + '" y="' + (padT + plotH - uH).toFixed(1) + '" width="' + bw + '" height="' + Math.max(2, uH).toFixed(1) + '" rx="3.5" fill="#F59E0B" />';

      var isSel = item.dateKey === state.activeDateKey;
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="8.5" font-weight="' + (isSel ? '900' : '700') + '" fill="' + (isSel ? '#D92B6B' : '#7D4964') + '">' + lbl + '</text>';
    }

    svg += '</svg>';
    box.innerHTML = svg;
  }

  function renderHistoryDaysList() {
    var container = document.getElementById('historyDaysContainer');
    var res = CareDB.getHistoryDays(30);
    var days = (res && res.ok && res.days) ? res.days : [];

    if (days.length === 0) {
      container.innerHTML = '<div class="empty-cute-state" style="padding:12px;">Recorded days will appear here automatically, sweet ' + escapeHtml(getGirlName()) + '! 💖</div>';
      return;
    }

    var html = '';
    for (var i = 0; i < days.length; i++) {
      var dy = days[i];
      var badge = dy.isExceeded
        ? '<span style="color:#BE123C; font-weight:800; font-size:11px;">⚠️ Over Limit</span>'
        : '<span style="color:#0284C7; font-weight:800; font-size:11px;">✨ Within Limit</span>';
      html +=
        '<div class="history-day-item" data-date="' + escapeHtml(dy.dateKey) + '">' +
          '<div>' +
            '<div style="font-weight:800; font-size:13.3px;">📅 ' + escapeHtml(formatFriendlyDate(dy.dateKey)) + '</div>' +
            '<div style="font-size:11.5px; color:var(--text-muted); font-weight:700; margin-top:2px;">' +
              '💧 ' + formatNum(dy.waterTotalMl) + ' ml  •  🌼 ' + formatNum(dy.urineTotalMl) + ' ml  (' + dy.entryCount + ' logs)' +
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
        var dk = this.getAttribute('data-date');
        setActiveDateKey(dk);
        switchTab('page-home');
      });
    }
  }

  // =========================================================================
  // 9. CUSTOMIZATION SETTINGS, SHARE REPORT & CLOUD BACKUP VAULT
  // =========================================================================
  function bindSettingsAndVault() {
    // Encouraging feedback at ALL inputs on Settings page too!
    document.getElementById('setMaxLimitInput').addEventListener('input', function () {
      var val = parseInt(this.value, 10) || 1500;
      triggerLiveWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Setting ' + getMomName() + '\'s daily limit to ' + formatNum(val) + ' ml—such a responsible, sweet good girl, ' + getGirlName() + '! 💖');
    });

    document.getElementById('setGirlNameInput').addEventListener('input', function () {
      var nm = this.value.trim() || 'Sandi';
      triggerLiveWhisper('settingsWhisperText', 'settingsWhisperBox',
        'I love seeing your beautiful name, ' + nm + '! My favorite good girl forever! 👑💕');
    });

    document.getElementById('setMomNameInput').addEventListener('input', function () {
      var mn = this.value.trim() || 'Mom';
      triggerLiveWhisper('settingsWhisperText', 'settingsWhisperBox',
        mn + ' is the luckiest mother in the world to have you caring for her, ' + getGirlName() + '! 🌸💖');
    });

    document.getElementById('setLoveNoteInput').addEventListener('input', function () {
      triggerLiveWhisper('settingsWhisperText', 'settingsWhisperBox',
        'Every word of love in this app belongs to my precious ' + getGirlName() + '! 💌💖');
    });

    var themePills = document.querySelectorAll('.theme-pill');
    for (var i = 0; i < themePills.length; i++) {
      themePills[i].addEventListener('click', function () {
        CareDB.haptic();
        var th = this.getAttribute('data-theme');
        state.settings.theme_style = th;
        applyTheme(th);
        triggerLiveWhisper('settingsWhisperText', 'settingsWhisperBox',
          'Ooh that color looks adorable on your app, my pretty girl ' + getGirlName() + '! 🎨💖');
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
        triggerLiveWhisper('settingsWhisperText', 'settingsWhisperBox',
          'Selected cloud slot saved in SQLite! Ready for when we connect live cloud sync later, my good girl ' + getGirlName() + '! ☁️💕');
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
        custom_love_note: lNote
      });

      if (res && res.ok) {
        state.settings = res.data;
        syncPersonalizedText();
        refreshAllViews();
        launchHeartConfetti();
        showPraiseModal(
          '🎀👑💖',
          'Saved Perfectly, My Good Girl ' + gName + '!',
          'Your cute custom settings and ' + mName + '\'s ' + formatNum(maxVal) + ' ml water limit are safely stored in SQLite! I am SO proud of you, my love!',
          'Max Water Limit: ' + formatNum(maxVal) + ' ml',
          false
        );
      }
    });

    document.getElementById('testCloudSyncBtn').addEventListener('click', function () {
      var res = CareDB.triggerCloudSync();
      showPraiseModal(
        '☁️🛡️💖',
        'Cloud Architecture Ready, ' + getGirlName() + '!',
        res.message || 'Your SQLite database is pre-wired for Cloud Sync!',
        'Local SQLite Safe • Cloud Connector Slot Ready',
        false
      );
    });

    document.getElementById('exportBackupBtn').addEventListener('click', function () {
      var fileName = 'Sandi_Mom_Care_Backup_' + toLocalDateKey(new Date()) + '.json';
      if (hasNativeSqlite && window.AndroidCare.exportBackupFileToDevice) {
        window.AndroidCare.exportBackupFileToDevice(fileName);
      } else {
        // Browser download fallback
        var blob = new Blob([BrowserFallbackStore.exportJson()], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
        launchHeartConfetti();
        showPraiseModal('💾👑💖', 'Backup Downloaded, Good Girl ' + getGirlName() + '!',
          'All care logs are safely backed up! I\'m so proud of how organized you are!', fileName, false);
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
              syncPersonalizedText();
              refreshAllViews();
              launchHeartConfetti();
              showPraiseModal('📂💖✨', 'Backup Restored, Sweet ' + getGirlName() + '!',
                'Restored ' + cnt + ' records safely! Good girl!', cnt + ' logs loaded', false);
            } catch (err) {
              alert('Please choose a valid Sandi Care JSON backup file.');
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
            'Last Backup File Saved: ' + toLocalDateKey(dt) + ' at ' + format12Hour(toLocalTimeLabel(dt)) + ' 💖';
        }
      }
    }
  }

  function shareCurrentDaySummary() {
    var d = state.dailyData;
    if (!d) return;
    var m = getMomName();
    var g = getGirlName();
    var lines = [];
    lines.push('💖 ' + m + '\'s Daily Fluid Care Summary (' + d.dateKey + ')');
    lines.push('Recorded lovingly by ' + g + ' 🌸');
    lines.push('──────────────────────');
    lines.push('💧 Water Intake: ' + formatNum(d.waterTotalMl) + ' ml / ' + formatNum(d.maxWaterLimitMl) + ' ml max (' + Math.round(d.limitPercentage) + '%)');
    if (d.isLimitExceeded) {
      lines.push('⚠️ Note: Exceeded daily water limit by +' + formatNum(d.exceededByMl) + ' ml');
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
      showPraiseModal('📋💖', 'Report Copied, Good Girl ' + g + '!',
        'Copied ' + m + '\'s clean daily report to clipboard so you can paste it for her doctor or family!',
        d.dateKey + ' Summary Ready', false);
    }
  }

  // Native Backup Callback Hook
  window.__onNativeBackupEvent = function (payload) {
    var s = CareDB.getSettings();
    if (s && s.ok) state.settings = s.data;
    syncPersonalizedText();
    refreshAllViews();
    if (payload && payload.ok) {
      launchHeartConfetti();
      showPraiseModal('💾👑💖', 'Good Girl, My Sweet ' + getGirlName() + '!',
        payload.message || 'Backup completed safely!', 'SQLite Protected 🛡️', false);
    } else if (payload && payload.message) {
      showPraiseModal('🌸', 'Quick Note for ' + getGirlName(), payload.message, 'Your SQLite data is completely safe', false);
    }
  };

  // =========================================================================
  // 10. MODALS (PRAISE, QUICK MAX LIMIT SETTER, LOVE ENVELOPE) & BACK BUTTON
  // =========================================================================
  function bindModals() {
    // Praise Modal
    document.getElementById('closePraiseModalBtn').addEventListener('click', function () {
      CareDB.haptic();
      document.getElementById('praiseModal').classList.remove('open');
    });

    // Quick Max Water Limit Modal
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
      var v = Math.max(200, (parseInt(modalLimitInput.value, 10) || 1500) - 100);
      modalLimitInput.value = v;
    });

    document.getElementById('limitPlusBtn').addEventListener('click', function () {
      CareDB.haptic();
      var v = Math.min(6000, (parseInt(modalLimitInput.value, 10) || 1500) + 100);
      modalLimitInput.value = v;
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
        launchHeartConfetti();
        showPraiseModal(
          '💧👑💖',
          'Good Girl, My Sweet ' + getGirlName() + '!',
          'Updated ' + getMomName() + '\'s daily maximum water limit to ' + formatNum(newLim) + ' ml! I am so proud of how carefully you manage her health!',
          'New Daily Limit: ' + formatNum(newLim) + ' ml',
          false
        );
      }
    });

    // Love Letter Modal
    document.getElementById('openLoveLetterBtn').addEventListener('click', function () {
      CareDB.haptic();
      launchHeartConfetti();
      showNextLoveLetter(false);
      document.getElementById('loveModal').classList.add('open');
    });

    document.getElementById('nextLoveNoteBtn').addEventListener('click', function () {
      CareDB.haptic();
      launchHeartConfetti();
      showNextLoveLetter(true);
    });

    document.getElementById('closeLoveModalBtn').addEventListener('click', function () {
      CareDB.haptic();
      document.getElementById('loveModal').classList.remove('open');
    });
  }

  function showNextLoveLetter(advance) {
    var notes = getRomanticLetters();
    if (advance) {
      state.loveNoteIndex = (state.loveNoteIndex + 1) % notes.length;
    }
    document.getElementById('loveModalMessage').textContent = notes[state.loveNoteIndex % notes.length];
  }

  function showPraiseModal(emoji, headline, body, summaryText, isExceededStyle) {
    document.getElementById('praiseEmoji').textContent = emoji;
    document.getElementById('praiseHeadline').textContent = headline;
    document.getElementById('praiseBody').textContent = body;
    var pill = document.getElementById('praiseSummaryPill');
    pill.textContent = summaryText;
    pill.className = 'praise-summary-pill' + (isExceededStyle ? ' exceeded' : '');
    document.getElementById('praiseModal').classList.add('open');
  }

  function launchHeartConfetti() {
    var layer = document.getElementById('confettiLayer');
    if (!layer) return;
    var symbols = ['💖', '💕', '🌸', '✨', '💝', '👑', '💗'];
    for (var i = 0; i < 16; i++) {
      var span = document.createElement('span');
      span.className = 'floating-heart';
      span.textContent = symbols[i % symbols.length];
      span.style.left = (8 + Math.random() * 84).toFixed(1) + '%';
      span.style.animationDelay = (Math.random() * 0.35).toFixed(2) + 's';
      span.style.fontSize = (18 + Math.floor(Math.random() * 14)) + 'px';
      layer.appendChild(span);
      (function (el) {
        setTimeout(function () {
          if (el && el.parentNode) el.parentNode.removeChild(el);
        }, 1950);
      })(span);
    }
  }

  // Android Hardware Back Button Integration
  window.__handleBackPress = function () {
    var modals = ['praiseModal', 'limitModal', 'loveModal'];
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

  // Boot!
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
