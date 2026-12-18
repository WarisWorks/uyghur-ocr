/**
 * Link the lines of the editable text to the lines OCR found on the page, so
 * Compare can show where a line of text sits on the image and the reverse.
 *
 * Before any edit the text's lines are the OCR lines in order (blank lines
 * aside). After edits they drift: lines are corrected, joined, added or
 * deleted. Lines are matched in order, each text line to the most similar
 * OCR line a few lines ahead, so an edited line still finds its place and a
 * new line finds none.
 */

/** The text's lines with their character offsets: [{start, end, text}]. */
export function splitLines(text) {
  const lines = [];
  let start = 0;
  for (const part of String(text ?? '').split('\n')) {
    lines.push({ start, end: start + part.length, text: part });
    start += part.length + 1;
  }
  return lines;
}

/** The index of the line holding character offset `at`. */
export function lineAt(lines, at) {
  for (let i = 0; i < lines.length; i++) {
    if (at <= lines[i].end) return i;
  }
  return lines.length - 1;
}

const normalize = (s) => String(s ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

function bigrams(s) {
  const out = new Map();
  const chars = [...s];
  for (let i = 0; i < chars.length - 1; i++) {
    const pair = chars[i] + chars[i + 1];
    out.set(pair, (out.get(pair) ?? 0) + 1);
  }
  return out;
}

/** Dice similarity of two strings' letter pairs, 0..1. */
export function similarity(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if ([...x].length < 2 || [...y].length < 2) return 0;
  const A = bigrams(x);
  const B = bigrams(y);
  let shared = 0;
  let total = 0;
  for (const n of A.values()) total += n;
  for (const n of B.values()) total += n;
  for (const [pair, n] of A) shared += Math.min(n, B.get(pair) ?? 0);
  return (2 * shared) / total;
}

/** How far ahead to look for a text line's OCR line. */
const LOOKAHEAD = 4;
/** Below this similarity a text line is treated as new (no OCR line). */
const MIN_SIMILARITY = 0.45;

/**
 * For each text line, the index of its OCR line, or -1. Matches never cross:
 * a later text line maps to a later OCR line.
 */
export function linkLines(textLines, ocrLines) {
  const links = new Array(textLines.length).fill(-1);
  let next = 0;
  textLines.forEach((line, i) => {
    if (!line.text.trim() || next >= ocrLines.length) return;
    let best = -1;
    let bestScore = MIN_SIMILARITY;
    for (let j = next; j < Math.min(ocrLines.length, next + LOOKAHEAD); j++) {
      // Prefer the nearest of equally good candidates.
      const score = similarity(line.text, ocrLines[j].text) - (j - next) * 0.02;
      if (score > bestScore) {
        best = j;
        bestScore = score;
      }
    }
    if (best >= 0) {
      links[i] = best;
      next = best + 1;
    }
  });
  return links;
}

/** The text line linked to OCR line `ocrIndex`, or -1. */
export function textLineFor(links, ocrIndex) {
  return links.indexOf(ocrIndex);
}
