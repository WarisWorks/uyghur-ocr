/**
 * Corrections safe to apply without asking.
 *
 * The spell checker suggests a fix for every unknown word, and on a printed
 * book page most of them are right; but a fair share are not: the second
 * half of a word split over two lines ("قىيەت" from "مۇۋەپپە-قىيەت") gets
 * "corrected" to a different word, and a word missing from the dictionary
 * gets "corrected" to a rare look-alike. Only a suggestion that clears every
 * test below is applied; the rest stay suggestions in Text check.
 *
 *   - A single-letter slip of the kind OCR makes (ۇ/ۈ, a dot moved between
 *     ت ن ي پ ب, a kaf stroke, an initial ئ read as گ), or the same word with
 *     a stray mark removed.
 *   - The replacement is a common word: seen at least MIN_COUNT times in the
 *     reference text the dictionary was built from. A rare word is as likely
 *     to be the OCR's invention as the author's.
 *   - It is clearly ahead of the next suggestion.
 *   - The word is not a piece of a word split by a line-end hyphen.
 */
import { analyze, getLexicon } from '@uyghurcommunity/spell';

/** Times the replacement must occur in the dictionary's reference text. */
const MIN_COUNT = 100;
/** Similarity the top suggestion needs, and its lead over the runner-up. */
const MIN_SIMILARITY = 0.9;
const MIN_LEAD = 0.03;
/** Shorter words have too many plausible neighbours to correct blind. */
const MIN_LENGTH = 4;

/** Reasons the spell checker gives for single-letter OCR confusions. */
const OCR_SLIP = /waw with differing diacritics|shared tooth skeleton|shared kaf skeleton|ain-family bodies|shared body, differing in dots/;

const HYPHEN = /[-‐‑]/;

/** Whether the word at [start, end) is part of a word split over two lines. */
function isLineBreakFragment(text, start, end) {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  const lineEnd = text.indexOf('\n', end);
  const after = text.slice(end, lineEnd < 0 ? text.length : lineEnd);
  // "...ۋاپا-" at the end of its line: the first half.
  if (HYPHEN.test(after[0] ?? '') && !after.slice(1).trim()) return true;
  // The first word of a line after a line ending in a hyphen: the second half.
  if (!text.slice(lineStart, start).trim() && lineStart > 0) {
    const previous = text.slice(text.lastIndexOf('\n', lineStart - 2) + 1, lineStart - 1).trimEnd();
    if (HYPHEN.test(previous.slice(-1))) return true;
  }
  return false;
}

/**
 * The corrections to apply automatically.
 *
 * @param {string} text
 * @param {{lexicon?: import('@uyghurcommunity/spell').Lexicon, analysis?: object}} [options]
 * @returns {Array<{start: number, end: number, original: string, replacement: string}>}
 */
export function safeCorrections(text, { lexicon = getLexicon(), analysis } = {}) {
  const result = analysis ?? analyze(text, { lexicon });
  const corrections = [];

  for (const issue of result.issues) {
    if (issue.type !== 'unknown-word') continue;
    const [best, next] = issue.suggestions;
    if (!best || issue.original.length < MIN_LENGTH) continue;
    if (best.similarity < MIN_SIMILARITY) continue;
    if (best.similarity - (next?.similarity ?? 0) < MIN_LEAD) continue;
    if ((lexicon.frequencies?.get(best.text) ?? 0) < MIN_COUNT) continue;
    const slip = OCR_SLIP.test(best.reason ?? '')
      // A stray mark removed, or an initial ئ that came out as another letter.
      || (best.text.length < issue.original.length && best.similarity >= 0.95)
      || (best.text.startsWith('ئ') && !issue.original.startsWith('ئ') && best.text.slice(1) === issue.original.slice(1));
    if (!slip) continue;
    if (isLineBreakFragment(text, issue.start, issue.end)) continue;
    corrections.push({ start: issue.start, end: issue.end, original: issue.original, replacement: best.text });
  }
  return corrections;
}

/**
 * Apply `safeCorrections`.
 *
 * @param {string} text
 * @returns {{text: string, corrections: Array<{start: number, end: number, original: string, replacement: string}>}}
 */
export function applySafeCorrections(text, options) {
  const corrections = safeCorrections(text, options);
  let out = text;
  for (const c of [...corrections].sort((a, b) => b.start - a.start)) {
    out = out.slice(0, c.start) + c.replacement + out.slice(c.end);
  }
  return { text: out, corrections };
}
