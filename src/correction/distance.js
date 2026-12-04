/**
 * Confusion-weighted edit distance.
 *
 * Damerau-Levenshtein (Levenshtein plus adjacent transposition) with per-pair
 * substitution costs drawn from the OCR confusion model, and an early cutoff so
 * that scanning a lexicon of tens of thousands of words stays cheap: most
 * candidates are rejected after a few rows.
 */

import { indelCost, substitutionCost } from './confusions';

/**
 * Weighted edit distance between two words.
 *
 * @param {string} a
 * @param {string} b
 * @param {number} [maxCost] abandon once the best possible result exceeds this;
 *   the return value is then `Infinity` rather than the true distance
 * @returns {number}
 */
export function editDistance(a, b, maxCost = Infinity) {
  if (a === b) return 0;
  if (!a.length) return costOfAll(b);
  if (!b.length) return costOfAll(a);

  // A length difference already implies at least that many cheapest indels.
  // Rejecting on it first avoids allocating for hopeless pairs.
  if (Math.abs(a.length - b.length) * MIN_INDEL_COST > maxCost) return Infinity;

  const n = a.length;
  const m = b.length;

  // Three rows are enough for Damerau-Levenshtein with adjacent transpositions.
  // Shared buffers: this runs tens of thousands of times per lookup, and three
  // allocations per pair dominated the cost.
  ensureRows(m + 1);
  let twoAgo = rowA;
  let previous = rowB;
  let current = rowC;

  previous[0] = 0;
  for (let j = 1; j <= m; j++) previous[j] = previous[j - 1] + indel(b.charCodeAt(j - 1));

  for (let i = 1; i <= n; i++) {
    const ca = a.charCodeAt(i - 1);
    const caPrev = i > 1 ? a.charCodeAt(i - 2) : -1;
    const delA = indel(ca);
    current[0] = previous[0] + delA;
    let rowMin = current[0];

    for (let j = 1; j <= m; j++) {
      const cb = b.charCodeAt(j - 1);
      const deletion = previous[j] + delA;
      const insertion = current[j - 1] + indel(cb);
      const substitution = previous[j - 1] + substitute(ca, cb);

      let best = deletion < insertion ? deletion : insertion;
      if (substitution < best) best = substitution;

      // Adjacent transposition. Two letters swapped is one OCR event, not two,
      // and it happens often enough in cursive script to be worth modelling.
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && caPrev === cb) {
        const swap = twoAgo[j - 2] + TRANSPOSITION_COST;
        if (swap < best) best = swap;
      }

      current[j] = best;
      if (best < rowMin) rowMin = best;
    }

    // Every remaining row can only add cost, so once the cheapest cell in this
    // row exceeds the budget the pair cannot come back.
    if (rowMin > maxCost) return Infinity;

    const spare = twoAgo;
    twoAgo = previous;
    previous = current;
    current = spare;
  }

  return previous[m];
}

let rowA = new Float64Array(32);
let rowB = new Float64Array(32);
let rowC = new Float64Array(32);
function ensureRows(size) {
  if (rowA.length >= size) return;
  rowA = new Float64Array(size * 2);
  rowB = new Float64Array(size * 2);
  rowC = new Float64Array(size * 2);
}

// Cost tables over the Arabic block (U+0600-U+06FF), indexed by code point
// offset, so the inner loop does array reads rather than string-keyed lookups.
// Characters outside the block fall back to the general functions.
const BLOCK = 0x0600;
const SPAN = 0x100;
const SUB_TABLE = new Float64Array(SPAN * SPAN);
const INDEL_TABLE = new Float64Array(SPAN);
for (let x = 0; x < SPAN; x++) {
  const cx = String.fromCharCode(BLOCK + x);
  INDEL_TABLE[x] = indelCost(cx);
  for (let y = 0; y < SPAN; y++) SUB_TABLE[x * SPAN + y] = substitutionCost(cx, String.fromCharCode(BLOCK + y));
}

function indel(code) {
  const x = code - BLOCK;
  return x >= 0 && x < SPAN ? INDEL_TABLE[x] : indelCost(String.fromCharCode(code));
}

function substitute(ca, cb) {
  if (ca === cb) return 0;
  const x = ca - BLOCK;
  const y = cb - BLOCK;
  if (x >= 0 && x < SPAN && y >= 0 && y < SPAN) return SUB_TABLE[x * SPAN + y];
  return substitutionCost(String.fromCharCode(ca), String.fromCharCode(cb));
}

/** Cheapest possible indel, used to bound the length-difference check. */
const MIN_INDEL_COST = 0.3;

/** A swap of two adjacent letters is one error, priced below two substitutions. */
const TRANSPOSITION_COST = 0.8;

function costOfAll(word) {
  let total = 0;
  for (const char of word) total += indelCost(char);
  return total;
}

/**
 * Normalise a distance to a 0..1 similarity, so scores are comparable between
 * words of different lengths — a one-letter error in a three-letter word is a
 * far weaker match than the same error in a twelve-letter word.
 *
 * @param {string} a
 * @param {string} b
 * @param {number} distance
 * @returns {number} 1 for identical, approaching 0 as they diverge
 */
export function similarity(a, b, distance) {
  const longest = Math.max(a.length, b.length);
  if (longest === 0) return 1;
  if (!Number.isFinite(distance)) return 0;
  return Math.max(0, 1 - distance / longest);
}
