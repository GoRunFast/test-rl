/* global Dexie, defineReaderSchema, READER_DB_NAME, DictCore, Quiz */
// IndexedDB layer (Dexie). Schema + migrations live in dbschema.js (shared with the dictionary import worker).
var db = defineReaderSchema(new Dexie(READER_DB_NAME));

// ===================== PERSISTENT STORAGE =====================
/** Asks the browser not to evict our IndexedDB data under storage pressure. */
function enforcePersistentStorage() {
  if (!navigator.storage || !navigator.storage.persist) {
    return Promise.resolve({ supported: false, persisted: false });
  }
  return navigator.storage.persisted().then(function (p) {
    if (p) return { supported: true, persisted: true };
    return navigator.storage.persist().then(function (granted) {
      return { supported: true, persisted: granted };
    });
  }).catch(function () { return { supported: true, persisted: false }; });
}

/** { usage, quota } in bytes, or null when the Storage API has no estimate. */
function storageEstimate() {
  if (!navigator.storage || !navigator.storage.estimate) return Promise.resolve(null);
  return navigator.storage.estimate().then(function (e) { return { usage: e.usage || 0, quota: e.quota || 0 }; })
    .catch(function () { return null; });
}

// ===================== BOOKS =====================
function saveBook(file) {
  return file.arrayBuffer().then(function (buf) {
    var ext = file.name.split('.').pop().toLowerCase();
    var title = file.name.replace(/\.[^/.]+$/, '');
    return db.transaction('rw', db.books, db.files, db.progress, function () {
      return db.books.add({
        title: title, format: ext, size: file.size,
        addedAt: Date.now(), lastOpenedAt: Date.now(),
        cover: null, favorite: false
      }).then(function (id) {
        return db.files.put({ bookId: id, data: buf }).then(function () {
          return db.progress.put({ bookId: id, percentage: 0, location: 1, updatedAt: Date.now() })
            .then(function () { return id; });
        });
      });
    });
  });
}

function listBooks() { return db.books.orderBy('lastOpenedAt').reverse().toArray(); }
function getBook(id) { return db.books.get(Number(id)); }
function getBookFile(id) { return db.files.get(Number(id)); }

// ===================== READING PROGRESS: localStorage fast path =====================
/* Reading progress is kept in TWO stores:
   - IndexedDB (authoritative, survives browser data clean-up when storage is persistent)
   - localStorage, keyed by book ID (with the title kept inside the record for reference).
   The localStorage copy is written on EVERY page turn — synchronously, before any debounce —
   so the position survives even a hard kill of the app. getProgress() returns the newer copy. */
var PROGRESS_LS_KEY = 'readligero.progress.v1';
var PROGRESS_LS_MAX = 60;

function lsProgressAll() {
  try { return JSON.parse(localStorage.getItem(PROGRESS_LS_KEY) || '{}') || {}; } catch (e) { return {}; }
}

/** Synchronous localStorage-only save (page turns / backgrounding). Never throws. */
function saveProgressLS(id, patch, title) {
  try {
    var all = lsProgressAll(), k = String(Number(id));
    var rec = Object.assign({}, all[k]);
    for (var p in patch) if (patch.hasOwnProperty(p) && p !== '__page') rec[p] = patch[p];
    rec.title = title || rec.title || '';
    rec.updatedAt = Date.now();
    all[k] = rec;
    var keys = Object.keys(all);
    if (keys.length > PROGRESS_LS_MAX) {           // bound the map: drop the oldest records
      keys.sort(function (a, b) { return (all[a].updatedAt || 0) - (all[b].updatedAt || 0); });
      keys.slice(0, keys.length - PROGRESS_LS_MAX).forEach(function (kk) { delete all[kk]; });
    }
    localStorage.setItem(PROGRESS_LS_KEY, JSON.stringify(all));
  } catch (e) {}
  return Promise.resolve();
}

function getProgress(id) {
  var bid = Number(id);
  var ls = lsProgressAll()[String(bid)] || null;
  return db.progress.get(bid).then(function (p) {
    // prefer the fresher copy (localStorage is written on every page turn)
    if (ls && (!p || (ls.updatedAt || 0) >= (p.updatedAt || 0))) {
      var rec = Object.assign({ bookId: bid, percentage: 0, location: 1 }, p || {}, ls);
      rec.bookId = bid;
      return rec;
    }
    return p || (ls ? Object.assign({ bookId: bid, percentage: 0, location: 1 }, ls, { bookId: bid }) : undefined);
  }).catch(function () {
    return ls ? Object.assign({ bookId: bid, percentage: 0, location: 1 }, ls, { bookId: bid }) : undefined;
  });
}

function saveProgress(id, patch) {
  var bid = Number(id);
  return db.progress.get(bid).then(function (p) {
    p = p || { bookId: bid, percentage: 0, location: 1 };
    for (var k in patch) if (patch.hasOwnProperty(k)) p[k] = patch[k];
    p.updatedAt = Date.now();
    return db.progress.put(p).then(function () {
      saveProgressLS(bid, patch);                  // keep the localStorage copy in sync too
      return db.books.update(bid, { lastOpenedAt: Date.now() });
    });
  });
}

function saveBookCover(id, dataUrl) {
  return db.books.update(Number(id), { cover: dataUrl });
}

function setBookFavorite(id, value) {
  return db.books.update(Number(id), { favorite: !!value });
}

function deleteBook(id) {
  var bid = Number(id);
  return db.transaction('rw', db.books, db.files, db.progress, db.bookmarks, db.words, db.lookups, function () {
    return db.books.delete(bid)
      .then(function () { return db.files.delete(bid); })
      .then(function () { return db.progress.delete(bid); })
      .then(function () { return db.bookmarks.where('bookId').equals(bid).delete(); })
      .then(function () { return db.lookups.where('bookId').equals(bid).delete(); })
      .then(function () { return db.words.where('bookId').equals(bid).delete(); });
  });
}

function listBookmarks() { return db.bookmarks.orderBy('createdAt').reverse().toArray(); }
/** extra: optional exact-position fields (page/location, frac, tp, tf) stored alongside the percentage. */
function addBookmark(bookId, label, percentage, cfi, extra) {
  var bid = Number(bookId);
  return db.books.get(bid).then(function (b) {
    var rec = {
      bookId: bid, bookTitle: b ? b.title : 'Unknown',
      label: label || '', percentage: Number(percentage) || 0,
      cfi: cfi || null, createdAt: Date.now()
    };
    if (extra && typeof extra === 'object') {
      for (var k in extra) if (extra.hasOwnProperty(k) && !(k in rec) && extra[k] != null) rec[k] = extra[k];
    }
    return db.bookmarks.add(rec);
  });
}
function removeBookmark(id) { return db.bookmarks.delete(Number(id)); }

// ===================== SETTINGS =====================
function getSetting(key, fb) {
  return db.settings.get(key).then(function (r) { return r ? r.value : fb; });
}
function setSetting(key, value) { return db.settings.put({ key: key, value: value }); }

// ===================== WORDS (with SM-2 spaced-repetition fields) =====================
function addWord(data) {
  var now = Date.now();
  var rec = {
    foreign: String(data.foreign || '').trim() || '-',
    translation: String(data.translation || '').trim() || '-',
    context: String(data.context || '').trim() || '-',
    sentenceTranslation: String(data.sentenceTranslation || '').trim() || '-',
    langCode: String(data.langCode || 'en').toLowerCase(),
    bookId: (data.bookId != null) ? Number(data.bookId) : null,
    createdAt: now,
    due: now                       // legacy field, kept equal to nextReviewDate for older code paths
  };
  var srs = Quiz.newCardFields(now);
  for (var k in srs) rec[k] = srs[k];
  return db.words.add(rec);
}

function listWords() { return db.words.orderBy('createdAt').reverse().toArray(); }
function listWordsForBook(bookId) {
  return db.words.where('bookId').equals(Number(bookId)).toArray();
}
function deleteWord(id) { return db.words.delete(Number(id)); }
function countWords() { return db.words.count(); }

/** Persists the result of one rating (the patch returned by Quiz.schedule). */
function updateWordSrs(id, patch) {
  var p = {};
  for (var k in patch) if (patch.hasOwnProperty(k)) p[k] = patch[k];
  if (p.nextReviewDate != null) p.due = p.nextReviewDate;
  return db.words.update(Number(id), p);
}

// ===================== LOOKUPS (dictionary look-ups that were not added to the vocabulary) =====================
function addLookup(bookId, word) {
  return db.lookups.put({ bookId: Number(bookId), word: String(word).toLowerCase(), createdAt: Date.now() });
}
function listLookups(bookId) { return db.lookups.where('bookId').equals(Number(bookId)).toArray(); }

// ===================== LANGUAGES =====================
function listLanguages() { return db.languages.orderBy('code').toArray(); }
function getLanguage(code) { return db.languages.where('code').equals(String(code || '').toLowerCase()).first(); }

/** data: { code, externalDict, externalTranslator, extDict:{preset,custom}, extTrans:{preset,custom},
 *          online:{preset,custom,via}, app:{preset,custom,via} } */
function addLanguage(data) {
  var row = {
    code: String(data.code || '').toLowerCase().trim(),
    externalDict: String(data.externalDict || '').trim(),
    externalTranslator: String(data.externalTranslator || '').trim(),
    extDict: data.extDict || null,
    extTrans: data.extTrans || null,
    createdAt: Date.now()
  };
  // New records keep the two dialog rows independently; legacy callers simply omit these fields.
  if ('online' in data) row.online = data.online || null;
  if ('app' in data) row.app = data.app || null;
  return db.languages.add(row);
}
function updateLanguage(id, patch) { return db.languages.update(Number(id), patch); }

function deleteLanguage(id) {
  return db.transaction('rw', db.languages, db.dictionaries, db.dictEntries, function () {
    return db.languages.get(Number(id)).then(function (l) {
      if (!l) return null;
      return db.languages.delete(Number(id)).then(function () {
        return db.dictEntries.where('lang').equals(l.code).delete();
      }).then(function () {
        return db.dictionaries.where('langCode').equals(l.code).delete();
      });
    });
  }).then(function (r) { invalidateDictCache(); return r; });
}

// ===================== DICTIONARIES (indexed; imported by dictworker.js) =====================
function getDictionaryMeta(langCode) { return db.dictionaries.where('langCode').equals(langCode).first(); }

/** Per-session cache of "a dictionary exists for this language" — one tiny table lookup once, then zero
 *  IndexedDB round-trips on every word tap. Invalidated after an import (app.js) or a language delete.
 *  lookupMemo additionally remembers the last ~300 results per language (word → entries or null), so
 *  tapping the same word again (popup reopened, gloss refresh) resolves with NO IndexedDB trip at all. */
var dictHasCache = {};
var lookupMemo = {};
var LOOKUP_MEMO_MAX = 300;
function invalidateDictCache() { dictHasCache = {}; lookupMemo = {}; }
function hasDictionary(lang) {
  if (dictHasCache[lang]) return Promise.resolve(true);
  return getDictionaryMeta(lang).then(function (d) {
    if (d) dictHasCache[lang] = true;
    return !!d;
  });
}

function deleteDictionary(langCode) {
  return db.transaction('rw', db.dictionaries, db.dictEntries, function () {
    return db.dictEntries.where('lang').equals(langCode).delete().then(function () {
      return db.dictionaries.where('langCode').equals(langCode).delete();
    });
  }).then(function (r) { invalidateDictCache(); return r; });
}

/**
 * Looks a word up in the local dictionary. Resolves { key, entries: [[headword, transcription, definition], ...] } or null.
 * Order: exact normalized key → simple variants (possessive, hyphen/space, elision) → accent-insensitive index.
 * All exact candidates are fetched with ONE bulkGet (a single IndexedDB transaction) instead of up to five
 * sequential gets; every step is an index lookup (O(log n)); synonym rows (.syn) are followed once.
 * Results are memoized per language, so repeated taps on the same word cost nothing.
 */
function lookupEntries(langCode, word) {
  var lang = String(langCode || '').toLowerCase();
  var word = String(word || '');
  if (!word) return Promise.resolve(null);
  var memo = lookupMemo[lang] || (lookupMemo[lang] = new Map());
  if (memo.has(word)) return Promise.resolve(memo.get(word));
  var cands = DictCore.candidates(word);
  if (!cands[0]) return Promise.resolve(null);

  function resolve(row) {
    if (!row) return null;
    if (row.e) return { key: row.key, entries: row.e };
    if (row.ref) return db.dictEntries.get([lang, row.ref]).then(function (r) { return r && r.e ? { key: r.key, entries: r.e } : null; });
    return null;
  }
  function remember(res) {
    if (memo.size >= LOOKUP_MEMO_MAX) memo.clear();   // simple bound; rebuilds are cheap (index hits)
    memo.set(word, res);
    return res;
  }

  // 1) exact keys — one bulkGet for every distinct candidate (was: up to five sequential round-trips)
  var keys = [], seen = {};
  for (var i = 0; i < cands.length; i++) { var k = cands[i]; if (k && !seen[k]) { seen[k] = 1; keys.push([lang, k]); } }
  return hasDictionary(lang).then(function (n) {
    if (!n) return remember(null);
    return db.dictEntries.bulkGet(keys).then(function (rows) {
      var chain = Promise.resolve(null);
      rows.forEach(function (row) {
        chain = chain.then(function (hit) { return hit || resolve(row); });   // first hit wins; refs resolved lazily
      });
      return chain;
    }).then(function (hit) {
      if (hit) return hit;
      // 2) accent-insensitive fallback ([lang+fold] index), distinct folds only, first hit wins
      var folds = [], fseen = {};
      for (var j = 0; j < cands.length; j++) {
        var f = DictCore.norm(cands[j]).fold;
        if (f && !fseen[f]) { fseen[f] = 1; folds.push(f); }
      }
      var chain2 = Promise.resolve(null);
      folds.forEach(function (f) {
        chain2 = chain2.then(function (hit) {
          if (hit) return hit;
          return db.dictEntries.where('[lang+fold]').equals([lang, f]).first().then(resolve);
        });
      });
      return chain2;
    }).then(function (res) { return remember(res); });
  });
}

/** Short gloss (string) for pre-filling forms, or null when the word is unknown. */
function lookupWord(langCode, word) {
  return lookupEntries(langCode, word).then(function (r) { return r ? (DictCore.shortGloss(r.entries) || null) : null; });
}
