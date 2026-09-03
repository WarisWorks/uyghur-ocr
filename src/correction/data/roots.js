/**
 * Seed root lexicon for Uyghur.
 *
 * ── SCOPE AND STATUS ────────────────────────────────────────────────────────
 * This is a SEED, not a dictionary. It holds a few hundred high-frequency roots
 * and function words so the correction engine has something to work against out
 * of the box. It is nowhere near the coverage real text needs, and it has not
 * been reviewed by a native speaker.
 *
 * Two consequences follow, and both are enforced in `suggest.js` rather than
 * left to convention:
 *
 *  1. A word missing from this list means nothing on its own. Absence is never
 *     reported as a misspelling — only a word that is BOTH unknown AND has a
 *     close known neighbour is surfaced, and then only as a suggestion.
 *  2. Nothing here is ever applied automatically. A spelling tool that injects
 *     its own errors into the user's text is worse than no tool at all.
 *
 * ── EXTENDING ───────────────────────────────────────────────────────────────
 * Load a real lexicon at runtime with `loadLexicon()` from `../lexicon.js`; it
 * takes any iterable of words and supersedes this list. A word list of 50-100k
 * inflected forms, or 20-30k roots paired with the morphology module, is what
 * this engine is actually designed for.
 *
 * Entries are stored as roots. The morphology module strips plural, possessive
 * and case suffixes before lookup, so كىتاب covers كىتابلار, كىتابىم,
 * كىتابلىرىمىزدىن and the rest without listing them.
 */

/**
 * High-frequency Uyghur roots and function words.
 * Grouped by part of speech for reviewability rather than for any runtime use.
 *
 * @type {string[]}
 */
export const SEED_ROOTS = [
  // ── Pronouns and determiners ──
  'مەن', 'سەن', 'سىز', 'ئۇ', 'بىز', 'سىلەر', 'ئۇلار',
  'بۇ', 'شۇ', 'ئاشۇ', 'مۇشۇ', 'ھەر', 'ھەممە', 'بەزى', 'ئۆز',

  // ── Question words ──
  'كىم', 'نېمە', 'قانداق', 'قاچان', 'قەيەر', 'نەدە', 'نەگە', 'قانچە', 'نېمىشقا',

  // ── Conjunctions, particles, postpositions ──
  'ۋە', 'بىلەن', 'ئۈچۈن', 'ئەمما', 'لېكىن', 'ياكى', 'ھەم', 'گەرچە',
  'چۈنكى', 'ئەگەر', 'ئاندىن', 'يەنە', 'ئەمەس', 'يوق', 'بار', 'ياق',
  'كېيىن', 'بۇرۇن', 'ئارقىلىق', 'توغرىسىدا', 'قارىتا',

  // ── Numbers ──
  'بىر', 'ئىككى', 'ئۈچ', 'تۆت', 'بەش', 'ئالتە', 'يەتتە', 'سەككىز',
  'توققۇز', 'ئون', 'يىگىرمە', 'ئوتتۇز', 'قىرىق', 'ئەللىك', 'ئاتمىش',
  'يەتمىش', 'سەكسەن', 'توقسان', 'يۈز', 'مىڭ', 'مىليون',

  // ── People and society ──
  'ئادەم', 'كىشى', 'بالا', 'ئانا', 'ئاتا', 'دادا', 'ئاپا', 'ئوغۇل', 'قىز',
  'ئاكا', 'ئۇكا', 'ئاچا', 'سىڭىل', 'دوست', 'خەلق', 'مىللەت', 'ئائىلە',
  'ئايال', 'ئەر', 'بوۋاي', 'مومام', 'ئوقۇغۇچى', 'ئوقۇتقۇچى', 'دوختۇر',
  'ئىشچى', 'دېھقان', 'يازغۇچى', 'شائىر',

  // ── Places ──
  'ئۆي', 'مەكتەپ', 'شەھەر', 'يېزا', 'يۇرت', 'ۋەتەن', 'دۆلەت', 'دۇنيا',
  'بازار', 'كوچا', 'يول', 'ئۆلكە', 'ناھىيە', 'دۆڭ', 'باغ', 'ئىشخانا',
  'دوختۇرخانا', 'كۈتۈپخانا', 'مۇزېي',

  // ── Nature and time ──
  'يەر', 'ئاسمان', 'قۇياش', 'ئاي', 'يۇلتۇز', 'بۇلۇت', 'يامغۇر', 'قار',
  'شامال', 'ئوت', 'سۇ', 'تاغ', 'دەريا', 'كۆل', 'دېڭىز', 'چۆل',
  'گۈل', 'دەرەخ', 'ياپراق', 'ئوت', 'تاش', 'قۇم',
  'كۈن', 'يىل', 'ۋاقىت', 'سائەت', 'مىنۇت', 'ھەپتە', 'ئەتىگەن', 'چۈش',
  'كەچ', 'كېچە', 'بۈگۈن', 'ئەتە', 'تۈنۈگۈن', 'ھازىر', 'باھار', 'ياز',
  'كۈز', 'قىش',

  // ── Animals ──
  'ئات', 'قوي', 'كالا', 'ئۆچكە', 'توخۇ', 'قۇش', 'بېلىق', 'ئىت', 'مۈشۈك',
  'تۆگە', 'ئېشەك', 'بۆرە', 'تۈلكە',

  // ── Food ──
  'نان', 'گۆش', 'چاي', 'سۈت', 'تۇز', 'شېكەر', 'ياغ', 'تۇخۇم', 'گۈرۈچ',
  'ئالما', 'ئۈزۈم', 'قوغۇن', 'تاۋۇز', 'ئانار', 'ئەنجۈر', 'ياڭاق',
  'پولۇ', 'لەغمەن', 'سامسا', 'مانتا', 'چۆچۈرە', 'تاماق',

  // ── Language, learning, culture ──
  'تىل', 'سۆز', 'خەت', 'قەلەم', 'كىتاب', 'دەپتەر', 'ھەرپ', 'جۈملە',
  'تارىخ', 'مەدەنىيەت', 'سەنئەت', 'ناخشا', 'مۇزىكا', 'ئۇسۇل', 'شېئىر',
  'ھېكايە', 'رومان', 'ماقالە', 'گېزىت', 'ژۇرنال', 'ئىلىم', 'پەن',
  'دەرس', 'ئىمتىھان', 'سوئال', 'جاۋاب',

  // ── Everyday objects ──
  'ئىش', 'نەرسە', 'ئىشىك', 'دېرىزە', 'ئۈستەل', 'ئورۇندۇق', 'كارىۋات',
  'كىيىم', 'ئاياغ', 'دوپپا', 'پۇل', 'ماشىنا', 'پويىز', 'ئايروپىلان',
  'تېلېفون', 'كومپيۇتېر', 'رەسىم', 'سۈرەت',

  // ── Body ──
  'باش', 'كۆز', 'قۇلاق', 'بۇرۇن', 'ئېغىز', 'قول', 'پۇت', 'يۈرەك',
  'چاچ', 'تىل', 'چىش', 'يۈز',

  // ── Adjectives ──
  'ياخشى', 'يامان', 'چوڭ', 'كىچىك', 'ئۇزۇن', 'قىسقا', 'يېڭى', 'كونا',
  'ئىسسىق', 'سوغۇق', 'گۈزەل', 'چىرايلىق', 'ئېغىر', 'يېنىك', 'كۆپ', 'ئاز',
  'توغرا', 'خاتا', 'ئاسان', 'قىيىن', 'تېز', 'ئاستا', 'يىراق', 'يېقىن',
  'ئوچۇق', 'ئېنىق', 'مۇھىم', 'كېرەك', 'باي', 'كەمبەغەل',

  // ── Colours ──
  'قىزىل', 'ئاق', 'قارا', 'كۆك', 'سېرىق', 'يېشىل', 'بوز', 'قوڭۇر',

  // ── Verb roots ──
  'كەل', 'بار', 'قىل', 'بول', 'كۆر', 'ئاڭلا', 'ئېيت', 'دە', 'سورا',
  'ئوقۇ', 'يېز', 'ئال', 'بەر', 'يە', 'ئىچ', 'ياز', 'تۇر', 'ئولتۇر',
  'ماڭ', 'يۈر', 'قال', 'چىق', 'كىر', 'باشلا', 'تۈگە', 'بىل', 'ئويلا',
  'سۆزلە', 'ئىشلە', 'ئوينا', 'كۈل', 'يىغلا', 'ئۇخلا', 'ئويغان', 'يۇ',
  'كىي', 'ياسا', 'ئاچ', 'ياپ', 'تاپ', 'يوقات', 'ئىزدە', 'كۈت', 'ئۆت',
  'قايت', 'ئەكەل', 'ئاپار', 'ئۆگەن', 'ئۆگەت', 'چۈشەن', 'ئەسلە', 'ئۇنۇت',
  'ياخشىلا', 'ياردەملەش', 'ساقلا', 'كۆرسەت', 'ئىشەن', 'خالا', 'سۆي',
];

/**
 * Words that are correct but that a root-plus-suffix analysis would not reach,
 * usually because they are irregular or lexicalised.
 * @type {string[]}
 */
export const SEED_EXCEPTIONS = [
  'ھەئە', 'ماقۇل', 'رەھمەت', 'كەچۈرۈڭ', 'مەرھەمەت', 'خەير',
  'ياخشىمۇسىز', 'سالام', 'خوش',
];
