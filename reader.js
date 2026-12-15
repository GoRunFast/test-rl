/* global pdfjsLib, ePub, saveBookCover, getBook, getBookFile, getProgress, Display */
/**
 * Reader engine: PDF (pdf.js + self-built, pixel-aligned text layer), EPUB (epub.js), FB2/TXT.
 * Selection gestures use ONE Pointer-Events state machine for touch, pen and mouse:
 *   double-tap = word · triple-tap = sentence · long-press (or mouse drag) + drag = free multi-word selection.
 * Selection is drawn with the CSS Custom Highlight API (native selection is only a fallback).
 * Vocabulary marks: single words are wrapped in <span class="rt-mark rt-vocab|rt-look">; the saved translation of
 * vocabulary words is drawn above the word through a ::before pseudo-element (so it never pollutes the text content).
 */
const Reader = (() => {
  const $ = id => document.getElementById(id);
  const WORKER = 'lib/pdf.worker.min.js';
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER;
  // CMaps + standard fonts are shipped locally (and precached by the service worker) so every PDF renders offline
  const PDF_ASSETS = { cMapUrl: 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: 'lib/standard_fonts/' };

  let lpMs = 500, mode = 'scroll', cur = null, seq = 0, sel = null, timer = 0, pinchFocal = null;
  const cb = {}; // select / clear / blank callbacks

  const setLongPressDuration = ms => { lpMs = Math.max(200, Math.min(2000, Number(ms) || 500)); };
  const EDGE = 72;   // px: a tap this close to the top / bottom of the screen belongs to the toolbars, not to the text
    /** Переводит экранные координаты клика (clientX, clientY) в систему координат повёрнутого body */
  function toAppPoint(x, y) {
    const rot = document.documentElement.dataset.cssRotate;
    if (rot === '90') return { x: y, y: window.innerWidth - x };
    if (rot === '270') return { x: window.innerHeight - y, y: x };
    if (rot === '180') return { x: window.innerWidth - x, y: window.innerHeight - y };
    return { x, y };
  }

  const setReadingMode = m => { mode = m === 'page' ? 'page' : 'scroll'; };

  // ===================== Vocabulary marks =====================
  let marks = { vocab: new Map(), looked: new Set() }; // vocab: key -> translation ('' if none); looked: Set of keys
  const markKey = s => String(s || '').toLowerCase().replace(/^['’]+|['’]+$/g, '');
  const setMarks = m => { marks = m || { vocab: new Map(), looked: new Set() }; };

  /** Removes all mark wrappers under `root` and merges the split text nodes back together. */
  function clearMarks(root) {
    const parents = new Set();
    root.querySelectorAll('span.rt-mark').forEach(s => { parents.add(s.parentNode); s.replaceWith(...s.childNodes); });
    parents.forEach(p => { if (p && p.isConnected) p.normalize(); });
  }

  /** (Re)applies marks to every word of `root` that is in the vocabulary or was looked up. */
  function applyMarks(root) {
    if (!root) return;
    clearMarks(root);
    if (!marks.vocab.size && !marks.looked.size) return;
    const doc = root.ownerDocument, tw = doc.createTreeWalker(root, 4), nodes = [], W = /[\p{L}\p{M}\p{N}'’]+/gu;
    let n; while ((n = tw.nextNode())) if (n.data.trim()) nodes.push(n);
    for (const node of nodes) {
      const hits = []; let m; W.lastIndex = 0;
      while ((m = W.exec(node.data))) {
        const raw = m[0], core = raw.replace(/^['’]+|['’]+$/g, ''), k = markKey(core);
        if (!k) continue;
        const inVocab = marks.vocab.has(k);
        if (!inVocab && !marks.looked.has(k)) continue;
        const a = m.index + (raw.length - raw.replace(/^['’]+/, '').length);
        hits.push([a, a + core.length, inVocab ? 'vocab' : 'look', inVocab ? marks.vocab.get(k) : '']);
      }
      for (let i = hits.length - 1; i >= 0; i--) { // reverse: earlier offsets stay valid after each split
        const [a, b, kind, tr] = hits[i], r = doc.createRange(), sp = doc.createElement('span');
        sp.className = 'rt-mark rt-' + kind;
        if (tr) sp.dataset.tr = tr;
        try {
          r.setStart(node, a); r.setEnd(node, b);
          r.surroundContents(sp);
        } catch (e) { sp.replaceWith(...sp.childNodes); }   // stale/partial range (EPUB re-flow): keep the text intact
      }
    }
  }

  /** Re-applies marks to everything currently rendered (call after the vocabulary / lookups changed). */
  function refreshMarks() {
    if (!cur) return;
    clearSel();
    if (cur.rend && cur.rend.getContents) cur.rend.getContents().forEach(ct => { if (ct.document) applyMarks(ct.document.body); });
    document.querySelectorAll('#pdfWrap .pdf-text-layer').forEach(applyMarks);
    const tb = document.querySelector('#textWrap .content');
    if (tb) applyMarks(tb);
  }

  // ===================== Sentence / word parsing =====================
  const SEG = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'word' }) : null;
  const ABBR = /^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|fig|no|vol|inc|ltd|co|cf|al|approx|dept|est)$/i;
  const CLOSER = /["'»”’)\]]/;

  /** Word [start,end) around caret offset `i` in `t`, or null. Windowed so huge text nodes stay fast. */
  function wordBounds(t, i) {
    const lo = Math.max(0, i - 80), s = t.slice(lo, Math.min(t.length, i + 80)), p = i - lo, L = /[\p{L}\p{N}]/u;
    const k = p < s.length && L.test(s[p]) ? p : p > 0 && L.test(s[p - 1]) ? p - 1 : -1;
    if (k < 0) return null;
    if (SEG) {
      for (const g of SEG.segment(s)) if (k >= g.index && k < g.index + g.segment.length) return g.isWordLike ? [lo + g.index, lo + g.index + g.segment.length] : null;
      return null;
    }
    const W = /[\p{L}\p{M}\p{N}'’]/u; let a = k, b = k + 1;
    while (a > 0 && W.test(s[a - 1])) a--;
    while (b < s.length && W.test(s[b])) b++;
    while (a < b && /['’]/.test(s[a])) a++;
    while (b > a && /['’]/.test(s[b - 1])) b--;
    return [lo + a, lo + b];
  }

  /** True if the terminator at t[k] really ends a sentence (skips "3.5", "Dr.", "e.g.", initials, "...", lowercase continuation). */
  function isEnd(t, k) {
    const c = t[k];
    if (/[。！？]/.test(c)) return true;
    if (!/[.!?…]/.test(c) || /[.!?…]/.test(t[k + 1] || '')) return false;
    let j = k + 1;
    while (j < t.length && CLOSER.test(t[j])) j++;
    if (j < t.length && !/\s/.test(t[j])) return false;
    if (c === '.') {
      const m = /([\p{L}.]+)$/u.exec(t.slice(Math.max(0, k - 12), k)), w = m ? m[1] : '';
      if (ABBR.test(w) || /^\p{Lu}$/u.test(w)) return false;
      const n = /^\s*(\p{L})/u.exec(t.slice(j, j + 4));
      if (n && /\p{Ll}/u.test(n[1])) return false;
    }
    return true;
  }

  /** Sentence [start,end) containing index `i` of flat text `t` (closing quotes stay with their sentence). */
  function sentenceBounds(t, i) {
    let a = 0, b = t.length;
    for (let k = Math.min(i, t.length) - 1; k >= 0; k--) if (isEnd(t, k)) { a = k + 1; break; }
    while (a < b && CLOSER.test(t[a])) a++;
    while (a < b && /\s/.test(t[a])) a++;
    for (let k = Math.max(i, a); k < t.length; k++) if (isEnd(t, k)) { b = k + 1; while (b < t.length && CLOSER.test(t[b])) b++; break; }
    return [a, b];
  }

  // ===================== Flat text <-> DOM mapping =====================
  const scopeOf = n => {
    const el = n.nodeType === 1 ? n : n.parentElement;
    return el.closest('.pdf-text-layer,p,li,blockquote,h1,h2,h3,h4,h5,h6,dd,dt,td,pre') || el.ownerDocument.body;
  };

  /**
   * Concatenates all text nodes of `scope` into one string + node map, so a sentence can span
   * several PDF text items / lines. A space is inserted after end-of-line items (hyphenated breaks are glued).
   * A node counts as "end of line" when it is the last text of a [data-eol] span (also when wrapped in a mark span).
   */
  function flatten(scope) {
    const tw = scope.ownerDocument.createTreeWalker(scope, 4); // SHOW_TEXT
    let text = '', eol = false, n; const map = [];
    while ((n = tw.nextNode())) {
      const d = n.data; if (!d) continue;
      if (eol && text && !/\s$/.test(text) && !/^\s/.test(d) && !(/\w-$/.test(text) && /^\p{Ll}/u.test(d))) text += ' ';
      map.push({ n, s: text.length, e: text.length + d.length }); text += d;
      const q = n.parentElement && n.parentElement.closest('[data-eol]');
      eol = !!q && (n === q.lastChild || n.parentElement === q.lastChild);
    }
    return { text, map };
  }
  const idxOf = (f, node, off) => { const m = f.map.find(x => x.n === node); return m ? m.s + off : -1; };

  /** DOM point for flat index `i` (separator gaps snap to the nearest real text). */
  function pointOf(f, i, end) {
    let prev = null;
    for (const x of f.map) {
      if (i < x.s) return end && prev ? { n: prev.n, o: prev.e - prev.s } : { n: x.n, o: 0 };
      if (i < x.e || (end && i === x.e)) return { n: x.n, o: i - x.s };
      prev = x;
    }
    return prev ? { n: prev.n, o: prev.e - prev.s } : null;
  }

  function spanRange(f, a, b) {
    while (a < b && /\s/.test(f.text[a])) a++;
    while (b > a && /\s/.test(f.text[b - 1])) b--;
    const s = pointOf(f, a, false), e = pointOf(f, b, true);
    if (!s || !e || a >= b) return null;
    try {
      const r = f.map[0].n.ownerDocument.createRange(); r.setStart(s.n, s.o); r.setEnd(e.n, e.o); return r;
    } catch (err) { return null; }                      // node was re-rendered / detached: no stale range
  }

  // ===================== Coordinate mapping (viewport point -> text) =====================
  /** Text-node caret at viewport point (x,y) of `doc`; null when the point isn't on a text node. */
  function caretAt(doc, x, y) {
    let n, o;
    if (doc.caretPositionFromPoint) { const p = doc.caretPositionFromPoint(x, y); if (p) { n = p.offsetNode; o = p.offset; } }
    else if (doc.caretRangeFromPoint) { const r = doc.caretRangeFromPoint(x, y); if (r) { n = r.startContainer; o = r.startOffset; } }
    return n && n.nodeType === 3 ? { n, o } : null;
  }
  const hit = (r, x, y, p = 6) => [...r.getClientRects()].some(k => x >= k.left - p && x <= k.right + p && y >= k.top - p && y <= k.bottom + p);

  /** DOM Range for a caret at (x,y) of `doc` (both browser APIs); null when the point hits no text. */
  function caretRange(doc, x, y) {
    try {
      if (doc.caretRangeFromPoint) return doc.caretRangeFromPoint(x, y);
      if (doc.caretPositionFromPoint) {
        const p = doc.caretPositionFromPoint(x, y);
        if (p) { const r = doc.createRange(); r.setStart(p.offsetNode, p.offset); return r; }
      }
    } catch (e) {}
    return null;
  }
  const union = (a, b) => {
    const r = a.cloneRange();
    try {
      if (b.compareBoundaryPoints(0, a) < 0) r.setStart(b.startContainer, b.startOffset); // START_TO_START
      if (b.compareBoundaryPoints(2, a) > 0) r.setEnd(b.endContainer, b.endOffset);       // END_TO_END
    } catch (e) { /* detached node after an EPUB re-flow */ }
    return r;
  };

  /**
   * Range under (x,y). kind 'word' | 'sentence'. Strict mode requires the point to be on the glyphs
   * (prevents "ghost" selections from taps in margins); `loose` (drag) snaps to the nearest caret.
   */
  function pick(doc, x, y, kind, loose) {
    const c = caretAt(doc, x, y); if (!c) return null;
    const wb = wordBounds(c.n.data, c.o), w = doc.createRange();
    try {
      if (!wb) { if (!loose) return null; w.setStart(c.n, Math.min(c.o, c.n.data.length)); w.collapse(true); return w; }
      w.setStart(c.n, Math.min(wb[0], c.n.data.length)); w.setEnd(c.n, Math.min(wb[1], c.n.data.length));
    } catch (e) { return null; }                       // node was replaced by an EPUB re-render
    if (!loose && !hit(w, x, y)) return null;
    if (kind !== 'sentence') return w;
    const f = flatten(scopeOf(c.n)), i = idxOf(f, c.n, wb[0]);
    return (i >= 0 && spanRange(f, ...sentenceBounds(f.text, i))) || w;
  }

  // ===================== Selection state / popup feed =====================
  const wipe = w => { try { w.CSS.highlights.delete('reader-sel'); } catch (e) {} try { w.getSelection().removeAllRanges(); w.document.documentElement.classList.remove('native-sel'); } catch (e) {} };

  function clearSel() {
    clearTimeout(timer);
    if (!sel) return;
    wipe(sel.win); sel = null;
    if (cb.clear) cb.clear();
  }

  function paint(r) {
    const w = r.startContainer.ownerDocument.defaultView;
    if (sel && sel.win !== w) wipe(sel.win);
    sel = { r, win: w };
    if (w.CSS && w.CSS.highlights && w.Highlight) w.CSS.highlights.set('reader-sel', new w.Highlight(r));
    else { const s = w.getSelection(); s.removeAllRanges(); s.addRange(r.cloneRange()); w.document.documentElement.classList.add('native-sel'); }
  }

  /** Builds {text, context, rect} for the active selection and hands it to the UI. */
  function emit() {
    if (!sel) return;
    const r = sel.r, sc = r.startContainer, clean = s => s.replace(/\s+/g, ' ').trim();
    const f = flatten(scopeOf(sc)), a = idxOf(f, sc, r.startOffset), b = idxOf(f, r.endContainer, r.endOffset);
    const text = clean(a >= 0 && b >= a ? f.text.slice(a, b) : r.toString());
    if (!text) return clearSel();
    let ctx = text;
    if (a >= 0) ctx = clean(f.text.slice(sentenceBounds(f.text, a)[0], sentenceBounds(f.text, b >= a ? Math.max(a, b - 1) : a)[1])).slice(0, 600) || text;
    const rs = [...r.getClientRects()].filter(k => k.width > 0 || k.height > 0), fe = sel.win.frameElement, fr = fe ? fe.getBoundingClientRect() : { left: 0, top: 0 };
    if (!rs.length) return;
    const f0 = rs[0], l0 = rs[rs.length - 1];
    if (cb.select) cb.select({ text, context: ctx, rect: { top: f0.top + fr.top, bottom: l0.bottom + fr.top, left: f0.left + fr.left, x: (f0.left + f0.right) / 2 + fr.left } });
  }
  const emitSoon = ms => { clearTimeout(timer); timer = setTimeout(emit, ms); };

  // ===================== Unified pointer gestures =====================
  /**
   * Attaches the gesture state machine to `root` (main document element or an EPUB iframe body).
   * o.signal: AbortSignal for cleanup · o.onSwipe(dir): optional horizontal swipe (paged EPUB) ·
   * o.scroller(): scroll element panned when the page is dragged with the LEFT MOUSE BUTTON held down
   * (touch panning is native). A word is selected with a double click / long press (hold still, then drag to extend).
   */
  function attach(root, o = {}) {
    const doc = root.ownerDocument, opt = { signal: o.signal };
    const framePos = () => { const fe = doc.defaultView && doc.defaultView.frameElement; return fe ? fe.getBoundingClientRect() : { left: 0, top: 0 }; };
    let g = null, taps = 0, lastT = 0, lx = 0, ly = 0, raf = 0, blankT = 0;
    root.style.touchAction = o.onSwipe ? 'pan-y' : 'pan-x pan-y'; // scroll yes; browser pinch / double-tap zoom no (book zoom is handled by attachPinch)

    const end = () => { if (g) { clearTimeout(g.timer); g = null; } };
    const begin = G => { // enter free-selection mode at the press point
      if (g !== G || G.free) return;
      const w = pick(doc, G.x, G.y, 'word');
      if (!w) return;
      G.free = true; G.anchor = w; paint(w);
      try { root.setPointerCapture(G.id); } catch (e) {}
      if (navigator.vibrate) navigator.vibrate(25);
    };
    const extend = (x, y) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0; if (!g || !g.free) return;
        const f = pick(doc, x, y, 'word', true);
        if (f) paint(union(g.anchor, f));
      });
    };

    // Block native long-press menus / drag-selection / callouts
    ['contextmenu', 'selectstart', 'dragstart'].forEach(t => root.addEventListener(t, e => e.preventDefault(), opt));
    root.addEventListener('touchmove', e => { if (g && g.free && e.cancelable) e.preventDefault(); }, { passive: false, signal: o.signal });

    root.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button > 0) return;
      end(); clearTimeout(blankT);                       // a new touch cancels a pending single-tap action
      const sc = o.scroller && o.scroller();
      const G = g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), type: e.pointerType, free: false, moved: false, sl: sc ? sc.scrollLeft : 0, st: sc ? sc.scrollTop : 0 };
      clearTimeout(timer); // pending popup of a previous tap
      G.timer = setTimeout(() => begin(G), lpMs);
    }, opt);

    root.addEventListener('pointermove', e => {
      if (!g || e.pointerId !== g.id) return;
      if (g.free) { extend(e.clientX, e.clientY); return; }
      const d = Math.hypot(e.clientX - g.x, e.clientY - g.y);
      if (g.type === 'mouse') {
        if (e.buttons !== 1 || d <= 4) return;
        clearTimeout(g.timer); g.moved = true;
        const sc = o.scroller && o.scroller();
        if (sc) { // left button held + drag = pan the page, exactly like a finger
          sc.scrollTop = g.st - (e.clientY - g.y);
          if (!Display.get().bookLocked) sc.scrollLeft = g.sl - (e.clientX - g.x);
          root.style.cursor = 'grabbing';
        }
      } else if (d > 10) { clearTimeout(g.timer); g.moved = true; } // touch/pen: user is scrolling or swiping
    }, opt);

    root.addEventListener('pointerup', e => {
      if (!g || e.pointerId !== g.id) return;
      const G = g; end(); root.style.cursor = '';
      if (G.free) { emitSoon(0); return; }             // long-press / drag selection already painted

      const dx = e.clientX - G.x, dy = e.clientY - G.y;
      if (G.moved || Math.hypot(dx, dy) > 10) {
        if (o.onSwipe && Math.abs(dx) > 50 && Math.abs(dy) < 40 && Date.now() - G.t < 600) o.onSwipe(dx < 0 ? 1 : -1);
        taps = 0; return;
      }

      const now = Date.now();
      const isDouble = now - lastT < 300 && Math.hypot(e.clientX - lx, e.clientY - ly) < 30;
      taps = isDouble ? taps + 1 : 1;
      lastT = now; lx = e.clientX; ly = e.clientY;

      // Single tap on a word that is already known (looked up or saved) opens the action menu at once.
      // Any other single tap dismisses the selection and is reported as a "blank tap" with its screen position
      // (the app uses it to show / hide the toolbars).
      if (taps < 2) {
        const known = e.target && e.target.closest ? e.target.closest('.rt-mark') : null;
        const fp = framePos();
        const appPt = toAppPoint(e.clientX + fp.left, e.clientY + fp.top);
        const appH = (document.documentElement.dataset.cssRotate === '90' || document.documentElement.dataset.cssRotate === '270')
          ? window.innerWidth
          : window.innerHeight;
        const atEdge = appPt.y <= EDGE || appPt.y >= appH - EDGE;

        if (known && !atEdge) {
          const r = pick(doc, e.clientX, e.clientY, 'word');
          if (r) { paint(r); emitSoon(0); return; }
        }
        if (sel) clearSel();
        if (cb.blank) {
          blankT = setTimeout(() => { if (cb.blank) cb.blank(appPt); }, 300);
        }
        return;
      }


      // Double tap → word selection + popup. Triple tap → sentence.
      const sent = taps >= 3;
      const r = pick(doc, e.clientX, e.clientY, sent ? 'sentence' : 'word');
      if (sent) taps = 0;
      if (r) { paint(r); emitSoon(0); }                // no debounce now: we already waited for the 2nd tap
      else { taps = 0; if (sel) clearSel(); }
    }, opt);

    root.addEventListener('pointercancel', e => {
      if (!g || e.pointerId !== g.id) return;
      const free = g.free; end(); root.style.cursor = '';
      if (free) emitSoon(0);
    }, opt);
  }

  // ===================== Isolated book zoom: pinch =====================
  /** Main-document coordinates of the pinch midpoint — the anchor the zoom keeps fixed (null outside a pinch). */
  const setPinchFocal = p => { pinchFocal = p; };
  const clearPinchFocal = () => { pinchFocal = null; };

  /**
   * Two-finger pinch on the book scales ONLY the book (Display.bookZoom). Ignored while the view is locked.
   * o.focal(point) receives the pinch midpoint (main-document coordinates) at gesture start and while it moves;
   * the reader anchors the zoom there so the content under the fingers never jumps. o.focalDone() runs after the
   * final commit (the gesture really ended).
   */
  function attachPinch(root, signal, o = {}) {
    let d0 = 0, z0 = 1, on = false;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    /** Touch coordinates of an iframe body are iframe-local: translate the midpoint into main-document coordinates. */
    const absMid = t => {
      const m = { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 };
      let fe = null;
      try { fe = root.ownerDocument.defaultView.frameElement; } catch (e) {}
      if (!fe) return m;
      const r = fe.getBoundingClientRect();
      return { x: m.x + r.left, y: m.y + r.top };
    };
    root.addEventListener('touchstart', e => {
      if (e.touches.length === 2 && !Display.get().bookLocked) {
        on = true;
        d0 = dist(e.touches) || 1;
        z0 = Display.get().bookZoom;
        clearSel();
        if (o.focal) o.focal(absMid(e.touches));
      }
    }, { passive: true, signal });

    root.addEventListener('touchmove', e => {
      if (!on || e.touches.length !== 2) return;
      if (e.cancelable) e.preventDefault();
      if (o.focal) o.focal(absMid(e.touches)); // Сначала обновляем точку фокуса!
      Display.set({ bookZoom: z0 * dist(e.touches) / d0 }, { live: true });
    }, { passive: false, signal });

    const end = e => {
      if (on && e.touches.length < 2) {
        on = false;
        Display.set({ bookZoom: Display.get().bookZoom }, { persist: true });
        if (o.focalDone) o.focalDone();
      }
    };

    root.addEventListener('touchend', end, { signal });
    root.addEventListener('touchcancel', end, { signal });
  }

  // ===================== PDF =====================
  const mc = document.createElement('canvas').getContext('2d'), ascents = {};
  /** Ascent/(ascent+descent) of a font family, used to place text-layer spans exactly like pdf.js does. */
  function ascent(fam) {
    if (fam in ascents) return ascents[fam];
    mc.font = '30px ' + fam; const m = mc.measureText(''), a = m.fontBoundingBoxAscent, d = Math.abs(m.fontBoundingBoxDescent);
    return (ascents[fam] = a ? a / (a + d) : 0.8);
  }

  /**
   * Builds the transparent text layer for one page. `vp` is the SAME viewport used to render the canvas, and the
   * layer is a 100%×100% sibling of the canvas, so both share one CSS coordinate space at every zoom / devicePixelRatio.
   * Each span: left/top from viewport∘item transform (with font ascent offset), rotate(angle), scaleX to match glyph width.
   */
  function textLayer(tc, vp) {
    const div = document.createElement('div'), frag = document.createDocumentFragment(), T = pdfjsLib.Util.transform; let last = null;
    div.className = 'pdf-text-layer';
    for (const it of tc.items) {
      if (!it.str) { if (it.hasEOL && last) last.dataset.eol = '1'; continue; }
      const st = tc.styles[it.fontName] || {}, fam = st.fontFamily || 'sans-serif', tx = T(vp.transform, it.transform);
      let ang = Math.atan2(tx[1], tx[0]); if (st.vertical) ang += Math.PI / 2;
      const fh = Math.hypot(tx[2], tx[3]), fa = fh * ascent(fam);
      const left = ang ? tx[4] + fa * Math.sin(ang) : tx[4], top = ang ? tx[5] - fa * Math.cos(ang) : tx[5] - fa;
      const sp = document.createElement('span'); sp.textContent = it.str;
      let tr = ang ? `rotate(${ang}rad)` : '';
      if (!st.vertical && it.width > 0) { mc.font = `${fh}px ${fam}`; const w = mc.measureText(it.str).width; if (w > 0) tr += ` scaleX(${(it.width * vp.scale) / w})`; }
      sp.style.cssText = `left:${left}px;top:${top}px;font-size:${fh}px;font-family:${fam};transform:${tr}`;
      if (it.hasEOL) sp.dataset.eol = '1';
      frag.append(sp); last = sp;
    }
    div.append(frag); return div;
  }

  /** saved.location + saved.frac (or saved.percentage for older records) restore the exact scroll position. */
  async function openPDF(buf, saved, prog, c) {
    if (!window.pdfjsLib) throw new Error('PDF engine is not loaded. Connect once to cache it for offline use.');
    const pdf = await pdfjsLib.getDocument(Object.assign({ data: new Uint8Array(buf.slice(0)) }, PDF_ASSETS)).promise; // copy: pdf.js may transfer the buffer
    if (cur !== c) { pdf.destroy(); return; }
    c.pdf = pdf;
    const wrap = $('pdfWrap'), N = pdf.numPages, base = (await pdf.getPage(1)).getViewport({ scale: 1 });
    const sv = saved || {};
    // New records carry { location, frac }; older ones only a percentage, so split it into page + fraction.
    let startPage = 1, startFrac = 0;
    if (sv.location != null) {
      startPage = Math.min(N, Math.max(1, Number(sv.location) || 1));
      startFrac = Math.min(1, Math.max(0, Number(sv.frac) || 0));
    } else if (sv.percentage != null) {
      const at = Math.min(1, Math.max(0, Number(sv.percentage) || 0)) * N;
      startPage = Math.min(N, Math.max(1, Math.floor(at) + 1));
      startFrac = Math.min(1, Math.max(0, at - (startPage - 1)));
    }
    const inner = document.createElement('div'); inner.className = 'pdf-inner'; wrap.replaceChildren(inner); // pages live in .pdf-inner (relative box; wide when zoomed)
    let W = 0, cw = 0, raf = 0, zoomBuilt = 0, userMoved = false, settling = true, building = 0; c.page = startPage; c.frac = startFrac;
    // A real gesture must win over the delayed restore below (a scroll event cannot tell us apart).
    ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(ev =>
      wrap.addEventListener(ev, () => { userMoved = true; settling = false; }, { passive: true, signal: c.ac.signal }));

    /** Re-applies the saved page/fraction exactly (idempotent; never fights a real user gesture). */
    const applyRestore = () => {
      if (cur !== c || userMoved) return;
      const box = inner.children[Math.min(N, Math.max(1, startPage)) - 1];
      if (!box) return;
      wrap.scrollTop = Math.max(0, box.offsetTop + startFrac * box.offsetHeight - wrap.clientHeight * 0.3);
      sync();
    };

    const release = el => {
      if (!el._on) return; el._on = false; el._gen++;
      const t = el._task; el._task = null;
      if (t) { try { t.cancel(); } catch (e) {} try { t.promise.catch(() => {}); } catch (e) {} }  // cancelled on purpose: the rejection is always handled
      el.replaceChildren();
    };
    const draw = async el => { // canvas + text layer for one page
      if (el._on) return; el._on = true; const gen = ++el._gen;
      let task = null;
      try {
        const page = await pdf.getPage(+el.dataset.n); if (el._gen !== gen) return;
        const vp = page.getViewport({ scale: cw / page.getViewport({ scale: 1 }).width }), dpr = window.devicePixelRatio || 1;
        el.style.width = vp.width + 'px'; el.style.height = vp.height + 'px';
        const cv = document.createElement('canvas'); cv.width = Math.round(vp.width * dpr); cv.height = Math.round(vp.height * dpr);
        el.append(cv);
        task = el._task = page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: [cv.width / vp.width, 0, 0, cv.height / vp.height, 0, 0] });
        // pdf.js rejects this promise with RenderingCancelledException when the task is cancelled on purpose
        // (release() while fast-scrolling / zooming). Attaching the no-op catch HERE — at creation, before any
        // await — guarantees the rejection is ALWAYS handled, no matter when release() lands relative to the
        // awaits below. The `await task.promise` inside the try/catch still handles it for control flow.
        try { task.promise.catch(() => {}); } catch (e) {}
        const tc = await page.getTextContent();
        if (el._gen !== gen) { try { task.cancel(); } catch (e) {} return; }
        const layer = textLayer(tc, vp);
        applyMarks(layer); // vocabulary / lookup highlighting
        el.append(layer);
        await task.promise;
      } catch (e) {
        if (el._gen === gen) el._on = false;
        // RenderingCancelledException = intended cancellation during fast scrolling / zooming: silently suppressed.
        // Everything else (real errors) still surfaces through the IntersectionObserver callback's .catch().
        if (!e || e.name !== 'RenderingCancelledException') throw e;
      } finally {
        // abandoned mid-flight (page released while getPage/getTextContent was pending): keep the rejection handled
        if (task && el._gen !== gen) { try { task.promise.catch(() => {}); } catch (e) {} }
      }
    };

    const calc = () => { // current page + fraction of it under the 30 % line (exact position)
      const bx = inner.children, top = wrap.scrollTop + wrap.clientHeight * 0.3; let i = 0;
      while (i < bx.length - 1 && bx[i].offsetTop + bx[i].offsetHeight + 12 <= top) i++;
      const b = bx[i], fr = Math.min(1, Math.max(0, (top - b.offsetTop) / (b.offsetHeight || 1)));
      return { percentage: Math.min(1, (i + fr) / N), location: i + 1, frac: fr };
    };
    const sync = () => { raf = 0; if (zooming) return; const p = calc(); c.page = p.location; c.frac = p.frac; if (prog) prog(p); };
    c.snap = calc;
    // Progress panel / bookmark support: page info, page jumps, exact position restore
    c.pageInfo = () => ({ total: N, current: Math.min(N, Math.max(1, c.page || 1)), pct: calc().percentage });
    c.goToProgress = p => {
      var page = 1, frac = 0;
      if (p && p.location != null) {
        page = Math.min(N, Math.max(1, Number(p.location) || 1));
        frac = Math.min(1, Math.max(0, Number(p.frac) || 0));
      } else if (p && p.percentage != null) {
        // Keep the fraction INSIDE the page: rounding to a page start made the scroll thumb jump while dragging.
        var at = Math.min(1, Math.max(0, Number(p.percentage) || 0)) * N;
        page = Math.min(N, Math.max(1, Math.floor(at) + 1));
        frac = Math.min(1, Math.max(0, at - (page - 1)));
      }
      var box = inner.children[page - 1];
      if (box) {
        userMoved = true; settling = false;          // a programmatic jump is an intentional position change
        wrap.scrollTop = Math.max(0, box.offsetTop + frac * (box.offsetHeight || 1) - wrap.clientHeight * 0.3);
        sync();
      }
    };
    c.goToPage = n => c.goToProgress({ location: Math.min(N, Math.max(1, n | 0)), frac: 0 });
    // An outline item with no resolvable page number must never dump the user on page 1.
    c.goToItem = it => { const p = it && Number(it.page); if (p >= 1) c.goToPage(p); };
    let zooming = false;

    /**
     * (Re)creates the page boxes for the current width; also used on resize / zoom.
     * focal/k (zoom commit): the content point {cx,cy} stays under the same screen point {sx,sy} after the
     * re-render — zooming is anchored to the pinch midpoint / slider focus instead of an arbitrary line.
     * While a rebuild is in flight `building` suppresses scroll-driven position saves: the browser fires
     * scroll/clamp events on the half-built scroller, and saving them is what corrupted the position after
     * zooming (the horizontal/vertical viewport jumps) or on reopen.
     */
    const build = async (at, frac, focal, k) => {
      if (c.io) c.io.disconnect();
      building++;
      try {
        const rezoom = !!(focal && k && k !== 1);
        zoomBuilt = Display.get().bookZoom;
        W = wrap.clientWidth;
        cw = Math.max(200, Math.min(W - 8, 900)) * zoomBuilt;
        const h = (cw * base.height) / base.width;
        const frag = document.createDocumentFragment();

        for (let n = 1; n <= N; n++) {
          const el = document.createElement('div');
          el.className = 'pdf-page';
          el.dataset.n = n;
          el._gen = 0;
          el.style.width = cw + 'px';
          el.style.height = h + 'px';
          frag.append(el);
        }

        // Сначала подменяем DOM и сразу выставляем скролл, не сбрасывая transform раньше времени
        inner.style.transform = '';
        inner.style.willChange = '';
        inner.replaceChildren(frag);

        const box = inner.children[Math.min(N, Math.max(1, at)) - 1];
        if (rezoom) {
          wrap.scrollTop = Math.max(0, focal.cy * k - focal.sy);
          wrap.scrollLeft = Math.max(0, focal.cx * k - focal.sx);
        } else if (box) {
          wrap.scrollTop = Math.max(0, box.offsetTop + (frac || 0) * box.offsetHeight - wrap.clientHeight * 0.3);
        }

        zooming = false;
        if (box) await draw(box); // Сначала рисуем текущую страницу, чтобы не было мигания

        c.io = new IntersectionObserver(es => es.forEach(en => {
          if (en.isIntersecting) draw(en.target).catch(e => {
            // RenderingCancelledException from an intentionally cancelled task is never an error; log the rest only.
            if (e && e.name === 'RenderingCancelledException') return;
            console.warn('PDF page', en.target.dataset.n, e);
          });
          else release(en.target);
        }), { root: wrap, rootMargin: '1500px 0px' });
        [...inner.children].forEach(el => c.io.observe(el));

        sync();
      } finally {
        // keep the guard up until any scroll event fired by the rebuild itself has been delivered
        requestAnimationFrame(() => { building = Math.max(0, building - 1); });
      }
    };


    wrap.addEventListener('scroll', () => {
      clearSel();
      if (building) return;                                  // mid-rebuild geometry is NOT the user's position: never save it
      // During the restore window a browser-initiated scroll (URL bar collapse, late layout, keyboard) snaps
      // back to the saved page instead of overwriting the position with an intermediate (wrong) one.
      if (settling && !userMoved) { requestAnimationFrame(applyRestore); return; }
      if (!raf) raf = requestAnimationFrame(sync);
    }, { passive: true, signal: c.ac.signal });
    // Called (debounced) by the ResizeObserver on #bookStage; also commits a zoom change
    c.relayout = () => { if (cur === c && (wrap.clientWidth !== W || Display.get().bookZoom !== zoomBuilt)) c.commit(); };

    /** Content point currently under the zoom anchor (pinch midpoint, else the viewport centre) + its on-screen point. */
    const pdfFocal = () => {
      let sx = wrap.clientWidth / 2, sy = wrap.clientHeight / 2;
      if (pinchFocal) {
        const r = wrap.getBoundingClientRect();
        sx = Math.min(Math.max(pinchFocal.x - r.left, 0), wrap.clientWidth);
        sy = Math.min(Math.max(pinchFocal.y - r.top, 0), wrap.clientHeight);
      }
      return { cx: wrap.scrollLeft + sx, cy: wrap.scrollTop + sy, sx, sy };
    };
    // Smooth zoom: while pinching / dragging the slider the already-rendered pages are only scaled with a GPU transform
    // (real time, no re-render); when the gesture ends the pages are rendered again at the final size (sharp text).
        let zoomAnchor = null;
    c.preview = z => {
      if (!zooming) {
        zooming = true;
        const p = calc();
        c.page = p.location;
        c.frac = p.frac;
        zoomAnchor = pdfFocal(); // Запоминаем точку между пальцами ОДИН раз в начале жеста
      }
      const f = zoomAnchor || pdfFocal();
      inner.style.willChange = 'transform';
      inner.style.transformOrigin = f.cx + 'px ' + f.cy + 'px';
      inner.style.transform = 'scale(' + (z / zoomBuilt) + ')';
    };
    c.commit = () => {
      if (cur !== c) return;
      const k = Display.get().bookZoom / zoomBuilt;
      const f = zoomAnchor || pdfFocal();
      zoomAnchor = null; // Сбрасываем якорь после завершения зума
      clearSel();
      build(c.page, c.frac, f, k).catch(console.warn);
    };


    attach(wrap, { signal: c.ac.signal, scroller: () => wrap });
    attachPinch(wrap, c.ac.signal, { focal: setPinchFocal, focalDone: clearPinchFocal });
    await build(c.page, c.frac);
    // Re-apply the saved page after the browser has finished laying out the scroller (rotation / font metrics can
    // otherwise reset scrollTop to 0 before the first paint). Never fights a real user gesture.
    if (startPage > 1 || startFrac > 0) {
      requestAnimationFrame(() => { applyRestore(); setTimeout(applyRestore, 120); setTimeout(applyRestore, 400); setTimeout(applyRestore, 700); });
      setTimeout(() => { settling = false; }, 1200);
    } else settling = false;
    return N;
  }

  // ===================== EPUB =====================
  /** CSS injected into every EPUB iframe: selection highlight + vocabulary marks. */
  const frameCss = () => {
    const v = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
    return `html{-webkit-touch-callout:none}body{-webkit-tap-highlight-color:transparent;font-family:${v('--font-family') || 'inherit'}}@media (pointer:coarse){html,body{-webkit-user-select:none;user-select:none}}html:not(.native-sel) ::selection{background:transparent}` +
      `::highlight(reader-sel){background-color:${v('--sel') || 'rgba(26,115,232,.35)'}}` +
      `.rt-mark{border-radius:3px;position:relative}.rt-vocab{background:${v('--mk-vocab')}}.rt-look{background:${v('--mk-look')}}` +
      `.rt-vocab[data-tr]::before{content:attr(data-tr);position:absolute;left:50%;bottom:calc(100% - .18em);transform:translateX(-50%);font-size:${v('--gloss-size') || '.55em'};line-height:1;white-space:nowrap;color:${v('--mk-rt')};font-weight:600;pointer-events:none;max-width:12em;overflow:hidden;text-overflow:ellipsis}` +
      (document.documentElement.classList.contains('no-gloss') ? '.rt-vocab[data-tr]::before{display:none}' : '');
  };

  async function openEPUB(buf, saved, prog, c) {
    if (!window.ePub) throw new Error('EPUB engine is not loaded.');
    if (!window.JSZip) throw new Error('JSZip is not loaded (needed by epub.js).');

    const paged = mode === 'page', cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim(), I = x => [x, true];
    const sv = saved || {};
    const book = c.epub = ePub(buf.slice(0), { openAs: 'binary' });

    // Fail fast if the archive can't be opened
    await book.ready.catch(e => { throw new Error('EPUB parse failed: ' + (e && e.message ? e.message : e)); });

    const rend = c.rend = book.renderTo($('epubWrap'),
      paged
        ? { width: '100%', height: '100%', flow: 'paginated', spread: 'none' }
        : { width: '100%', height: '100%', flow: 'scrolled', manager: 'continuous' });

    const key = e => { if (e.key === 'ArrowRight') rend.next(); else if (e.key === 'ArrowLeft') rend.prev(); };
    if (paged) document.addEventListener('keydown', key, { signal: c.ac.signal });

    rend.themes.default({
      body: {
        color: I(v('--text')), background: I('transparent'),
        'line-height': I(v('--line-height')),
        'text-align': I(v('--text-align')),
        'font-family': I(v('--font-family'))
      }
    });
    const eWrap = $('epubWrap');
    c.epubZoom = Display.get().bookZoom;
    c.applyEpubFont = () => { // book zoom = font scaling of the book only (the app UI is never touched)
      const px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--font-size')) || 18, z = Display.get().bookZoom;
      c.epubZoom = z; eWrap.style.transform = '';
      try { rend.themes.override('font-size', Math.round(px * z * 10) / 10 + 'px', true); } catch (e) {}
    };
    c.applyEpubFont();
    c.relayout = () => { try { rend.resize(); } catch (e) {} };

    // ---- exact position restore: resolve a saved CFI to its DOM range, then align it to the top edge ----
    // epub.js's continuous manager only scrolls near the target on display(cfi); this pass lands the EXACT
    // character back on the first line (that "near, but not directly there" jump is what was reported).
    let userTouched = false;
    ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(ev =>
      eWrap.addEventListener(ev, () => { userTouched = true; }, { passive: true, signal: c.ac.signal }));
    const alignToCfi = (cfi, off, force) => {
      if (cur !== c || !cfi || paged) return;
      if (!force && userTouched) return;          // a real gesture always wins over the delayed alignment
      if (!window.ePub || !ePub.CFI) return;
      for (const ct of rend.getContents()) {
        try {
          const doc = ct.document; if (!doc || !doc.body) continue;
          const cont = rend.manager && rend.manager.container; if (!cont) continue;
          const r = new ePub.CFI(cfi).toRange(doc);
          if (!r || !r.startContainer) continue;
          const rects = [...r.getClientRects()].filter(k => k.width || k.height);
          const rect = rects.length ? rects[0] : r.getBoundingClientRect();
          if (!rect || (!rect.top && !rect.height)) continue;
          const fe = doc.defaultView.frameElement, fr = fe ? fe.getBoundingClientRect() : { top: 0, left: 0 };
          const cr = cont.getBoundingClientRect();
          const elTop = fr.top + rect.top;   // iframe-local rect -> main-document coordinates (1:1 via frame rect)
          const target = Math.max(0, cont.scrollTop + (elTop - cr.top) - (off == null ? 6 : off));
          if (Math.abs(target - cont.scrollTop) > 1) cont.scrollTop = target;
          return;
        } catch (e) {}
      }
    };
    const alignSoon = (cfi, force) => {
      setTimeout(() => alignToCfi(cfi, 6, force), 60);
      setTimeout(() => alignToCfi(cfi, 6, force), 350);
      setTimeout(() => alignToCfi(cfi, 6, force), 900);   // heavy sections finish laying out late
    };

    // Smooth zoom: scale the rendered book with a transform while pinching — around the pinch midpoint, so the
    let epubAnchorCfi = null, epubOrigin = null;
    c.preview = z => {
      if (!epubAnchorCfi) {
        const s = c.snap();
        epubAnchorCfi = s && s.cfi; // Запоминаем текущую строчку текста до начала зума
        const r = eWrap.getBoundingClientRect();
        epubOrigin = pinchFocal
          ? Math.round(pinchFocal.x - r.left) + 'px ' + Math.round(pinchFocal.y - r.top) + 'px'
          : '50% 50%';
      }
      eWrap.style.willChange = 'transform';
      eWrap.style.transformOrigin = epubOrigin;
      eWrap.style.transform = 'scale(' + (z / c.epubZoom) + ')';
    };
    c.commit = () => {
      c.applyEpubFont();
      eWrap.style.willChange = '';
      epubOrigin = null;
      if (epubAnchorCfi) {
        const target = epubAnchorCfi;
        epubAnchorCfi = null;
        try {
          // Возвращаем экран ровно к той же строчке после смены шрифта — и выравниваем её точно к верхней кромке
          // (force: the zoom commit is a programmatic change, the pinch itself must not cancel the realignment)
          rend.display(target).then(() => alignSoon(target, true)).catch(() => {});
        } catch (e) {}
      }
    };


    /** Character-level CFI of the text at the top of the viewport (scrolled flow); more exact than the paragraph-level start CFI. */
    c.exactCfi = () => {
      if (paged) return null;
      try {
        const cr = rend.manager.container.getBoundingClientRect();
        for (const ct of rend.getContents()) {
          const fe = ct.document.defaultView.frameElement; if (!fe) continue;
          const fr = fe.getBoundingClientRect(), y = cr.top - fr.top + 6;
          if (y < 0 || y > fr.height) continue;
          // Probe several points across the first line: a leading margin / floated image must not defeat the
          // exact anchor (the fallback would only restore a near position, not the exact one).
          const xs = [12, Math.round(fr.width * 0.3), Math.round(fr.width * 0.55), Math.round(fr.width * 0.8)];
          for (const x of xs) {
            const rg = caretRange(ct.document, x, y) || caretRange(ct.document, x, Math.min(fr.height - 4, y + 28));
            if (rg && rg.startContainer && rg.startContainer.nodeType === 3) return ct.cfiFromRange(rg);
          }
        }
      } catch (e) {}
      return null;
    };
    c.snap = () => {
      const l = rend.currentLocation && rend.currentLocation(), s = l && l.start;
      const cfi = c.exactCfi() || (s && s.cfi);
      // cfi = exact character-level anchor; cfi2 = epub.js's own paragraph-level location (restore fallback)
      return cfi ? { cfi: cfi, cfi2: (s && s.cfi) || null } : null;
    };
    // Progress panel / bookmark support: locations (or percent) based page info + jumps
    c.pageInfo = () => {
      let pct = 0;
      try {
        const l = rend.currentLocation && rend.currentLocation(), s = l && l.start;
        if (s) {
          if (s.percentage != null) pct = s.percentage;
          else if (book.locations && book.locations.length()) pct = book.locations.percentageFromCfi(s.cfi) || 0;
        }
      } catch (e) {}
      const L = book.locations && book.locations.length ? Math.round(book.locations.length()) : 0;
      if (L) return { total: Math.max(1, L), current: Math.max(1, Math.min(L, Math.round(pct * L) + 1)), pct };
      return { total: 100, current: Math.max(1, Math.min(100, Math.round(pct * 100) + 1)), pct, percent: true };  // locations not ready yet
    };
    c.goToProgress = p => {
      try {
        if (p && p.cfi) rend.display(p.cfi);
        else if (p && p.percentage != null && book.locations && book.locations.length())
          rend.display(book.locations.cfiFromPercentage(Math.min(0.9999, Math.max(0, p.percentage))));
        else if (p && p.percentage != null) {
          const ct = rend.manager && rend.manager.container;
          if (ct) ct.scrollTop = p.percentage * Math.max(0, ct.scrollHeight - ct.clientHeight);
        }
      } catch (e) {}
    };
    c.goToPage = n => {
      const t = c.pageInfo();
      c.goToProgress({ percentage: (Math.min(t.total, Math.max(1, n | 0)) - 1) / t.total });
    };
    /** Exact chapter jump: keep the fragment (#section) and, after the section is shown, align it inside the iframe. */
    c.goToItem = it => {
      if (!it || !it.href) return Promise.resolve();
      const href = String(it.href), hashAt = href.indexOf('#'), base = href.split('#')[0];
      const frag = hashAt > -1 ? href.slice(hashAt + 1) : '';
      const scrollFragment = () => {
        if (cur !== c || !frag) return;
        let id = frag; try { id = decodeURIComponent(frag); } catch (e) {}
        for (const ct of rend.getContents()) {
          try {
            const doc = ct.document;
            const el = doc.getElementById(id) || doc.querySelector('[name="' + id.replace(/"/g, '\\"') + '"]');
            if (!el) continue;
            if (paged) {
              // paged flow: displaying the heading's own range CFI opens the exact page (scrollIntoView cannot page)
              try {
                const r = doc.createRange(); r.selectNodeContents(el);
                const cfi = ct.cfiFromRange(r);
                if (cfi) { rend.display(cfi).catch(() => {}); return; }
              } catch (e) {}
              el.scrollIntoView({ block: 'start' }); return;
            }
            const cont = rend.manager && rend.manager.container;
            if (!cont) { el.scrollIntoView({ block: 'start' }); return; }
            // Exact at any manager DOM nesting: the element's top edge goes 8px below the container's top edge.
            // (iframe-local rects translate 1:1 into main-document coordinates via the frame rect.)
            const cr = cont.getBoundingClientRect(), er = el.getBoundingClientRect();
            const fe = doc.defaultView.frameElement, fr = fe.getBoundingClientRect();
            cont.scrollTop = Math.max(0, cont.scrollTop + (fr.top + er.top - cr.top) - 8);
            return;
          } catch (e) {}
        }
      };
      return Promise.resolve(rend.display(href)).catch(() => rend.display(base)).then(() => {
        if (!frag) return;
        setTimeout(scrollFragment, 30);
        setTimeout(scrollFragment, 250);
        setTimeout(scrollFragment, 600);
        setTimeout(scrollFragment, 1100);  // one more retry: heavy sections finish laying out late
      }).catch(() => {});
    };

    rend.hooks.content.register(ct => {
      const d = ct.document, st = d.createElement('style');
      st.id = 'rl-frame-css';
      st.textContent = frameCss();
      d.head.appendChild(st);
      d.documentElement.style.touchAction = paged ? 'pan-y' : 'pan-x pan-y';
      applyMarks(d.body);
      // a real tap inside the book cancels any pending delayed CFI realignment (openEPUB's alignSoon)
      d.addEventListener('pointerdown', () => { userTouched = true; }, { passive: true });
      attach(d.body, { signal: c.ac.signal, onSwipe: paged ? s => (s > 0 ? rend.next() : rend.prev()) : null, scroller: () => (paged ? null : rend.manager.container) });
      attachPinch(d.body, c.ac.signal, { focal: setPinchFocal, focalDone: clearPinchFocal });
      if (paged) d.addEventListener('keydown', key);
      // Scrolling INSIDE a section fires no 'relocated': save the exact character-level CFI (debounced) so even
      // a hard kill of the app restores the exact line, not just the last section / paragraph boundary.
      d.addEventListener('scroll', () => {
        clearSel();
        if (paged) return;
        clearTimeout(c._scrollSave);
        c._scrollSave = setTimeout(() => {
          if (cur !== c || !prog) return;
          try {
            const l = rend.currentLocation && rend.currentLocation(), s = l && l.start;
            const pc = s ? (book.locations && book.locations.length() ? book.locations.percentageFromCfi(s.cfi) : s.percentage || 0) : 0;
            prog({ percentage: pc, cfi: c.exactCfi() || (s && s.cfi), cfi2: (s && s.cfi) || null });
          } catch (e) {}
        }, 500);
      }, { passive: true });
    });

    rend.on('relocated', l => {
      const s = l.start; if (!s) return; clearSel();
      const pc = book.locations && book.locations.length() ? book.locations.percentageFromCfi(s.cfi) : s.percentage || 0;
      if (prog) prog({ percentage: pc, cfi: c.exactCfi() || s.cfi, cfi2: s.cfi || null });
    });

    // Display the saved position — exactly. Restore chain: exact character CFI → epub.js's paragraph CFI →
    // percentage (locations / container scroll) → start; the exact CFI is then re-aligned to the top edge
    // (display(cfi) itself only lands NEAR the target in the continuous manager).
    const exact = sv.cfi || null, near = sv.cfi2 || null;
    let restored = null;
    try { await rend.display(exact || undefined); restored = exact; }
    catch (e) {
      console.warn('[epub] exact CFI restore failed, retrying with the paragraph CFI', e);
      try { await rend.display(near || undefined); restored = near; }
      catch (e2) {
        console.warn('[epub] paragraph CFI restore failed, retrying from start', e2);
        try { await rend.display(); } catch (e3) {}
      }
    }
    if (restored) alignSoon(restored);
    else if (sv.percentage != null) c.goToProgress({ percentage: sv.percentage });

    // Locations for progress % — do NOT await this before display, it's slow. Delayed further: generating
    // locations of a heavy book right after opening competes with the first render (that was the freeze).
    setTimeout(() => {
      if (cur !== c || !book || !book.ready) return;
      book.ready.then(() => {
        if (cur !== c || !book.locations) return;
        return book.locations.generate(1600);
      }).catch(() => {}).then(() => {
        // Locations finished (pageInfo total switches from percent-mode to the location count):
        // re-emit the position so the progress panel re-syncs its slider and counter.
        if (cur !== c || !prog || !book.locations) return;
        try {
          const l = rend.currentLocation && rend.currentLocation(), s = l && l.start;
          if (s) prog({ percentage: (book.locations.length() ? book.locations.percentageFromCfi(s.cfi) : s.percentage) || 0, cfi: c.exactCfi() || s.cfi });
        } catch (e) {}
      });
    }, 2500);
  }

  // ===================== FB2 / TXT / MD / DOCX =====================
  /** Decodes bytes honoring the XML encoding declaration; falls back utf-8 → windows-1251. */
  function decode(buf) {
    const u = new Uint8Array(buf), m = /encoding=["']([\w-]+)["']/i.exec(new TextDecoder('latin1').decode(u.subarray(0, 200)));
    for (const enc of [m && m[1], 'utf-8']) if (enc) { try { return new TextDecoder(enc, { fatal: true }).decode(u); } catch (e) {} }
    return new TextDecoder('windows-1251').decode(u);
  }

  const escHtml = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /** Minimal, safe inline Markdown: **bold**, *italic*, __bold__, _italic_, `code`. Everything else is plain text. */
  function mdInline(s) {
    let t = escHtml(s);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>').replace(/(^|[^_])_([^_\s][^_]*)_/g, '$1<em>$2</em>');
    return t;
  }

  /** Markdown → block elements. Headings become real H1–H6 so the table of contents can use them. */
  function renderMarkdown(box, text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let para = [], code = null, inList = false;
    const flush = () => {
      if (!para.length) return;
      const p = document.createElement('p'); p.innerHTML = mdInline(para.join(' ')); box.append(p); para = [];
    };
    const addList = s => {
      flush();
      if (!inList) { inList = true; }
      const p = document.createElement('p'); p.className = 'md-li'; p.innerHTML = mdInline(s); box.append(p);
    };
    for (const raw of lines) {
      const line = raw.replace(/\t/g, '    ');
      const fence = /^\s*(```|~~~)/.exec(line);
      if (fence) { flush(); if (code == null) { code = document.createElement('pre'); } else { box.append(code); code = null; } continue; }
      if (code != null) { code.textContent += line + '\n'; continue; }
      if (!line.trim()) { flush(); inList = false; continue; }
      const h = /^\s*(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
      if (h) {
        flush(); inList = false;
        const el = document.createElement('h' + h[1].length); el.innerHTML = mdInline(h[2]); box.append(el); continue;
      }
      // Setext headings (=== / ---) only when they directly follow a paragraph line
      if (/^\s*(=+|-{3,})\s*$/.test(line) && para.length && /^\s*=+\s*$/.test(line)) {
        const t = para.join(' '); para = []; const el = document.createElement('h1'); el.innerHTML = mdInline(t); box.append(el); continue;
      }
      const li = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line);
      if (li) { addList(li[1]); continue; }
      if (/^\s*>\s?/.test(line)) { flush(); inList = false; const p = document.createElement('blockquote'); p.innerHTML = mdInline(line.replace(/^\s*>\s?/, '')); box.append(p); continue; }
      if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) { flush(); inList = false; continue; }
      inList = false;
      para.push(line.trim());
    }
    flush();
    if (code != null) box.append(code);
    if (!box.children.length) { const p = document.createElement('p'); p.textContent = String(text || '').trim(); box.append(p); }
  }

  const DOCX_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

  /** Collects the readable text of one WordprocessingML paragraph (text, tabs and manual line breaks). */
  function docxParagraphText(p) {
    let out = '';
    const walk = node => {
      for (let i = 0; i < node.childNodes.length; i++) {
        const ch = node.childNodes[i];
        if (ch.nodeType !== 1) continue;
        const ln = ch.localName || ch.nodeName.replace(/^.*:/, '');
        if (ln === 't') out += ch.textContent || '';
        else if (ln === 'tab') out += ' ';
        else if (ln === 'br' || ln === 'cr') out += ' ';
        else if (ln !== 'del' && ln !== 'instrText') walk(ch);
      }
    };
    walk(p);
    return out.replace(/\s+/g, ' ').trim();
  }

  /** WordprocessingML heading level (1–6) of a paragraph, or 0. */
  function docxHeadingLevel(p) {
    let style = '';
    const ps = p.getElementsByTagNameNS(DOCX_NS, 'pStyle');
    if (ps.length) style = ps[0].getAttributeNS(DOCX_NS, 'val') || ps[0].getAttribute('w:val') || '';
    let m = /^heading\s*([1-6])$/i.exec(style) || /^heading([1-6])$/i.exec(style);
    if (m) return Number(m[1]);
    if (/^title$/i.test(style)) return 1;
    if (/^subtitle$/i.test(style)) return 2;
    const ol = p.getElementsByTagNameNS(DOCX_NS, 'outlineLvl');
    if (ol.length) {
      const lv = Number(ol[0].getAttributeNS(DOCX_NS, 'val') || ol[0].getAttribute('w:val'));
      if (lv >= 0 && lv <= 5) return lv + 1;
    }
    return 0;
  }

  /** DOCX (Office Open XML) → readable HTML blocks. JSZip is shipped locally. */
  function renderDocx(box, xml) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('Invalid DOCX document.');
    const body = doc.getElementsByTagNameNS(DOCX_NS, 'body')[0] || doc.documentElement;
    const paras = body.getElementsByTagNameNS(DOCX_NS, 'p');
    for (let i = 0; i < paras.length; i++) {
      const p = paras[i], text = docxParagraphText(p);
      if (!text) continue;
      const h = docxHeadingLevel(p);
      const el = document.createElement(h ? ('h' + Math.min(6, h)) : 'p');
      if (!h && p.getElementsByTagNameNS(DOCX_NS, 'numPr').length) el.className = 'md-li';
      el.textContent = text;
      box.append(el);
    }
    if (!box.children.length) {
      const p = document.createElement('p'); p.textContent = (doc.documentElement.textContent || '').replace(/\s+/g, ' ').trim(); box.append(p);
    }
  }

  async function openDOCX(buf, saved, prog, c) {
    if (!window.JSZip) throw new Error('JSZip is not loaded (needed to open DOCX).');
    const zip = await JSZip.loadAsync(new Uint8Array(buf.slice(0)));
    const file = zip.file('word/document.xml');
    if (!file) throw new Error('Invalid DOCX file (word/document.xml is missing).');
    const box = document.createElement('div'); box.className = 'content';
    renderDocx(box, await file.async('string'));
    return openBlocks(box, 'docx', saved, prog, c);
  }

  async function openText(buf, fmt, saved, prog, c) {
    const box = document.createElement('div'), txt = decode(buf), add = (tag, s) => { s = s.replace(/\s+/g, ' ').trim(); if (s) { const p = document.createElement(tag); p.textContent = s; box.append(p); } };
    box.className = 'content';
    if (fmt === 'fb2') {
      const d = new DOMParser().parseFromString(txt, 'application/xml');
      if (d.querySelector('parsererror')) throw new Error('Invalid FB2 file.');
      d.querySelectorAll('body p, body v, body subtitle, body text-author').forEach(e => add(e.closest('title') ? 'h2' : 'p', e.textContent));
      if (!box.children.length) add('p', d.documentElement.textContent);
    } else if (fmt === 'md' || fmt === 'markdown') renderMarkdown(box, txt);
    else txt.split(/\r?\n+/).forEach(l => add('p', l));
    return openBlocks(box, fmt, saved, prog, c);
  }

  /** Shared text-like renderer: exact paragraph anchor, virtual pages, custom scrollbar, headings as contents. */
  async function openBlocks(box, fmt, saved, prog, c) {
    const wrap = $('textWrap');
    if (!box.children.length && !box.textContent.trim()) throw new Error('The file contains no readable text.');
    wrap.replaceChildren(box);
    applyMarks(box);
    // Exact position = paragraph index + fraction of that paragraph above the top edge. Unlike a plain scroll
    // percentage it survives zoom, font changes and rotation (the text re-flows, the anchor stays).
    const items = box.children;
    const anchorGet = () => {
      let lo = 0, hi = items.length - 1; const top = wrap.scrollTop;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (items[mid].offsetTop <= top) lo = mid; else hi = mid - 1; }
      const it = items[lo];
      return { tp: lo, tf: it && it.offsetHeight ? Math.min(1, Math.max(0, (top - it.offsetTop) / it.offsetHeight)) : 0 };
    };
    const anchorSet = a => { const it = a && items[Math.min(items.length - 1, Math.max(0, a.tp))]; if (it) wrap.scrollTop = it.offsetTop + (a.tf || 0) * it.offsetHeight; };
    const calc = () => {
      const mx = wrap.scrollWidth - wrap.clientWidth, my = wrap.scrollHeight - wrap.clientHeight, vertical = my >= mx;
      const p = { percentage: vertical ? (my > 0 ? wrap.scrollTop / my : 1) : (mx > 0 ? wrap.scrollLeft / mx : 0) };
      if (vertical) Object.assign(p, anchorGet());
      return p;
    };
    let last = null, zA = null, touched = false;
    // FB2 titles, Markdown headings and DOCX headings all act as the table of contents
    c.tocItems = [...items].map((el, i) => {
      const m = /^H([1-6])$/.exec(el.tagName);
      return m ? { title: (el.textContent || '').trim().slice(0, 140) || '—', level: Number(m[1]) - 1, tp: i } : null;
    }).filter(Boolean);
    // Progress panel / bookmark support: virtual screen-pages, exact anchor restore
    c.pageInfo = () => {
      const ch = Math.max(1, wrap.clientHeight), mx = wrap.scrollWidth - wrap.clientWidth, my = wrap.scrollHeight - wrap.clientHeight;
      const total = Math.max(1, Math.ceil(wrap.scrollHeight / ch));
      const current = Math.min(total, Math.floor(wrap.scrollTop / ch) + 1);
      const pct = my >= mx && my > 0 ? wrap.scrollTop / my : (mx > 0 ? wrap.scrollLeft / mx : 1);
      return { total, current, pct };
    };
    c.goToPage = n => { wrap.scrollTop = (Math.max(1, n | 0) - 1) * Math.max(1, wrap.clientHeight); };
    c.goToProgress = p => {
      if (p && p.tp != null) anchorSet({ tp: p.tp, tf: p.tf || 0 });
      else if (p && p.percentage != null) {
        const mx = wrap.scrollWidth - wrap.clientWidth, my = wrap.scrollHeight - wrap.clientHeight;
        if (my >= mx && my > 0) wrap.scrollTop = p.percentage * my;
        else if (mx > 0) wrap.scrollLeft = p.percentage * mx;
      }
    };
    c.goToItem = it => { const el = it && it.tp != null ? items[Math.min(items.length - 1, Math.max(0, it.tp))] : null; if (el) { wrap.scrollTop = el.offsetTop; sync(); } };
    wrap.addEventListener('pointerdown', () => { touched = true; }, { passive: true, signal: c.ac.signal });
    let sraf = 0;
    const sync = () => { if (zA) return; last = calc(); if (prog) prog(last); };
    c.snap = calc;
    wrap.addEventListener('scroll', () => {
      clearSel();
      if (!sraf) sraf = requestAnimationFrame(() => { sraf = 0; sync(); });   // one calc per frame, not per scroll tick
    }, { passive: true, signal: c.ac.signal });
    attach(wrap, { signal: c.ac.signal, scroller: () => wrap });
    attachPinch(wrap, c.ac.signal);
    // zoom re-flows the text through a CSS variable (real time); the anchor keeps the same words under the top edge.
    // The anchor is re-applied inside ONE requestAnimationFrame per gesture tick (offsetTop reads + scrollTop
    // writes on every touchmove were the layout thrash that froze the UI while zooming).
    c.preview = () => {
      if (!zA) zA = last || calc();
      const a = zA;
      if (!c._pvRaf) c._pvRaf = requestAnimationFrame(() => { c._pvRaf = 0; if (cur === c) anchorSet(a); });
    };
    c.commit = () => {
      if (c._pvRaf) { cancelAnimationFrame(c._pvRaf); c._pvRaf = 0; }
      anchorSet(zA || last); zA = null; sync();
    };     // `last` = position before the re-flow, also for non-gesture zoom changes
    c.relayout = () => { if (last && last.tp != null) anchorSet(last); };
    const restore = () => { // saved position along whichever axis scrolls (paragraph anchor first, percentage as fallback)
      const mx = wrap.scrollWidth - wrap.clientWidth, my = wrap.scrollHeight - wrap.clientHeight;
      if (saved && saved.tp != null && my >= mx) anchorSet(saved);
      else if (saved && saved.percentage) { if (my >= mx && my > 0) wrap.scrollTop = saved.percentage * my; else if (mx > 0) wrap.scrollLeft = saved.percentage * mx; }
      sync();
    };
    requestAnimationFrame(() => { restore(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (cur === c && !touched) restore(); }); });
  }

  // ===================== Live style updates (settings changed while a book is open) =====================
  /** Re-injects the mark / gloss CSS into every EPUB frame and re-applies typography (font size, spacing, alignment). */
  function updateStyles() {
    if (!cur) return;
    if (cur.rend) {
      try {
        const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
        cur.rend.themes.default({ body: { color: [v('--text'), true], 'line-height': [v('--line-height'), true], 'text-align': [v('--text-align'), true], 'font-family': [v('--font-family'), true] } });
        if (cur.applyEpubFont) cur.applyEpubFont();
        cur.rend.getContents().forEach(ct => { const st = ct.document.getElementById('rl-frame-css'); if (st) st.textContent = frameCss(); });
      } catch (e) {}
    }
  }

  /** Display (zoom / position / lock) changed. Text & PDF follow CSS / the stage resize; EPUB needs its font size updated. */
  let zt = 0;
  function applyDisplay(changed, opts) {
    if (!cur || !changed || !changed.bookZoom) return;
    const c = cur;
    if (opts && opts.live) {
      if (c.preview) c.preview(Display.get().bookZoom);
      // Если это пинч (pinchFocal задан) — не перерисовываем до отпускания пальцев!
      if (!pinchFocal) {
        clearTimeout(zt);
        zt = setTimeout(() => { if (cur === c && c.commit) c.commit(); }, 300);
      }
    } else {
      clearTimeout(zt);
      if (c.commit) c.commit();
    }
  }

  if (typeof Display !== 'undefined') Display.onChange((s, changed, opts) => applyDisplay(changed, opts));

  // ===================== Table of contents =====================
  /** PDF outline (flattened, with page numbers). */
  async function pdfToc(pdf) {
    let outline = null;
    try { outline = await pdf.getOutline(); } catch (e) { outline = null; }
    if (!outline || !outline.length) return [];
    const out = [];
    const walk = async (items, level) => {
      for (const it of items) {
        let page = 0;
        try {
          if (it.dest) {
            const d = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
            if (d && d[0] != null) page = (await pdf.getPageIndex(d[0])) + 1;
          }
        } catch (e) {}
        if (it.title) out.push({ title: it.title, level, page });
        if (it.items && it.items.length) await walk(it.items, level + 1);
      }
    };
    await walk(outline, 0);
    return out;
  }

  /** EPUB navigation (spine TOC, flattened with nesting levels). */
  async function epubToc(book) {
    let nav = null;
    try { nav = await (book.loaded && book.loaded.navigation ? book.loaded.navigation : book.toc); } catch (e) { nav = null; }
    const items = (nav && (Array.isArray(nav) ? nav : nav.toc)) || [];
    const out = [];
    const walk = (arr, level) => arr.forEach(it => {
      if (!it) return;
      if (it.href) out.push({ title: (it.label || '').trim() || '—', href: it.href, level });
      if (it.subitems && it.subitems.length) walk(it.subitems, level + 1);
    });
    walk(items, 0);
    return out;
  }

  /** Chapter list of the open book: [{title, level, page? | href? | tp?}]. Empty array when none. */
  function toc() {
    if (!cur) return Promise.resolve([]);
    if (cur.tocCache) return Promise.resolve(cur.tocCache);
    const p = cur.pdf ? pdfToc(cur.pdf) : (cur.epub ? epubToc(cur.epub) : Promise.resolve(cur.tocItems || []));
    return p.then(items => { cur.tocCache = items || []; return cur.tocCache; })
      .catch(() => { cur.tocCache = []; return cur.tocCache; });
  }

  /** Freshest reading position of the open book (exact scroll anchor / CFI). Used when the book is closed or the app is hidden. */
  function snapshot() { try { return cur && cur.ready && cur.snap ? cur.snap() : null; } catch (e) { return null; } }

  // ===================== Public API =====================
  /**
   * File loader. Loads book + file + progress from IndexedDB, normalises the stored data to an ArrayBuffer,
   * then dispatches by format. Stale opens (user switched book) are dropped; any failure rejects so the UI can show a fallback.
   */
  async function open(id, onProgress, onReady) {
    close();
    const c = cur = { ac: new AbortController() }, my = ++seq;
    const [book, file, p] = await Promise.all([getBook(id), getBookFile(id), getProgress(id)]);
    if (cur !== c || my !== seq) return;
    if (!book) throw new Error('Book not found.');
    if (!file || !file.data) throw new Error('Book file is missing from storage.');
    let buf = file.data; if (buf instanceof Blob) buf = await buf.arrayBuffer();
    if (!buf.byteLength) throw new Error('Book file is empty.');
    if (onReady) onReady(book);
    ['pdfWrap', 'epubWrap', 'textWrap'].forEach(i => { $(i).hidden = true; });
    const pr = p || {}, wrapId = { pdf: 'pdfWrap', epub: 'epubWrap' }[book.format] || 'textWrap';
    $(wrapId).hidden = false;
    // Any change of the book area re-lays the book out — but ONLY a real WIDTH change. Height-only changes
    // (the Android URL bar collapsing/expanding, the reading bars toggling together) re-flowing a heavy
    // EPUB on every such tick is exactly what made it jitter, jump and freeze while scrolling.
    const stage = $('bookStage');
    if (stage && window.ResizeObserver) {
      let sw = 0, sh = 0;
      c.ro = new ResizeObserver(() => {
        const w = stage.clientWidth, h = stage.clientHeight;
        const widthChanged = sw && Math.abs(w - sw) >= 1;
        sw = w; sh = h;
        if (!widthChanged) return;                   // bars toggling / URL bar collapse: no re-layout
        clearTimeout(c.rt); c.rt = setTimeout(() => { if (cur === c && c.relayout) c.relayout(); }, 150);
      });
      c.ro.observe(stage);
    }
    if (book.format === 'pdf') await openPDF(buf, pr, onProgress, c);
    else if (book.format === 'epub') await openEPUB(buf, pr, onProgress, c);
    else if (book.format === 'docx') await openDOCX(buf, pr, onProgress, c);
    else await openText(buf, book.format, pr, onProgress, c);
    c.ready = true;                                  // from now on snapshot() may be saved (never before the saved position is restored)
  }

  function close() {
    clearSel();
    pinchFocal = null;
    if (!cur) return;
    const c = cur; cur = null; seq++;
    c.ac.abort();
    clearTimeout(c.rt); if (c.ro) c.ro.disconnect();
    if (c.io) c.io.disconnect();
    [() => c.pdf && c.pdf.destroy(), () => c.rend && c.rend.destroy(), () => c.epub && c.epub.destroy()].forEach(f => { try { Promise.resolve(f()).catch(() => {}); } catch (e) {} });
    ['pdfWrap', 'epubWrap', 'textWrap'].forEach(i => { const e = $(i); if (e) e.replaceChildren(); });
  }

  // ===================== Covers =====================
  function generateCoverForBook(id, fmt, buf) {
    const f = { epub: epubCover, pdf: pdfCover, fb2: fb2Cover }[fmt];
    return f ? f(id, buf).catch(() => null) : Promise.resolve();
  }

  async function epubCover(id, buf) {
    const book = ePub(buf.slice(0));
    try {
      // Wait until the OPF is parsed — coverUrl() returns undefined before this.
      await book.ready.catch(function () {});
      const url = await book.coverUrl();
      if (!url) return;
      const d = await fetch(url)
        .then(function (r) { return r.blob(); })
        .then(function (b) {
          return new Promise(function (res) {
            const fr = new FileReader();
            fr.onload = function () { res(fr.result); };
            fr.onerror = function () { res(null); };
            fr.readAsDataURL(b);
          });
        })
        .catch(function () { return null; });
      if (d) await saveBookCover(id, d);
    } finally {
      try { book.destroy(); } catch (e) {}
    }
  }

  async function pdfCover(id, buf) {
    if (!window.pdfjsLib) return;
    const pdf = await pdfjsLib.getDocument(Object.assign({ data: new Uint8Array(buf.slice(0)) }, PDF_ASSETS)).promise;
    try {
      const page = await pdf.getPage(1);
      const vp = page.getViewport({ scale: 0.6 });
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(vp.width));
      cv.height = Math.max(1, Math.round(vp.height));
      await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      await saveBookCover(id, cv.toDataURL('image/jpeg', 0.8));
    } finally {
      try { pdf.destroy(); } catch (e) {}
    }
  }

  async function fb2Cover(id, buf) {
    const doc = new DOMParser().parseFromString(decode(buf), 'application/xml');
    const im = doc.querySelector('coverpage image') || doc.querySelector('image');
    if (!im) return;
    const href = (im.getAttribute('l:href') || im.getAttribute('xlink:href') || im.getAttribute('href') || '').replace(/^#/, '');
    const bin = [...doc.querySelectorAll('binary')].find(b => b.getAttribute('id') === href);
    if (bin) await saveBookCover(id, `data:${bin.getAttribute('content-type') || 'image/jpeg'};base64,${(bin.textContent || '').replace(/\s+/g, '')}`);
  }

  return {
    open, close, generateCoverForBook, setLongPressDuration, setReadingMode,
    setMarks, refreshMarks, markKey, updateStyles, applyDisplay, snapshot,
    toc, pageInfo: () => (cur && cur.pageInfo ? cur.pageInfo() : null),
    goToPage: n => { if (cur && cur.goToPage) cur.goToPage(n); },
    goToItem: it => { if (cur && cur.goToItem) cur.goToItem(it); },
    goToProgress: p => { if (cur && cur.goToProgress) cur.goToProgress(p); },
    relayout: () => { if (cur && cur.relayout) cur.relayout(); },
    getLongPressDuration: () => lpMs,
    onSelection: f => { cb.select = f; }, onClear: f => { cb.clear = f; }, onBlankTap: f => { cb.blank = f; },
    clearSelection: clearSel, hasSelection: () => !!sel, EDGE
  };
})();
