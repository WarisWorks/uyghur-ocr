/**
 * Split text into Uyghur words and everything else, keeping every character:
 * joining the tokens' text gives back the input exactly. Punctuation, spaces,
 * line breaks, digits and Latin or Cyrillic text are `other` tokens and are
 * never corrected.
 *
 * A word is a run of Arabic-script letters, as WORD_RE in the word-list
 * script, except the Arabic full stop ۔ (U+06D4), which falls inside the
 * script's range but is punctuation.
 */

const LETTERS = '\u0621-\u064A\u066E-\u06D3\u06D5\u06EE\u06EF\u06FA-\u06FF';
const WORD_RE = new RegExp(`[${LETTERS}]+`, 'g');
/** One character of a word (not the Arabic full stop ۔, nor digits or marks of punctuation). */
export const WORD_CHAR = new RegExp(`[${LETTERS}]`);

/**
 * @param {string} text
 * @returns {Array<{type: 'word'|'other', text: string, start: number, end: number}>}
 */
export function tokenize(text) {
  const tokens = [];
  let last = 0;
  for (const match of String(text ?? '').matchAll(WORD_RE)) {
    if (match.index > last) tokens.push({ type: 'other', text: text.slice(last, match.index), start: last, end: match.index });
    tokens.push({ type: 'word', text: match[0], start: match.index, end: match.index + match[0].length });
    last = match.index + match[0].length;
  }
  if (last < String(text ?? '').length) tokens.push({ type: 'other', text: text.slice(last), start: last, end: text.length });
  return tokens;
}
