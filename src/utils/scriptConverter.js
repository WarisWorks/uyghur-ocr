/**
 * Uyghur script conversion: UEY (Arabic) ⇄ ULY (Latin) ⇄ USY (Cyrillic).
 *
 * Arabic script is the pivot. Every conversion goes through it, because it is
 * the only one of the three that encodes everything the others need: ULY marks
 * ambiguous digraphs with an apostrophe and USY folds y+a into я, and neither
 * of those can be undone without knowing the underlying letters.
 *
 * The orthographic rules that a letter-for-letter table gets wrong, and which
 * are therefore handled explicitly here:
 *
 *   Hamza (ئ)  In UEY every vowel that starts a word, or follows another
 *              vowel, sits on a hamza carrier. ULY drops the word-initial
 *              carrier and writes a medial one as an apostrophe (سائەت →
 *              sa'et); USY drops it entirely. Going back, the carrier is
 *              restored wherever a vowel starts a word or follows a vowel.
 *   Digraphs   ch, zh, sh, gh and ng are single letters in ULY. Where two
 *              separate letters would spell one of them — ن followed by گ, or
 *              س followed by ھ — ULY separates them with an apostrophe
 *              (n'g, s'h) so the text round-trips.
 *   я / ю      USY writes ي + ا as я and ي + ۇ as ю.
 *   Case       Arabic script has no case. Latin and Cyrillic output capitalises
 *              the first letter of each sentence.
 *
 * What this does not attempt: loanword spelling. Russian and Chinese loans are
 * spelt by convention rather than by rule in USY, and the conventions differ by
 * decade and publisher; a dictionary, not a converter, is the right tool.
 */

import { normalize } from '../correction/normalize';

/** @typedef {'uey' | 'uly' | 'usy'} UyghurScript */

export const SCRIPTS = [
  { id: 'uey', label: 'UEY', name: 'ئۇيغۇرچە', hint: 'Arabic script (ئەرەب يېزىقى)' },
  { id: 'uly', label: 'ULY', name: 'Uyghurche', hint: 'Latin script (Latin yéziqi)' },
  { id: 'usy', label: 'USY', name: 'Уйғурчә', hint: 'Cyrillic script (Кирил йезиқи)' },
];

const VOWELS_UEY = new Set(['ا', 'ە', 'و', 'ۇ', 'ۆ', 'ۈ', 'ې', 'ى']);
const HAMZA = 'ئ';

/** UEY letter → ULY. */
const UEY_TO_ULY = {
  'ا': 'a', 'ە': 'e', 'ب': 'b', 'پ': 'p', 'ت': 't', 'ج': 'j', 'چ': 'ch',
  'خ': 'x', 'د': 'd', 'ر': 'r', 'ز': 'z', 'ژ': 'zh', 'س': 's', 'ش': 'sh',
  'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'گ': 'g', 'ڭ': 'ng', 'ل': 'l',
  'م': 'm', 'ن': 'n', 'ھ': 'h', 'و': 'o', 'ۇ': 'u', 'ۆ': 'ö', 'ۈ': 'ü',
  'ۋ': 'w', 'ې': 'ë', 'ى': 'i', 'ي': 'y',
  // Non-standard code points that OCR and Persian keyboards produce. Their
  // most likely Uyghur reading is used; the correction panel flags them.
  'ه': 'h', 'ی': 'i', 'ک': 'k',
};

/** UEY letter → USY. */
const UEY_TO_USY = {
  'ا': 'а', 'ە': 'ә', 'ب': 'б', 'پ': 'п', 'ت': 'т', 'ج': 'җ', 'چ': 'ч',
  'خ': 'х', 'د': 'д', 'ر': 'р', 'ز': 'з', 'ژ': 'ж', 'س': 'с', 'ش': 'ш',
  'غ': 'ғ', 'ف': 'ф', 'ق': 'қ', 'ك': 'к', 'گ': 'г', 'ڭ': 'ң', 'ل': 'л',
  'م': 'м', 'ن': 'н', 'ھ': 'һ', 'و': 'о', 'ۇ': 'у', 'ۆ': 'ө', 'ۈ': 'ү',
  'ۋ': 'в', 'ې': 'е', 'ى': 'и', 'ي': 'й',
  'ه': 'һ', 'ی': 'и', 'ک': 'к',
};

/** ULY token (lower case) → UEY. Digraphs are matched before single letters. */
const ULY_TO_UEY = {
  ch: 'چ', zh: 'ژ', sh: 'ش', gh: 'غ', ng: 'ڭ',
  a: 'ا', e: 'ە', b: 'ب', p: 'پ', t: 'ت', j: 'ج', x: 'خ', d: 'د', r: 'ر',
  z: 'ز', s: 'س', f: 'ف', q: 'ق', k: 'ك', g: 'گ', l: 'ل', m: 'م', n: 'ن',
  h: 'ھ', o: 'و', u: 'ۇ', 'ö': 'ۆ', 'ü': 'ۈ', w: 'ۋ', 'ë': 'ې', 'é': 'ې',
  i: 'ى', y: 'ي',
  // Common substitutes when ö/ü/ë are hard to type, and the letter v, which
  // ULY spells w but loanwords often keep.
  v: 'ۋ',
};
const ULY_DIGRAPHS = ['ch', 'zh', 'sh', 'gh', 'ng'];

/** USY letter (lower case) → UEY. */
const USY_TO_UEY = {
  'а': 'ا', 'ә': 'ە', 'б': 'ب', 'п': 'پ', 'т': 'ت', 'җ': 'ج', 'ч': 'چ',
  'х': 'خ', 'д': 'د', 'р': 'ر', 'з': 'ز', 'ж': 'ژ', 'с': 'س', 'ш': 'ش',
  'ғ': 'غ', 'ф': 'ف', 'қ': 'ق', 'к': 'ك', 'г': 'گ', 'ң': 'ڭ', 'л': 'ل',
  'м': 'م', 'н': 'ن', 'һ': 'ھ', 'о': 'و', 'у': 'ۇ', 'ө': 'ۆ', 'ү': 'ۈ',
  'в': 'ۋ', 'е': 'ې', 'и': 'ى', 'й': 'ي',
  'я': 'يا', 'ю': 'يۇ', 'ё': 'يو',
  // Russian letters that appear in loanwords.
  'ы': 'ى', 'э': 'ە', 'ц': 'تس', 'щ': 'شچ', 'ь': '',
};

const PUNCT_UEY_TO_LATIN = { '،': ',', '؛': ';', '؟': '?' };
const PUNCT_LATIN_TO_UEY = { ',': '،', ';': '؛', '?': '؟' };

const SENTENCE_END = new Set(['.', '!', '?', '؟', '…']);

const isArabicLetter = (ch) => /[\u0600-\u06FF]/.test(ch) && !/[\u060C\u061B\u061F\u0660-\u0669\u06F0-\u06F9]/.test(ch);
const isLatinLetter = (ch) => /[a-zA-ZÀ-ɏ]/.test(ch);
const isCyrillicLetter = (ch) => /[\u0400-\u04FF]/.test(ch);

/**
 * Tracks sentence starts so the first letter of each sentence can be
 * capitalised in Latin and Cyrillic output.
 */
function createCapitalizer(enabled) {
  let sentenceStart = true;
  return {
    /** Emit converted letters, capitalising if this starts a sentence. */
    letters(str) {
      if (!str) return '';
      if (enabled && sentenceStart) {
        sentenceStart = false;
        return str.charAt(0).toUpperCase() + str.slice(1);
      }
      sentenceStart = false;
      return str;
    },
    /** Note a character that passed through unconverted. */
    other(ch) {
      if (SENTENCE_END.has(ch)) sentenceStart = true;
      else if (/\p{L}/u.test(ch)) sentenceStart = false;
      return ch;
    },
  };
}

/**
 * Arabic-script Uyghur → Latin (ULY).
 *
 * @param {string} text
 * @param {{capitalize?: boolean}} [options]
 * @returns {string}
 */
export function arabicToUly(text, { capitalize = true } = {}) {
  const source = normalize(String(text ?? ''), { collapseWhitespace: false });
  const cap = createCapitalizer(capitalize);
  let out = '';
  // The Latin rendering of the previous letter, for digraph separation.
  let previous = '';

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const prevChar = source[i - 1];
    const nextChar = source[i + 1];

    if (ch === HAMZA) {
      const wordStart = !prevChar || !isArabicLetter(prevChar);
      // Word-initial carrier is silent in ULY; medial is an apostrophe.
      if (!wordStart && VOWELS_UEY.has(nextChar)) out += "'";
      previous = '';
      continue;
    }

    const latin = UEY_TO_ULY[ch];
    if (latin) {
      // n + g would read as ng; s/z/g + h as sh/zh/gh. Separate them.
      const needsSeparator = previous.length === 1 && (
        (previous === 'n' && latin[0] === 'g')
        || (['s', 'z', 'g'].includes(previous) && latin[0] === 'h')
      );
      if (needsSeparator) out += "'";
      out += cap.letters(latin);
      previous = latin;
      continue;
    }

    previous = '';
    out += cap.other(PUNCT_UEY_TO_LATIN[ch] ?? ch);
  }

  return out;
}

/**
 * Latin (ULY) → Arabic-script Uyghur.
 *
 * @param {string} text
 * @returns {string}
 */
export function ulyToArabic(text) {
  const source = String(text ?? '').normalize('NFC');
  let out = '';
  // Whether the previous emitted UEY letter was a vowel, and whether we are
  // inside a word — together they decide where a hamza carrier goes.
  let previousWasVowel = false;
  let inWord = false;
  let explicitHamza = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const lower = ch.toLowerCase();

    if (lower === "'" || lower === '’' || lower === 'ʼ') {
      // Apostrophe inside a word: before a vowel it is a hamza; between
      // consonants it is only a digraph separator and is dropped.
      if (inWord && isLatinLetter(source[i + 1] ?? '')) {
        explicitHamza = true;
        continue;
      }
      out += ch;
      inWord = false;
      previousWasVowel = false;
      continue;
    }

    if (!isLatinLetter(ch)) {
      out += PUNCT_LATIN_TO_UEY[ch] ?? ch;
      inWord = false;
      previousWasVowel = false;
      explicitHamza = false;
      continue;
    }

    // Digraph first, unless an apostrophe separated the two letters.
    const pair = source.slice(i, i + 2).toLowerCase();
    let token = lower;
    if (ULY_DIGRAPHS.includes(pair)) {
      token = pair;
      i += 1;
    }

    const letter = ULY_TO_UEY[token];
    if (!letter) {
      out += ch;
      inWord = true;
      previousWasVowel = false;
      explicitHamza = false;
      continue;
    }

    const isVowel = VOWELS_UEY.has(letter);
    if (isVowel && (!inWord || previousWasVowel || explicitHamza)) out += HAMZA;
    out += letter;

    inWord = true;
    previousWasVowel = isVowel;
    explicitHamza = false;
  }

  return out;
}

/**
 * Arabic-script Uyghur → Cyrillic (USY).
 *
 * @param {string} text
 * @param {{capitalize?: boolean}} [options]
 * @returns {string}
 */
export function arabicToCyrillic(text, { capitalize = true } = {}) {
  const source = normalize(String(text ?? ''), { collapseWhitespace: false });
  const cap = createCapitalizer(capitalize);
  let out = '';

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === HAMZA) continue;

    let cyr = UEY_TO_USY[ch];
    if (cyr) {
      // ي followed by ا / ۇ is a single letter in Cyrillic.
      if (ch === 'ي' && source[i + 1] === 'ا') { cyr = 'я'; i += 1; }
      else if (ch === 'ي' && source[i + 1] === 'ۇ') { cyr = 'ю'; i += 1; }
      out += cap.letters(cyr);
      continue;
    }

    out += cap.other(PUNCT_UEY_TO_LATIN[ch] ?? ch);
  }

  return out;
}

/**
 * Cyrillic (USY) → Arabic-script Uyghur.
 *
 * @param {string} text
 * @returns {string}
 */
export function cyrillicToArabic(text) {
  const source = String(text ?? '').normalize('NFC');
  let out = '';
  let previousWasVowel = false;
  let inWord = false;
  let explicitHamza = false;

  for (const ch of source) {
    const lower = ch.toLowerCase();

    if (lower === 'ъ') {
      explicitHamza = true;
      continue;
    }

    const mapped = USY_TO_UEY[lower];
    if (mapped === undefined) {
      out += isCyrillicLetter(ch) ? ch : (PUNCT_LATIN_TO_UEY[ch] ?? ch);
      const letter = /\p{L}/u.test(ch);
      inWord = letter;
      previousWasVowel = false;
      explicitHamza = false;
      continue;
    }

    if (mapped) {
      const first = mapped[0];
      const isVowel = VOWELS_UEY.has(first);
      if (isVowel && (!inWord || previousWasVowel || explicitHamza)) out += HAMZA;
      out += mapped;
      previousWasVowel = VOWELS_UEY.has(mapped[mapped.length - 1]);
    }
    inWord = true;
    explicitHamza = false;
  }

  return out;
}

/**
 * Which script a text is predominantly written in.
 *
 * @param {string} text
 * @returns {'arabic' | 'latin' | 'cyrillic' | 'unknown'}
 */
export function detectScript(text) {
  const source = String(text ?? '');
  const counts = {
    arabic: (source.match(/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length,
    latin: (source.match(/[a-zA-ZÀ-ɏ]/g) || []).length,
    cyrillic: (source.match(/[\u0400-\u04FF]/g) || []).length,
  };
  const [best, count] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (!count) return 'unknown';
  const tie = Object.values(counts).filter((c) => c === count).length > 1;
  return tie ? 'unknown' : best;
}

/** The UyghurScript a detected script corresponds to. */
export function scriptOf(text) {
  const detected = detectScript(text);
  if (detected === 'latin') return 'uly';
  if (detected === 'cyrillic') return 'usy';
  if (detected === 'arabic') return 'uey';
  return null;
}

/**
 * Convert text to the target script, whichever script it is in now.
 *
 * @param {string} text
 * @param {UyghurScript} target
 * @param {{from?: UyghurScript}} [options] override detection
 * @returns {string}
 */
export function convertScript(text, target, { from } = {}) {
  const source = from ?? scriptOf(text);
  if (!source || source === target) return text;

  const arabic = source === 'uey'
    ? text
    : source === 'uly' ? ulyToArabic(text) : cyrillicToArabic(text);

  if (target === 'uey') return arabic;
  if (target === 'uly') return arabicToUly(arabic);
  return arabicToCyrillic(arabic);
}
