/**
 * Word tokenisation with source offsets.
 *
 * Offsets are the point of this module. The correction UI has to highlight a
 * suspect word in the user's own text and replace exactly that span when a
 * suggestion is accepted, so every token carries where it came from. Splitting
 * on whitespace and losing the positions would make non-destructive editing
 * impossible.
 */

/**
 * Characters that make up a word in Uyghur Arabic script, plus Latin letters
 * and digits so that mixed-script text tokenises sensibly.
 *
 * Covers Arabic (U+0600-U+06FF), Arabic Supplement (U+0750-U+077F) and Arabic
 * Extended-A (U+08A0-U+08FF), which is where every Uyghur letter lives.
 */
const WORD_CHAR = /[ؠ-يٮ-ۓەۥۦۮۯۺ-ۿݐ-ݿࢠ-ࣿA-Za-zÀ-ɏ0-9]/;

/**
 * Marks that attach to a word rather than separating it: combining diacritics,
 * and the ASCII/Arabic apostrophes used in transliteration.
 */
const WORD_JOINER = /[ً-ْٰٕٔ'’]/;

/**
 * @typedef {object} Token
 * @property {string} text
 * @property {number} start  index into the source string
 * @property {number} end    exclusive
 * @property {boolean} isWord false for whitespace and punctuation runs
 */

/**
 * Split text into word and non-word tokens, preserving offsets.
 *
 * Every character of the input appears in exactly one token, so joining the
 * token texts reproduces the input exactly. That property is what lets the UI
 * rebuild the text after an edit without drift.
 *
 * @param {string} text
 * @returns {Token[]}
 */
export function tokenize(text) {
  if (typeof text !== 'string' || !text) return [];

  const tokens = [];
  let index = 0;

  while (index < text.length) {
    const start = index;
    const isWordStart = WORD_CHAR.test(text[index]);

    if (isWordStart) {
      while (index < text.length && (WORD_CHAR.test(text[index]) || WORD_JOINER.test(text[index]))) {
        index++;
      }
    } else {
      while (index < text.length && !WORD_CHAR.test(text[index])) {
        index++;
      }
    }

    // Defensive: a character matching neither branch would loop forever.
    if (index === start) index++;

    tokens.push({ text: text.slice(start, index), start, end: index, isWord: isWordStart });
  }

  return tokens;
}

/**
 * Just the word tokens.
 * @param {string} text
 * @returns {Token[]}
 */
export function words(text) {
  return tokenize(text).filter((token) => token.isWord);
}

/**
 * Whether a token is Uyghur Arabic script, as opposed to Latin or digits.
 * Used to skip tokens the Uyghur lexicon has no opinion about.
 *
 * @param {string} text
 * @returns {boolean}
 */
export function isArabicScript(text) {
  return /[ؠ-ۿݐ-ݿࢠ-ࣿ]/.test(text);
}

/**
 * Whether a token is purely numeric (in either digit set).
 * @param {string} text
 * @returns {boolean}
 */
export function isNumeric(text) {
  return /^[0-9٠-٩۰-۹]+$/.test(text);
}

/**
 * Apply replacements to text by offset, without disturbing anything else.
 *
 * Applied right-to-left so that each replacement's offsets stay valid — editing
 * left-to-right would shift every subsequent span.
 *
 * @param {string} text
 * @param {Array<{start: number, end: number, replacement: string}>} edits
 * @returns {string}
 */
export function applyEdits(text, edits) {
  if (!edits.length) return text;

  const ordered = [...edits].sort((a, b) => b.start - a.start);
  let out = text;

  let previousStart = Infinity;
  for (const edit of ordered) {
    // Overlapping edits would corrupt the result; skip rather than mangle.
    if (edit.end > previousStart) continue;
    out = out.slice(0, edit.start) + edit.replacement + out.slice(edit.end);
    previousStart = edit.start;
  }

  return out;
}
