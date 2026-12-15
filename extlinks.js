/* ExtLinks — presets for external dictionaries and translators (native apps and web services).
 *
 * Each preset has `urls` per platform: android | ios | desktop | web. Resolution order for the current platform:
 *   urls[platform] → urls.web → unsupported.
 * Placeholders: {word} / {text} (URL-encoded selection), {from} / {to} (ISO 639-1 codes: study language / interface
 * language), {fromName} / {toName} (lower-case English names, e.g. "english", for sites that need them).
 *
 * ANDROID APPS open DIRECTLY when installed:
 *   - Dictionary apps speak the ColorDict intent API. The intent:// link carries a valid `action`
 *     (colordict.intent.action.SEARCH) AND a valid `package`, so Android launches the installed app directly
 *     instead of bouncing to Google Play. S.browser_fallback_url (the app's Play Store page or the equivalent
 *     web service) is used only when the app is NOT installed.
 *   - Translator apps are launched through intent:// links with `scheme`, `action=android.intent.action.VIEW`
 *     and `package`; the web page is the fallback when the app is missing.
 *   - Apps with a public custom URI scheme (e.g. MDict's mdict://) are opened through that scheme directly.
 *
 * BROWSER FALLBACK: build() returns { url, fallback } — `fallback` is the preset's standard https:// page.
 * open(url, fallback) opens http(s) links in a new tab; for a custom scheme / intent:// link it navigates,
 * then verifies that something actually took over (the page must have lost visibility). When nothing did —
 * no handler for the scheme — the https fallback page is opened in the browser instead, so the user never
 * hits a dead "scheme does not have a registered handler" end.
 *
 * Every preset can be overridden per language in Settings → "Dictionaries & translators" (a non-empty custom
 * template always wins over the preset; "Reset" clears the override back to the preset default).
 */
(function (root) {
  'use strict';

  /**
   * Builds an Android intent:// URL that launches app `pkg` directly.
   * `action` must be a valid Android action string; `web` (optional) is the S.browser_fallback_url
   * used only when the app is not installed (its Play Store page or the equivalent web service).
   */
  function androidIntent(pkg, action, web) {
    return 'intent://search/#Intent;action=' + action + ';package=' + pkg +
      (web ? ';S.browser_fallback_url={@web};end' : ';end');
  }

  /** Translator app: opens the installed app via its https app link (scheme + action + package), web page fallback. */
  function androidApp(pkg, web) {
    var m = /^https:\/\/([^\/?#]+)([^#]*)(#.*)?$/.exec(web);
    // An intent URI cannot carry a #fragment, so only host + path + query go into the intent itself
    // (the app opens; the full URL, fragment included, is kept in the browser fallback).
    var rest = m ? m[2] : '';
    return 'intent://' + (m ? m[1] : '') + rest +
      '#Intent;scheme=https;action=android.intent.action.VIEW;package=' + pkg + ';S.browser_fallback_url={@web};end';
  }

  /** ColorDict search intent (understood by GoldenDict, ColorDict, StarDict readers…). */
  var CD_ACTION = 'colordict.intent.action.SEARCH';
  function colordict(pkg) {
    return 'intent://search/#Intent;action=' + CD_ACTION + ';S.EXTRA_QUERY={word};package=' + pkg +
      ';S.browser_fallback_url={@web};end';
  }

  var G = 'https://translate.google.com/?sl={from}&tl={to}&text={text}&op=translate';
  var Y = 'https://translate.yandex.com/?source_lang={from}&target_lang={to}&text={text}';
  var D = 'https://www.deepl.com/translator#{from}/{to}/{text}';
  var R = 'https://context.reverso.net/translation/{fromName}-{toName}/{text}';
  var M = 'https://www.bing.com/translator?from={from}&to={to}&text={text}';
  var P = 'https://papago.naver.com/?sk={from}&tk={to}&st={text}';

  var PLAY = function (pkg) { return 'https://play.google.com/store/apps/details?id=' + pkg; };

  var TRANSLATORS = [
    // --- native apps (Android intent with scheme + action + package; installed app opens directly,
    //     the web page is only the not-installed fallback) ---
    { id: 'yandex-app',   group: 'app', label: 'Yandex Translate',      urls: { android: androidApp('ru.yandex.translate', Y), web: Y }, web: Y },
    { id: 'google-app',   group: 'app', label: 'Google Translate',      urls: { android: androidApp('com.google.android.apps.translate', G), web: G }, web: G },
    { id: 'deepl-app',    group: 'app', label: 'DeepL',                 urls: { android: androidApp('com.deepl.mobiletranslator', D), web: D }, web: D },
    { id: 'reverso-app',  group: 'app', label: 'Reverso Context',       urls: { android: androidApp('com.softissimo.reverso.context', R), web: R }, web: R },
    { id: 'microsoft-app', group: 'app', label: 'Microsoft Translator', urls: { android: androidApp('com.microsoft.translator', M), web: M }, web: M },
    { id: 'papago-app',   group: 'app', label: 'Papago',                urls: { android: androidApp('com.naver.labs.translator', P), web: P }, web: P },
    // --- web services ---
    { id: 'yandex-web',   group: 'web', label: 'Yandex Translate',      urls: { web: Y } },
    { id: 'google-web',   group: 'web', label: 'Google Translate',      urls: { web: G } },
    { id: 'deepl-web',    group: 'web', label: 'DeepL',                 urls: { web: D } },
    { id: 'reverso-web',  group: 'web', label: 'Reverso Context',       urls: { web: R } },
    { id: 'microsoft-web', group: 'web', label: 'Microsoft Translator', urls: { web: M } },
    { id: 'papago-web',   group: 'web', label: 'Papago',                urls: { web: P } }
  ];

  var DICTIONARIES = [
    // --- native dictionary apps (installed app opens directly via intent action + package) ---
    { id: 'goldendict', group: 'app', label: 'GoldenDict',
      web: PLAY('mobi.goldendict.android'),
      urls: { android: colordict('mobi.goldendict.android'), desktop: 'goldendict://{word}' } },
    { id: 'goldendict-free', group: 'app', label: 'GoldenDict Free',
      web: PLAY('mobi.goldendict.android.free'),
      urls: { android: colordict('mobi.goldendict.android.free'), desktop: 'goldendict://{word}' } },
    { id: 'colordict', group: 'app', label: 'ColorDict',
      web: PLAY('com.socialnmobile.colordict'),
      urls: { android: colordict('com.socialnmobile.colordict') } },
    // generic: resolves to whichever installed app answers the ColorDict API (no package pinned).
    // The intent carries a browser fallback (Wiktionary) so a device WITHOUT such an app still lands on a web
    // dictionary instead of Chrome's "scheme does not have a registered handler" dead end.
    { id: 'stardict', group: 'app', label: 'StarDict / ColorDict API',
      web: 'https://en.wiktionary.org/wiki/{word}',
      urls: { android: 'intent://search/#Intent;action=' + CD_ACTION + ';S.EXTRA_QUERY={word};S.browser_fallback_url={@web};end' } },
    { id: 'mdict', group: 'app', label: 'MDict',
      web: 'https://www.mdict.cn/',
      urls: { android: 'mdict://mdict.cn/search?text={word}', ios: 'mdict://mdict.cn/search?text={word}', desktop: 'mdict://mdict.cn/search?text={word}' } },
    { id: 'reverso-dict', group: 'app', label: 'Reverso Context',
      web: R,
      urls: { android: androidApp('com.softissimo.reverso.context', R), ios: 'https://apps.apple.com/app/reverso-context/id969880581', web: R } },
    { id: 'abbyy-lingvo', group: 'app', label: 'ABBYY Lingvo',
      web: 'https://www.lingvo.ru/',
      urls: { android: 'lingvo://search?word={word}', ios: 'lingvo://search?word={word}', desktop: 'lingvo://{word}', web: 'https://www.lingvo.ru/' } },
    { id: 'pleco', group: 'app', label: 'Pleco',
      web: 'https://www.pleco.com/',
      urls: { android: 'pleco://search?word={word}', ios: 'pleco://search?word={word}', desktop: 'pleco://search?word={word}', web: 'https://www.pleco.com/' } },
    // --- online dictionaries ---
    { id: 'dictcc',        group: 'web', label: 'dict.cc',              urls: { web: 'https://www.dict.cc/?s={word}' } },
    { id: 'cambridge',     group: 'web', label: 'Cambridge Dictionary', urls: { web: 'https://dictionary.cambridge.org/dictionary/english/{word}' } },
    { id: 'wiktionary',    group: 'web', label: 'Wiktionary (English)', urls: { web: 'https://en.wiktionary.org/wiki/{word}' } },
    { id: 'wiktionary-ui', group: 'web', label: 'Wiktionary (interface language)', urls: { web: 'https://{to}.wiktionary.org/wiki/{word}' } },
    { id: 'glosbe',        group: 'web', label: 'Glosbe',               urls: { web: 'https://glosbe.com/{from}/{to}/{word}' } },
    { id: 'linguee',       group: 'web', label: 'Linguee',              urls: { web: 'https://www.linguee.com/{fromName}-{toName}/search?query={word}' } }
  ];

  function platform(ua) {
    ua = ua || (typeof navigator !== 'undefined' ? navigator.userAgent : '');
    if (/android/i.test(ua)) return 'android';
    if (/iphone|ipad|ipod/i.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    return 'desktop';
  }

  function find(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }

  /**
   * cfg: { preset: '<id>' | 'custom' | '', custom: 'url template' } (or a legacy plain string = custom template).
   *      A NON-EMPTY `custom` template always wins over the preset (Settings → Dictionaries & translators).
   * ctx: { word, from, to, nameOf(code) -> English name, platform?, web? }
   *      ctx.web = true forces the standard https:// web page (online services never launch a native intent).
   * → { url, fallback } or { error: 'notConfigured' | 'unsupported' }
   *   `fallback` is the preset's https:// page, used by open() when a custom scheme found no handler.
   */
  function build(kind, cfg, ctx) {
    var list = kind === 'translator' ? TRANSLATORS : DICTIONARIES;
    if (typeof cfg === 'string') cfg = { preset: 'custom', custom: cfg };
    if (!cfg) return { error: 'notConfigured' };
    var tpl, fb = '';
    var custom = typeof cfg.custom === 'string' ? cfg.custom.trim() : '';
    var forceWeb = !!(ctx && ctx.web);
    if (custom) {
      tpl = custom;                                  // user-edited template (dictionary management block)
    } else if (cfg.preset && cfg.preset !== 'custom') {
      var p = find(list, cfg.preset);
      if (!p) return { error: 'notConfigured' };
      var pf = ctx.platform || platform();
      tpl = p.urls[pf] || p.urls.web;
      if (!tpl) return { error: 'unsupported' };
      // intent:// only works on Android; an online request (or a non-Android device) always uses the https:// page
      if (tpl && /^intent:/i.test(tpl) && (forceWeb || pf !== 'android')) tpl = p.urls.web || tpl;
      fb = p.web || p.urls.web || '';
    } else {
      return { error: 'notConfigured' };
    }
    var nameOf = ctx.nameOf || function (c) { return c; };
    var enc = encodeURIComponent(ctx.word || '');
    var from = ctx.from || 'auto', to = ctx.to || 'en';
    function fill(s) {
      return s.replace(/\{(word|text)\}/g, enc)
        .replace(/\{from\}/g, encodeURIComponent(from))
        .replace(/\{to\}/g, encodeURIComponent(to))
        .replace(/\{fromName\}/g, encodeURIComponent(String(nameOf(from)).toLowerCase()))
        .replace(/\{toName\}/g, encodeURIComponent(String(nameOf(to)).toLowerCase()));
    }
    // Android intent: the browser fallback URL must be percent-encoded as a whole, after substitution
    var out = fill(tpl.replace('{@web}', fb ? encodeURIComponent(fill(fb)) : ''));
    // A custom template with a non-web scheme gets the preset's https page as its fallback
    if (!fb && !/^https?:/i.test(out) && cfg.preset && cfg.preset !== 'custom') {
      var pp = find(list, cfg.preset);
      if (pp) fb = pp.web || (pp.urls && pp.urls.web) || '';
    }
    // the returned fallback is the FILLED https page (open() navigates it when the scheme has no handler)
    return { url: out, fallback: /^https?:/i.test(out) ? '' : (fb ? fill(fb) : '') };
  }

  /** Opens the URL: http(s) in a new tab/window, everything else (intent:, custom schemes) via an anchor
   *  navigation. When the custom scheme found no handler (the page never lost visibility), the https
   *  `fallback` page is opened in the browser instead — never a dead "unregistered scheme" end. */
  function open(url, fallback) {
    if (/^https?:/i.test(url)) {
      var w = window.open(url, '_blank', 'noopener');
      if (!w) window.location.href = url;           // popup blocker: navigate in this tab instead
      return;
    }
    // intent:// carries S.browser_fallback_url for the no-app case; the anchor click works from any context
    // (page, PWA standalone window) without leaving a history entry behind.
    var a = document.createElement('a');
    a.href = url;
    a.setAttribute('rel', 'noopener');
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (fallback && /^https?:/i.test(fallback)) {
      setTimeout(function () {
        if (document.visibilityState === 'visible') {          // nothing took over: no handler for the scheme
          var fw = window.open(fallback, '_blank', 'noopener');
          if (!fw) window.location.href = fallback;
        }
      }, 400);
    }
  }

  /** Effective template of a preset for the current platform (shown in the dictionary management block). */
  function templateOf(presetId, kind) {
    var p = find(kind === 'translator' ? TRANSLATORS : DICTIONARIES, presetId);
    if (!p) return '';
    return p.urls[platform()] || p.urls.web || '';
  }

  var api = {
    TRANSLATORS: TRANSLATORS, DICTIONARIES: DICTIONARIES, platform: platform, build: build, open: open, find: find,
    templateOf: templateOf
  };
  root.ExtLinks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : this);
