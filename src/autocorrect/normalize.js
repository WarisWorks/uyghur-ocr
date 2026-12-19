/**
 * Uyghur text normalization, identical to `normalize()` in
 * data/uyghur/uyghur_wordfreq.py (the script that builds the word list), so a
 * word is spelled the same way in the list and in the text being corrected.
 *
 * The one part left out is the script's HTML handling (stripping tags and
 * decoding entities): OCR text is never HTML. A parity test checks this port
 * against fixtures that the Python script itself produced
 * (scripts/make-normalize-fixtures.py).
 */

/** The 32 letters of the Uyghur Arabic-script alphabet (UEY), as in the script. */
export const UYGHUR_LETTERS = new Set([
  '\u0627', '\u06D5', '\u0628', '\u067E', '\u062A', '\u062C', '\u0686', '\u062E', '\u062F',
  '\u0631', '\u0632', '\u0698', '\u0633', '\u0634', '\u063A', '\u0641', '\u0642', '\u0643',
  '\u06AF', '\u06AD', '\u0644', '\u0645', '\u0646', '\u06BE', '\u0648', '\u06C7', '\u06C6',
  '\u06C8', '\u06CB', '\u06D0', '\u0649', '\u064A', '\u0626',
]);

/** Letters that are always wrong in Uyghur text and have one correct replacement. */
export const SAFE_FIXES = {
  '\u06A9': '\u0643', // ک Persian kaf -> ك
  '\u06AA': '\u0643', // ڪ swash kaf -> ك
  '\u0623': '\u0627', // أ alef with hamza above -> ا
  '\u0625': '\u0627', // إ alef with hamza below -> ا
  '\u0622': '\u0627', // آ alef with madda -> ا
  '\u06C0': '\u06D5', // ۀ heh with yeh above -> ە
};

// Tatweel, zero-width and direction marks, BOM, harakat and superscript alef.
// The marks in this class are removed one by one, on purpose.
// eslint-disable-next-line no-misleading-character-class
const REMOVE_RE = /[\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u064B-\u0653\u0670]/g;
const SAFE_RE = new RegExp(`[${Object.keys(SAFE_FIXES).join('')}]`, 'g');
// A hamza written alone (ء or ٴ) before a letter is the carrier ئ.
const LONE_HAMZA_RE = /[\u0621\u0674](?=[\u0600-\u06FF])/g;

/**
 * NFKC (presentation forms to letters), remove marks, apply the safe fixes,
 * join lone hamzas, NFC: the same steps, in the same order, as the script.
 * @param {string} text
 * @returns {string}
 */
export function normalize(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(REMOVE_RE, '')
    .replace(SAFE_RE, (ch) => SAFE_FIXES[ch])
    .replace(LONE_HAMZA_RE, '\u0626')
    .normalize('NFC');
}

/** Whether every letter of `word` is one of the 32 Uyghur letters. */
export function isClean(word) {
  for (const ch of word) if (!UYGHUR_LETTERS.has(ch)) return false;
  return true;
}
