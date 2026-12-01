/**
 * TapZone — the reader's "menu tap zone": the screen area whose tap toggles the reader menu / display-settings
 * panel. A tap anywhere else pages the book (see app.js). Mode 'center' = a square in the middle, 'tb' = the top &
 * bottom edges, 'lr' = the left & right edges; size 10–60 (% of the reader viewport).
 *
 * Stored in localStorage as { mode: 'center'|'tb'|'lr', size } (default { mode: 'center', size: 35 }).
 *
 * One store, many controls: every [data-tapzone-mode] button / [data-tapzone-size] slider / [data-tapzone-size-val]
 * label — in the reader panel AND in the Settings tab — is wired here and re-rendered from the same state, so the
 * two UIs can never desynchronize (single source of truth).
 */
var TapZone = (function () {
  'use strict';

  var KEY = 'readligero.tapZone';
  var MODES = ['center', 'tb', 'lr'];
  var DEFAULTS = { mode: 'center', size: 35 };
  var MIN = 10, MAX = 60, STEP = 5;

  var hadStored = false;
  var state = load();
  var subs = [];

  function clampSize(v) {
    var n = Math.round(Number(v) / STEP) * STEP;
    return isFinite(n) ? Math.min(MAX, Math.max(MIN, n)) : DEFAULTS.size;
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) {}
    if (raw) {
      hadStored = true;
      try {
        var s = JSON.parse(raw);
        return {
          mode: MODES.indexOf(s && s.mode) > -1 ? s.mode : DEFAULTS.mode,
          size: clampSize(s && s.size != null ? s.size : DEFAULTS.size)
        };
      } catch (e) {}
    }
    return { mode: DEFAULTS.mode, size: DEFAULTS.size };
  }

  function persist() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  function get() { return { mode: state.mode, size: state.size }; }

  /** True when the user already has a stored zone (used to migrate the old center/edges setting exactly once). */
  function hasStored() { return hadStored; }

  function set(patch) {
    if (!patch) { render(); return; }
    var mode = MODES.indexOf(patch.mode) > -1 ? patch.mode : state.mode;
    var size = patch.size != null ? clampSize(patch.size) : state.size;
    if (mode !== state.mode || size !== state.size) {
      state = { mode: mode, size: size };
      persist();
      subs.forEach(function (fn) { try { fn(get()); } catch (e) { console.error('[TapZone]', e); } });
    }
    render();
  }

  function onChange(fn) { subs.push(fn); }

  /** True when the normalized point (nx, ny in 0..1 of the reader viewport) is inside the menu zone. */
  function hit(nx, ny) {
    var s = state.size / 100;
    if (state.mode === 'center') {
      var half = s / 2;
      return Math.abs(nx - 0.5) <= half && Math.abs(ny - 0.5) <= half;
    }
    if (state.mode === 'tb') return ny <= s || ny >= 1 - s;   // top & bottom edges
    if (state.mode === 'lr') return nx <= s || nx >= 1 - s;   // left & right edges
    return false;
  }

  // ===================== Controls (reader panel + Settings tab: one source of truth) =====================
  function render() {
    var mode = state.mode, size = state.size;
    Array.prototype.forEach.call(document.querySelectorAll('[data-tapzone-mode]'), function (el) {
      var on = el.getAttribute('data-tapzone-mode') === mode;
      el.setAttribute('aria-pressed', String(on));
      el.classList.toggle('active', on);
      el.classList.toggle('chip-active', on);
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[data-tapzone-size]'), function (el) {
      if (document.activeElement !== el) el.value = size;
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-tapzone-size-val]'), function (el) {
      el.textContent = size + '%';
    });
    paintOverlay();
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-tapzone-mode]');
      if (!b || b.disabled) return;
      set({ mode: b.getAttribute('data-tapzone-mode') });
    });
    document.addEventListener('input', function (e) {          // live while the slider is dragged
      var el = e.target.closest && e.target.closest('input[data-tapzone-size]');
      if (el) set({ size: Number(el.value) });
    });
    document.addEventListener('change', function (e) {        // slider released: repaint (labels may need refresh)
      var el = e.target.closest && e.target.closest('input[data-tapzone-size]');
      if (el) render();
    });
    render();
  }

  // ===================== Live overlay preview over the reader viewport =====================
  var overlay = null;

  /** Shows / hides the non-interactive zone preview (kept visible only while the reader settings panel is open). */
  function showOverlay(on) {
    if (on) {
      var host = document.getElementById('rbody');
      if (!host) return;
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'tapZoneOverlay';
        overlay.className = 'tapzone-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        host.appendChild(overlay);
      }
      overlay.hidden = false;
      paintOverlay();
    } else if (overlay) {
      overlay.hidden = true;
    }
  }

  /** Places the highlighted boxes for the current mode + size (percentages of the reader viewport). */
  function paintOverlay() {
    if (!overlay || overlay.hidden) return;
    var s = state.size, half = (100 - s) / 2, frag = document.createDocumentFragment();
    var box = function (css) {
      var b = document.createElement('div');
      b.className = 'tapzone-box';
      b.style.cssText = css;
      return b;
    };
    if (state.mode === 'center') {
      frag.appendChild(box('width:' + s + '%;height:' + s + '%;left:' + half + '%;top:' + half + '%;'));
    } else if (state.mode === 'tb') {
      frag.appendChild(box('left:0;right:0;top:0;height:' + s + '%;'));
      frag.appendChild(box('left:0;right:0;bottom:0;height:' + s + '%;'));
    } else {
      frag.appendChild(box('top:0;bottom:0;left:0;width:' + s + '%;'));
      frag.appendChild(box('top:0;bottom:0;right:0;width:' + s + '%;'));
    }
    var cap = document.createElement('div');
    cap.className = 'tapzone-cap';
    cap.textContent = (typeof I18N !== 'undefined' && I18N.t) ? I18N.t('tapZoneTitle') : 'Menu tap zone';
    frag.appendChild(cap);
    overlay.replaceChildren(frag);
  }

  return {
    get: get, set: set, hit: hit, bind: bind, render: render, onChange: onChange,
    showOverlay: showOverlay, hasStored: hasStored,
    MODES: MODES, MIN: MIN, MAX: MAX, STEP: STEP, DEFAULTS: DEFAULTS
  };
})();
