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
  let twoAgo = new Float64Array(m + 1);
  let previous = new Float64Array(m + 1);
  let current = new Float64Array(m + 1);

  previous[0] = 0;
  for (let j = 1; j <= m; j++) previous[j] = previous[j - 1] + indelCost(b[j - 1]);

  for (let i = 1; i <= n; i++) {
    current[0] = previous[0] + indelCost(a[i - 1]);
    let rowMin = current[0];

    for (let j = 1; j <= m; j++) {
      const deletion = previous[j] + indelCost(a[i - 1]);
      const insertion = current[j - 1] + indelCost(b[j - 1]);
      const substitution = previous[j - 1] + substitutionCost(a[i - 1], b[j - 1]);

      let best = Math.min(deletion, insertion, substitution);

      // Adjacent transposition. Two letters swapped is one OCR event, not two,
      // and it happens often enough in cursive script to be worth modelling.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, twoAgo[j - 2] + TRANSPOSITION_COST);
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
