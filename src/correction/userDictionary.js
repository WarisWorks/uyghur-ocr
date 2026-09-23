/**
 * Personal dictionary: words the user has confirmed.
 *
 * The bundled lexicon is a small seed (see `data/roots.js`), so on real text
 * most "unknown word" flags are words that are simply missing from it. Every
 * time the user accepts a suggestion, corrects a word in the box editor, or
 * says "this word is fine", they are telling us something the seed does not
 * know. Keeping that makes the engine better the more it is used:
 *
 *   - learned words are no longer flagged as unknown;
 *   - they become candidates for correcting nearby misspellings;
 *   - they rank ahead of seed words at equal similarity, because a word this
 *     user actually writes is the better guess for this user's documents.
 *
 * Privacy: only individual words are stored — never sentences, never images —
 * and only in this browser's localStorage. `clear()` removes all of it, and
 * `export()` shows the user exactly what is held.
 */

import { addLexiconInitializer, getLexicon } from './lexicon';
import { normalize } from './normalize';
import { isArabicScript, isNumeric } from './tokenize';

const STORAGE_KEY = 'uyghur-ocr:user-dictionary';

/** Bound on retained words, so the list cannot grow without limit. */
const MAX_WORDS = 20000;

/** Shortest word worth learning; shorter ones are mostly particles and noise. */
const MIN_LENGTH = 2;

/**
 * Per lexicon, the words this dictionary added — as opposed to words the
 * lexicon already knew — so forgetting a word never removes a seed entry.
 * @type {WeakMap<import('./lexicon').Lexicon, Set<string>>}
 */
const addedTo = new WeakMap();

export class UserDictionary {
  /** @param {{storage?: Storage | null}} [options] */
  constructor({ storage = defaultStorage() } = {}) {
    this.storage = storage;
    /** @type {Map<string, number>} word → times confirmed */
    this.words = new Map(this.read());
    this.listeners = new Set();
  }

  get size() {
    return this.words.size;
  }

  has(word) {
    return this.words.has(clean(word));
  }

  /** Every learned word, most-confirmed first. */
  list() {
    return [...this.words.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([word]) => word);
  }

  /**
   * Record that the user confirmed these words. Non-Uyghur tokens (Latin,
   * numbers) are ignored — the lexicon only concerns Arabic-script Uyghur.
   *
   * @param {string | string[]} input a word, a list, or a phrase
   * @returns {number} how many words were new
   */
  learn(input) {
    const tokens = (Array.isArray(input) ? input : [input])
      .flatMap((item) => String(item ?? '').split(/\s+/))
      .map(clean)
      .filter((word) => word.length >= MIN_LENGTH && isArabicScript(word) && !isNumeric(word));

    let added = 0;
    for (const word of tokens) {
      if (!this.words.has(word)) added++;
      this.words.set(word, (this.words.get(word) ?? 0) + 1);
    }
    if (!tokens.length) return 0;

    this.trim();
    this.write();
    this.apply();
    this.emit();
    return added;
  }

  /** Remove one word. */
  forget(word) {
    const cleaned = clean(word);
    if (!this.words.delete(cleaned)) return false;
    this.unapply([cleaned]);
    this.write();
    this.emit();
    return true;
  }

  /** Remove everything. */
  clear() {
    this.unapply([...this.words.keys()]);
    this.words.clear();
    try {
      this.storage?.removeItem(STORAGE_KEY);
    } catch {
      // Nothing further to try.
    }
    this.emit();
  }

  /** One word per line, for the user to inspect or reuse. */
  export() {
    return this.list().join('\n');
  }

  /**
   * Add the learned words to the active lexicon and mark them preferred.
   * Idempotent; called after every change and once at startup.
   *
   * @param {import('./lexicon').Lexicon} [lexicon]
   */
  apply(lexicon = getLexicon()) {
    const added = addedTo.get(lexicon) ?? new Set();
    addedTo.set(lexicon, added);
    for (const word of this.words.keys()) {
      if (!lexicon.has(word)) {
        lexicon.add(word);
        added.add(word);
      }
      lexicon.prefer(word);
    }
    return lexicon;
  }

  /** @private — undo `apply` for the given words. */
  unapply(words, lexicon = getLexicon()) {
    const added = addedTo.get(lexicon);
    for (const word of words) {
      if (added?.has(word)) {
        lexicon.remove(word);
        added.delete(word);
      } else {
        lexicon.preferred?.delete(word);
      }
    }
  }

  /** @param {() => void} listener @returns {() => void} unsubscribe */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** @private */
  emit() {
    for (const listener of this.listeners) listener();
  }

  /** @private — keep the most-confirmed words when over the cap. */
  trim() {
    if (this.words.size <= MAX_WORDS) return;
    const keep = [...this.words.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_WORDS);
    this.words = new Map(keep);
  }

  /** @private */
  read() {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? parsed.filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string')
        : [];
    } catch {
      return [];
    }
  }

  /** @private */
  write() {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify([...this.words.entries()]));
    } catch {
      // Quota exhaustion must not break correction; the list is a nicety.
    }
  }
}

function clean(word) {
  // Strip surrounding punctuation, then apply the same safe normalisation the
  // analyser uses, so a learned word matches what it will be compared against.
  const stripped = String(word ?? '').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  return normalize(stripped, { collapseWhitespace: false });
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** The app's dictionary, applied to every default lexicon as it is built. */
export const userDictionary = new UserDictionary();
addLexiconInitializer((lexicon) => userDictionary.apply(lexicon));
