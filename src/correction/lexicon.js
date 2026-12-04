/**
 * Lexicon container and lookup.
 *
 * Holds a set of known roots and answers two questions: is this word known, and
 * what known words are near it. The near-neighbour search is the expensive one,
 * so the lexicon is indexed by length and by first letter to avoid scanning
 * every entry for every query.
 */

import { editDistance, similarity } from './distance';
import { CONFUSION_GROUPS, SKELETON_CLASS, SKELETON_CLASS_COUNT } from './confusions';
import { attachesCleanly, harmonizes, particleHosts, segment, unraise, verbRoots } from './morphology';
import { SEED_ROOTS, SEED_EXCEPTIONS } from './data/roots';

/**
 * @typedef {object} Neighbour
 * @property {string} word
 * @property {number} distance
 * @property {number} similarity
 */

/**
 * See Lexicon#shadowOf. Chosen on the benchmark: at 300 every additional flag
 * was a real OCR error; a lower count catches more errors but starts flagging
 * correct words.
 */
export const SHADOW_MIN_COUNT = 300;

const INITIAL_HAMZA_MISREADS = new Set(['گ', 'ك', 'ق']);
/** Letters Tesseract confuses cheaply (cost ≤ 0.5 in CONFUSION_GROUPS). */
const LOOKALIKES = new Map();
for (const group of CONFUSION_GROUPS) {
  if (group.cost > 0.5) continue;
  for (const a of group.letters) {
    const others = LOOKALIKES.get(a) ?? new Set();
    for (const b of group.letters) if (b !== a) others.add(b);
    LOOKALIKES.set(a, others);
  }
}

/** Spellings one look-alike letter swap away. */
export function lookalikeSwaps(word) {
  const out = [];
  for (let i = 0; i < word.length; i++) {
    for (const b of LOOKALIKES.get(word[i]) ?? []) out.push(word.slice(0, i) + b + word.slice(i + 1));
  }
  return out;
}

export class Lexicon {
  /**
   * @param {Iterable<string>} [words]
   * @param {{name?: string, frequencies?: Map<string, number>|Record<string, number>}} [meta]
   */
  constructor(words = [], meta = {}) {
    /** @type {Set<string>} */
    this.words = new Set();
    /** Index from word length to the words of that length. */
    this.byLength = new Map();
    this.name = meta.name ?? 'lexicon';
    /** Words the user has confirmed; ranked ahead at equal similarity. */
    this.preferred = new Set();
    /** Corpus counts, when the word list came with them. Used for ranking only. */
    this.frequencies = meta.frequencies instanceof Map
      ? meta.frequencies
      : new Map(Object.entries(meta.frequencies ?? {}));
    this.maxFrequency = 0;
    for (const n of this.frequencies.values()) if (n > this.maxFrequency) this.maxFrequency = n;

    for (const word of words) this.add(word);
  }

  /**
   * How common a word is, on a 0..1 log scale relative to the most frequent
   * word. 0 for words without a count (seed entries, learned words).
   * @param {string} word
   */
  commonness(word) {
    const n = this.frequencies.get(word);
    if (!n || this.maxFrequency <= 1) return 0;
    return Math.log(n + 1) / Math.log(this.maxFrequency + 1);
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
    const result = this.analyzeAll(word);
    if (result.known && result.suffixes.length) {
      const shadow = this.shadowOf(word);
      if (shadow) return { known: false, stem: null, suffixes: [], shadow };
    }
    return result;
  }

  /**
   * A very common word one cheap OCR slip away from `word`, if any.
   *
   * A form that is only recognised through its suffixes, never seen whole, can
   * be an OCR error that happens to segment: ئۈنىڭ parses as ئۈن + ىڭ, but is
   * far likelier to be ئۇنىڭ with one vowel misread. When the lexicon holds
   * such a look-alike SHADOW_MIN_COUNT times or more, the form is flagged and
   * the look-alike suggested; the reader decides.
   *
   * @param {string} word
   * @returns {string|null}
   */
  shadowOf(word) {
    if (this.maxFrequency < SHADOW_MIN_COUNT) return null;
    let best = null;
    let bestCount = SHADOW_MIN_COUNT - 1;
    const consider = (candidate) => {
      const n = this.frequencies.get(candidate) ?? 0;
      if (n > bestCount) {
        best = candidate;
        bestCount = n;
      }
    };
    // Up to two look-alike letter swaps (Tesseract's usual slips: ۇ/ۈ، ن/ت…).
    // Generating them is a few hundred map lookups, far cheaper than scanning
    // the lexicon for neighbours.
    for (const one of lookalikeSwaps(word)) {
      consider(one);
      for (const two of lookalikeSwaps(one)) consider(two);
    }
    // Tesseract reads a word-initial ئ as گ، ك or ق (گۇنىڭ for ئۇنىڭ).
    if (INITIAL_HAMZA_MISREADS.has(word[0])) {
      const fixed = 'ئ' + word.slice(1);
      consider(fixed);
      for (const one of lookalikeSwaps(fixed)) consider(one);
    }
    return best === word ? null : best;
  }

  /** @private */
  analyzeAll(word) {
    const direct = this.analyzeWithoutParticle(word);
    if (direct.known) return direct;

    for (const { host, particle } of particleHosts(word)) {
      const result = this.analyzeWithoutParticle(host);
      if (result.known) {
        return { ...result, suffixes: [{ suffix: particle, label: 'particle', layer: 'particle' }, ...result.suffixes] };
      }
    }
    return direct;
  }

  /** @private */
  analyzeWithoutParticle(word) {
    if (this.words.has(word)) return { known: true, stem: word, suffixes: [] };

    for (const segmentation of segmentCached(word)) {
      if (this.words.has(segmentation.stem) && harmonizes(segmentation.stem, segmentation.suffixes) && attachesCleanly(segmentation.stem, segmentation.suffixes)) {
        return { known: true, stem: segmentation.stem, suffixes: segmentation.suffixes };
      }
    }

    // A suffix may have raised the stem's last vowel: مەسىلىسى ← مەسىلە.
    for (const segmentation of segmentCached(word)) {
      if (!segmentation.suffixes.length) continue;
      for (const stem of unraise(segmentation.stem)) {
        if (this.words.has(stem) && harmonizes(stem, segmentation.suffixes) && attachesCleanly(stem, segmentation.suffixes)) {
          return { known: true, stem, suffixes: segmentation.suffixes };
        }
      }
    }

    // Verb forms the lexicon's source text rarely uses (see VERB_ENDINGS).
    for (const { root, suffix, label, forms } of verbRoots(word)) {
      if (forms.some((form) => this.words.has(form))) {
        return { known: true, stem: root, suffixes: [{ suffix, label, layer: 'verb' }] };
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
    const bound = new SkeletonBound(word);

    for (let length = word.length - maxLengthDelta; length <= word.length + maxLengthDelta; length++) {
      const bucket = this.byLength.get(length);
      if (!bucket) continue;

      for (const candidate of bucket) {
        if (bound.of(candidate) > maxDistance) continue;
        const distance = editDistance(word, candidate, maxDistance);
        // The row cutoff in editDistance is a bound, not a filter: a pair can
        // survive it and still finish over budget. Enforce the budget here.
        if (!(distance <= maxDistance)) continue;
        results.push({ word: candidate, distance, similarity: similarity(word, candidate, distance) });
      }
    }

    // At equal distance the more common word is the better guess.
    results.sort(
      (a, b) => a.distance - b.distance
        || (this.frequencies.get(b.word) ?? 0) - (this.frequencies.get(a.word) ?? 0)
        || a.word.localeCompare(b.word),
    );
    return results.slice(0, limit);
  }
}

/**
 * A cheap lower bound on `editDistance(query, candidate)`.
 *
 * Every cheap substitution in the confusion model stays inside one skeleton
 * class (see `SKELETON_CLASS`), so it leaves per-class letter counts unchanged.
 * What changes them is a cross-class substitution (cost 1, moves two counts) or
 * an insertion/deletion (cost ≥ 0.5 for any letter, moves one count). Half the
 * summed count difference is therefore a true lower bound, and it rejects most
 * of a large lexicon without running the dynamic programme. Combining marks are
 * ignored (treated as free), which only weakens the bound, never breaks it.
 */
class SkeletonBound {
  constructor(query) {
    this.counts = new Int16Array(CLASS_SLOTS);
    this.scratch = new Int16Array(CLASS_SLOTS);
    this.touched = new Int32Array(64);
    this.total = 0;
    for (let i = 0; i < query.length; i++) {
      const k = classSlot(query.charCodeAt(i));
      if (k < 0) continue;
      this.counts[k]++;
      this.total++;
    }
  }

  /** @param {string} candidate */
  of(candidate) {
    const { counts, scratch } = this;
    let touched = this.touched;
    if (touched.length < candidate.length) touched = this.touched = new Int32Array(candidate.length * 2);
    let nTouched = 0;
    for (let i = 0; i < candidate.length; i++) {
      const k = classSlot(candidate.charCodeAt(i));
      if (k < 0) continue;
      if (scratch[k]++ === 0) touched[nTouched++] = k;
    }
    // Σ|q−c| over all classes = total(q) + Σ over touched (|q−c| − q).
    let diff = this.total;
    for (let t = 0; t < nTouched; t++) {
      const k = touched[t];
      const q = counts[k];
      const c = scratch[k];
      diff += (q > c ? q - c : c - q) - q;
      scratch[k] = 0;
    }
    return diff * 0.5;
  }
}

/** Skeleton classes, then 64 hashed slots for every other character. */
const CLASS_SLOTS = SKELETON_CLASS_COUNT + 64;
const SLOT_BY_CODE = new Map([...SKELETON_CLASS].map(([letter, k]) => [letter.charCodeAt(0), k]));

/** Class slot for a character, or -1 for combining marks (ignored). */
function classSlot(code) {
  const k = SLOT_BY_CODE.get(code);
  if (k !== undefined) return k;
  if ((code >= 0x064b && code <= 0x065f) || code === 0x0670) return -1;
  return SKELETON_CLASS_COUNT + (code & 63);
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
 * @param {{name?: string, includeSeed?: boolean, frequencies?: Map<string, number>}} [options]
 * @returns {Lexicon}
 */
export function loadLexicon(words, { name = 'custom', includeSeed = true, frequencies } = {}) {
  const combined = includeSeed ? [...SEED_ROOTS, ...SEED_EXCEPTIONS, ...words] : words;
  defaultLexicon = new Lexicon(combined, { name, frequencies });
  runInitializers(defaultLexicon);
  return defaultLexicon;
}

/** Restore the seed lexicon. Test seam, and an escape hatch in the UI. */
export function resetLexicon() {
  defaultLexicon = null;
  segmentationCache.clear();
}
