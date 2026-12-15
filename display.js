/* global getSetting, setSetting, saveProgressLS */
/**
 * Display — global book display settings, shared by the reader's quick-settings bar and the Settings tab.
 *
 *   orientation  0 | 90 | 180 | 270            CSS rotation of the reader only (the app chrome / tab bar stays portrait)
 *                                               0 = portrait (bottom), 90 = right, 180 = top, 270 = left
 *                                               (the UI shows the four icons rotated counter-clockwise; no “Auto” mode)
 *   bookZoom     0.5 … 4                        scales ONLY the book content (never the app chrome); continuous (0.01 steps)
 *   bookLocked   boolean                        freezes zoom + panning (also blocks pinch gestures)
 *
 * Fullscreen is intentionally not supported. This module never calls the Fullscreen API, never enters
 * fullscreen automatically and never changes the screen mode.
 *
 * Horizontal position is not a setting: zoomed pages are panned by dragging (touch, or the left mouse button held down).
 *
 * Any control carrying one of these data attributes is wired automatically and kept in sync, wherever it lives:
 *   [data-disp="bookZoom"]   range input          [data-disp-val="bookZoom"]  value label
 *   [data-disp-orient="0|90|180|270"]
 *   [data-disp-lock]                              [data-disp-reset="bookZoom"]
 */
var Display = (function () {
  'use strict';

  var KEYS = ['orientation', 'bookZoom', 'bookLocked'];
  var DEFAULTS = { orientation: 0, bookZoom: 1, bookLocked: false };
  var LIMITS = { bookZoom: [0.5, 4, 0.01] };

  var S = Object.assign({}, DEFAULTS);
  var subs = [];
  var active = false;            // true while the reader tab is showing (rotation only applies then)
  var root = document.documentElement;

  var clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  var round = function (v, step) { return Math.round(v / step) * step; };

  function sanitize(k, v) {
    if (k === 'bookZoom') {
      var L = LIMITS[k], n = Number(v);
      if (!isFinite(n)) return DEFAULTS[k];
      return Number(clamp(round(n, L[2]), L[0], L[1]).toFixed(2));
    }
    if (k === 'orientation') return (v === 0 || v === 90 || v === 180 || v === 270) ? v : (/^(0|90|180|270)$/.test(String(v)) ? Number(v) : DEFAULTS.orientation);
    if (k === 'bookLocked') return !!v;
    return v;
  }

  function get() { return Object.assign({}, S); }
  function onChange(fn) { subs.push(fn); }
  function emit(changed, opts) { subs.forEach(function (fn) { try { fn(get(), changed, opts || {}); } catch (e) { console.error('[Display]', e); } }); }

  // ===================== EPUB dark / AMOLED contrast =====================
  /* EPUB files often hardcode text colors and white page backgrounds. Inject a high-specificity,
     !important stylesheet into every EPUB iframe so Dark and AMOLED themes always stay readable. */
  var EPUB_THEME_STYLE_ID = 'rl-theme-contrast';

  function isDarkTheme() {
    var t = root.getAttribute('data-theme');
    return t === 'dark' || t === 'amoled';
  }

  function cssVar(cs, name, fallback) {
    var v = cs.getPropertyValue(name).trim();
    return v || fallback;
  }

  function epubThemeCss() {
    var cs = getComputedStyle(root);
    var text = cssVar(cs, '--text', '#121212');
    var bg = cssVar(cs, '--bg', '#ffffff');
    var accent = cssVar(cs, '--accent', '#1a73e8');
    var sel = cssVar(cs, '--sel', 'rgba(26,115,232,.32)');
    var rt = cssVar(cs, '--mk-rt', '#a15c00');
    var vocab = cssVar(cs, '--mk-vocab', 'rgba(255,193,7,.40)');
    var look = cssVar(cs, '--mk-look', 'rgba(66,165,245,.30)');
    var dark = isDarkTheme();
    var css = 'html,html body{background:' + bg + ' !important;color:' + text + ' !important;color-scheme:' + (dark ? 'dark' : 'light') + '}' +
      'html ::selection{background:' + sel + ' !important;color:' + text + ' !important}';
    if (!dark) return css;

    var keep = ':not(#rl-theme-keep)'; // raises specificity so publisher rules lose even when they use !important
    return css +
      'html body *' + keep + '{color:' + text + ' !important;-webkit-text-fill-color:' + text + ' !important;background:transparent !important}' +
      'html body a' + keep + ',html body a *' + keep + '{color:' + accent + ' !important;-webkit-text-fill-color:' + accent + ' !important}' +
      'html body mark' + keep + '{background:' + vocab + ' !important;color:' + text + ' !important}' +
      'html body .rt-vocab' + keep + '{background:' + vocab + ' !important}' +
      'html body .rt-look' + keep + '{background:' + look + ' !important}' +
      'html body .rt-vocab[data-tr]' + keep + '::before{color:' + rt + ' !important}' +
      'html body img' + keep + ',html body svg' + keep + '{background:transparent !important}';
  }

  function applyEpubTheme(doc) {
    if (!doc) return;
    var head = doc.head || doc.documentElement;
    if (!head) return;
    var st = doc.getElementById(EPUB_THEME_STYLE_ID);
    if (!st) {
      st = doc.createElement('style');
      st.id = EPUB_THEME_STYLE_ID;
      head.appendChild(st);
    }
    st.textContent = epubThemeCss();
  }

  function refreshEpubTheme() {
    var wrap = document.getElementById('epubWrap');
    if (!wrap) return;
    var bg = cssVar(getComputedStyle(root), '--bg', '#ffffff');
    wrap.querySelectorAll('iframe').forEach(function (fr) {
      try { fr.style.backgroundColor = bg; } catch (e) {}
      var doc = null;
      try { doc = fr.contentDocument; } catch (e) {}
      if (doc && doc.documentElement) applyEpubTheme(doc);
      if (!fr._rlThemeHooked) {
        fr._rlThemeHooked = true;
        fr.addEventListener('load', function () {
          try {
            fr.style.backgroundColor = cssVar(getComputedStyle(root), '--bg', '#ffffff');
            applyEpubTheme(fr.contentDocument);
          } catch (e) {}
        });
      }
    });
  }

  function watchEpubTheme() {
    var wrap = document.getElementById('epubWrap');
    if (!wrap || typeof MutationObserver === 'undefined') { refreshEpubTheme(); return; }
    // New iframes appear when a book is opened or the EPUB manager pre-renders neighbouring sections.
    new MutationObserver(refreshEpubTheme).observe(wrap, { childList: true, subtree: true });
    // Theme chips change <html data-theme>; repaint every already-loaded EPUB frame and refresh typography.
    new MutationObserver(function () {
      try { if (typeof Reader !== 'undefined' && typeof Reader.updateStyles === 'function') Reader.updateStyles(); } catch (e) {}
      refreshEpubTheme();
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    // Reader.updateStyles() is called for font/typography changes too; keep the contrast layer in sync.
    if (typeof Reader !== 'undefined' && typeof Reader.updateStyles === 'function' && !Reader.__rlThemeHooked) {
      var orig = Reader.updateStyles;
      Reader.updateStyles = function () {
        var r = orig.apply(this, arguments);
        try { refreshEpubTheme(); } catch (e) {}
        return r;
      };
      Reader.__rlThemeHooked = true;
    }
    refreshEpubTheme();
  }

  // ===================== Orientation =====================
  function currentAngle() {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
    if (typeof window.orientation === 'number') return (window.orientation + 360) % 360;
    return 0;
  }

  function cssRotate(deg) {
    if (deg) root.setAttribute('data-css-rotate', String(deg)); else root.removeAttribute('data-css-rotate');
  }

  function unlockOrientation() {
    cssRotate(0);
    try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
  }

  /** The app chrome (library, quiz, settings, tab bar) always stays in portrait; only the book rotates. */
  function lockMainPortrait() {
    cssRotate(0);
    try {
      if (screen.orientation && screen.orientation.lock) {
        var p = screen.orientation.lock('portrait-primary');
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }

  /** Rotates only the reader view with CSS so the main UI / bottom tab bar stay in portrait. Never enters fullscreen. */
  function applyOrientation() {
    var o = S.orientation;
    if (!active) { unlockOrientation(); lockMainPortrait(); return Promise.resolve(0); }
    // Keep the whole app in portrait; rotate only .reader-root (the tab bar lives outside it).
    lockMainPortrait();
    cssRotate(((o - currentAngle()) % 360 + 360) % 360);
    return Promise.resolve('css');
  }

  // ===================== State =====================
  function applyCss() {
    root.style.setProperty('--book-zoom', S.bookZoom);
    root.classList.toggle('book-locked', S.bookLocked);
  }

  var liveRaf = 0;
  /**
   * Updates settings. opts.live: no persistence / side effects yet (used while dragging a slider or pinching;
   * the final value is persisted by the 'change' event / gesture end). opts.force: bypass the lock.
   */
  function set(patch, opts) {
    opts = opts || {};
    var changed = {}, any = false;
    KEYS.forEach(function (k) {
      if (!(k in patch)) return;
      if (S.bookLocked && !opts.force && k === 'bookZoom') return;   // locked: zoom is frozen
      var v = sanitize(k, patch[k]);
      if (v !== S[k]) { S[k] = v; changed[k] = true; any = true; }
    });
    // end of a gesture / slider drag: tell the reader to commit (re-render at the final zoom) even if the value did not change
    if (opts.persist && 'bookZoom' in patch && !S.bookLocked) { changed.bookZoom = true; any = true; }
    if (!any && !opts.persist) return Promise.resolve();
    // Live zoom (pinch / slider drag): touchmove fires far more often than frames — a full style recalculation
    // and control re-render per event is exactly what froze the UI while zooming. The CSS variable repaint and
    // the control sync are coalesced into ONE requestAnimationFrame; the reader's transform preview still
    // reacts to every event immediately.
    if (opts.live && changed.bookZoom) {
      emit(changed, opts);
      if (!liveRaf) liveRaf = requestAnimationFrame(function () { liveRaf = 0; applyCss(); render(); });
      return Promise.resolve();
    }
    applyCss();
    var jobs = [];
    if (changed.orientation) jobs.push(applyOrientation());
    if (!opts.live) KEYS.forEach(function (k) { if (changed[k] || (opts.persist && k in patch)) setSetting(k, S[k]).catch(function () {}); });
    emit(changed, opts);
    render();
    return Promise.all(jobs);
  }

  /** Loads the saved values (call once at boot). */
  function load() {
    return Promise.all(KEYS.map(function (k) { return getSetting(k, DEFAULTS[k]); })).then(function (vals) {
      KEYS.forEach(function (k, i) { S[k] = sanitize(k, vals[i]); });
      applyCss(); emit({}, { load: true }); render(); lockMainPortrait();
    });
  }

  /** Reader opened / closed or its tab shown / hidden. Rotation only applies while reading. */
  function enterReader() { active = true; applyCss(); return applyOrientation(); }
  function leaveReader() { active = false; unlockOrientation(); lockMainPortrait(); return Promise.resolve(); }

  // ===================== Controls (reader bar + Settings tab) =====================
  function pct(k, v) { return Math.round(v * 100) + '%'; }

  function render() {
    document.querySelectorAll('[data-disp]').forEach(function (el) {
      var k = el.getAttribute('data-disp');
      if (document.activeElement !== el || el.disabled) el.value = S[k];
      el.disabled = S.bookLocked;
      el.setAttribute('aria-valuetext', pct(k, S[k]));
    });
    document.querySelectorAll('[data-disp-val]').forEach(function (el) {
      var k = el.getAttribute('data-disp-val'); el.textContent = pct(k, S[k]);
    });
    document.querySelectorAll('[data-disp-reset]').forEach(function (el) { el.disabled = S.bookLocked; });
    document.querySelectorAll('[data-disp-orient]').forEach(function (el) {
      var v = el.getAttribute('data-disp-orient'), on = String(S.orientation) === v;
      el.setAttribute('aria-pressed', String(on)); el.classList.toggle('active', on); el.classList.toggle('chip-active', on);
    });
    document.querySelectorAll('[data-disp-lock]').forEach(function (el) {
      el.setAttribute('aria-pressed', String(S.bookLocked));
      if (el.getAttribute('role') === 'switch') el.setAttribute('aria-checked', String(S.bookLocked));
      el.classList.toggle('active', S.bookLocked);
      el.classList.toggle('on', S.bookLocked);
    });
  }

  function bind() {
    function onOrientationChange() {
      if (active) applyOrientation();
    }
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', onOrientationChange);
    else window.addEventListener('orientationchange', onOrientationChange);
    document.addEventListener('input', function (e) {
      var el = e.target.closest && e.target.closest('input[data-disp]');
      if (el) set((function (o) { o[el.getAttribute('data-disp')] = el.value; return o; })({}), { live: true });
    });
    document.addEventListener('change', function (e) {          // slider released: persist the final value
      var el = e.target.closest && e.target.closest('input[data-disp]');
      if (el) { var k = el.getAttribute('data-disp'), p = {}; p[k] = el.value; set(p, { persist: true }); }
    });
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('[data-disp-orient],[data-disp-lock],[data-disp-reset]');
      if (!t || t.disabled) return;
      if (t.hasAttribute('data-disp-orient')) {
        // Exactly four locks, no text and no “Auto”: tapping a button always selects that angle.
        set({ orientation: t.getAttribute('data-disp-orient') });
      } else if (t.hasAttribute('data-disp-lock')) {
        set({ bookLocked: !S.bookLocked }, { force: true });
      } else if (t.hasAttribute('data-disp-reset')) {
        var key = t.getAttribute('data-disp-reset'), pp = {}; pp[key] = DEFAULTS[key]; set(pp, { persist: true });
      }
    });
    watchEpubTheme();
    render();
  }

  return {
    get: get, set: set, load: load, bind: bind, render: render, onChange: onChange,
    enterReader: enterReader, leaveReader: leaveReader, DEFAULTS: DEFAULTS, LIMITS: LIMITS
  };
})();
