/* global db, saveBook, listBooks, deleteBook, getBook, getBookFile, getProgress, saveProgress, saveProgressLS,
   addBookmark, listBookmarks, removeBookmark, getSetting, setSetting, enforcePersistentStorage, saveBookCover, setBookFavorite,
   Reader, Quiz, I18N, UI, Display, Backup, ExtLinks, DictCore,
   addWord, listWords, listWordsForBook, deleteWord, updateWordSrs, addLookup, listLookups,
   listLanguages, getLanguage, addLanguage, updateLanguage, deleteLanguage, getDictionaryMeta, invalidateDictCache,
   lookupWord, lookupEntries, storageEstimate, LANGUAGES, languageEnglishName, languageFlag, languageLabel, sortLanguageCodes */

(function () {
  'use strict';

  // Flashcard fields: id, word property, CSS class, i18n label key
  var FIELDS = [
    { id: 'word',       key: 'foreign',             cls: 'fc-word',    label: 'fieldWord' },
    { id: 'wordTr',     key: 'translation',         cls: 'fc-tr',      label: 'fieldWordTr' },
    { id: 'sentence',   key: 'context',             cls: 'fc-sent',    label: 'fieldSentence' },
    { id: 'sentenceTr', key: 'sentenceTranslation', cls: 'fc-sent-tr', label: 'fieldSentenceTr' }
  ];
  var DEFAULT_FRONT = ['word'];
  var DEFAULT_BACK = ['wordTr', 'sentence', 'sentenceTr'];

  // LANGUAGES (single source of truth: code, English name and flag) lives in languages.js and is
  // shared by every dropdown: interface language, native language, book language and dictionary settings.

  // Curated palettes. Gloss colors have a light-theme and a dark-theme variant so they stay readable everywhere.
  var GLOSS_COLORS = [
    { id: 'amber',  name: 'colAmber',  light: '#a15c00', dark: '#ffcc66' },
    { id: 'red',    name: 'colRed',    light: '#c62828', dark: '#ff8a80' },
    { id: 'blue',   name: 'colBlue',   light: '#1565c0', dark: '#82b1ff' },
    { id: 'green',  name: 'colGreen',  light: '#2e7d32', dark: '#a5d6a7' },
    { id: 'purple', name: 'colPurple', light: '#6a1b9a', dark: '#ce93d8' },
    { id: 'teal',   name: 'colTeal',   light: '#00695c', dark: '#80cbc4' },
    { id: 'gray',   name: 'colGray',   light: '#555555', dark: '#bdbdbd' },
    { id: 'contrast', name: 'colContrast', light: '#000000', dark: '#ffffff' }
  ];
  var HILITE_COLORS = [
    { id: 'none',   name: 'colNone',   light: 'transparent', dark: 'transparent' },
    { id: 'yellow', name: 'colYellow', light: 'rgba(255,235,59,.50)', dark: 'rgba(255,235,59,.38)' },
    { id: 'amber',  name: 'colAmber',  light: 'rgba(255,193,7,.40)',  dark: 'rgba(255,193,7,.38)' },
    { id: 'orange', name: 'colOrange', light: 'rgba(255,152,0,.36)',  dark: 'rgba(255,152,0,.40)' },
    { id: 'pink',   name: 'colPink',   light: 'rgba(240,98,146,.34)', dark: 'rgba(240,98,146,.42)' },
    { id: 'purple', name: 'colPurple', light: 'rgba(171,71,188,.30)', dark: 'rgba(171,71,188,.45)' },
    { id: 'blue',   name: 'colBlue',   light: 'rgba(66,165,245,.30)', dark: 'rgba(66,165,245,.40)' },
    { id: 'teal',   name: 'colTeal',   light: 'rgba(38,166,154,.34)', dark: 'rgba(38,166,154,.42)' },
    { id: 'green',  name: 'colGreen',  light: 'rgba(102,187,106,.38)', dark: 'rgba(102,187,106,.40)' },
    { id: 'gray',   name: 'colGray',   light: 'rgba(158,158,158,.36)', dark: 'rgba(189,189,189,.34)' }
  ];

  // Book font families. Every value is a complete CSS font stack; no network fonts are downloaded.
  var FONTS = [
    { id: 'system',   name: 'System',          css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
    { id: 'serif',    name: 'Serif',           css: 'Georgia, "Times New Roman", "Noto Serif", serif' },
    { id: 'sans',     name: 'Sans-Serif',      css: '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' },
    { id: 'georgia',  name: 'Georgia',         css: 'Georgia, "Times New Roman", serif' },
    { id: 'times',    name: 'Times New Roman', css: '"Times New Roman", Times, serif' },
    { id: 'palatino', name: 'Palatino',        css: '"Palatino Linotype", Palatino, "Book Antiqua", serif' },
    { id: 'verdana',  name: 'Verdana',         css: 'Verdana, Geneva, sans-serif' },
    { id: 'tahoma',   name: 'Tahoma',          css: 'Tahoma, Verdana, sans-serif' },
    { id: 'trebuchet',name: 'Trebuchet MS',    css: '"Trebuchet MS", "Lucida Grande", sans-serif' },
    { id: 'courier',  name: 'Courier New',     css: '"Courier New", Courier, monospace' },
    { id: 'ptserif',  name: 'PT Serif',        css: '"PT Serif", "Noto Serif", Georgia, serif' },
    { id: 'roboto',   name: 'Roboto',          css: 'Roboto, "Segoe UI", sans-serif' },
    { id: 'noto',     name: 'Noto Sans',       css: '"Noto Sans", "Segoe UI", sans-serif' }
  ];

  var STEPPERS = {
    glossSize:     { min: 30, max: 100, step: 5, fmt: function (v) { return v + '%'; } },
    longPressMs:   { min: 200, max: 1500, step: 50, fmt: function (v) { return v + ' ms'; } },
    newPerSession: { min: 0,  max: 200, step: 1, fmt: function (v) { return String(v); } }
  };

  var state = {
    tab: 'library',
    viewMode: 'large',
    filter: 'all',
    sortKey: 'addedAt',      // 'addedAt' | 'title'
    sortDir: -1,             // -1 = descending (↓), 1 = ascending (↑)
    settings: {
      theme: 'light', accent: '#1a73e8', fontSize: 18, fontFamily: 'system',
      align: 'left', lineHeight: 1.6, readingMode: 'scroll', lang: 'en',
      longPressMs: 500,
      glossOn: true, glossSize: 55, glossColor: 'amber', lookColor: 'blue', vocabColor: 'amber',
      newPerSession: 10, studyLang: '', nativeLang: '',
      tapZone: 'center', tapZoneSize: 30
    },
    openBookId: null,
    openBookTitle: '',
    lastBookId: null,
    pendingProgress: null,
    saveTimer: null,
    lastLSKey: null,
    goTimer: null,
    progDragging: false,
    scrollDragging: false,
    tapHintTimer: null,
    lastSelClearAt: 0,
    tocTab: 'contents',
    tocToken: 0,
    wakeLock: null,
    currentLangCode: 'en',
    selection: null,
    barsShown: false,
    marks: { vocab: new Map(), looked: new Set() },
    dictBookId: null,
    // quiz
    cardFront: DEFAULT_FRONT.slice(),
    cardBack: DEFAULT_BACK.slice(),
    wordSortKey: 'createdAt', // 'createdAt' | 'foreign'
    wordSortDir: -1,
    quiz: {
      words: [], booksList: [], counts: {},
      books: new Set(),        // selected book keys (0 = words without a book)
      knownBooks: new Set(),
      checked: new Set(),      // checked word ids
      knownWords: new Set()
    },
    srs: null, srsWrites: Promise.resolve(),
    sheet: null, langEdit: null, dictWorker: null
  };

  window.__closeWordModal = function () { var m = document.getElementById('wordModal'); if (m) m.hidden = true; };
  window.__closeLangModal = function () { cancelDictImport(); var m = document.getElementById('langModal'); if (m) m.hidden = true; state.langEdit = null; };

  // ===================== BOOT =====================
  function boot() {
    if (typeof Dexie === 'undefined') {
      console.error('[boot] Dexie not loaded');
      var ab = document.getElementById('addBookBtn');
      if (ab) ab.disabled = true;
      return;
    }
    I18N.set('en'); // English by default; a language picked in Settings is restored below

    bindTabs();
    bindLibrary();
    bindReader();
    bindReaderPanels();
    bindTocSheet();
    bindQuiz();
    bindSettings();
    bindWordModal();
    bindLangModal();
    bindDictSheet();
    bindOffline();
    bindDictionaryView();
    bindSettingsEvents();
    bindDisplaySettings();
    bindBackup();
    bindLifecycle();
    bindViewport();
    Display.bind();

    applyTheme(state.settings.theme);
    applyFontSettings();

    var KEYS = [
      ['theme', 'light'], ['accent', '#1a73e8'], ['fontSize', 18], ['fontFamily', 'system'], ['align', 'left'], ['lineHeight', 1.6],
      ['readingMode', 'scroll'], ['lang', 'en'], ['viewMode', 'large'], ['sortKey', 'addedAt'], ['sortDir', -1],
      ['longPressMs', 500], ['cardFront', DEFAULT_FRONT], ['cardBack', DEFAULT_BACK],
      ['wordSortKey', 'createdAt'], ['wordSortDir', -1],
      ['glossOn', true], ['glossSize', 55], ['glossColor', 'amber'], ['lookColor', 'blue'], ['vocabColor', 'amber'],
      ['newPerSession', 10], ['studyLang', ''], ['nativeLang', ''],
      ['tapZone', 'center'], ['tapZoneSize', 30],
      ['lastBookId', null]
    ];

    Promise.all(KEYS.map(function (k) { return getSetting(k[0], k[1]); })).then(function (arr) {
      var s = {};
      KEYS.forEach(function (k, i) { s[k[0]] = arr[i]; });
      state.settings.theme = s.theme;
      state.settings.accent = s.accent;
      state.settings.fontSize = Number(s.fontSize) || 18;
      state.settings.fontFamily = fontById(s.fontFamily).id;
      state.settings.align = s.align;
      state.settings.lineHeight = Number(s.lineHeight) || 1.6;
      state.settings.readingMode = s.readingMode;
      state.settings.lang = s.lang || 'en';
      state.settings.longPressMs = Number(s.longPressMs) || 500;
      state.settings.glossOn = s.glossOn !== false;
      state.settings.glossSize = clampNum(s.glossSize, 30, 100, 55);
      state.settings.glossColor = paletteHas(GLOSS_COLORS, s.glossColor) ? s.glossColor : 'amber';
      state.settings.lookColor = paletteHas(HILITE_COLORS, s.lookColor) ? s.lookColor : 'blue';
      state.settings.vocabColor = paletteHas(HILITE_COLORS, s.vocabColor) ? s.vocabColor : 'amber';
      state.settings.newPerSession = clampNum(s.newPerSession, 0, 200, 10);
      state.settings.studyLang = String(s.studyLang || '');
      state.settings.nativeLang = String(s.nativeLang || '') || state.settings.lang;     // default: the interface language
      if (!s.nativeLang) setSetting('nativeLang', state.settings.nativeLang);
      state.settings.tapZone = ['center', 'topbot', 'sides'].indexOf(s.tapZone) > -1 ? s.tapZone : 'center';
      state.settings.tapZoneSize = clampNum(s.tapZoneSize, 10, 60, 30);
      state.lastBookId = s.lastBookId ? Number(s.lastBookId) : null;
      state.viewMode = s.viewMode === 'list' ? 'list' : 'large'; // the old "small" grid no longer exists
      state.sortKey = s.sortKey === 'title' ? 'title' : 'addedAt';
      state.sortDir = Number(s.sortDir) === 1 ? 1 : -1;
      state.cardFront = cleanFields(s.cardFront, DEFAULT_FRONT);
      state.cardBack = cleanFields(s.cardBack, DEFAULT_BACK);
      state.wordSortKey = s.wordSortKey === 'foreign' ? 'foreign' : 'createdAt';
      state.wordSortDir = Number(s.wordSortDir) === 1 ? 1 : -1;

      Reader.setLongPressDuration(state.settings.longPressMs);
      I18N.set(state.settings.lang);
      applyTheme(state.settings.theme);
      applyFontSettings();
      applyMarkStyles();
      applyViewMode(state.viewMode);
      renderLangSelect();
      renderNativeSelect();
      renderSettingsControls();
      applyReadingMode();
      updateTapZoneUI();
      updateSortUI();
      updateWordSortUI();
      renderSides();
      return Display.load();
    }).catch(function (e) { console.error('[settings]', e); }).then(function () {
      refreshLibrary();
      refreshWords();
      refreshLanguages();
      renderDictManage();
    });

    enforcePersistentStorage().then(refreshStorageInfo).catch(function () {});
    registerServiceWorker();
    setTimeout(function () { refreshOfflineStatus(true); }, 3000);    // finish caching optional files in the background

    var addBtn = document.getElementById('addBookBtn');
    if (addBtn) addBtn.disabled = false;

    showTab('library');
  }

  /** Offline-first: registers the service worker and asks before switching to a new version (never mid-session). */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    function offer(w) {
      UI.confirm(I18N.t('updateReady'), { ok: I18N.t('reload'), title: I18N.t('updateTitle') }).then(function (y) {
        if (y) w.postMessage({ type: 'SKIP_WAITING' });
      });
    }
    navigator.serviceWorker.register('./sw.js').then(function (reg) {
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        if (w) w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
    }).catch(function (e) { console.warn('[sw] registration failed', e); });
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloading) return;   // first install: nothing to reload
      reloading = true; location.reload();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  function cleanFields(arr, def) {
    var ids = FIELDS.map(function (f) { return f.id; });
    var out = Array.isArray(arr) ? arr.filter(function (x) { return ids.indexOf(x) > -1; }) : [];
    return out.length ? out : def.slice();
  }

  // ===================== LIFECYCLE (reading position is never lost) =====================
  function bindLifecycle() {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        closeAllDDs();            // no dangling dropdowns / pop-ups after switching apps or tabs
        closeReaderPanels();
        flushProgress();          // reading position is saved when the app is backgrounded
      }
    });
    window.addEventListener('pagehide', function () { closeAllDDs(); flushProgress(); });
    // Window lost focus (app switch, another tab): close open dropdowns and pop-up panels.
    // document.hasFocus() stays true while an EPUB iframe has focus, so in-book taps never trigger this.
    window.addEventListener('blur', function () {
      setTimeout(function () {
        if (!document.hasFocus()) { closeAllDDs(); closeReaderPanels(); }
      }, 250);
    });
  }

  /** Writes the latest reading position to localStorage (instant) and IndexedDB immediately (cancels the debounce timer). */
  function flushProgress() {
    if (state.saveTimer) { clearTimeout(state.saveTimer); state.saveTimer = null; }
    if (state.openBookId) {
      var snap = Reader.snapshot();                         // exact scroll anchor / CFI right now (null while the book is still loading)
      if (snap) state.pendingProgress = Object.assign({}, state.pendingProgress || {}, snap);
      if (state.pendingProgress) {
        saveProgressLS(state.openBookId, state.pendingProgress, state.openBookTitle);   // synchronous fast path
        saveProgress(state.openBookId, state.pendingProgress).catch(function () {});
      }
    }
  }

  // ===================== VIEWPORT / ORIENTATION RELAYOUT =====================
  /** Keeps the fixed reader/tab bar sized to the real visible viewport after rotation (no black strip, no dead slider). */
  function bindViewport() {
    var apply = function () {
      var h = (window.visualViewport && window.visualViewport.height) || window.innerHeight || document.documentElement.clientHeight;
      document.documentElement.style.setProperty('--app-height', Math.round(h) + 'px');
      updateScrollbar(state.pendingProgress ? state.pendingProgress.percentage : 0);
    };
    var probe = function () {
      return {
        w: window.innerWidth,
        h: (window.visualViewport && window.visualViewport.height) || window.innerHeight || 0
      };
    };
    var last = probe();
    var relayout = function () {
      apply();
      var s = probe();
      // Only a real WIDTH change re-flows the open book (rotation, window resize). Height-only changes — the
      // Android URL bar collapsing/expanding, the reading bars toggling — must NOT re-layout: re-flowing a
      // heavy EPUB on every such tick is what made it jitter, jump and freeze while scrolling.
      if (Math.abs(s.w - last.w) < 1) { last = s; return; }
      last = s;
      clearTimeout(state.viewportTimer);
      state.viewportTimer = setTimeout(function () {
        if (typeof Reader.relayout === 'function') Reader.relayout();
        updateProgressUI();
        apply();
      }, 220);
    };
    window.addEventListener('resize', relayout, { passive: true });
    window.addEventListener('orientationchange', relayout, { passive: true });
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', relayout);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', relayout);
    apply();
  }

  // ===================== THEME / FONT =====================
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    document.querySelectorAll('.chip[data-theme], .theme-swatch[data-theme]').forEach(function (b) {
      var on = b.getAttribute('data-theme') === t;
      b.classList.toggle('chip-active', on);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    applyMarkStyles();
  }

  function applyFontSettings() {
    var font = fontById(state.settings.fontFamily);
    document.documentElement.style.setProperty('--font-size', state.settings.fontSize + 'px');
    document.documentElement.style.setProperty('--line-height', state.settings.lineHeight);
    document.documentElement.style.setProperty('--text-align', state.settings.align);
    document.documentElement.style.setProperty('--font-family', font.css);
    var fsVal = document.getElementById('fsVal');
    if (fsVal) fsVal.textContent = state.settings.fontSize;
    var al = document.getElementById('setAlign');
    if (al) al.value = state.settings.align;
    var lh = document.getElementById('setLineHeight');
    if (lh) lh.value = state.settings.lineHeight;
    var lhVal = document.getElementById('lhVal');
    if (lhVal) lhVal.textContent = Number(state.settings.lineHeight).toFixed(1);

    // Синхронизация шрифта в главных настройках (#fontFamilySet) и на кнопке панели (#spFontCur)
    var fontSet = document.getElementById('fontFamilySet');
    if (fontSet) {
      fontSet.value = font.id;
      fontSet.style.fontFamily = font.css;
    }
    var spFontCur = $('spFontCur');
    if (spFontCur) {
      spFontCur.textContent = font.name;
      spFontCur.style.fontFamily = font.css;
    }
    document.querySelectorAll('#spFontMenu .dd-item').forEach(function (b) {
      var on = b.getAttribute('data-font') === font.id;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    });

    // Синхронизация выпадающего списка выравнивания (#spAlignBtn / #spAlignMenu)
    var alMenu = $('spAlignMenu'), alIco = $('spAlignIco');
    if (alMenu) {
      alMenu.querySelectorAll('.dd-item[data-align]').forEach(function (b) {
        var on = b.getAttribute('data-align') === state.settings.align;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', String(on));
        if (on && alIco) {
          var svg = b.querySelector('svg');
          if (svg) alIco.innerHTML = svg.outerHTML;
        }
      });
    }

    updateFontOptions();
    updateTypeSummary();
    Reader.updateStyles();
  }

  function fontById(id) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i];
    return FONTS[0];
  }

  /** Fills the Settings font <select> and the custom #spFontMenu dropdown with live font previews. */
  function updateFontOptions() {
    var curFont = fontById(state.settings.fontFamily);
    var sel = document.getElementById('fontFamilySet');
    if (sel) {
      if (sel.options.length !== FONTS.length) {
        sel.textContent = '';
        FONTS.forEach(function (f) {
          var o = document.createElement('option');
          o.value = f.id;
          o.textContent = f.name;
          o.style.fontFamily = f.css;
          sel.appendChild(o);
        });
      }
      sel.value = curFont.id;
      sel.style.fontFamily = curFont.css;
    }

    var menu = $('spFontMenu');
    if (menu) {
      if (menu.children.length !== FONTS.length) {
        menu.textContent = '';
        FONTS.forEach(function (f) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'dd-item';
          b.setAttribute('role', 'menuitemradio');
          b.setAttribute('data-font', f.id);
          b.textContent = f.name;
          b.style.fontFamily = f.css; // каждый пункт списка отображается своим шрифтом
          b.addEventListener('click', function () {
            state.settings.fontFamily = f.id;
            setSetting('fontFamily', f.id);
            applyFontSettings();
            closeAllDDs();
          });
          menu.appendChild(b);
        });
      }
      menu.querySelectorAll('.dd-item').forEach(function (b) {
        var on = b.getAttribute('data-font') === curFont.id;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', String(on));
      });
    }
  }

  function updateTypeSummary() {
    var el = document.getElementById('typeSummary');
    if (!el) return;
    var alignLabel = { left: 'alignLeft', justify: 'alignJustify', center: 'alignCenter', right: 'alignRight' }[state.settings.align] || 'alignLeft';
    el.textContent = state.settings.fontSize + ' pt · ' + I18N.t(alignLabel) + ' · ' +
      Number(state.settings.lineHeight).toFixed(1) + 'x · ' + fontById(state.settings.fontFamily).name;
  }


  // ===================== TABS =====================
  function bindTabs() {
    document.querySelectorAll('.nb').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showTab(this.getAttribute('data-tab'));
      });
    });
  }

  function showTab(name) {
    if (state.tab === 'read' && name !== 'read') flushProgress();
    state.tab = name;
    ['library', 'read', 'quiz', 'settings', 'dict'].forEach(function (t) {
      var el = document.getElementById('tab-' + t);
      if (el) el.hidden = t !== name;
    });
    document.querySelectorAll('.nb').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === name);
    });
    document.body.setAttribute('data-active-tab', name);
        if (name === 'read') {
      if (state.openBookId) {
        Display.enterReader();
        updateProgressUI();
      } else {
        // Если книга сейчас не открыта — ищем последнюю открытую (или самую свежую из библиотеки)
        listBooks().then(function (books) {
          if (state.tab !== 'read' || state.openBookId) return;
          var target = books.filter(function (b) { return b.id === state.lastBookId; })[0];
          if (!target && books.length) {
            books.sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
            target = books[0];
          }
          if (target) openReader(target.id);
        });
      }
    } else {
      Display.leaveReader();
    }

    if (name !== 'read') { Reader.clearSelection(); closeDictSheet(); closeTocSheet(); closeReaderPanels(); }
    if (name !== 'quiz') { var bm = $('bookMenu'); if (bm) bm.hidden = true; }
    if (name === 'library') refreshLibrary();
    if (name === 'quiz') refreshWords();
    if (name === 'settings') { refreshLanguages(); refreshStorageInfo(); refreshOfflineStatus(false); }
  }

  // ===================== LIBRARY =====================
  function bindLibrary() {
    var addBtn = document.getElementById('addBookBtn');
    var fileInput = document.getElementById('fileInput');
    if (addBtn) addBtn.addEventListener('click', function () { fileInput.click(); });

    /** Generates and stores a cover for one imported book (best effort, never throws). */
    function makeCover(id) {
      return Promise.all([getBook(id), getBookFile(id)]).then(function (r) {
        return r[0] && r[1] ? Reader.generateCoverForBook(id, r[0].format, r[1].data) : null;
      }).catch(function () {});
    }

    if (fileInput) fileInput.addEventListener('change', function (e) {
      var files = Array.prototype.slice.call(e.target.files || []);
      var ok = files.filter(function (f) { return ['pdf', 'epub', 'fb2', 'txt', 'docx', 'md', 'markdown'].indexOf(f.name.split('.').pop().toLowerCase()) > -1; });
      e.target.value = '';
      if (!files.length) return;
      if (!ok.length) { UI.toast(I18N.t('unsupportedFile'), 'warn'); return; }
      Promise.all(ok.map(saveBook)).then(function (ids) {
        refreshLibrary();
        showTab('library');
        return ids.reduce(function (p, id) { return p.then(function () { return makeCover(id); }); }, Promise.resolve()).then(refreshLibrary);
      }).catch(function (err) { UI.toast(I18N.t('importError') + ': ' + err.message, 'error'); });
    });

    document.querySelectorAll('.vt-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = this.getAttribute('data-view');
        state.viewMode = v;
        applyViewMode(v);
        setSetting('viewMode', v);
      });
    });

    document.querySelectorAll('.ftab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filter = this.getAttribute('data-filter');
        document.querySelectorAll('.ftab').forEach(function (b) {
          b.classList.toggle('ftab-active', b.getAttribute('data-filter') === state.filter);
        });
        refreshLibrary();
      });
    });

    // Two independent toggles inside one button: the arrow flips the order, the label flips the type
    var sortBtn = document.getElementById('sortBtn');
    if (sortBtn) sortBtn.addEventListener('click', function (e) {
      if (e.target.closest('#sortDir')) {
        state.sortDir = -state.sortDir;
        setSetting('sortDir', state.sortDir);
      } else {
        state.sortKey = state.sortKey === 'addedAt' ? 'title' : 'addedAt';
        setSetting('sortKey', state.sortKey);
      }
      updateSortUI();
      refreshLibrary();
    });
  }

  function updateSortUI() {
    var label = document.getElementById('sortLabel');
    var dir = document.getElementById('sortDir');
    if (!label || !dir) return;
    label.textContent = state.sortKey === 'title' ? 'Title' : 'Added';
    dir.textContent = state.sortDir === -1 ? '↓' : '↑';
  }

  function applyViewMode(mode) {
    var grid = document.getElementById('booksGrid');
    if (!grid) return;
    grid.classList.remove('grid-large', 'grid-list');
    grid.classList.add('grid-' + mode);
    document.querySelectorAll('.vt-btn').forEach(function (b) {
      b.classList.toggle('vt-active', b.getAttribute('data-view') === mode);
    });
  }

  function refreshLibrary() {
    return listBooks().then(function (books) {
      var filtered = books.filter(function (b) {
        return state.filter === 'fav' ? !!b.favorite : true;
      });
      filtered.sort(function (a, b) {
        var r;
        if (state.sortKey === 'title') {
          r = String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base', numeric: true });
        } else {
          r = (a.addedAt || 0) - (b.addedAt || 0);
        }
        return r * state.sortDir;
      });

      var grid = document.getElementById('booksGrid');
      var empty = document.getElementById('emptyLib');
      if (!grid) return;
      grid.innerHTML = '';
      if (empty) empty.hidden = filtered.length > 0;

      filtered.forEach(function (b) { grid.appendChild(buildBookTile(b)); });
    });
  }

  function buildBookTile(b) {
    var tile = document.createElement('div');
    tile.className = 'tile';

    var coverInner;
    if (b.cover) {
      coverInner = '<div class="cover"><img src="' + b.cover + '" alt=""></div>';
    } else {
      coverInner = '<div class="cover cover-gen" style="--gen:' + colorFromTitle(b.title) + ';background:' + colorFromTitle(b.title) + '">' +
        '<span class="cover-gen-initial">' + esc((b.title || '?').charAt(0).toUpperCase()) + '</span>' +
        '<span class="cover-gen-fmt">' + (b.format || '').toUpperCase() + '</span></div>';
    }

    var favIcon = b.favorite
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';

    tile.innerHTML =
      coverInner +
      '<span class="tname">' + esc(b.title) + '</span>' +
      '<span class="tmeta">' + (b.format || '').toUpperCase() + '</span>' +
      '<div class="tile-actions">' +
        '<button class="tact" data-act="words" title="Words">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>' +
        '</button>' +
        '<button class="tact' + (b.favorite ? ' tact-active' : '') + '" data-act="fav" title="Favorite">' + favIcon + '</button>' +
        '<button class="tact tact-danger" data-act="del" title="Delete">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>' +
        '</button>' +
      '</div>';

    tile.querySelector('.cover').addEventListener('click', function () { openReader(b.id); });
    tile.querySelector('.tname').addEventListener('click', function () { openReader(b.id); });

    tile.querySelector('[data-act="words"]').addEventListener('click', function (ev) {
      ev.stopPropagation();
      openDictionaryView(b.id);
    });
    tile.querySelector('[data-act="fav"]').addEventListener('click', function (ev) {
      ev.stopPropagation();
      setBookFavorite(b.id, !b.favorite).then(refreshLibrary);
    });
    tile.querySelector('[data-act="del"]').addEventListener('click', function (ev) {
      ev.stopPropagation();
      UI.confirm(tf('deleteBookQ', b.title), { danger: true, ok: I18N.t('delete') }).then(function (y) {
        if (y) deleteBook(b.id).then(refreshLibrary);
      });
    });

    return tile;
  }

  function colorFromTitle(str) {
    str = String(str || '');
    var hash = 0;
    for (var i = 0; i < str.length; i++) hash = (hash * 31 + str.charCodeAt(i)) | 0;
    var hue = Math.abs(hash) % 360;
    return 'hsl(' + hue + ',55%,60%)';
  }

  // ===================== READER =====================
  function bindReader() {
    var back = $('backBtn'), pop = $('selPopup');

    if (back) back.addEventListener('click', closeReader);
    if ($('errBackBtn')) $('errBackBtn').addEventListener('click', closeReader);
    if ($('retryBtn')) $('retryBtn').addEventListener('click', function () { if (state.openBookId) openReader(state.openBookId); });
    // Display / zoom settings panel: opens ONLY from this top-bar button, never from the reading area
    var stBtn = $('rsettingsBtn');
    if (stBtn) stBtn.addEventListener('click', toggleSettings);
    // Contents / bookmarks bottom sheet
    var ctBtn = $('contentsBtn');
    if (ctBtn) ctBtn.addEventListener('click', openTocSheet);
    // Add a bookmark at the current position
    if ($('bmBtn')) $('bmBtn').addEventListener('click', addBookmarkNow);

    /** Places the popup above the selection (flips below when there is no room) and clamps it inside the viewport. */
    function place(r) {
      pop.style.visibility = 'hidden';
      pop.hidden = false;
      var w = pop.offsetWidth, h = pop.offsetHeight, m = 8;
      var top = r.top - h - 10;
      if (top < m + 48) top = r.bottom + 14;
      pop.style.left = Math.max(m, Math.min(window.innerWidth - w - m, r.x - w / 2)) + 'px';
      pop.style.top = Math.max(m, Math.min(window.innerHeight - h - m, top)) + 'px';
      pop.style.visibility = '';
    }

    // Reader -> UI: one popup, repositioned on every new selection, hidden on every clear
    Reader.onSelection(function (info) { state.selection = info; hideTapHint(); place(info.rect); });
    Reader.onClear(function () { pop.hidden = true; state.lastSelClearAt = Date.now(); });
    // A tap on the configured active tap zone toggles the reading-progress panel (nothing else opens panels).
    Reader.onBlankTap(function (pt) {
      hideTapHint();
      if (Date.now() - (state.lastSelClearAt || 0) < 450) return;      // this tap only dismissed a selection
      if (inTapZone(pt)) { toggleProgress(); return; }
      if (state.barsShown) closeReaderPanels();                        // the reading chrome is ONE unit: dismiss it all
    });

    if (pop) {
      // ---- selection popup: one robust activation path for touch, pen, mouse and keyboard ----
      // The press never reaches the reader (no long-press timer, no blank-tap logic); only the propagation
      // is stopped — preventDefault() on pointerdown would swallow the subsequent click on iOS Safari
      // (that was the dead-buttons-on-mobile bug).
      ['pointerdown', 'touchstart'].forEach(function (t) {
        pop.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true });
      });
      pop.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      var lastAct = 0;
      var act = function (e) {
        if (e) { e.stopPropagation(); e.preventDefault(); }
        var btn = e && e.target && e.target.closest ? e.target.closest('.sel-btn') : null;
        if (!btn) return;
        var s = state.selection;
        state.selection = null;                      // consumed: a stale selection can never re-run an action
        pop.hidden = true;
        state.lastSelClearAt = Date.now();
        if (!s) return;                              // stale popup (book reopened / selection lost): just dismiss it
        Reader.clearSelection();
        handleSelectionAction(btn.getAttribute('data-action'), s);
      };
      // Touch / pen act on pointerup; mouse acts on the follow-up click. The timestamp guard makes sure one
      // physical tap can never trigger BOTH paths (browsers fire pointerup AND click for one tap), and a
      // busy main thread that delays the click by a few hundred ms cannot re-run the action either.
      pop.addEventListener('pointerup', function (e) {
        if (e.pointerType === 'mouse') return;        // mouse path: act on click only
        lastAct = Date.now();
        act(e);
      });
      pop.addEventListener('click', function (e) {
        if (Date.now() - lastAct < 600) return;
        lastAct = Date.now();
        act(e);
      });
      pop.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var b = e.target && e.target.closest ? e.target.closest('.sel-btn') : null;
        if (b) { lastAct = Date.now(); act(e); }
      });
    }
    // Outside press (toolbar, nav, anywhere but the reader body / popup) and Esc / resize dismiss the popup
    document.addEventListener('pointerdown', function (e) {
      if (!pop || pop.hidden || pop.contains(e.target) || e.target.closest('#rbody')) return;
      Reader.clearSelection();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { Reader.clearSelection(); closeTocSheet(); closeAllDDs(); }
    });
    window.addEventListener('resize', function () { Reader.clearSelection(); });
    // The first touch on the book dismisses the tap-zone hint immediately (its fade timer is cleared with clearTimeout)
    var stage = $('bookStage');
    if (stage) stage.addEventListener('pointerdown', hideTapHint, { passive: true });
  }

  /** Copies text to the clipboard (Clipboard API with a textarea fallback). */
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy') ? resolve() : reject(new Error('copy')); } catch (e) { reject(e); }
      ta.remove();
    });
  }

  /**
   * Remembers a word that was looked up (not added) and highlights it right away.
   * Only single words are tracked, because marks are applied per word.
   */
  function trackLookup(sel) {
    if (!state.openBookId || !sel || !sel.text || /\s/.test(sel.text)) return;
    var k = Reader.markKey(sel.text);
    if (!k || state.marks.vocab.has(k) || state.marks.looked.has(k)) return;
    state.marks.looked.add(k);
    addLookup(state.openBookId, k).catch(function () {});
    Reader.refreshMarks();
  }

  function languageName(code) { return languageEnglishName(code); }   // names come from languages.js

  /** Opens an external dictionary / translator (native app or web, see extlinks.js) for the selection. */
  function openExternal(kind, sel) {
    var lang = state.currentLangCode || 'en', to = nativeCode();
    if (kind === 'translator' && lang === to) {           // e.g. English → English: tell the user how to fix it instead of opening a useless page
      UI.toast(tf('sameLang', languageName(lang)), 'warn', 7000);
      return;
    }
    trackLookup(sel);
    getLanguage(lang).then(function (l) {
      // A service of the requested kind wins; when none is configured the other kind's service is used instead —
      // e.g. "External dictionary" with only Yandex Translate configured opens the Yandex WEB page for the word
      // instead of erroring with "Not configured for this language".
      var cfg = langCfgForKind(l, kind), buildKind = kind;
      if (!cfg) {
        var alt = langCfgForKind(l, kind === 'dict' ? 'translator' : 'dict');
        if (alt) { cfg = alt; buildKind = kind === 'dict' ? 'translator' : 'dict'; }
      }
      // An online (web-row) service always opens its standard https:// URL in the browser; only an explicitly
      // chosen external APP launches a native intent:// (which now carries its own browser fallback).
      var web = !!(cfg && typeof cfg === 'object' && cfg.via === 'web');
      var r = ExtLinks.build(buildKind === 'dict' ? 'dict' : 'translator', cfg, {
        word: sel.text, from: lang, to: to, nameOf: languageEnglishName, web: web
      });
      if (r.error === 'unsupported') { UI.toast(I18N.t('platformUnsupported'), 'warn'); return; }
      if (r.error) { UI.toast(I18N.t('notConfigured'), 'warn'); return; }
      ExtLinks.open(r.url, r.fallback);
    });
  }

  function handleSelectionAction(action, sel) {
    if (!sel) return;
    if (action === 'internal') openDictSheet(sel);
    else if (action === 'external') openExternal('dict', sel);
    else if (action === 'translator') openExternal('translator', sel);
    else if (action === 'add') openWordModal(sel.text, sel.context, state.openBookId);
    else if (action === 'copy') {
      copyText(sel.text).then(function () { UI.toast(I18N.t('copied'), 'success', 1800); })
        .catch(function () { UI.toast(I18N.t('copyFailed'), 'error'); });
    } else if (action === 'share') {
      if (!navigator.share) { UI.toast(I18N.t('shareNA'), 'warn'); return; }
      navigator.share({ text: sel.text }).catch(function (e) {
        if (e && e.name !== 'AbortError') UI.toast(I18N.t('errorGeneric') + ': ' + e.message, 'error');
      });
    }
  }

  // ===================== LOCAL DICTIONARY BOTTOM SHEET =====================
  function bindDictSheet() {
    var sheet = $('dictSheet'); if (!sheet) return;
    $('dsBackdrop').addEventListener('click', closeDictSheet);
    $('dsClose').addEventListener('click', closeDictSheet);
    $('dsAdd').addEventListener('click', function () {
      var sh = state.sheet; if (!sh) return;
      closeDictSheet();
      // the "New word" form opens with the translation already filled in from the dictionary entry
      openWordModal(sh.text, sh.context, state.openBookId, { translation: sh.gloss || '-' });
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) closeDictSheet(); });
    // swipe the grab handle / header down to dismiss
    var y0 = null, panel = $('dsPanel');
    ['dsGrab'].forEach(function (id) {
      var g = $(id);
      g.addEventListener('pointerdown', function (e) { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
      g.addEventListener('pointermove', function (e) { if (y0 != null) panel.style.transform = 'translateY(' + Math.max(0, e.clientY - y0) + 'px)'; });
      g.addEventListener('pointerup', function (e) {
        var dy = y0 == null ? 0 : e.clientY - y0; y0 = null; panel.style.transform = '';
        if (dy > 70) closeDictSheet();
      });
    });
  }

  function closeDictSheet() {
    var sheet = $('dictSheet'); if (!sheet || sheet.hidden) return;
    sheet.hidden = true; state.sheet = null;
  }

  function openDictSheet(sel) {
    var lang = state.currentLangCode || 'en', token = {};
    trackLookup(sel);
    document.querySelectorAll('.toast').forEach(function (t) { t.remove(); });   // never let a toast cover the sheet
    state.sheet = { text: sel.text, context: sel.context, gloss: '', token: token };
    $('dsWord').textContent = sel.text;
    $('dsIpa').textContent = '';
    $('dsBody').textContent = '…';
    $('dictSheet').hidden = false;
    var panel = $('dsPanel'); panel.style.transform = '';
    Promise.all([lookupEntries(lang, sel.text), getDictionaryMeta(lang)]).then(function (r) {
      if (!state.sheet || state.sheet.token !== token) return;        // closed / replaced meanwhile
      var res = r[0], body = $('dsBody'); body.textContent = '';
      if (!res) {
        var m = document.createElement('div'); m.className = 'ds-empty';
        m.textContent = r[1] ? I18N.t('notFoundDict') : I18N.t('noDictionary');
        body.appendChild(m); return;
      }
      state.sheet.gloss = DictCore.shortGloss(res.entries);
      var first = res.entries.filter(function (e) { return e[1]; })[0];
      $('dsIpa').textContent = first ? first[1] : '';
      res.entries.forEach(function (e, i) {
        var blk = document.createElement('div'); blk.className = 'ds-entry';
        if (res.entries.length > 1 || DictCore.norm(e[0]).key !== DictCore.norm(sel.text).key) {
          var h = document.createElement('div'); h.className = 'ds-head'; h.textContent = e[0] + (i && e[1] ? '  ' + e[1] : '');
          blk.appendChild(h);
        }
        String(e[2] || '').split('\n').forEach(function (line) {
          if (!line.trim()) return;
          var d = document.createElement('div'); d.className = 'ds-def'; d.textContent = line; blk.appendChild(d);
        });
        body.appendChild(blk);
      });
    }).catch(function (err) {
      if (state.sheet && state.sheet.token === token) $('dsBody').textContent = I18N.t('errorGeneric') + ': ' + err.message;
    });
  }

  /** Loads the vocabulary + look-ups of a book and hands them to the reader for highlighting. */
  function loadMarks(bookId) {
    return Promise.all([listWordsForBook(bookId), listLookups(bookId)]).then(function (r) {
      var vocab = new Map(), looked = new Set();
      r[0].forEach(function (w) {
        var k = Reader.markKey(w.foreign);
        if (!k || /\s/.test(k)) return; // phrases are not highlighted
        vocab.set(k, w.translation && w.translation !== '-' ? w.translation : '');
      });
      r[1].forEach(function (l) { looked.add(l.word); });
      state.marks = { vocab: vocab, looked: looked };
      Reader.setMarks(state.marks);
    });
  }

  /** Re-reads marks for the open book and repaints the text (after a word was added / deleted). */
  function syncMarks() {
    if (!state.openBookId) return;
    loadMarks(state.openBookId).then(function () { Reader.refreshMarks(); }).catch(function () {});
  }

  /** Shows exactly one of: loading spinner / error fallback / the book. */
  function setReaderState(st, msg) {
    $('readerLoading').hidden = st !== 'loading';
    $('readerError').hidden = st !== 'error';
    if (st === 'error') $('readerErrorMsg').textContent = msg || '';
  }

  /** Hard reset of the selection popup + selection state (on book open / close / format switch). */
  function resetSelPopup() {
    var pop = $('selPopup'); if (pop) { pop.hidden = true; pop.style.left = ''; pop.style.top = ''; }
    state.selection = null;
    state.lastSelClearAt = 0;
  }

  function openReader(bookId) {
    var id = Number(bookId);
    state.openBookId = id;
    state.lastBookId = id;
    setSetting('lastBookId', id); // Запоминаем последнюю книгу даже после перезапуска PWA
    state.pendingProgress = null;
    state.lastLSKey = null;
    state.openBookTitle = '';
    $('noOpenBook').hidden = true;
    $('readerRoot').hidden = false;
    var rbar = $('rscroll'); if (rbar) rbar.hidden = false;
    closeReaderPanels();
    hideTapHint();
    resetSelPopup();                                  // no selection popup left over from the previous book
    resetProgressUI();
    showTab('read');
    setReaderState('loading');

    var engineTimeout = new Promise(function (_, rej) {
      setTimeout(function () {
        rej(new Error('Reader engine timeout — check that pdf.min.js / epub.min.js / jszip.min.js exist.'));
      }, 20000);
    });

    var opening = loadMarks(id).catch(function () {}).then(function () {
      return Reader.open(id, onReaderProgress, function (book) {
        state.openBookTitle = book.title || '';
        $('rtitle').textContent = book.title;
        if ('wakeLock' in navigator) {
          navigator.wakeLock.request('screen').then(function (l) { state.wakeLock = l; }).catch(function () {});
        }
        applyBookLang(book);
      });
    });

    Promise.race([opening, engineTimeout]).then(function () {
      if (state.openBookId === id) {
        setReaderState('ok');
        updateProgressUI();                       // sync the slider with the restored page
        showTapHint();                           // brief highlight of the active tap zone
      }
    }).catch(function (err) {
      console.error('[reader]', err);
      if (state.openBookId !== id) return;
      setReaderState('error', err && err.message);
      UI.toast(I18N.t('openError'), 'error');
    });
  }

  /** Progress callback from the reader: updates the slider + counter, saves to localStorage on every page turn. */
  function onReaderProgress(p) {
    state.pendingProgress = Object.assign({}, state.pendingProgress || {}, p);
    updateProgressUI();
    updateScrollbar(p && p.percentage);
    // localStorage (keyed by book ID, title kept in the record) on every page turn — synchronous, survives a hard kill.
    // PDF positions also carry `frac` (position inside the page), so scrolling within one page is persisted too.
    var key = p.location != null
      ? 'p' + p.location + 'q' + Math.round((Number(p.frac) || 0) * 20)
      : (p.tp != null ? 'p' + p.tp : 'pc' + Math.round((p.percentage || 0) * 200));
    if (state.openBookId && key !== state.lastLSKey) {
      state.lastLSKey = key;
      saveProgressLS(state.openBookId, state.pendingProgress, state.openBookTitle);
    }
    if (state.saveTimer) clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () {
      state.saveTimer = null;
      if (state.openBookId) saveProgress(state.openBookId, state.pendingProgress).catch(function () {});
    }, 400);
  }

  function closeReader() {
    flushProgress();                             // Back button: save before closing
    hideTapHint();
    Reader.close();
    resetSelPopup();                             // the popup must never survive into the library / next open
    setReaderState('ok');
    closeReaderPanels();
    closeDictSheet();
    closeTocSheet();
    state.openBookId = null;
    state.openBookTitle = null;
    state.pendingProgress = null;
    state.lastLSKey = null;
    resetProgressUI();
    var rbar = $('rscroll'); if (rbar) rbar.hidden = true;
    document.getElementById('readerRoot').hidden = true;
    document.getElementById('noOpenBook').hidden = false;
    if (state.wakeLock) { try { state.wakeLock.release(); } catch (e) {} state.wakeLock = null; }
    Display.leaveReader();
    showTab('library');                          // Переключаем экран на полку книг (Bookshelf)
  }


  // ===================== READER PANELS: settings-pop & bottom-progress =====================
  /**
   * Reading chrome = top bar + bottom progress panel; they toggle TOGETHER, driven by the active tap zone.
   * While reading, the top bar is hidden by default (immersive reading; the book area grows to full height).
   */
  function setBars(on) {
    state.barsShown = !!on;
    var root = $('readerRoot'); if (root) root.classList.toggle('bars-off', !on);
  }

  /** Display / zoom settings panel. Opens only from the top-bar button; mutually exclusive with the progress panel. */
  function toggleSettings() {
    var sp = $('settingsPop'); if (!sp) return;
    var isOpening = !sp.classList.contains('open');
    sp.classList.toggle('open', isOpening);
    if (isOpening) {
      var bp = $('bottomProg'); if (bp) bp.classList.remove('open');
      setBars(true);                                 // opened from the top-bar button: the top bar must be visible
    } else closeAllDDs();                                 // force-close all nested dropdowns when the panel closes
    var b = $('rsettingsBtn'); if (b) b.setAttribute('aria-expanded', String(isOpening));
  }

  /** Reading-progress panel. Toggled only by the active tap zone; mutually exclusive with the settings panel. */
  function toggleProgress() {
    var bp = $('bottomProg'); if (!bp) return;
    var isOpening = !bp.classList.contains('open');
    bp.classList.toggle('open', isOpening);
    setBars(isOpening);                              // the top bar toggles together with the bottom menu
    if (isOpening) {
      var sp = $('settingsPop'); if (sp) sp.classList.remove('open');
      var b = $('rsettingsBtn'); if (b) b.setAttribute('aria-expanded', 'false');
      updateProgressUI();
    } else closeAllDDs();
  }

  function closeReaderPanels() {
    var sp = $('settingsPop'), bp = $('bottomProg');
    if (sp && sp.classList.contains('open')) sp.classList.remove('open');
    if (bp && bp.classList.contains('open')) bp.classList.remove('open');
    setBars(false);
    var b = $('rsettingsBtn'); if (b) b.setAttribute('aria-expanded', 'false');
    closeAllDDs();
  }

  // ---- Custom dropdowns (upward-opening, shared by both panels) ----
  /** The settings-pop row scrolls horizontally on narrow screens (single-row layout); a menu opening
   *  upward inside it would be clipped by the scroller, so it is re-anchored as a position:fixed layer
   *  at the button's live viewport position (fixed elements escape overflow clipping). */
  function pinDD(m) {
    var btn = m.parentElement && m.parentElement.querySelector('[aria-haspopup]');
    if (!btn) return;
    var r = btn.getBoundingClientRect();
    var w = m.offsetWidth, h = m.offsetHeight;
    if (!w || !h) return;
    var left = m.classList.contains('right-align') ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    var top = r.top - h - 6;
    if (top < 8) top = r.bottom + 6;                  // not enough room above: open downwards instead
    m.style.position = 'fixed';
    m.style.left = Math.round(left) + 'px';
    m.style.top = Math.round(top) + 'px';
    m.style.zIndex = '300';
  }
  function unpinDD(m) { m.style.position = ''; m.style.left = ''; m.style.top = ''; m.style.zIndex = ''; }

  function toggleDD(e, id) {
    var m = $(id); if (!m) return;
    if (e) { e.stopPropagation(); e.preventDefault(); }
    var wasOpen = m.classList.contains('open');
    closeAllDDs();
    if (!wasOpen) {
      m.classList.add('open');
      // pinned only inside the horizontally scrolling settings panel, and only outside CSS rotation
      // (in rotated mode <body> carries the transform that becomes the fixed layer's containing block)
      if (m.closest('.settings-pop') && !document.documentElement.dataset.cssRotate) pinDD(m);
      var btn = m.closest('.dd-wrap') && m.closest('.dd-wrap').querySelector('[aria-haspopup]');
      if (btn) btn.setAttribute('aria-expanded', 'true');
    }
  }

  function closeAllDDs() {
    document.querySelectorAll('.dd-menu.open').forEach(function (m) {
      m.classList.remove('open');
      unpinDD(m);
      var btn = m.closest('.dd-wrap') && m.closest('.dd-wrap').querySelector('[aria-haspopup]');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
    document.querySelectorAll('.colorsel-list').forEach(function (l) {
      if (!l.hidden) { l.hidden = true; var cb = l.parentElement.querySelector('.colorsel-btn'); if (cb) cb.setAttribute('aria-expanded', 'false'); }
    });
  }

  // ---- Orientation: 4 exact screen-orientation locks, one state shared by the reader panel and Settings ----
  var ORIENT_OPTS = [
    { v: '0',   rot: 0,    label: 'orientPortrait' },
    { v: '90',  rot: -90,  label: 'orientLandscape' },
    { v: '180', rot: -180, label: 'orientPortraitRev' },
    { v: '270', rot: -270, label: 'orientLandscapeRev' }
  ];
  /* Toggle icon (shown on the button that opens the orientation menu). */
  var ORIENT_TOGGLE_SVG = '<svg class="o-ico" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<g transform="rotate(-35 12 12)">' +
    '<rect x="8.5" y="6" width="7" height="12" rx="1.5" />' +
    '<line x1="10.5" y1="15.5" x2="13.5" y2="15.5" />' +
    '</g>' +
    '<path d="M17.5 4.5A8.5 8.5 0 0 0 6.5 4.5" />' +
    '<polyline points="6.5 2 6.5 4.8 9.3 4.8" />' +
    '<path d="M6.5 19.5A8.5 8.5 0 0 0 17.5 19.5" />' +
    '<polyline points="17.5 22 17.5 19.2 14.7 19.2" />' +
    '</svg>';
  /* Base phone icon for the 4 orientation options. Rotated CCW by CSS: 0=buttons bottom, -90=right, -180=top, -270=left. */
  var ORIENT_PHONE_SVG = '<svg class="o-ico" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect x="6" y="2" width="12" height="20" rx="2.5" />' +
    '<line x1="10.5" y1="5" x2="13.5" y2="5" />' +
    '<line x1="9" y1="19" x2="15" y2="19" stroke-width="2.5" />' +
    '</svg>';
  function orientIcon(rot) {
    var d = Math.abs(Number(rot) || 0); if (d !== 90 && d !== 180 && d !== 270) d = 0;
    // One base SVG; the four directions are pure CSS rotations (counter-clockwise): 0/90/180/270.
    return '<span class="o-ico-wrap o-rot-' + d + '">' + ORIENT_PHONE_SVG + '</span>';
  }
  function orientToggleIcon() {
    return '<span class="o-ico-wrap">' + ORIENT_TOGGLE_SVG + '</span>';
  }
  function orientOpt(v) {
    for (var i = 0; i < ORIENT_OPTS.length; i++) if (ORIENT_OPTS[i].v === String(v)) return ORIENT_OPTS[i];
    return null;
  }
  function buildOrientMenu(menu) {
    if (!menu) return;
    menu.textContent = '';
    menu.classList.add('o-menu');
    ORIENT_OPTS.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'dd-item o-opt'; b.setAttribute('role', 'menuitemradio');
      b.setAttribute('data-orient', o.v);
      b.setAttribute('aria-label', I18N.t(o.label)); b.title = I18N.t(o.label);
      b.innerHTML = orientIcon(o.rot);
      b.addEventListener('click', function () { setOrient(o.v); });
      menu.appendChild(b);
    });
  }
  /** Fills every icon-only orientation button (Settings sub-view) with the shared rotated base SVG. */
  function fillOrientButtons() {
    document.querySelectorAll('.o-opt[data-disp-orient]').forEach(function (b) {
      var o = orientOpt(b.getAttribute('data-disp-orient'));
      if (o) b.innerHTML = orientIcon(o.rot);
    });
  }
  function setOrient(v) {
    Display.set({ orientation: v });
    updateOrientUI();
    closeAllDDs();
  }
  /** Keeps both reader menus, both chip icons and the Settings-tab buttons consistent. */
  function updateOrientUI() {
    var cur = String(Display.get().orientation), o = orientOpt(cur);
    document.querySelectorAll('.dd-menu .o-opt[data-orient], .o-opt[data-disp-orient]').forEach(function (b) {
      var v = b.getAttribute('data-orient') || b.getAttribute('data-disp-orient');
      b.classList.toggle('active', v === cur);
      b.setAttribute('aria-pressed', String(v === cur));
    });
    fillOrientButtons();
    ['oIcoSet', 'oIcoBot'].forEach(function (id) {
      var el = $(id); if (el) el.innerHTML = orientToggleIcon();
    });
    var oz = $('orientSummary');
    if (oz) {
      var label = o ? I18N.t(o.label) : I18N.t('orientation');
      oz.textContent = label + ' • ' + Math.round(Display.get().bookZoom * 100) + '%';
    }
  }

  // ---- Progress slider + page counter (synced on every page change and on reopening a book) ----
  function updateProgressUI() {
    if (!state.openBookId || document.body.getAttribute('data-active-tab') !== 'read') return;
    var slider = $('progRange'), counter = $('pageCounter');
    if (!slider || !counter) return;
    var info = Reader.pageInfo();
    if (!info) return;
    if (!state.progDragging) {
      slider.max = info.total;
      slider.value = info.current;
    }
    counter.textContent = info.percent ? Math.round((info.pct || 0) * 100) + '%' : info.current + ' / ' + info.total;
    updateScrollbar(info.pct);
  }

  /** Custom right-hand scrollbar: always shows the position in the WHOLE document, not just the rendered pages. */
  function updateScrollbar(pct) {
    var bar = $('rscroll'), th = $('rscrollThumb');
    if (!bar || !th || bar.hidden) return;
    var p = Math.min(1, Math.max(0, Number(pct) || 0));
    var h = Math.max(8, Math.round(bar.clientHeight * 0.16));
    var y = Math.round((bar.clientHeight - h) * p);
    th.style.height = h + 'px';
    th.style.transform = 'translateY(' + y + 'px)';
  }

  function bindRightScrollbar() {
    var bar = $('rscroll'), th = $('rscrollThumb');
    if (!bar || !th) return;
    var drag = false, pointerId = null;
    var seek = function (e) {
      var r = bar.getBoundingClientRect();
      var p = Math.min(1, Math.max(0, (e.clientY - r.top) / Math.max(1, r.height)));
      updateScrollbar(p);
      if (state.openBookId) Reader.goToProgress({ percentage: p });
    };
    var stop = function (e) {
      if (pointerId != null && e && e.pointerId != null && e.pointerId !== pointerId) return;
      drag = false; pointerId = null;
    };
    th.addEventListener('pointerdown', function (e) {
      drag = true; pointerId = e.pointerId;
      try { th.setPointerCapture(e.pointerId); } catch (x) {}
      e.preventDefault(); e.stopPropagation();
    });
    bar.addEventListener('pointerdown', function (e) {
      if (e.target === th) return;
      seek(e);
    });
    // Listen on the window while dragging: the pointer frequently leaves the 14px bar on a phone.
    window.addEventListener('pointermove', function (e) { if (drag) { e.preventDefault(); seek(e); } }, { passive: false });
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('blur', function () { drag = false; pointerId = null; });
  }

  function resetProgressUI() {
    var slider = $('progRange'), counter = $('pageCounter');
    if (slider) { slider.max = 1; slider.value = 1; }
    if (counter) counter.textContent = '— / —';
    updateScrollbar(0);
  }

  // ---- Tap zones: which screen area toggles the progress panel ----
  function tapZoneRects() {
    // Берём реальные размеры повёрнутого приложения (body), а не портретного окна браузера
    var W = document.body.clientWidth || window.innerWidth;
    var H = document.body.clientHeight || window.innerHeight;
    var s = Math.min(60, Math.max(10, Number(state.settings.tapZoneSize) || 30)) / 100;
    var z = state.settings.tapZone || 'center';
    if (z === 'topbot') return [{ left: 0, top: 0, width: W, height: H * s }, { left: 0, top: H * (1 - s), width: W, height: H * s }];
    if (z === 'sides') return [{ left: 0, top: 0, width: W * s, height: H }, { left: W * (1 - s), top: 0, width: W * s, height: H }];
    return [{ left: (W - W * s) / 2, top: (H - H * s) / 2, width: W * s, height: H * s }];
  }

  function inTapZone(pt) {
    if (!pt) return false;
    return tapZoneRects().some(function (r) {
      return pt.x >= r.left && pt.x <= r.left + r.width && pt.y >= r.top && pt.y <= r.top + r.height;
    });
  }

  /** Shows the active tap zone; fades out smoothly after ~1.3 s (or instantly on the first touch). */
  function showTapHint() {
    var host = $('tapHint'); if (!host || !state.openBookId) return;
    clearTimeout(state.tapHintTimer);
    host.hidden = false;
    host.classList.remove('fade');

    // Смещение #rbody внутри приложения в локальных (не экранных!) координатах:
    // верхняя панель .rtb занимает offsetTop, нижняя .bnav — остаток снизу
    var rbody = $('rbody');
    var offsetTop = rbody ? rbody.offsetTop : 0;
    var hostH = host.clientHeight || (document.body.clientHeight - offsetTop);

    host.textContent = '';
    tapZoneRects().forEach(function (r) {
      var b = document.createElement('div');
      b.className = 'tap-hint-box';
      b.style.left = r.left + 'px';
      b.style.top = (r.top - offsetTop) + 'px';
      b.style.width = r.width + 'px';
      b.style.height = Math.max(0, Math.min(r.height, hostH)) + 'px';
      host.appendChild(b);
    });
    state.tapHintTimer = setTimeout(fadeTapHint, 1300);
  }

  function fadeTapHint() {
    var host = $('tapHint'); if (!host || host.hidden) return;
    host.classList.add('fade');
    state.tapHintTimer = setTimeout(function () { host.hidden = true; host.classList.remove('fade'); }, 500);
  }
  function hideTapHint() {
    clearTimeout(state.tapHintTimer);                    // first touch: cancel the pending fade timer
    state.tapHintTimer = null;
    var host = $('tapHint'); if (host) { host.hidden = true; host.classList.remove('fade'); }
  }
  function setTapZone(z) {
    if (['center', 'topbot', 'sides'].indexOf(z) < 0) return;
    state.settings.tapZone = z;
    setSetting('tapZone', z);
    updateTapZoneUI();
    if (state.openBookId) showTapHint();                 // preview the new zone right away
  }
  function updateTapZoneUI() {
    var cur = state.settings.tapZone || 'center';
    var menu = $('tzMenu'), ico = $('tzIco');
    if (menu) {
      menu.querySelectorAll('.dd-item[data-value]').forEach(function (b) {
        var on = b.getAttribute('data-value') === cur;
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', String(on));
        if (on && ico) {
          var svg = b.querySelector('svg');
          if (svg) ico.innerHTML = svg.outerHTML;
        }
      });
    }
    var zs = $('zoneSize'), zv = $('zoneSizeVal');
    if (zs) zs.value = state.settings.tapZoneSize;
    if (zv) zv.textContent = state.settings.tapZoneSize + '%';
  }


  /** Wires everything inside the two bottom panels (orientation menus, language menu, sliders, tap-zone control). */
  function bindReaderPanels() {
    buildOrientMenu($('oMenuSet'));
    buildOrientMenu($('oMenuBot'));
    fillOrientButtons();
    bindRightScrollbar();
    var bSet = $('oBtnSet'), bBot = $('oBtnBot'), bLang = $('spLangBtn'), bFont = $('spFontBtn');
    if (bSet) bSet.addEventListener('click', function (e) { toggleDD(e, 'oMenuSet'); });
    if (bBot) bBot.addEventListener('click', function (e) { toggleDD(e, 'oMenuBot'); });
    if (bLang) bLang.addEventListener('click', function (e) { toggleDD(e, 'spLangMenu'); });
    if (bFont) bFont.addEventListener('click', function (e) { toggleDD(e, 'spFontMenu'); });

    // Выпадающий список выравнивания текста (#spAlignBtn / #spAlignMenu)
    var alBtn = $('spAlignBtn'), alMenu = $('spAlignMenu');
    if (alBtn) alBtn.addEventListener('click', function (e) { toggleDD(e, 'spAlignMenu'); });
    if (alMenu) {
      alMenu.querySelectorAll('.dd-item[data-align]').forEach(function (b) {
        b.addEventListener('click', function () {
          state.settings.align = this.getAttribute('data-align');
          applyFontSettings();
          setSetting('align', state.settings.align);
          closeAllDDs();
        });
      });
    }

    // Page slider: the counter follows the thumb live, the book jumps on release (debounced while dragging)
    var slider = $('progRange');
    if (slider) {
      slider.addEventListener('pointerdown', function () { state.progDragging = true; });
      slider.addEventListener('pointerup', function () { state.progDragging = false; });
      slider.addEventListener('pointercancel', function () { state.progDragging = false; });
      slider.addEventListener('input', function () {
        var total = Number(this.max) || 1, v = Number(this.value) || 1;
        var info = Reader.pageInfo();
        $('pageCounter').textContent = info && info.percent ? Math.round(v / total * 100) + '%' : v + ' / ' + total;
        clearTimeout(state.goTimer);
        state.goTimer = setTimeout(function () { Reader.goToPage(Number(slider.value)); }, 220);
      });
      slider.addEventListener('change', function () {
        clearTimeout(state.goTimer);
        Reader.goToPage(Number(this.value));
        if (state.openBookId) saveProgressLS(state.openBookId, Reader.snapshot() || state.pendingProgress || {}, state.openBookTitle);
      });
    }

    // Compact tap-zone dropdown + active-zone size
    var tzBtn = $('tzBtn'), tzMenu = $('tzMenu');
    if (tzBtn) tzBtn.addEventListener('click', function (e) { toggleDD(e, 'tzMenu'); });
    if (tzMenu) {
      tzMenu.querySelectorAll('.dd-item[data-value]').forEach(function (b) {
        b.addEventListener('click', function () {
          setTapZone(this.getAttribute('data-value'));
          closeAllDDs();
        });
      });
    }

    // Главный <select id="fontFamilySet"> на вкладке настроек
    var fontSet = $('fontFamilySet');
    if (fontSet) fontSet.addEventListener('change', function () {
      state.settings.fontFamily = fontById(this.value).id;
      setSetting('fontFamily', state.settings.fontFamily);
      applyFontSettings();
    });

    var zs = $('zoneSize');
    if (zs) {
      zs.addEventListener('input', function () {
        state.settings.tapZoneSize = Number(this.value);
        $('zoneSizeVal').textContent = this.value + '%';
      });
      zs.addEventListener('change', function () {
        setSetting('tapZoneSize', Number(this.value));
        if (state.openBookId) showTapHint();
      });
    }
    updateTapZoneUI();
    updateOrientUI();

    // A press outside any dropdown closes every open dropdown menu
    document.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.dd-wrap')) return;
      closeAllDDs();
    }, true);

    // Orientation or zoom changed anywhere (Settings tab, system rotation, boot load): sync both dropdowns + summary
    Display.onChange(function () { updateOrientUI(); });

    // A viewport resize re-pins any open pinned dropdown (and closing everything is the safest reaction —
    // its anchor may be scrolled out of sight inside the single-row panel).
    window.addEventListener('resize', function () { closeAllDDs(); }, { passive: true });
  }



  // ---- Contents / bookmarks bottom sheet ----
  function bindTocSheet() {
    var sheet = $('tocSheet'); if (!sheet) return;
    $('tocBackdrop').addEventListener('click', closeTocSheet);
    $('tocClose').addEventListener('click', closeTocSheet);
    $('tocTabContents').addEventListener('click', function () { setTocTab('contents'); });
    $('tocTabBookmarks').addEventListener('click', function () { setTocTab('bookmarks'); });
    var y0 = null, panel = $('tocPanel'), grab = $('tocGrab');
    if (grab) {
      grab.addEventListener('pointerdown', function (e) { y0 = e.clientY; grab.setPointerCapture(e.pointerId); });
      grab.addEventListener('pointermove', function (e) { if (y0 != null) panel.style.transform = 'translateY(' + Math.max(0, e.clientY - y0) + 'px)'; });
      grab.addEventListener('pointerup', function (e) {
        var dy = y0 == null ? 0 : e.clientY - y0; y0 = null; panel.style.transform = '';
        if (dy > 70) closeTocSheet();
      });
    }
  }

  function openTocSheet() {
    if (!state.openBookId) return;
    var sheet = $('tocSheet'); if (!sheet) return;
    sheet.hidden = false;
    var panel = $('tocPanel'); if (panel) panel.style.transform = '';
    setTocTab(state.tocTab || 'contents');
  }

  function closeTocSheet() {
    var sheet = $('tocSheet'); if (!sheet || sheet.hidden) return;
    sheet.hidden = true;
  }

  function setTocTab(which) {
    state.tocTab = which;
    var c = $('tocTabContents'), b = $('tocTabBookmarks');
    if (c) { c.classList.toggle('active', which === 'contents'); c.setAttribute('aria-selected', String(which === 'contents')); }
    if (b) { b.classList.toggle('active', which === 'bookmarks'); b.setAttribute('aria-selected', String(which === 'bookmarks')); }
    var bc = $('tocBodyContents'), bb = $('tocBodyBookmarks');
    if (bc) bc.hidden = which !== 'contents';
    if (bb) bb.hidden = which !== 'bookmarks';
    if (which === 'contents') renderTocContents(); else renderTocBookmarks();
  }

  function renderTocContents() {
    var box = $('tocBodyContents'); if (!box) return;
    box.textContent = '';
    var wait = document.createElement('div'); wait.className = 'toc-empty'; wait.textContent = '…'; box.appendChild(wait);
    var token = state.tocToken = (state.tocToken || 0) + 1;
    Reader.toc().then(function (items) {
      if (state.tocToken !== token) return;                     // a newer sheet open replaced this render
      box.textContent = '';
      if (!items || !items.length) {
        var e = document.createElement('div'); e.className = 'toc-empty'; e.textContent = I18N.t('noChapters');
        box.appendChild(e);
        return;
      }
      items.forEach(function (it) {
        var row = document.createElement('button');
        row.type = 'button'; row.className = 'toc-row';
        row.style.paddingLeft = (10 + (it.level || 0) * 16) + 'px';
        var t = document.createElement('span'); t.className = 'toc-title'; t.textContent = it.title; row.appendChild(t);
        if (it.page) { var pg = document.createElement('span'); pg.className = 'toc-page'; pg.textContent = it.page; row.appendChild(pg); }
        row.addEventListener('click', function () { closeTocSheet(); Reader.goToItem(it); });
        box.appendChild(row);
      });
    });
  }

  function renderTocBookmarks() {
    var box = $('tocBodyBookmarks'); if (!box) return;
    box.textContent = '';
    if (!state.openBookId) return;
    listBookmarks().then(function (marks) {
      if (state.tocTab !== 'bookmarks') return;
      box.textContent = '';
      var mine = marks.filter(function (m) { return Number(m.bookId) === Number(state.openBookId); });
      if (!mine.length) {
        var e = document.createElement('div'); e.className = 'toc-empty'; e.textContent = I18N.t('noBookmarks');
        box.appendChild(e);
        return;
      }
      mine.forEach(function (m) {
        var pct = Math.round((m.percentage || 0) * 100);
        var row = document.createElement('div');
        row.className = 'toc-row';
        row.innerHTML = '<div class="toc-main"><div class="toc-title"></div><div class="toc-sub"></div></div>' +
          '<button type="button" class="tbtn bm-del" aria-label="' + esc(I18N.t('delete')) + '">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg></button>';
        row.querySelector('.toc-title').textContent = m.label || (pct + '%');
        row.querySelector('.toc-sub').textContent = pct + '%' +
          (m.location ? ' · ' + I18N.t('pageShort') + ' ' + m.location : '') +
          (m.createdAt ? ' · ' + new Date(m.createdAt).toLocaleDateString() : '');
        row.addEventListener('click', function (ev) {
          if (ev.target.closest('.bm-del')) return;
          closeTocSheet();
          Reader.goToProgress(m);
        });
        row.querySelector('.bm-del').addEventListener('click', function () {
          removeBookmark(m.id).then(renderTocBookmarks);
        });
        box.appendChild(row);
      });
    });
  }

  /** Top-bar bookmark button: saves the current page and shows a brief toast. */
  function addBookmarkNow() {
    if (!state.openBookId) return;
    var p = Object.assign({}, state.pendingProgress || {});
    var info = Reader.pageInfo();
    var at = info && !info.percent
      ? I18N.t('pageShort') + ' ' + info.current + '/' + info.total
      : Math.round((p.percentage || 0) * 100) + '%';
    addBookmark(state.openBookId, tf('bookmarkLabel', at), p.percentage || 0, p.cfi || null, {
      location: p.location != null ? p.location : null,
      frac: p.frac || 0,
      tp: p.tp != null ? p.tp : null,
      tf: p.tf || 0,
      title: state.openBookTitle || ''
    }).then(function () { UI.toast(I18N.t('bookmarkAdded'), 'success', 1600); })
      .catch(function (e) { UI.toast(e.message, 'error'); });
  }

  // ===================== LANGUAGES OF A BOOK =====================
  function nativeCode() { return state.settings.nativeLang || state.settings.lang || 'en'; }

  /** Source language of a book: its own setting, else the default chosen in Settings, else the first configured language. */
  function bookLangFor(book, langs) {
    if (book && book.langCode) return book.langCode;
    var want = state.settings.studyLang;
    if (want && langs.some(function (l) { return l.code === want; })) return want;
    return langs.length ? langs[0].code : 'en';
  }

  function applyBookLang(book) {
    return Promise.all([listLanguages(), db.dictionaries.toArray()]).then(function (r) {
      var langs = orderLanguageRows(r[0]);
      state.currentLangCode = bookLangFor(book, langs);
      fillBookLang(r[1]);
    }).catch(function () { state.currentLangCode = 'en'; });
  }

  /** Re-evaluates the language of the open book (e.g. after the languages list changed). */
  function resolveStudyLang() {
    return (state.openBookId ? getBook(state.openBookId) : Promise.resolve(null)).then(applyBookLang);
  }

  /** Fills the compact book-language dropdown in the settings panel (single source: languages.js). */
  function fillBookLang(dicts) {
    var menu = $('spLangMenu'); if (!menu) return;
    var have = {}; (dicts || []).forEach(function (d) { have[d.langCode] = 1; });
    menu.textContent = '';
    LANGUAGES.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'dd-item'; b.setAttribute('role', 'menuitem');
      b.setAttribute('data-lang', l[0]);
      b.innerHTML = languageFlagHtml(l[0]) + '<span>' + esc(languageEnglishName(l[0])) + (have[l[0]] ? ' ✓' : '') + '</span>';
      b.addEventListener('click', function () { setBookLangDD(l[0]); });
      menu.appendChild(b);
    });
    var cur = state.currentLangCode || 'en';
    var known = LANGUAGES.some(function (l) { return l[0] === cur; });
    if (cur && !known) {
      var x = document.createElement('button');
      x.type = 'button'; x.className = 'dd-item'; x.setAttribute('role', 'menuitem');
      x.setAttribute('data-lang', cur);
      x.innerHTML = languageFlagHtml(cur) + '<span>' + esc(languageEnglishName(cur)) + '</span>';
      x.addEventListener('click', function () { setBookLangDD(cur); });
      menu.appendChild(x);
    }
    updateLangMenuUI();
  }


  function updateLangMenuUI() {
    var cur = state.currentLangCode || 'en';
    document.querySelectorAll('#spLangMenu .dd-item').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-lang') === cur);
    });
    var chip = $('spLangCode');
    if (chip) {
      chip.innerHTML = languageFlagHtml(cur) + '<span>' + esc(languageEnglishName(cur)) + '</span>';
    }
  }


  /** Picks the source language of the open book (dictionary + translation pair follow at once). */
  function setBookLangDD(code) {
    state.currentLangCode = code;
    if (state.openBookId) db.books.update(Number(state.openBookId), { langCode: code }).catch(function () {});
    updateLangMenuUI();
    closeAllDDs();
  }

  function renderNativeSelect() {
    var sel = $('setNative'); if (!sel) return;
    var codes = LANGUAGES.map(function (l) { return l[0]; });
    sel.textContent = '';
    codes.forEach(function (code) {
      var o = document.createElement('option');
      o.value = code;
      o.textContent = languageEnglishName(code);
      sel.appendChild(o);
    });
    sel.value = nativeCode();
    mountLangPicker(sel, codes, nativeCode(), function () { renderNativeSelect(); });
    updateLangRows();
  }

  // ===================== OFFLINE STATUS =====================
  function swMessage(type) {
    return navigator.serviceWorker.ready.then(function (reg) {
      return new Promise(function (resolve) {
        if (!reg.active) { resolve(null); return; }
        var ch = new MessageChannel();
        ch.port1.onmessage = function (e) { resolve(e.data); };
        reg.active.postMessage({ type: type }, [ch.port2]);
      });
    });
  }

  /** Shows whether the app is fully cached for offline use; fill=true also downloads whatever is still missing. */
  function refreshOfflineStatus(fill) {
    var el = $('offlineStatus'); if (!el) return;
    if (!('serviceWorker' in navigator) || !window.isSecureContext) { el.textContent = I18N.t('offlineNoSW'); updateStorageBadge(); return; }
    el.textContent = '…';
    var timeout = new Promise(function (r) { setTimeout(function () { r(null); }, fill ? 90000 : 8000); });
    Promise.race([swMessage(fill ? 'FILL' : 'STATUS'), timeout]).then(function (st) {
      if (!st) { el.textContent = I18N.t('offlineNotReady'); updateStorageBadge(); return; }
      el.textContent = st.ready ? tf('offlineReady', st.cached, st.total) : tf('offlineMissing', st.coreMissing);
      updateStorageBadge();
    }).catch(function () { el.textContent = I18N.t('offlineNotReady'); updateStorageBadge(); });
  }

  function bindOffline() {
    var b = $('offlineBtn'); if (b) b.addEventListener('click', function () { refreshOfflineStatus(true); });
  }

  // ===================== SETTINGS =====================
  function bindSettings() {
    document.querySelectorAll('.chip[data-theme], .theme-swatch[data-theme]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = this.getAttribute('data-theme');
        state.settings.theme = t;
        applyTheme(t);
        setSetting('theme', t);
      });
    });
    document.querySelectorAll('.chip[data-mode], .seg-btn[data-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        var m = this.getAttribute('data-mode');
        state.settings.readingMode = m;
        applyReadingMode();
        setSetting('readingMode', m);
      });
    });
    bindSettingsNav();
  }

  /** Accordion sub-views: every [data-sub] row toggles its panel, one panel open at a time. */
  function bindSettingsNav() {
    document.querySelectorAll('[data-sub]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        if (e.target.closest('select,button:not([data-sub]),a,input,label')) return;
        var id = btn.getAttribute('data-sub'), panel = $(id);
        if (!panel) return;
        var open = panel.hidden;
        document.querySelectorAll('#tab-settings .set-sub').forEach(function (p) { p.hidden = true; });
        document.querySelectorAll('#tab-settings .set-nav').forEach(function (b) { b.classList.remove('open'); });
        panel.hidden = !open;
        btn.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', String(open));
        if (open && panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      btn.addEventListener('keydown', function (e) {
        if (e.target === btn && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); btn.click(); }
      });
    });
  }

  /** Keeps the visible value of the two inline language rows in sync. */
  function updateLangRows() {
    var lv = $('langValue'), nv = $('nativeValue');
    if (lv) {
      var code = state.settings.lang || 'en';
      lv.textContent = languageName(code) + ' (' + code.toUpperCase() + ')';
    }
    if (nv) {
      var nc = nativeCode();
      nv.textContent = languageName(nc) + ' (' + nc.toUpperCase() + ')';
    }
  }

function bindSettingsEvents() {
  var fsMinus = document.getElementById('fsMinus');
  var fsPlus = document.getElementById('fsPlus');
  var align = document.getElementById('setAlign');
  var lh = document.getElementById('setLineHeight');
  var langSel = document.getElementById('setLang');
  var nativeSel = document.getElementById('setNative');

  // ----- Font size -----
  if (fsMinus) fsMinus.addEventListener('click', function () {
    state.settings.fontSize = Math.max(12, state.settings.fontSize - 1);
    applyFontSettings(); setSetting('fontSize', state.settings.fontSize);
  });
  if (fsPlus) fsPlus.addEventListener('click', function () {
    state.settings.fontSize = Math.min(32, state.settings.fontSize + 1);
    applyFontSettings(); setSetting('fontSize', state.settings.fontSize);
  });

  // ----- Text alignment -----
  if (align) align.addEventListener('change', function () {
    state.settings.align = this.value;
    applyFontSettings(); setSetting('align', this.value);
  });

  // ----- Line spacing -----
  if (lh) lh.addEventListener('input', function () {
    state.settings.lineHeight = Number(this.value);
    applyFontSettings(); setSetting('lineHeight', state.settings.lineHeight);
  });

  // ----- Interface language (плоский select) -----
  if (langSel) langSel.addEventListener('change', function () {
    state.settings.lang = this.value;
    I18N.set(this.value);
    setSetting('lang', this.value);
    updateLangRows();
    // re-render dynamic, JS-built UI in the new language
    renderSides();
    renderQuizHome();
    updateSortUI();
    updateWordSortUI();
    refreshLanguages();
    renderSettingsControls();
    refreshStorageInfo();
    buildOrientMenu($('oMenuSet'));
    buildOrientMenu($('oMenuBot'));
    updateOrientUI();
    updateTypeSummary();
    updateStyleSummary();
  });

  // ----- Native language (плоский select) -----
  if (nativeSel) nativeSel.addEventListener('change', function () {
    state.settings.nativeLang = this.value;
    setSetting('nativeLang', this.value);
    updateLangRows();
  });

  // ----- Study languages: "+ Add" -----
  var addLang = document.getElementById('addLanguageBtn');
  if (addLang) {
    // Клик по кнопке не должен раскрывать/закрывать аккордеон subStudy
    addLang.addEventListener('click', function (e) {
      e.stopPropagation();
    });
    addLang.addEventListener('click', openLangModal);
  }

  // ----- Reset all settings (Danger zone) -----
  var resetBtn = document.getElementById('resetSettingsBtn');
  if (resetBtn) resetBtn.addEventListener('click', function () {
    UI.confirm(I18N.t('resetAllHint'), {
      danger: true,
      ok: I18N.t('resetAll')
    }).then(function (yes) {
      if (!yes) return;

      var defaults = {
        theme: 'light',
        fontSize: 18,
        fontFamily: 'system',
        align: 'left',
        lineHeight: 1.6,
        readingMode: 'scroll',
        longPressMs: 500,
        glossOn: true,
        glossSize: 55,
        glossColor: 'amber',
        lookColor: 'blue',
        vocabColor: 'amber'
      };

      return Promise.all(Object.keys(defaults).map(function (k) {
        state.settings[k] = defaults[k];
        return setSetting(k, defaults[k]);
      })).then(function () {
        // Применяем визуальные изменения
        applyTheme(state.settings.theme);
        applyFontSettings();
        applyMarkStyles();
        applyReadingMode();
        Reader.setLongPressDuration(state.settings.longPressMs);
        renderSettingsControls();
        UI.toast(I18N.t('resetDone'), 'success');
      }).catch(function (err) {
        UI.toast(I18N.t('errorGeneric') + ': ' + err.message, 'error');
      });
    });
  });
}

  function renderLangSelect() {
    var sel = document.getElementById('setLang');
    if (!sel) return;
    var codes = sortLanguageCodes(I18N.list());
    sel.innerHTML = '';
    codes.forEach(function (code) {
      var opt = document.createElement('option');
      opt.value = code;
      opt.textContent = languageEnglishName(code);
      opt.lang = code;
      if (code === state.settings.lang) opt.selected = true;
      sel.appendChild(opt);
    });
    mountLangPicker(sel, codes, state.settings.lang, function () { renderLangSelect(); });
    updateLangRows();
  }

  // Кастомный выпадающий список языков с графическим флагом и полным названием (без кода в скобках)
  function mountLangPicker(selectEl, codes, currentCode, onPick) {
    if (!selectEl) return;
    selectEl.hidden = true;
    var wrap = selectEl.previousElementSibling;
    if (!wrap || !wrap.classList.contains('lang-picker')) {
      wrap = document.createElement('div');
      wrap.className = 'lang-picker';
      selectEl.parentNode.insertBefore(wrap, selectEl);
    }
    wrap.innerHTML =
      '<button type="button" class="lang-picker-btn" aria-haspopup="listbox" aria-expanded="false">' +
        languageFlagHtml(currentCode) +
        '<span>' + esc(languageEnglishName(currentCode)) + '</span>' +
        '<span class="colorsel-caret">▾</span>' +
      '</button>' +
      '<div class="lang-picker-menu" role="listbox" hidden></div>';

    var btn = wrap.querySelector('.lang-picker-btn');
    var menu = wrap.querySelector('.lang-picker-menu');

    codes.forEach(function (code) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'dd-item' + (code === currentCode ? ' active' : '');
      item.innerHTML = languageFlagHtml(code) + '<span>' + esc(languageEnglishName(code)) + '</span>';
      item.addEventListener('click', function () {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        selectEl.value = code;
        selectEl.dispatchEvent(new Event('change'));
        if (onPick) onPick(code);
      });
      menu.appendChild(item);
    });

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var wasHidden = menu.hidden;
      document.querySelectorAll('.lang-picker-menu').forEach(function (m) { m.hidden = true; });
      menu.hidden = !wasHidden;
      btn.setAttribute('aria-expanded', String(!menu.hidden));
    });
  }

  function applyReadingMode() {
    var m = state.settings.readingMode;
    document.documentElement.setAttribute('data-reading-mode', m);
    document.querySelectorAll('.chip[data-mode], .seg-btn[data-mode]').forEach(function (b) {
      var on = b.getAttribute('data-mode') === m;
      b.classList.toggle('chip-active', on);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    Reader.setReadingMode(m);
  }

  // ===================== SETTINGS: vocabulary highlighting, steppers, switches, display, backup =====================
  function clampNum(v, lo, hi, def) { var n = Number(v); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; }
  function paletteHas(list, id) { return list.some(function (c) { return c.id === id; }); }
  function paletteGet(list, id) { return list.filter(function (c) { return c.id === id; })[0] || list[0]; }
  function isDarkTheme() { return state.settings.theme === 'dark' || state.settings.theme === 'amoled'; }

  /** Pushes the highlight / gloss settings into CSS variables (main document) and into the EPUB frames. */
  function applyMarkStyles() {
    var st = state.settings, dk = isDarkTheme(), r = document.documentElement.style;
    var g = paletteGet(GLOSS_COLORS, st.glossColor), l = paletteGet(HILITE_COLORS, st.lookColor), v = paletteGet(HILITE_COLORS, st.vocabColor);
    r.setProperty('--mk-rt', dk ? g.dark : g.light);
    r.setProperty('--mk-look', dk ? l.dark : l.light);
    r.setProperty('--mk-vocab', dk ? v.dark : v.light);
    r.setProperty('--gloss-size', (st.glossSize / 100) + 'em');
    document.documentElement.classList.toggle('no-gloss', !st.glossOn);
    updateStyleSummary();
    Reader.updateStyles();
  }

  function updateStyleSummary() {
    var el = $('styleSummary');
    if (!el) return;
    var g = paletteGet(GLOSS_COLORS, state.settings.glossColor);
    var l = paletteGet(HILITE_COLORS, state.settings.lookColor);
    el.textContent = state.settings.glossSize + '% • ' + I18N.t(g.name) + ' / ' + I18N.t(l.name);
  }

  function setSwitchLabels() {
    var r = document.documentElement.style;
    r.setProperty('--t-on', JSON.stringify(I18N.t('on')));
    r.setProperty('--t-off', JSON.stringify(I18N.t('off')));
  }

  function renderSettingsControls() {
    setSwitchLabels();
    var sw = $('glossOn');
    if (sw) sw.setAttribute('aria-checked', String(!!state.settings.glossOn));
    document.querySelectorAll('[data-stepper]').forEach(function (el) {
      var k = el.getAttribute('data-stepper'), cfg = STEPPERS[k], out = el.querySelector('.stepper-val');
      if (!cfg || !out) return;
      var val = state.settings[k];
      out.textContent = cfg.fmt(val);
      el.querySelector('[data-step="-1"]').disabled = val <= cfg.min;
      el.querySelector('[data-step="1"]').disabled = val >= cfg.max;
    });
    document.querySelectorAll('[data-colorsel]').forEach(buildColorSelect);
    updateFontOptions();
    updateLangRows();
    updateStyleSummary();
    updateTypeSummary();
    updateOrientUI();
    renderQuizHome();
  }

  /** Accessible dropdown with colour swatches (a native <select> cannot show them reliably on mobile). */
  function buildColorSelect(host) {
    var key = host.getAttribute('data-colorsel');
    var palette = key === 'glossColor' ? GLOSS_COLORS : HILITE_COLORS, dk = isDarkTheme();
    var cur = paletteGet(palette, state.settings[key]);
    host.textContent = '';
    var swatch = function (c) {
      var sp = document.createElement('span'); sp.className = 'swatch' + (c.id === 'none' ? ' swatch-none' : '');
      sp.style.background = dk ? c.dark : c.light; if (palette === GLOSS_COLORS) sp.style.borderColor = 'transparent'; return sp;
    };
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'colorsel-btn'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(swatch(cur));
    var nm = document.createElement('span'); nm.textContent = I18N.t(cur.name); btn.appendChild(nm);
    var car = document.createElement('span'); car.className = 'colorsel-caret'; car.textContent = '▾'; btn.appendChild(car);
    var list = document.createElement('ul');
    list.className = 'colorsel-list'; list.setAttribute('role', 'listbox'); list.hidden = true;
    palette.forEach(function (c) {
      var li = document.createElement('li'); li.setAttribute('role', 'option'); li.tabIndex = 0;
      li.setAttribute('aria-selected', String(c.id === cur.id));
      li.appendChild(swatch(c));
      var t = document.createElement('span'); t.textContent = I18N.t(c.name); li.appendChild(t);
      var pick = function () {
        state.settings[key] = c.id; setSetting(key, c.id); applyMarkStyles(); buildColorSelect(host);
      };
      li.addEventListener('click', pick);
      li.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      list.appendChild(li);
    });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      document.querySelectorAll('.colorsel-list').forEach(function (l) { if (l !== list) l.hidden = true; });
      list.hidden = !list.hidden; btn.setAttribute('aria-expanded', String(!list.hidden));
    });
    host.appendChild(btn); host.appendChild(list);
  }

  function bindDisplaySettings() {
    var sw = $('glossOn');
    if (sw) sw.addEventListener('click', function () {
      state.settings.glossOn = !state.settings.glossOn;
      setSetting('glossOn', state.settings.glossOn); renderSettingsControls(); applyMarkStyles();
    });
    document.querySelectorAll('[data-stepper]').forEach(function (el) {
      var k = el.getAttribute('data-stepper'), cfg = STEPPERS[k];
      el.addEventListener('click', function (e) {
        var b = e.target.closest('[data-step]'); if (!b || b.disabled || !cfg) return;
        var v = clampNum(state.settings[k] + cfg.step * Number(b.getAttribute('data-step')), cfg.min, cfg.max, state.settings[k]);
        state.settings[k] = v; setSetting(k, v); renderSettingsControls();
        if (k === 'glossSize') applyMarkStyles();
        if (k === 'longPressMs') { Reader.setLongPressDuration(v); applyFontSettings(); }
      });
    });
    document.addEventListener('click', function (e) {         // outside click closes any open color dropdown
      document.querySelectorAll('.colorsel').forEach(function (h) {
        if (h.contains(e.target)) return;
        var l = h.querySelector('.colorsel-list'), b = h.querySelector('.colorsel-btn');
        if (l && !l.hidden) { l.hidden = true; if (b) b.setAttribute('aria-expanded', 'false'); }
      });
    });
  }

  // ----- storage + backup -----
  function fmtBytes(n) {
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }

  function refreshStorageInfo() {
    var el = $('persistStatus'), us = $('storageUsage');
    if (el && navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (p) { el.textContent = p ? I18N.t('persistOn') : I18N.t('persistOff'); updateStorageBadge(); });
    } else if (el) el.textContent = I18N.t('persistNA');
    if (us) storageEstimate().then(function (e) { us.textContent = e ? fmtBytes(e.usage) + ' / ' + fmtBytes(e.quota) : '—'; updateStorageBadge(); });
    updateStorageBadge();
  }

  /** Single compact status badge on the primary Settings screen. */
  function updateStorageBadge() {
    var b = $('storageBadge'); if (!b) return;
    var off = $('offlineStatus'), us = $('storageUsage');
    var offText = off ? String(off.textContent || '').trim() : '';
    var ready = /✓/.test(offText);
    var usage = us && us.textContent && us.textContent !== '—' ? us.textContent : '';
    b.textContent = (ready && offText ? offText : I18N.t('offlineStatus')) + (usage ? ' • ' + usage : '');
    b.classList.toggle('ok', !!ready);
  }

  function bindBackup() {
    var pb = $('persistBtn'), eb = $('exportBtn'), ib = $('importBtn'), f = $('importFile');
    if (pb) pb.addEventListener('click', function () {
      enforcePersistentStorage().then(function (r) {
        refreshStorageInfo();
        UI.toast(r.persisted ? I18N.t('persistGranted') : I18N.t('persistDenied'), r.persisted ? 'success' : 'warn', 5000);
      });
    });
    if (eb) eb.addEventListener('click', function () {
      UI.choose(I18N.t('exportBackup'), I18N.t('exportAsk'), [
        { label: I18N.t('cancel'), value: null },
        { label: I18N.t('exportLight'), value: 'light' },
        { label: I18N.t('exportFull'), value: 'full', cls: 'accent' }
      ]).then(function (mode) {
        if (!mode) return;
        var dismiss = UI.toast(I18N.t('working'), 'info', 60000);
        Backup.exportAll({ includeBooks: mode === 'full' }).then(function (blob) {
          dismiss();
          var a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'readligero-backup-' + new Date().toISOString().slice(0, 10) + '.json';
          document.body.appendChild(a); a.click();
          setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
          UI.toast(I18N.t('exportDone'), 'success');
        }).catch(function (err) { dismiss(); UI.toast(I18N.t('errorGeneric') + ': ' + err.message, 'error', 6000); });
      });
    });
    if (ib && f) {
      ib.addEventListener('click', function () { f.click(); });
      f.addEventListener('change', function () {
        var file = f.files && f.files[0]; f.value = '';
        if (!file) return;
        Backup.importFile(file).then(function (r) {
          return UI.alert(tf('importDone', r.words, r.books, r.bookmarks, r.languages)).then(function () { location.reload(); });
        }).catch(function (err) { UI.toast(I18N.t('importError') + ': ' + err.message, 'error', 6000); });
      });
    }
  }

  // ===================== LANGUAGES =====================
  // (languageName is defined above; the list itself is the shared LANGUAGES from languages.js)
  /** Sorts language rows by the shared LANGUAGES order (never by code or by insertion). */
  function orderLanguageRows(rows) {
    var by = {};
    (rows || []).forEach(function (l) { by[l.code] = l; });
    return sortLanguageCodes(Object.keys(by)).map(function (code) { return by[code]; });
  }

  // ===================== DICTIONARY MANAGEMENT (Settings → Dictionaries & translators) =====================
  /** Effective template of one language: a non-empty custom value wins, else the preset default for this platform. */
  function dictTemplateOf(kind, lang) {
    var cfg = kind === 'dict' ? (lang.extDict || lang.externalDict) : (lang.extTrans || lang.externalTranslator);
    if (cfg == null) return '';
    if (typeof cfg === 'string') return cfg;
    if (typeof cfg.custom === 'string' && cfg.custom.trim()) return cfg.custom.trim();
    if (cfg.preset && cfg.preset !== 'custom') return ExtLinks.templateOf(cfg.preset, kind);
    return '';
  }

  function dictPresetId(kind, lang) {
    var cfg = kind === 'dict' ? (lang.extDict || lang.externalDict) : (lang.extTrans || lang.externalTranslator);
    if (cfg && typeof cfg === 'object' && cfg.preset && cfg.preset !== 'custom') return cfg.preset;
    return '';
  }

  /** Saves an edited template as the language's custom override (empty string = fall back to the preset default). */
  function saveDictTemplate(lang, kind, value) {
    var key = kind === 'dict' ? 'extDict' : 'extTrans';
    var legacy = kind === 'dict' ? 'externalDict' : 'externalTranslator';
    var patch = {};
    patch[key] = { preset: dictPresetId(kind, lang), custom: String(value || '').trim() };
    patch[legacy] = String(value || '').trim();
    return updateLanguage(lang.id, patch);
  }

  /** Renders the editable URL templates / URI schemes for every study language, with a reset-to-default button. */
  function renderDictManage() {
    var box = $('dictManageList'); if (!box) return;
    listLanguages().then(function (langs) {
      langs = orderLanguageRows(langs);
      box.textContent = '';
      if (!langs.length) {
        var e0 = document.createElement('div');
        e0.className = 'hint'; e0.style.padding = '8px 0';
        e0.textContent = I18N.t('noLanguages');
        box.appendChild(e0);
        return;
      }
      langs.forEach(function (l) {
        var row = document.createElement('div');
        row.className = 'dm-row';
        var head = document.createElement('div');
        head.className = 'dm-lang';
        head.textContent = languageLabel(l.code) + ' (' + l.code.toUpperCase() + ')';
        row.appendChild(head);
        var fields = document.createElement('div');
        fields.className = 'dm-fields';
        // [kind, i18n label, placeholder example]
        [['dict', 'webDictUrl', 'https://www.dict.cc/?s={word}'],
         ['translator', 'extAppUri', 'https://translate.google.com/?sl={from}&tl={to}&text={text}']].forEach(function (f) {
          var wrap = document.createElement('div');
          wrap.className = 'dm-field';
          var lab = document.createElement('label');
          lab.textContent = I18N.t(f[1]);
          wrap.appendChild(lab);
          var ctrl = document.createElement('div');
          ctrl.className = 'dm-ctrl';
          var inp = document.createElement('input');
          inp.type = 'text';
          inp.className = 'inp dm-inp';
          inp.spellcheck = false;
          inp.autocomplete = 'off';
          inp.placeholder = f[2];
          inp.value = dictTemplateOf(f[0], l);
          ctrl.appendChild(inp);
          var rst = document.createElement('button');
          rst.type = 'button';
          rst.className = 'chip dm-reset';
          rst.title = I18N.t('reset');
          rst.textContent = '↺';
          rst.addEventListener('click', function () {
            saveDictTemplate(l, f[0], '').then(function () {          // clear the override → preset default again
              inp.value = dictTemplateOf(f[0], l);
              UI.toast(I18N.t('resetDone'), 'success', 1400);
              refreshLanguages();
            }).catch(function (err) { UI.toast(I18N.t('errorGeneric') + ': ' + err.message, 'error'); });
          });
          ctrl.appendChild(rst);
          wrap.appendChild(ctrl);
          inp.addEventListener('change', function () {
            saveDictTemplate(l, f[0], inp.value).then(function () {
              UI.toast(I18N.t('saved'), 'success', 1400);
              refreshLanguages();
            }).catch(function (err) { UI.toast(I18N.t('errorGeneric') + ': ' + err.message, 'error'); });
          });
          fields.appendChild(wrap);
        });
        row.appendChild(fields);
        box.appendChild(row);
      });
    });
  }

  function presetLabel(kind, cfg) {
    if (typeof cfg === 'string') return cfg ? I18N.t('customUrl') : '—';
    if (!cfg || !cfg.preset) return '—';
    if (cfg.preset === 'custom') return I18N.t('customUrl');
    var p = ExtLinks.find(kind === 'dict' ? ExtLinks.DICTIONARIES : ExtLinks.TRANSLATORS, cfg.preset);
    return p ? p.label : '—';
  }

  function refreshLanguages() {
    return Promise.all([listLanguages(), db.dictionaries.toArray()]).then(function (r) {
      var langs = orderLanguageRows(r[0]), dicts = {};
      r[1].forEach(function (d) { dicts[d.langCode] = d; });
      var list = document.getElementById('langList');
      if (!list) return;
      list.innerHTML = '';
      var summary = document.getElementById('studyLangSummary');
      if (summary) summary.textContent = langs.length ? (langs.length + ' · ' + langs.map(function (l) { return languageLabel(l.code); }).slice(0, 2).join(', ') + (langs.length > 2 ? '…' : '')) : I18N.t('noLanguages');
      if (!langs.length) {
        list.innerHTML = '<div class="empty" style="padding:20px 0;font-size:13px">' + esc(I18N.t('noLanguages')) + '</div>';
        return;
      }
      var active = state.settings.studyLang && langs.some(function (l) { return l.code === state.settings.studyLang; })
        ? state.settings.studyLang : langs[0].code;
      langs.forEach(function (l) {
        var d = dicts[l.code], row = document.createElement('div');
        row.className = 'word-row';
        var dictTxt = d ? (d.count + ' ' + I18N.t('entries')) : I18N.t('noDictShort');
        var iconBtn = function (act, label, path) {
          return '<button class="tbtn" data-act="' + act + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
            '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg></button>';
        };
        row.innerHTML =
          '<input type="radio" name="activeLang" class="wchk" value="' + esc(l.code) + '"' + (l.code === active ? ' checked' : '') + ' aria-label="' + esc(I18N.t('useForReading')) + '">' +
          '<div class="word-main"><div class="word-foreign">' + esc(languageLabel(l.code)) + ' (' + esc(l.code.toUpperCase()) + ')</div>' +
          '<div class="word-sub">' + esc(dictTxt) + ' · ' + esc(presetLabel('dict', (langCfgForRow(l, 'web') || {}).preset || (l.extDict || l.externalDict))) + ' · ' +
          esc(presetLabel('translator', (langCfgForRow(l, 'app') || {}).preset || (l.extTrans || l.externalTranslator))) + '</div></div>' +
          iconBtn('edit', I18N.t('edit'), '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>') +
          iconBtn('del', I18N.t('delete'), '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>');
        row.querySelector('input').addEventListener('change', function () {
          state.settings.studyLang = l.code; setSetting('studyLang', l.code); resolveStudyLang();
        });
        row.querySelector('[data-act="edit"]').addEventListener('click', function () { openLangModal(l); });
        row.querySelector('[data-act="del"]').addEventListener('click', function () {
          UI.confirm(tf('deleteLangQ', l.code), { danger: true, ok: I18N.t('delete') }).then(function (y) {
            if (y) deleteLanguage(l.id).then(refreshLanguages);
          });
        });
        list.appendChild(row);
      });
    });
  }

  /** Fills a <select> with presets grouped as apps / translators / dictionaries, plus "Custom URL scheme". */
  function fillPresetSelect(sel, list, cfg) {
    var labels = { app: 'grpApps', local: 'grpLocal', web: 'grpWeb', translators: 'grpTranslators', dictionaries: 'grpDictionaries' }, groups = {}, order = [];
    sel.textContent = '';
    var none = document.createElement('option'); none.value = ''; none.textContent = '— ' + I18N.t('none') + ' —'; sel.appendChild(none);
    list.forEach(function (p) {
      if (!groups[p.group]) {
        groups[p.group] = document.createElement('optgroup'); groups[p.group].label = I18N.t(labels[p.group]); order.push(p.group);
      }
      var o = document.createElement('option'); o.value = p.id; o.textContent = p.label; groups[p.group].appendChild(o);
    });
    order.forEach(function (g) { sel.appendChild(groups[g]); });
    var c = document.createElement('option'); c.value = 'custom'; c.textContent = I18N.t('customUrl'); sel.appendChild(c);
    var pre = typeof cfg === 'string' ? (cfg ? 'custom' : '') : (cfg && cfg.preset) || '';
    sel.value = Array.prototype.some.call(sel.options, function (o) { return o.value === pre; }) ? pre : '';
  }

  // ===================== LANGUAGE DIALOG: services =====================
  // One "Language" dialog edits both targets of a language:
  //   • online service (web URL template; translators and dictionaries grouped together)
  //   • external application (Android/iOS deep link, same grouped list)
  // The legacy hidden fields (#lExtDictSel/#lExtTransSel…) are still populated for backwards compatibility.
  var LANG_PAIRS = [
    { key: 'online', mode: 'web', defaultKind: 'dict',       visibleSel: 'langOnlineService', visibleUrl: 'langOnlineUrl', reset: 'langOnlineReset', list: langWebList },
    { key: 'app',    mode: 'app', defaultKind: 'translator', visibleSel: 'langExtApp',        visibleUrl: 'langExtAppUrl', reset: 'langExtAppReset', list: langAppList }
  ];

  /** Looks a preset up in both collections; returns 'translator', 'dict' or ''. */
  function langPresetKind(id) {
    if (!id || id === 'custom') return '';
    if (ExtLinks.find(ExtLinks.TRANSLATORS, id)) return 'translator';
    if (ExtLinks.find(ExtLinks.DICTIONARIES, id)) return 'dict';
    return '';
  }

  function langPresetList(kind) {
    return kind === 'translator' ? ExtLinks.TRANSLATORS : ExtLinks.DICTIONARIES;
  }

  /** A preset belongs to a row when it is a native-app preset (app row) or has a web address (web row). */
  function langPresetInMode(id, mode) {
    var kind = langPresetKind(id);
    if (!kind) return false;
    var p = ExtLinks.find(langPresetList(kind), id);
    if (!p) return false;
    if (mode === 'app') return p.group === 'app';
    return !!(p.urls && p.urls.web) || !!p.web;
  }

  /** Default template shown by a row: the web address for online services, the platform deep link for apps. */
  function langPresetUrl(preset, kind, mode) {
    if (!preset || preset === 'custom' || !kind) return '';
    var p = ExtLinks.find(langPresetList(kind), preset);
    if (!p) return '';
    if (mode === 'web') return (p.urls && p.urls.web) || p.web || '';
    return ExtLinks.templateOf(preset, kind);
  }

  function presetItem(p, group) { return { id: p.id, label: p.label, group: group }; }

  /** Online services: the five translators plus dictionary web services, grouped by role. */
  var WEB_TRANSLATORS = { 'google-web': 1, 'yandex-web': 1, 'microsoft-web': 1, 'deepl-web': 1, 'papago-web': 1 };
  function langWebList() {
    var out = [], seen = {};
    var add = function (p, group) {
      if (seen[p.label]) return;                       // one entry per service name
      seen[p.label] = 1;
      out.push(presetItem(p, group));
    };
    ExtLinks.TRANSLATORS.forEach(function (p) { if (WEB_TRANSLATORS[p.id]) add(p, 'translators'); });
    ExtLinks.DICTIONARIES.forEach(function (p) { if ((p.urls && p.urls.web) || p.web) add(p, 'dictionaries'); });
    return out;
  }

  /** External apps: native-app presets from both collections, grouped by role and de-duplicated by name. */
  function langAppList() {
    var out = [], seen = {};
    var add = function (p, group) {
      if (seen[p.label]) return;
      seen[p.label] = 1;
      out.push(presetItem(p, group));
    };
    ExtLinks.TRANSLATORS.forEach(function (p) { if (p.group === 'app') add(p, 'translators'); });
    ExtLinks.DICTIONARIES.forEach(function (p) { if (p.group === 'app') add(p, 'dictionaries'); });
    return out;
  }

  function langCfgOf(lang, kind) {
    return kind === 'dict' ? (lang.extDict || lang.externalDict) : (lang.extTrans || lang.externalTranslator);
  }

  /** True when a config row actually names a service. An empty legacy object {preset:'',custom:''} is NOT a
   *  configuration — treating it as one made "External dictionary" error with "Not configured" even though
   * an online translator (e.g. Yandex Translate) was set up for the language. */
  function langCfgHas(cfg) {
    if (!cfg) return false;
    if (typeof cfg === 'string') return !!cfg.trim();
    return !!(langPresetOfCfg(cfg) || langCustomOfCfg(cfg));
  }

  /** Runtime config for a dictionary/translator action: the saved dialog row first, then the legacy slot. */
  function langCfgForKind(lang, kind) {
    var rows = lang ? [lang.app, lang.online] : [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row) continue;
      var preset = langPresetOfCfg(row), rowKind = row.kind || langPresetKind(preset);
      if (rowKind === kind && langCfgHas(row)) return row;
    }
    var legacy = lang ? langCfgOf(lang, kind) : null;
    return langCfgHas(legacy) ? legacy : null;
  }

  function langPresetOfCfg(cfg) {
    if (typeof cfg === 'string') return cfg.trim() ? 'custom' : '';
    return (cfg && cfg.preset) || '';
  }

  function langCustomOfCfg(cfg) {
    if (typeof cfg === 'string') return cfg.trim();
    return cfg && typeof cfg.custom === 'string' ? cfg.custom.trim() : '';
  }

  /** True when the preset is a native-app preset (offered by the external-app row). */
  function langPresetIsApp(id) {
    var kind = langPresetKind(id);
    if (!kind) return false;
    var p = ExtLinks.find(langPresetList(kind), id);
    return !!(p && p.group === 'app');
  }

  /** Saved configuration of one dialog row; newer records keep the two rows independently. */
  function langCfgForRow(lang, mode) {
    var key = mode === 'web' ? 'online' : 'app';
    if (lang && Object.prototype.hasOwnProperty.call(lang, key)) {
      var row = lang[key];
      if (!row) return null;                            // this row was explicitly cleared
      var rp = langPresetOfCfg(row), rc = langCustomOfCfg(row);
      return { preset: rp === 'custom' ? 'custom' : rp, custom: rc };
    }
    var kinds = ['dict', 'translator'], fallback = null;
    for (var i = 0; i < kinds.length; i++) {
      var cfg = langCfgOf(lang || {}, kinds[i]), preset = langPresetOfCfg(cfg), custom = langCustomOfCfg(cfg);
      if (!preset && !custom) continue;
      // Rows saved by the current dialog remember where they came from; never show them in the other row.
      if (cfg && typeof cfg === 'object' && cfg.via) {
        if (cfg.via === mode) return { preset: preset || 'custom', custom: custom };
        continue;
      }
      if (preset && preset !== 'custom') {
        // Legacy app presets belong to the external-app row only, even though they also have a web address.
        if (mode === 'web' && langPresetIsApp(preset)) continue;
        if (langPresetInMode(preset, mode)) return { preset: preset, custom: custom };
      }
      if (!fallback) fallback = { preset: preset === 'custom' ? 'custom' : '', custom: custom };
    }
    return fallback;
  }

  function fillLangRow(pair, cfg) {
    var sel = $(pair.visibleSel), url = $(pair.visibleUrl);
    if (!sel) return;
    fillPresetSelect(sel, pair.list(), cfg);
    var preset = sel.value, kind = langPresetKind(preset), custom = langCustomOfCfg(cfg);
    if (url) url.value = custom || langPresetUrl(preset, kind, pair.mode);
  }

  /** Mirrors the row selection into the hidden transport fields (older code/tests still read them). */
  function syncLegacyTransport(dictCfg, transCfg) {
    var ds = $('lExtDictSel'), dc = $('lExtDict'), ts = $('lExtTransSel'), tc = $('lExtTrans');
    if (ds) fillPresetSelect(ds, ExtLinks.DICTIONARIES, dictCfg);
    if (ts) fillPresetSelect(ts, ExtLinks.TRANSLATORS, transCfg);
    if (dc) dc.value = langCustomOfCfg(dictCfg);
    if (tc) tc.value = langCustomOfCfg(transCfg);
  }

  /** Reads one row: { kind, cfg }. A custom URL with no preset is stored as a custom template of the row's default kind. */
  function extCfgFromForm(pair) {
    var sel = $(pair.visibleSel);
    var preset = sel ? sel.value : '';
    var url = (($(pair.visibleUrl) || {}).value || '').trim();
    if (!preset) {
      return url ? { kind: pair.defaultKind, cfg: { preset: 'custom', custom: url, via: pair.mode, kind: pair.defaultKind } }
                 : { kind: '', cfg: null };
    }
    var kind = langPresetKind(preset);
    if (preset === 'custom') {
      var ck = kind || pair.defaultKind;
      return { kind: ck, cfg: { preset: 'custom', custom: url, via: pair.mode, kind: ck } };
    }
    var def = langPresetUrl(preset, kind, pair.mode);
    // The web row always keeps its exact web address; the app row only stores a real user override.
    var custom = pair.mode === 'web' ? url : (url && url !== def ? url : '');
    return { kind: kind, cfg: { preset: preset, custom: custom, via: pair.mode, kind: kind } };
  }

  // ----- dictionary import (Web Worker: unzip / untar / xz / parse / index, UI stays responsive) -----
  function cancelDictImport() {
    if (state.dictWorker) { try { state.dictWorker.terminate(); } catch (e) {} state.dictWorker = null; }
    var pr = $('lDictProg'); if (pr) pr.hidden = true;
    var sv = $('langSave'); if (sv) sv.disabled = false;
  }

  /** Runs the import worker. Resolves { count, name, format } or rejects with a readable message. */
  function importDictionary(code, file) {
    return new Promise(function (resolve, reject) {
      if (!window.Worker) { reject(new Error(I18N.t('noWorker'))); return; }
      var w = new Worker('dictworker.js');
      state.dictWorker = w;
      var prog = $('lDictProg'), bar = $('lDictBar'), txt = $('lDictTxt');
      prog.hidden = false; bar.style.width = '0%'; txt.textContent = I18N.t('impRead');
      $('langSave').disabled = true;
      w.onmessage = function (ev) {
        var m = ev.data || {};
        if (m.type === 'progress') {
          bar.style.width = m.pct + '%';
          txt.textContent = I18N.t('imp_' + m.stage) + ' ' + m.pct + '%';
        } else if (m.type === 'done') { cancelDictImport(); resolve(m); }
        else if (m.type === 'error') { cancelDictImport(); reject(new Error(m.message)); }
      };
      w.onerror = function (e) { cancelDictImport(); reject(new Error(e.message || 'Worker error')); };
      w.postMessage({ type: 'import', file: file, lang: code });
    });
  }

  function bindLangModal() {
    var save = document.getElementById('langSave');
    if (!save) return;

    LANG_PAIRS.forEach(function (pair) {
      var sel = $(pair.visibleSel), url = $(pair.visibleUrl), reset = $(pair.reset);
      if (sel) sel.addEventListener('change', function () {
        var kind = langPresetKind(sel.value);
        if (url) url.value = langPresetUrl(sel.value, kind, pair.mode);
      });
      if (reset) reset.addEventListener('click', function (e) {
        e.preventDefault();
        var kind = langPresetKind(sel && sel.value);
        if (url) url.value = langPresetUrl(sel && sel.value, kind, pair.mode);
      });
    });

    save.addEventListener('click', function () {
      var edit = state.langEdit;
      var code = edit ? edit.code : document.getElementById('lCode').value;
      if (!code) { UI.toast(I18N.t('enterLangCode'), 'warn'); return; }

      var d = { preset: '', custom: '' }, t = { preset: '', custom: '' };
      var put = function (r) {
        if (!r || !r.cfg) return;
        if (r.kind === 'translator') t = r.cfg; else d = r.cfg;
      };
      var online = extCfgFromForm(LANG_PAIRS[0]);   // online service
      var app = extCfgFromForm(LANG_PAIRS[1]);      // external app
      put(online);
      put(app);                                     // same kind: the external app wins the legacy slot

      var data = {
        code: code, extDict: d, extTrans: t,
        online: online.cfg || null, app: app.cfg || null,
        externalDict: d.preset === 'custom' ? d.custom : '',
        externalTranslator: t.preset === 'custom' ? t.custom : ''
      };
      var dictFile = document.getElementById('lDict').files[0];
      var saved = edit
        ? updateLanguage(edit.id, { extDict: d, extTrans: t, online: data.online, app: data.app, externalDict: data.externalDict, externalTranslator: data.externalTranslator })
        : addLanguage(data);
      saved.then(function () {
        refreshLanguages(); renderDictManage(); resolveStudyLang();
        if (!dictFile) { window.__closeLangModal(); return; }
        return importDictionary(code, dictFile).then(function (r) {
          UI.toast(tf('dictImported', r.count, r.name), 'success', 5000);
          if (typeof invalidateDictCache === 'function') invalidateDictCache();   // lookups may now find entries
          window.__closeLangModal(); refreshLanguages(); renderDictManage(); resolveStudyLang();
        });
      }).catch(function (err) { UI.toast(I18N.t('importError') + ': ' + err.message, 'error', 7000); });
    });
  }

  /** Opens the "New language" dialog (or edits an existing language); languages already added are shown disabled. */
  function openLangModal(existing) {
    state.langEdit = existing && existing.code ? existing : null;
    var f = document.getElementById('lDict'); if (f) f.value = '';
    $('lDictProg').hidden = true; $('langSave').disabled = false;
    listLanguages().then(function (langs) {
      var have = langs.map(function (l) { return l.code; });
      var sel = document.getElementById('lCode'), firstFree = '';
      sel.innerHTML = '';
      LANGUAGES.forEach(function (l) {
        var opt = document.createElement('option');
        opt.value = l[0];
        var added = have.indexOf(l[0]) > -1;
        opt.textContent = languageLabel(l[0]) + ' (' + l[0] + ')' + (added ? ' ✓' : '');
        opt.disabled = added && !(state.langEdit && state.langEdit.code === l[0]);
        if (!opt.disabled && !firstFree) firstFree = l[0];
        sel.appendChild(opt);
      });
      var e = state.langEdit;
      sel.value = e ? e.code : firstFree;
      sel.disabled = !!e;
      fillLangRow(LANG_PAIRS[0], e ? langCfgForRow(e, 'web') : null);
      fillLangRow(LANG_PAIRS[1], e ? langCfgForRow(e, 'app') : null);
      syncLegacyTransport(e ? langCfgOf(e, 'dict') : null, e ? langCfgOf(e, 'translator') : null);
      var info = $('lDictInfo'); info.textContent = '';
      if (e) getDictionaryMeta(e.code).then(function (m) {
        info.textContent = m ? tf('dictCurrent', m.name || m.source || '', m.count) : '';
      });
      renderDictManage();                               // список шаблонов теперь живёт в модалке
      document.getElementById('langModal').hidden = false;
    });
  }

  // ===================== WORD MODAL =====================
  function bindWordModal() {
    var saveBtn = document.getElementById('wordSave');
    if (!saveBtn) return;
    saveBtn.addEventListener('click', function () {
      var foreign = (document.getElementById('wForeign').value || '').trim() || '-';
      var translation = (document.getElementById('wTranslation').value || '').trim() || '-';
      var context = (document.getElementById('wContext').value || '').trim() || '-';
      var sentenceTranslation = (document.getElementById('wSentenceTranslation').value || '').trim() || '-';
      var bookId = state._wordModalBookId != null ? state._wordModalBookId : state.openBookId;
      addWord({
        foreign: foreign, translation: translation,
        context: context, sentenceTranslation: sentenceTranslation,
        langCode: state.currentLangCode || 'en',
        bookId: bookId
      }).then(function () {
        window.__closeWordModal();
        state._wordModalBookId = null;
        refreshWords();
        syncMarks();
        if (state.dictBookId) refreshDictionaryView();
      }).catch(function (err) { UI.toast(I18N.t('errorGeneric') + ': ' + err.message, 'error'); });
    });
  }

  /**
   * Opens the "New word" form. opts.translation pre-fills the translation (from the dictionary bottom sheet);
   * without it the internal dictionary is consulted. NOTHING is focused on open, so the mobile on-screen keyboard
   * does not pop up and cover the form: the user taps the field they want to edit.
   */
  function openWordModal(word, sentence, bookId, opts) {
    opts = opts || {};
    word = word || '-';
    sentence = sentence || '-';
    var lang = state.currentLangCode || 'en';
    state._wordModalBookId = bookId || null;
    var active = document.activeElement;
    if (active && active !== document.body && active.blur) active.blur();     // drop any focused input (keyboard)
    var pre = opts.translation != null ? Promise.resolve(opts.translation) : lookupWord(lang, word).catch(function () { return null; });
    pre.then(function (tr) {
      document.getElementById('wForeign').value = word;
      document.getElementById('wTranslation').value = tr || '-';
      document.getElementById('wContext').value = sentence;
      document.getElementById('wSentenceTranslation').value = '-';
      document.getElementById('wordModal').hidden = false;
      var box = document.getElementById('wordBox');          // focus the dialog container itself (not an input)
      if (box) box.focus({ preventScroll: true });
    });
  }

  // ===================== DICTIONARY VIEW =====================
  function bindDictionaryView() {
    var back = document.getElementById('dictBackBtn');
    var exp = document.getElementById('exportTsvBtn');
    if (back) back.addEventListener('click', function () {
      state.dictBookId = null;
      showTab('library');
    });
    if (exp) exp.addEventListener('click', exportCurrentDictionary);
  }

  function openDictionaryView(bookId) {
    state.dictBookId = Number(bookId);
    showTab('dict');
    getBook(bookId).then(function (b) {
      var t = document.getElementById('dictTitle');
      if (t) t.textContent = b ? b.title : I18N.t('dictTitle');
    });
    refreshDictionaryView();
  }

  function refreshDictionaryView() {
    if (!state.dictBookId) return;
    listWordsForBook(state.dictBookId).then(function (words) {
      var box = document.getElementById('dictList');
      var empty = document.getElementById('emptyDict');
      if (!box) return;
      box.innerHTML = '';
      if (!words.length) {
        if (empty) { box.appendChild(empty); empty.hidden = false; }
        return;
      }
      if (empty) empty.hidden = true;
      words.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
      words.forEach(function (w) {
        var row = document.createElement('div');
        row.className = 'dict-row';
        row.innerHTML =
          '<div class="dict-cell"><strong>' + esc(w.foreign) + '</strong></div>' +
          '<div class="dict-cell">' + esc(w.translation) + '</div>' +
          '<div class="dict-cell dict-muted">' + esc(w.context) + '</div>' +
          '<div class="dict-cell dict-muted">' + esc(w.sentenceTranslation || '-') + '</div>';
        box.appendChild(row);
      });
    });
  }

  function exportCurrentDictionary() {
    if (!state.dictBookId) return;
    listWordsForBook(state.dictBookId).then(function (words) {
      if (!words.length) { UI.toast(I18N.t('dictEmpty'), 'warn'); return; }
      var lines = words.map(function (w) {
        return [
          cleanTsv(w.foreign),
          cleanTsv(w.translation),
          cleanTsv(w.context),
          cleanTsv(w.sentenceTranslation || '-')
        ].join('\t');
      });
      var blob = new Blob([lines.join('\n')], { type: 'text/tab-separated-values;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      getBook(state.dictBookId).then(function (b) {
        var safeTitle = (b && b.title ? b.title : 'dictionary').replace(/[\\/:*?"<>|]+/g, '_');
        var a = document.createElement('a');
        a.href = url;
        a.download = safeTitle + '.tsv';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
      });
    });
  }

  function cleanTsv(s) {
    return String(s == null ? '' : s).replace(/[\t\r\n]+/g, ' ').trim();
  }

  // ===================== QUIZ =====================
  function bindQuiz() {
    var addWordBtn = $('addWordBtn'), startBtn = $('startQuizBtn'), quitBtn = $('quitQuiz');
    if (addWordBtn) addWordBtn.addEventListener('click', function () {
      openWordModal('-', '-', state.openBookId);
    });
    if (startBtn) startBtn.addEventListener('click', startQuiz);
    if (quitBtn) quitBtn.addEventListener('click', quitQuiz);

    // Word sorting: arrow = order, label = type (same pattern as the bookshelf)
    var ws = $('wordSortBtn');
    if (ws) ws.addEventListener('click', function (e) {
      if (e.target.closest('#wordSortDir')) {
        state.wordSortDir = -state.wordSortDir;
        setSetting('wordSortDir', state.wordSortDir);
      } else {
        state.wordSortKey = state.wordSortKey === 'createdAt' ? 'foreign' : 'createdAt';
        setSetting('wordSortKey', state.wordSortKey);
      }
      updateWordSortUI();
      renderQuizHome();
    });

    // Book menu
    var menu = $('bookMenu');
    $('bookSelBtn').addEventListener('click', function () { menu.hidden = !menu.hidden; });
    document.addEventListener('pointerdown', function (e) {
      if (menu.hidden || menu.contains(e.target) || e.target.closest('#bookSelBtn')) return;
      menu.hidden = true;
    }, true);
    $('booksAll').addEventListener('click', function () { setAllBooks(true); });
    $('booksNone').addEventListener('click', function () { setAllBooks(false); });

    // Word selection
    $('wordsAll').addEventListener('click', function () { setVisibleChecked(true); });
    $('wordsNone').addEventListener('click', function () { setVisibleChecked(false); });
  }

  function updateWordSortUI() {
    var l = $('wordSortLabel'), d = $('wordSortDir');
    if (!l || !d) return;
    l.textContent = state.wordSortKey === 'foreign' ? I18N.t('sortName') : I18N.t('sortAdded');
    d.textContent = state.wordSortDir === -1 ? '↓' : '↑';
  }

  /** Front/back field pickers (two columns). Every side keeps at least one field. */
  function renderSides() {
    [['sideFront', 'cardFront'], ['sideBack', 'cardBack']].forEach(function (p) {
      var box = $(p[0]);
      if (!box) return;
      box.innerHTML = '';
      FIELDS.forEach(function (f) {
        var lab = document.createElement('label');
        lab.className = 'side-opt';
        var chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = state[p[1]].indexOf(f.id) > -1;
        chk.addEventListener('change', function () {
          var next = FIELDS.map(function (x) { return x.id; }).filter(function (id) {
            return id === f.id ? chk.checked : state[p[1]].indexOf(id) > -1;
          });
          if (!next.length) { chk.checked = true; UI.toast(I18N.t('keepOneField'), 'warn'); return; }
          state[p[1]] = next;
          setSetting(p[1], next);
        });
        var span = document.createElement('span');
        span.textContent = I18N.t(f.label);
        lab.appendChild(chk);
        lab.appendChild(span);
        box.appendChild(lab);
      });
    });
  }

  function wkey(w) { return w.bookId == null ? 0 : Number(w.bookId); }

  /** Words of the selected books, ordered by the chosen word sort. */
  function sortedVisible() {
    var q = state.quiz, k = state.wordSortKey, d = state.wordSortDir;
    var arr = q.words.filter(function (w) { return q.books.has(wkey(w)); });
    arr.sort(function (a, b) {
      var r = k === 'foreign'
        ? String(a.foreign).localeCompare(String(b.foreign), undefined, { sensitivity: 'base' })
        : (a.createdAt || 0) - (b.createdAt || 0);
      return r * d;
    });
    return arr;
  }

  /** Reloads words + books, keeps the user's selection and auto-selects new books / words. */
  function refreshWords() {
    return Promise.all([listWords(), listBooks()]).then(function (r) {
      var q = state.quiz, words = r[0];
      q.words = words;
      q.booksList = r[1];
      q.counts = {};
      words.forEach(function (w) { var k = wkey(w); q.counts[k] = (q.counts[k] || 0) + 1; });

      var keys = q.booksList.map(function (b) { return b.id; });
      if (q.counts[0]) keys.push(0);
      keys.forEach(function (k) {
        if (!q.knownBooks.has(k)) { q.knownBooks.add(k); q.books.add(k); }
      });
      Array.from(q.knownBooks).forEach(function (k) {
        if (keys.indexOf(k) < 0) { q.knownBooks.delete(k); q.books.delete(k); }
      });

      var ids = new Set(words.map(function (w) { return w.id; }));
      words.forEach(function (w) {
        if (!q.knownWords.has(w.id)) { q.knownWords.add(w.id); if (q.books.has(wkey(w))) q.checked.add(w.id); }
      });
      Array.from(q.knownWords).forEach(function (id) {
        if (!ids.has(id)) { q.knownWords.delete(id); q.checked.delete(id); }
      });
      renderQuizHome();
    });
  }

  function setAllBooks(on) {
    var q = state.quiz;
    Object.keys(q.counts).concat(q.booksList.map(function (b) { return b.id; })).forEach(function (k) {
      setBookSelected(Number(k), on, true);
    });
    renderQuizHome();
  }

  function setBookSelected(key, on, silent) {
    var q = state.quiz;
    if (on) q.books.add(key); else q.books.delete(key);
    q.words.forEach(function (w) {
      if (wkey(w) !== key) return;
      if (on) q.checked.add(w.id); else q.checked.delete(w.id);
    });
    if (!silent) renderQuizHome();
  }

  function setVisibleChecked(on) {
    var q = state.quiz;
    sortedVisible().forEach(function (w) { if (on) q.checked.add(w.id); else q.checked.delete(w.id); });
    renderQuizHome();
  }

  function renderBookMenu() {
    var q = state.quiz, list = $('bookMenuList'), total = 0, sel = 0;
    list.innerHTML = '';
    var entries = q.booksList.map(function (b) { return { key: b.id, title: b.title }; });
    if (q.counts[0]) entries.push({ key: 0, title: I18N.t('noBook') });
    entries.forEach(function (e) {
      total++;
      if (q.books.has(e.key)) sel++;
      var row = document.createElement('label');
      row.className = 'menu-row';
      row.innerHTML = '<input type="checkbox"' + (q.books.has(e.key) ? ' checked' : '') + '>' +
        '<span class="menu-name">' + esc(e.title) + '</span>' +
        '<span class="menu-count">' + (q.counts[e.key] || 0) + '</span>';
      row.querySelector('input').addEventListener('change', function () { setBookSelected(e.key, this.checked); });
      list.appendChild(row);
    });
    $('bookSelLabel').textContent = I18N.t('books') + ' (' + sel + '/' + total + ')';
  }

  function renderQuizHome() {
    var q = state.quiz, box = $('wordsList');
    if (!box) return;
    var titles = {};
    q.booksList.forEach(function (b) { titles[b.id] = b.title; });
    var vis = sortedVisible(), now = Date.now();
    var statusLbl = { 'new': 'new', learning: 'learning', relearning: 'learning', review: 'due' };

    box.innerHTML = '';
    $('emptyWords').hidden = q.words.length > 0;

    vis.forEach(function (w) {
      var st = Quiz.statusOf(w), due = st === 'new' || (w.nextReviewDate || 0) <= now;
      var row = document.createElement('div');
      row.className = 'word-row';
      row.innerHTML =
        '<input type="checkbox" class="wchk" aria-label="Select word"' + (q.checked.has(w.id) ? ' checked' : '') + '>' +
        '<div class="word-main">' +
          '<div class="word-foreign">' + esc(w.foreign) +
            (due ? ' <span class="word-due' + (st === 'new' ? ' new' : '') + '">' + esc(I18N.t(st === 'new' ? 'statNew' : (st === 'review' ? 'dueWords' : 'statLearning'))) + '</span>' : '') +
          '</div>' +
          '<div class="word-sub">' + esc(w.translation) + ' · ' + esc(w.bookId != null && titles[w.bookId] ? titles[w.bookId] : I18N.t('noBook')) + '</div>' +
        '</div>' +
        '<button class="tbtn" type="button" aria-label="Delete">' +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>' +
        '</button>';
      row.querySelector('.wchk').addEventListener('change', function () {
        if (this.checked) q.checked.add(w.id); else q.checked.delete(w.id);
        updateQuizCounts();
      });
      row.querySelector('.tbtn').addEventListener('click', function () {
        UI.confirm(I18N.t('deleteWordQ'), { danger: true, ok: I18N.t('delete') }).then(function (y) {
          if (y) deleteWord(w.id).then(function () { refreshWords(); syncMarks(); });
        });
      });
      box.appendChild(row);
    });

    renderBookMenu();
    $('statTotal').textContent = q.words.length;
    updateQuizCounts(vis);
  }

  function srsCfg(selectedCount) {
    var n = state.settings.newPerSession;
    // A session can never introduce more new words than the user has actually selected.
    if (selectedCount != null) n = Math.min(n, Math.max(0, selectedCount));
    return { newPerSession: n };
  }

  /** Updates the Due / New / Learning counters, the "Selected n / m" header and the Start button state. */
  function updateQuizCounts(vis) {
    var q = state.quiz, now = Date.now();
    vis = vis || sortedVisible();
    var chosen = vis.filter(function (w) { return q.checked.has(w.id); });
    var limit = state.settings.newPerSession;
    var c = Quiz.counts(chosen, now, srsCfg(chosen.length));
    var sb = $('startQuizBtn');
    sb.disabled = c.queue === 0;
    $('statDue').textContent = c.due;
    $('statNew').textContent = c.newCount;
    $('statLearning').textContent = c.learning;
    $('wordsHeadCount').textContent = I18N.t('selected') + ': ' + chosen.length + ' / ' + vis.length;
    var hint = $('quizHint'), msg = '';
    if (chosen.length && c.queue === 0) {
      var next = Quiz.nextDueAt(chosen, now);
      msg = next ? tf('nextReviewIn', Quiz.formatInterval(next - now)) : I18N.t('newLimitZero');
    } else if (chosen.length && limit > chosen.length) {
      msg = tf('newLimitAboveSelected', limit, chosen.length);
    }
    if (hint) {
      hint.textContent = msg;
      hint.hidden = !msg;
    }
  }

  // ----- SRS study session (SM-2 / Anki-style; see quiz.js) -----
  function startQuiz() {
    var q = state.quiz;
    var words = sortedVisible().filter(function (w) { return q.checked.has(w.id); });
    if (!words.length) return;
    var sess = new Quiz.Session(words, Date.now(), srsCfg(words.length));
    if (sess.finished()) { UI.toast(I18N.t('nothingDue'), 'info'); return; }
    state.srs = sess;
    state.srsWrites = Promise.resolve();
    $('bookMenu').hidden = true;
    $('quizHome').hidden = true;
    $('quizSession').hidden = false;
    renderQuestion();
  }

  function renderQuestion() {
    var sess = state.srs;
    if (!sess) return;
    var card = sess.current();
    if (!card) { finishQuiz(); return; }
    var pt = $('quizProgressText');
    if (pt) pt.textContent = tf('quizLeft', sess.remaining());
    var bar = $('quizBar');
    if (bar) bar.style.width = Math.round(100 * sess.graduated / Math.max(1, sess.total)) + '%';
    renderFC(card);
  }

  /** Stacks the enabled fields of one side vertically (word → translation → sentence → sentence translation). */
  function faceHtml(w, ids) {
    var html = FIELDS.filter(function (f) { return ids.indexOf(f.id) > -1; }).map(function (f) {
      var v = w[f.key];
      if (v == null || String(v).trim() === '' || String(v).trim() === '-') return '';
      return '<div class="fc-field ' + f.cls + '">' + esc(v) + '</div>';
    }).join('');
    return html || '<div class="fc-field fc-tr">—</div>';
  }

  function renderFC(w) {
    var revealed = false, sess = state.srs;
    var body = $('quizBody'), footer = $('quizFooter');
    var st = Quiz.statusOf(w);
    var stLabel = I18N.t(st === 'new' ? 'statNew' : (st === 'review' ? 'stReview' : (st === 'learning' ? 'statLearning' : 'stRelearning')));
    body.innerHTML = '<div class="flashcard" id="fcCard" role="button" tabindex="0" aria-label="' + esc(I18N.t('tapReveal')) + '">' +
      '<span class="fc-status fc-status-' + st + '">' + esc(stLabel) + '</span>' +
      '<div class="fc-face" id="fcFace">' + faceHtml(w, state.cardFront) + '</div>' +
      '<div class="fc-hint" id="fcHint">' + esc(I18N.t('tapReveal')) + '</div></div>' +
      '<div class="fc-actions" id="fcActions" hidden></div>';
    footer.innerHTML = '';
    var card = $('fcCard'), acts = $('fcActions');
    function reveal() {
      if (revealed) return;
      revealed = true;
      $('fcFace').innerHTML = faceHtml(w, state.cardBack); // flip to the back side
      $('fcHint').hidden = true;
      var labels = Quiz.previewLabels(w, Date.now(), srsCfg());   // next interval under each button
      acts.innerHTML = [['again', 1], ['hard', 2], ['good', 3], ['easy', 4]].map(function (b, i) {
        return '<button class="btn ' + b[0] + '" data-g="' + b[1] + '"><span class="gl">' + esc(I18N.t(b[0])) + '</span><span class="gi">' + esc(labels[i]) + '</span></button>';
      }).join('');
      acts.hidden = false;
      Array.prototype.forEach.call(acts.children, function (btn) {
        btn.addEventListener('click', function () { rate(Number(btn.getAttribute('data-g'))); });
      });
    }
    card.addEventListener('click', reveal);
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reveal(); } });
    function rate(g) {
      var res = sess.answer(g, Date.now());
      if (res) {                                              // saved immediately: quitting mid-session loses nothing
        state.srsWrites = state.srsWrites.then(function () { return updateWordSrs(res.id, res.patch); }).catch(function () {});
      }
      renderQuestion();
    }
  }

  function finishQuiz() {
    var sess = state.srs;
    state.srsWrites.then(function () {
      state.srs = null;
      $('quizSession').hidden = true;
      $('quizHome').hidden = false;
      refreshWords();
      if (sess) {
        var r = sess.ratings, ok = r[2] + r[3] + r[4];
        UI.alert(tf('quizDoneSrs', sess.answers, r[1], ok, sess.total));
      }
    });
  }

  function quitQuiz() {
    UI.confirm(I18N.t('quitQuizQ')).then(function (y) {
      if (!y) return;
      state.srsWrites.then(function () {
        state.srs = null;
        $('quizSession').hidden = true;
        $('quizHome').hidden = false;
        refreshWords();
      });
    });
  }

  // ===================== UTIL =====================
  function $(id) { return document.getElementById(id); }
  /** I18N.t with {0},{1}… placeholders. */
  function tf(key) {
    var out = I18N.t(key);
    for (var i = 1; i < arguments.length; i++) out = out.replace('{' + (i - 1) + '}', arguments[i]);
    return out;
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
})();
