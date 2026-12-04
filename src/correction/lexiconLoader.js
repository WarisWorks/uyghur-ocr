/**
 * Loading a full word list at runtime.
 *
 * The bundled seed (`data/roots.js`) is a few hundred words so the engine works
 * offline from the first byte. The real lexicon — 60k word forms with corpus
 * frequencies, built by `scripts/build-lexicon.mjs` — is ~1.2 MB, so it is a
 * static file fetched once, on first use, rather than part of the JS bundle.
 * The service worker caches it like any other static asset.
 */

import { loadLexicon } from './lexicon';

/** Where the build script writes the Wikipedia-derived list. */
export const DEFAULT_LEXICON_URL = '/lexicon/ug-wiki.tsv';

/**
 * Parse "word<TAB>count" lines. Lines without a count are accepted (count 0),
 * so a plain one-word-per-line list works too — e.g. one exported from the
 * personal dictionary.
 *
 * @param {string} text
 * @returns {{words: string[], frequencies: Map<string, number>}}
 */
export function parseLexiconTsv(text) {
  const words = [];
  const frequencies = new Map();
  for (const line of String(text ?? '').split('\n')) {
    const [word, count] = line.split('\t');
    const w = word?.trim();
    if (!w || w.startsWith('#')) continue;
    words.push(w);
    const n = Number(count);
    if (Number.isFinite(n) && n > 0) frequencies.set(w, n);
  }
  return { words, frequencies };
}

let pending = null;

/**
 * Fetch and activate the full lexicon. Safe to call repeatedly: the download
 * happens once and every caller shares it. A failure (offline on first visit,
 * file missing from a deploy) leaves the seed lexicon in place and resolves to
 * null — correction degrades, it does not break.
 *
 * @param {{url?: string, fetchImpl?: typeof fetch}} [options]
 * @returns {Promise<import('./lexicon').Lexicon|null>}
 */
export function ensureFullLexicon({ url = DEFAULT_LEXICON_URL, fetchImpl = globalThis.fetch } = {}) {
  if (!pending) {
    pending = (async () => {
      try {
        const response = await fetchImpl(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { words, frequencies } = parseLexiconTsv(await response.text());
        if (!words.length) throw new Error('empty lexicon');
        return loadLexicon(words, { name: 'ug-wiki', frequencies });
      } catch (error) {
        console.warn(`Full Uyghur lexicon unavailable (${error.message}); using the seed list.`);
        pending = null; // allow a later retry, e.g. once back online
        return null;
      }
    })();
  }
  return pending;
}

/** Test seam. */
export function resetFullLexicon() {
  pending = null;
}
