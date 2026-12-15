/* LANGUAGES — the single source of truth for every language dropdown in the app.
 * Format: [ISO 639-1 code, full international English name, flag emoji, ISO 3166-1 country code].
 */
var LANGUAGES = [
  ['af', 'Afrikaans', '🇿🇦', 'za'],
  ['sq', 'Albanian', '🇦🇱', 'al'],
  ['am', 'Amharic', '🇪🇹', 'et'],
  ['ar', 'Arabic', '🇸🇦', 'sa'],
  ['hy', 'Armenian', '🇦🇲', 'am'],
  ['az', 'Azerbaijani', '🇦🇿', 'az'],
  ['eu', 'Basque', '🇪🇸', 'es'],
  ['be', 'Belarusian', '🇧🇾', 'by'],
  ['bn', 'Bengali', '🇧🇩', 'bd'],
  ['bs', 'Bosnian', '🇧🇦', 'ba'],
  ['bg', 'Bulgarian', '🇧🇬', 'bg'],
  ['my', 'Burmese', '🇲🇲', 'mm'],
  ['ca', 'Catalan', '🇪🇸', 'es'],
  ['zh', 'Chinese', '🇨🇳', 'cn'],
  ['co', 'Corsican', '🇫🇷', 'fr'],
  ['hr', 'Croatian', '🇭🇷', 'hr'],
  ['cs', 'Czech', '🇨🇿', 'cz'],
  ['da', 'Danish', '🇩🇰', 'dk'],
  ['nl', 'Dutch', '🇳🇱', 'nl'],
  ['en', 'English', '🇬🇧', 'gb'],
  ['eo', 'Esperanto', '🌍', 'eo'],
  ['et', 'Estonian', '🇪🇪', 'ee'],
  ['fi', 'Finnish', '🇫🇮', 'fi'],
  ['fr', 'French', '🇫🇷', 'fr'],
  ['fy', 'Frisian', '🇳🇱', 'nl'],
  ['gl', 'Galician', '🇪🇸', 'es'],
  ['ka', 'Georgian', '🇬🇪', 'ge'],
  ['de', 'German', '🇩🇪', 'de'],
  ['el', 'Greek', '🇬🇷', 'gr'],
  ['gu', 'Gujarati', '🇮🇳', 'in'],
  ['ht', 'Haitian Creole', '🇭🇹', 'ht'],
  ['ha', 'Hausa', '🇳🇬', 'ng'],
  ['he', 'Hebrew', '🇮🇱', 'il'],
  ['hi', 'Hindi', '🇮🇳', 'in'],
  ['hu', 'Hungarian', '🇭🇺', 'hu'],
  ['is', 'Icelandic', '🇮🇸', 'is'],
  ['ig', 'Igbo', '🇳🇬', 'ng'],
  ['id', 'Indonesian', '🇮🇩', 'id'],
  ['ga', 'Irish', '🇮🇪', 'ie'],
  ['it', 'Italian', '🇮🇹', 'it'],
  ['ja', 'Japanese', '🇯🇵', 'jp'],
  ['jv', 'Javanese', '🇮🇩', 'id'],
  ['kn', 'Kannada', '🇮🇳', 'in'],
  ['kk', 'Kazakh', '🇰🇿', 'kz'],
  ['km', 'Khmer', '🇰🇭', 'kh'],
  ['rw', 'Kinyarwanda', '🇷🇼', 'rw'],
  ['ko', 'Korean', '🇰🇷', 'kr'],
  ['ku', 'Kurdish', '🇮🇶', 'iq'],
  ['ky', 'Kyrgyz', '🇰🇬', 'kg'],
  ['lo', 'Lao', '🇱🇦', 'la'],
  ['la', 'Latin', '🇻🇦', 'va'],
  ['lv', 'Latvian', '🇱🇻', 'lv'],
  ['lt', 'Lithuanian', '🇱🇹', 'lt'],
  ['lb', 'Luxembourgish', '🇱🇺', 'lu'],
  ['mk', 'Macedonian', '🇲🇰', 'mk'],
  ['ms', 'Malay', '🇲🇾', 'my'],
  ['ml', 'Malayalam', '🇮🇳', 'in'],
  ['mt', 'Maltese', '🇲🇹', 'mt'],
  ['mi', 'Maori', '🇳🇿', 'nz'],
  ['mr', 'Marathi', '🇮🇳', 'in'],
  ['mn', 'Mongolian', '🇲🇳', 'mn'],
  ['ne', 'Nepali', '🇳🇵', 'np'],
  ['no', 'Norwegian', '🇳🇴', 'no'],
  ['fa', 'Persian', '🇮🇷', 'ir'],
  ['pl', 'Polish', '🇵🇱', 'pl'],
  ['pt', 'Portuguese', '🇵🇹', 'pt'],
  ['pa', 'Punjabi', '🇮🇳', 'in'],
  ['ro', 'Romanian', '🇷🇴', 'ro'],
  ['ru', 'Russian', '🇷🇺', 'ru'],
  ['sr', 'Serbian', '🇷🇸', 'rs'],
  ['si', 'Sinhala', '🇱🇰', 'lk'],
  ['sk', 'Slovak', '🇸🇰', 'sk'],
  ['sl', 'Slovenian', '🇸🇮', 'si'],
  ['so', 'Somali', '🇸🇴', 'so'],
  ['es', 'Spanish', '🇪🇸', 'es'],
  ['sw', 'Swahili', '🇰🇪', 'ke'],
  ['sv', 'Swedish', '🇸🇪', 'se'],
  ['ta', 'Tamil', '🇮🇳', 'in'],
  ['te', 'Telugu', '🇮🇳', 'in'],
  ['th', 'Thai', '🇹🇭', 'th'],
  ['tr', 'Turkish', '🇹🇷', 'tr'],
  ['uk', 'Ukrainian', '🇺🇦', 'ua'],
  ['ur', 'Urdu', '🇵🇰', 'pk'],
  ['uz', 'Uzbek', '🇺🇿', 'uz'],
  ['vi', 'Vietnamese', '🇻🇳', 'vn'],
  ['cy', 'Welsh', '🏴', 'gb-wls'],
  ['yo', 'Yoruba', '🇳🇬', 'ng'],
  ['zu', 'Zulu', '🇿🇦', 'za']
];

var LANGUAGE_ORDER = {};
var LANGUAGE_COUNTRY = {};
LANGUAGES.forEach(function (l, i) {
  LANGUAGE_ORDER[l[0]] = i;
  LANGUAGE_COUNTRY[l[0]] = l[3] || l[0];
});

function languageEnglishName(code) {
  code = String(code || '').toLowerCase();
  for (var i = 0; i < LANGUAGES.length; i++) if (LANGUAGES[i][0] === code) return LANGUAGES[i][1];
  return String(code || '').toUpperCase();
}

function languageFlag(code) {
  code = String(code || '').toLowerCase();
  for (var i = 0; i < LANGUAGES.length; i++) if (LANGUAGES[i][0] === code) return LANGUAGES[i][2] || '🏳️';
  return '🏳️';
}
// Компактные схемы реальных флагов для всех стран из LANGUAGES (100% локально, 0 запросов в сеть)
var FLAG_DEFS = {
  // Горизонтальные полосы: ['h', цвет1, цвет2, цвет3?]
  ru: ['h', '#fff', '#0039a6', '#d52b1e'],
  de: ['h', '#000', '#d00', '#ffce00'],
  nl: ['h', '#ae1c28', '#fff', '#21468b'],
  es: ['h', '#c60b1e', '#ffc400', '#c60b1e'],
  ua: ['h', '#0057b7', '#ffd700'],
  pl: ['h', '#fff', '#dc143c'],
  at: ['h', '#ed2939', '#fff', '#ed2939'],
  hu: ['h', '#ce2939', '#fff', '#477050'],
  bg: ['h', '#fff', '#00966e', '#d62612'],
  ee: ['h', '#0072ce', '#000', '#fff'],
  lt: ['h', '#fdb913', '#006a44', '#c1272d'],
  lv: ['h', '#9e3039', '#fff', '#9e3039'],
  lu: ['h', '#ea141d', '#fff', '#51adff'],
  am: ['h', '#d90012', '#0033a0', '#f2a800'],
  az: ['h', '#00b5e2', '#ef3340', '#509e2f'],
  id: ['h', '#ce1126', '#fff'],
  by: ['h', '#d22730', '#007a3d'],
  in: ['h', '#f93', '#fff', '#138808'],
  ir: ['h', '#239f40', '#fff', '#da0000'],
  iq: ['h', '#ce1126', '#fff', '#000'],
  eg: ['h', '#ce1126', '#fff', '#000'],
  et: ['h', '#078930', '#fcdd09', '#da121a'],
  mm: ['h', '#fecb00', '#34b233', '#ea2839'],
  th: ['h', '#a51931', '#fff', '#2d2a4a'],
  uz: ['h', '#0099b5', '#fff', '#1eb53a'],
  kg: ['h', '#e8112d', '#ffef00', '#e8112d'],
  kz: ['h', '#00afca', '#fec50c', '#00afca'],
  lk: ['h', '#ffbe29', '#8d153a', '#eb7400'],
  ht: ['h', '#00209f', '#d21034'],
  la: ['h', '#ce1126', '#002868', '#ce1126'],
  kh: ['h', '#032ea1', '#e00025', '#032ea1'],
  ke: ['h', '#000', '#bb0000', '#006600'],
  rw: ['h', '#00a1de', '#fad201', '#20603d'],
  so: ['h', '#4189dd', '#fff', '#4189dd'],
  za: ['h', '#e03c31', '#007749', '#001489'],
  // Вертикальные полосы: ['v', цвет1, цвет2, цвет3?]
  fr: ['v', '#002395', '#fff', '#ed2939'],
  it: ['v', '#009246', '#fff', '#ce2b37'],
  ie: ['v', '#169b62', '#fff', '#ff883e'],
  ro: ['v', '#002b7f', '#fcd116', '#ce1126'],
  be: ['v', '#000', '#fdda24', '#ef3340'],
  pt: ['v', '#006600', '#ff0000'],
  ng: ['v', '#008751', '#fff', '#008751'],
  mn: ['v', '#c4272f', '#015197', '#c4272f'],
  va: ['v', '#ffe000', '#fff'],
  // Скандинавские кресты: ['c', фон, крест, обводка?]
  se: ['c', '#006aa7', '#fecc02'],
  fi: ['c', '#fff', '#003580'],
  dk: ['c', '#c8102e', '#fff'],
  no: ['c', '#ba0c2f', '#00205b', '#fff'],
  is: ['c', '#02529c', '#dc1e35', '#fff'],
  // Круг в центре: ['d', фон, круг]
  jp: ['d', '#fff', '#bc002d'],
  kr: ['d', '#fff', '#cd2e3a'],
  bd: ['d', '#006a4e', '#f42a41'],
  // Уникальные детальные флаги:
  gb: '<svg class="flag-ico" viewBox="0 0 60 30"><path d="M0 0v30h60V0z" fill="#012169"/><path d="M0 0l60 30m0-30L0 30" stroke="#fff" stroke-width="6"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  cn: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#de2910"/><circle cx=".65" cy=".6" r=".28" fill="#ffde00"/></svg>',
  vn: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#da251d"/><polygon points="1.5,.4 1.65,.85 2.1,.85 1.75,1.12 1.88,1.55 1.5,1.3 1.12,1.55 1.25,1.12 .9,.85 1.35,.85" fill="#ff0"/></svg>',
  tr: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#e30a17"/><circle cx="1.1" cy="1" r=".5" fill="#fff"/><circle cx="1.25" cy="1" r=".4" fill="#e30a17"/></svg>',
  sa: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#006c35"/><rect x=".7" y=".9" width="1.6" height=".2" fill="#fff"/></svg>',
  gr: '<svg class="flag-ico" viewBox="0 0 27 18"><rect width="27" height="18" fill="#0d5eaf"/><path d="M0 3h27M0 7h27M0 11h27M0 15h27" stroke="#fff" stroke-width="2"/><rect width="10" height="10" fill="#0d5eaf"/><path d="M5 0v10M0 5h10" stroke="#fff" stroke-width="2"/></svg>',
  il: '<svg class="flag-ico" viewBox="0 0 22 16"><rect width="22" height="16" fill="#fff"/><rect y="2" width="22" height="2.5" fill="#0038b8"/><rect y="11.5" width="22" height="2.5" fill="#0038b8"/><polygon points="11,5 13.5,9.5 8.5,9.5" fill="none" stroke="#0038b8" stroke-width="1"/><polygon points="11,11 13.5,6.5 8.5,6.5" fill="none" stroke="#0038b8" stroke-width="1"/></svg>',
  ge: '<svg class="flag-ico" viewBox="0 0 30 20"><rect width="30" height="20" fill="#fff"/><path d="M15 0v20M0 10h30" stroke="#ff0000" stroke-width="4"/></svg>',
  cz: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="1" fill="#fff"/><rect y="1" width="3" height="1" fill="#d7141a"/><polygon points="0,0 1.5,1 0,2" fill="#11457e"/></svg>',
  sk: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#ee1c25"/><rect width="3" height="1.33" fill="#0b4ea2"/><rect width="3" height=".66" fill="#fff"/><rect x=".6" y=".5" width=".6" height=".9" rx=".2" fill="#ee1c25" stroke="#fff" stroke-width=".1"/></svg>',
  si: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#ed1c24"/><rect width="3" height="1.33" fill="#005ce6"/><rect width="3" height=".66" fill="#fff"/></svg>',
  hr: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#171796"/><rect width="3" height="1.33" fill="#fff"/><rect width="3" height=".66" fill="#ff0000"/><rect x="1.25" y=".65" width=".5" height=".6" fill="#ff0000"/></svg>',
  rs: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#fff"/><rect width="3" height="1.33" fill="#0c4076"/><rect width="3" height=".66" fill="#c6363c"/></svg>',
  ba: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#002395"/><polygon points=".8,0 2.4,0 2.4,2" fill="#fecb00"/></svg>',
  mk: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#d20000"/><circle cx="1.5" cy="1" r=".35" fill="#ffe600"/></svg>',
  al: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#e41e20"/><circle cx="1.5" cy="1" r=".35" fill="#000"/></svg>',
  mt: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#cf142b"/><rect width="1.5" height="2" fill="#fff"/></svg>',
  nz: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#00247d"/><rect width="1.4" height="1" fill="#cc142b"/><circle cx="2.2" cy=".6" r=".12" fill="#cc142b"/><circle cx="2.2" cy="1.4" r=".12" fill="#cc142b"/></svg>',
  np: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#fff"/><polygon points=".5,.1 2.2,.9 .5,.9" fill="#dc143c" stroke="#003893" stroke-width=".15"/><polygon points=".5,.8 2.4,1.9 .5,1.9" fill="#dc143c" stroke="#003893" stroke-width=".15"/></svg>',
  pk: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#01411c"/><rect width=".75" height="2" fill="#fff"/><circle cx="1.9" cy="1" r=".45" fill="#fff"/><circle cx="2.05" cy=".9" r=".4" fill="#01411c"/></svg>',
  my: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#cc0001"/><path d="M0 .4h3M0 1h3M0 1.6h3" stroke="#fff" stroke-width=".25"/><rect width="1.5" height="1.1" fill="#010066"/><circle cx=".75" cy=".55" r=".3" fill="#ffcc00"/></svg>',
  'gb-wls': '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="1" fill="#fff"/><rect y="1" width="3" height="1" fill="#00ab39"/><circle cx="1.5" cy="1" r=".4" fill="#d30731"/></svg>',
  eo: '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="#009900"/><rect width="1.1" height="1.1" fill="#fff"/><polygon points=".55,.15 .67,.5 1.03,.5 .74,.72 .85,1.05 .55,.84 .25,1.05 .36,.72 .07,.5 .43,.5" fill="#009900"/></svg>'
};

function languageFlagHtml(code) {
  code = String(code || '').toLowerCase();
  var cc = LANGUAGE_COUNTRY[code] || code;
  var def = FLAG_DEFS[cc];
  if (typeof def === 'string') return def;
  if (Array.isArray(def)) {
    var t = def[0];
    if (t === 'h') {
      return def.length === 3
        ? '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="1" fill="' + def[1] + '"/><rect y="1" width="3" height="1" fill="' + def[2] + '"/></svg>'
        : '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="' + def[3] + '"/><rect width="3" height="1.34" fill="' + def[2] + '"/><rect width="3" height=".67" fill="' + def[1] + '"/></svg>';
    }
    if (t === 'v') {
      return def.length === 3
        ? '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="1.5" height="2" fill="' + def[1] + '"/><rect x="1.5" width="1.5" height="2" fill="' + def[2] + '"/></svg>'
        : '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="' + def[3] + '"/><rect width="2" height="2" fill="' + def[2] + '"/><rect width="1" height="2" fill="' + def[1] + '"/></svg>';
    }
    if (t === 'c') {
      return '<svg class="flag-ico" viewBox="0 0 16 10"><rect width="16" height="10" fill="' + def[1] + '"/>' +
        (def[3] ? '<path d="M5.5 0v10M0 5h16" stroke="' + def[3] + '" stroke-width="3"/>' : '') +
        '<path d="M5.5 0v10M0 5h16" stroke="' + def[2] + '" stroke-width="1.8"/></svg>';
    }
    if (t === 'd') {
      return '<svg class="flag-ico" viewBox="0 0 3 2"><rect width="3" height="2" fill="' + def[1] + '"/><circle cx="1.5" cy="1" r=".55" fill="' + def[2] + '"/></svg>';
    }
  }
  return '<span class="flag-badge">' + code.toUpperCase() + '</span>';
}





function languageLabel(code) {
  return languageFlag(code) + ' ' + languageEnglishName(code);
}

function sortLanguageCodes(codes) {
  return (codes || []).slice().sort(function (a, b) {
    var ia = LANGUAGE_ORDER[String(a).toLowerCase()], ib = LANGUAGE_ORDER[String(b).toLowerCase()];
    if (ia != null && ib != null) return ia - ib;
    if (ia != null) return -1;
    if (ib != null) return 1;
    return String(a).localeCompare(String(b));
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    LANGUAGES: LANGUAGES,
    languageEnglishName: languageEnglishName,
    languageFlag: languageFlag,
    languageFlagHtml: languageFlagHtml,
    languageLabel: languageLabel,
    sortLanguageCodes: sortLanguageCodes
  };
}
