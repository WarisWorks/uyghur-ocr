/**
 * Lexicon container and lookup.
 *
 * Holds a set of known roots and answers two questions: is this word known, and
 * what known words are near it. The near-neighbour search is the expensive one,
 * so the lexicon is indexed by length and by first letter to avoid scanning
 * every entry for every query.
 */

import { editDistance, similarity } from './distance';
import { segment } from './morphology';
import { SEED_ROOTS, SEED_EXCEPTIONS } from './data/roots';

/**
 * @typedef {object} Neighbour
 * @property {string} word
 * @property {number} distance
 * @property {number} similarity
 */

export class Lexicon {
  /**
   * @param {Iterable<string>} [words]
   * @param {{name?: string}} [meta]
   */
  constructor(words = [], meta = {}) {
    /** @type {Set<string>} */
    this.words = new Set();
    /** Index from word length to the words of that length. */
    this.byLength = new Map();
    this.name = meta.name ?? 'lexicon';
    /** Words the user has confirmed; ranked ahead at equal similarity. */
    this.preferred = new Set();

    for (const word of words) this.add(word);
  }

  /** @param {string} word */
  remove(word) {
    if (!this.words.delete(word)) return false;
    const bucket = this.byLength.get(word.length);
    if (bucket) {
      const index = bucket.indexOf(word);
      if (index !== -1) bucket.splice(index, 1);
    }
    this.preferred.delete(word);
    return true;
  }

  /** Mark a word as preferred when ranking suggestions. @param {string} word */
  prefer(word) {
    if (typeof word === 'string' && word.trim()) this.preferred.add(word.trim());
  }

  /** @param {string} word */
  isPreferred(word) {
    return this.preferred.has(word);
  }

  /** @param {string} word */
  add(word) {
    if (typeof word !== 'string') return;
    const trimmed = word.trim();
    if (!trimmed || this.words.has(trimmed)) return;

    this.words.add(trimmed);
    const bucket = this.byLength.get(trimmed.length);
    if (bucket) bucket.push(trimmed);
    else this.byLength.set(trimmed.length, [trimmed]);
  }

  get size() {
    return this.words.size;
  }

  /** Exact membership, with no morphological analysis. */
  has(word) {
    return this.words.has(word);
  }

  /**
   * Whether a surface form is recognised, trying the word itself and then each
   * stem the morphology module can reach.
   *
   * @param {string} word
   * @returns {{known: boolean, stem: string|null, suffixes: Array<object>}}
   */
  analyze(word) {
    if (this.words.has(word)) return { known: true, stem: word, suffixes: [] };

    for (const segmentation of segmentCached(word)) {
      if (this.words.has(segmentation.stem)) {
        return { known: true, stem: segmentation.stem, suffixes: segmentation.suffixes };
      }
    }
    return { known: false, stem: null, suffixes: [] };
  }

  /**
   * Known words within `maxDistance` of `word`, best first.
   *
   * Only lengths within the distance budget are scanned — a word cannot be two
   * cheap edits away if it differs by five letters — which is what keeps this
   * usable against a large lexicon.
   *
   * @param {string} word
   * @param {{maxDistance?: number, limit?: number}} [options]
   * @returns {Neighbour[]}
   */
  neighbours(word, { maxDistance = 1.2, limit = 5 } = {}) {
    if (!word) return [];

    const results = [];
    // The cheapest possible indel is 0.3, so a length difference of n costs at
    // least 0.3n; anything beyond that cannot fit the budget.
    const maxLengthDelta = Math.floor(maxDistance / 0.3);

    for (let length = word.length - maxLengthDelta; length <= word.length + maxLengthDelta; length++) {
      const bucket = this.byLength.get(length);
      if (!bucket) continue;

      for (const candidate of bucket) {
        const distance = editDistance(word, candidate, maxDistance);
        if (!Number.isFinite(distance)) continue;
        results.push({ word: candidate, distance, similarity: similarity(word, candidate, distance) });
      }
    }

    results.sort((a, b) => a.distance - b.distance || a.word.localeCompare(b.word));
    return results.slice(0, limit);
  }
}

/**
 * Segmentation is called repeatedly for the same words while the user edits, so
 * the results are memoised. Bounded so a long session cannot grow it without
 * limit.
 */
const segmentationCache = new Map();
const SEGMENTATION_CACHE_LIMIT = 5000;

function segmentCached(word) {
  const cached = segmentationCache.get(word);
  if (cached) return cached;

  const result = segment(word);
  if (segmentationCache.size >= SEGMENTATION_CACHE_LIMIT) segmentationCache.clear();
  segmentationCache.set(word, result);
  return result;
}

/** The default lexicon, built from the seed list. */
let defaultLexicon = null;

/**
 * The lexicon in use. Built from the seed roots on first call.
 * @returns {Lexicon}
 */
export function getLexicon() {
  if (!defaultLexicon) {
    defaultLexicon = new Lexicon([...SEED_ROOTS, ...SEED_EXCEPTIONS], { name: 'seed' });
    runInitializers(defaultLexicon);
  }
  return defaultLexicon;
}

/** Callbacks run on every newly built default lexicon. */
const initializers = new Set();

/**
 * Register a callback that extends each new default lexicon — how the personal
 * dictionary survives `loadLexicon` and `resetLexicon` without this module
 * having to know about it.
 *
 * @param {(lexicon: Lexicon) => void} fn
 * @returns {() => void} unregister
 */
export function addLexiconInitializer(fn) {
  initializers.add(fn);
  if (defaultLexicon) fn(defaultLexicon);
  return () => initializers.delete(fn);
}

function runInitializers(lexicon) {
  for (const fn of initializers) fn(lexicon);
}

/**
 * Replace the active lexicon.
 *
 * The seed list is small and unreviewed (see `data/roots.js`); this is how a
 * real word list is adopted. Any iterable of words works — one word per line
 * from a fetched file, an imported array, an IndexedDB cursor.
 *
 * @param {Iterable<string>} words
 * @param {{name?: string, includeSeed?: boolean}} [options]
 * @returns {Lexicon}
 */
export function loadLexicon(words, { name = 'custom', includeSeed = true } = {}) {
  const combined = includeSeed ? [...SEED_ROOTS, ...SEED_EXCEPTIONS, ...words] : words;
  defaultLexicon = new Lexicon(combined, { name });
  runInitializers(defaultLexicon);
  return defaultLexicon;
}

/** Restore the seed lexicon. Test seam, and an escape hatch in the UI. */
export function resetLexicon() {
  defaultLexicon = null;
  segmentationCache.clear();
}
