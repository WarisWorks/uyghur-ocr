/**
 * Spelling check through Imla (https://imla.idirak.com).
 *
 * Imla is the Idirak Uyghur spelling checker: 441,161 words from the
 * UyghurEdit++ spelling dictionary plus 3,394 hand-checked misspelling →
 * correction pairs. Its suggestion index is about 70 MB, so it cannot be
 * shipped to the browser; it is reached through Imla's public
 * `POST /api/spellcheck` endpoint instead.
 *
 * What leaves the device: only the distinct Uyghur words of the text, in
 * batches, and only when the user presses the button. Never the image, never
 * the text in order.
 *
 * The tokenizer mirrors Imla's own (its browser extension's `tokenize.js`,
 * itself a copy of `lib/spellcheck/tokenize.ts`), so the words sent are the
 * words Imla would check on its own site. Offsets are UTF-16, matching
 * `String#slice`, so replacements land exactly.
 */

export const DEFAULT_IMLA_ENDPOINT = 'https://imla.idirak.com/api/spellcheck';
export const IMLA_SITE_URL = 'https://imla.idirak.com';

/** Imla's per-request limits (app/api/spellcheck/route.ts). */
export const MAX_BATCH_SIZE = 128;
const MAX_BATCH_CHARS = 48 * 1024; // under its 64 KiB body cap, with room for JSON
const MAX_WORD_LENGTH = 128;

const UYGHUR_LETTERS = 'ئابتجخدرزسشغفقكلمنوىيپچژڭگھۆۇۈۋېە';
const LETTERS = new Set([...UYGHUR_LETTERS]);
const CONNECTORS = new Set(['-', '‐', '‑', "'", '’']);
/**
 * Zero-width, directional and elongation characters. Tesseract and PDF text
 * layers leave these inside words (a ZWNJ splitting `كە‌راك`), which would
 * otherwise cut one word into two meaningless halves. Inside a word they are
 * kept in the token's span, so a fix removes them too, and dropped from the
 * form sent to Imla. The OCR app's local Text check offers to clean them up
 * on their own.
 */
const INVISIBLE = new Set([
  '\u200B', '\u200C', '\u200D', '\u200E', '\u200F', '\u061C', '\u2060', '\u00AD', '\uFEFF', '\u0640',
  '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\u2066', '\u2067', '\u2068', '\u2069',
]);
const MARK = /^\p{Mark}$/u;
const PROTECTED = /(?:(?:https?|ftp):\/\/|www\.)[^\s<>"]+|[^\s]+@[^\s]+/giu;

/** The endpoint to use: `VITE_IMLA_API_URL` if set at build time, else Imla's own. */
export function imlaEndpoint() {
  const configured = import.meta.env?.VITE_IMLA_API_URL;
  return typeof configured === 'string' && configured.trim() ? configured.trim() : DEFAULT_IMLA_ENDPOINT;
}

/** The form of a word sent to Imla: NFC, as Imla expects, without invisibles. */
export function lookupForm(word) {
  let out = '';
  for (const character of word) if (!INVISIBLE.has(character)) out += character;
  return out.normalize('NFC');
}

/**
 * Uyghur word tokens in `text`: `{ text, normalized, start, end }`.
 * URLs and email addresses are skipped.
 */
export function tokenize(text) {
  const shielded = [];
  PROTECTED.lastIndex = 0;
  for (const match of text.matchAll(PROTECTED)) {
    shielded.push([match.index, match.index + match[0].length]);
  }
  const isShielded = (index) => shielded.some(([start, end]) => index >= start && index < end);

  const tokens = [];
  let index = 0;
  while (index < text.length) {
    if (!LETTERS.has(text[index]) || isShielded(index)) {
      index += 1;
      continue;
    }
    const start = index;
    while (index < text.length) {
      const character = text[index];
      if (LETTERS.has(character) || MARK.test(character)) {
        index += 1;
        continue;
      }
      if (INVISIBLE.has(character)) {
        let after = index + 1;
        while (after < text.length && INVISIBLE.has(text[after])) after += 1;
        if (LETTERS.has(text[after])) {
          index = after;
          continue;
        }
        break;
      }
      if (CONNECTORS.has(character) && LETTERS.has(text[index + 1])) {
        index += 2;
        continue;
      }
      break;
    }
    const raw = text.slice(start, index);
    tokens.push({ text: raw, normalized: lookupForm(raw), start, end: index });
  }
  return tokens;
}

/** Distinct normalized Uyghur words across several texts, in first-seen order. */
export function uniqueWords(texts) {
  const seen = new Set();
  for (const text of texts) {
    for (const token of tokenize(text ?? '')) {
      if ([...token.normalized].length <= MAX_WORD_LENGTH) seen.add(token.normalized);
    }
  }
  return [...seen];
}

/** Split words into batches Imla accepts: ≤128 words and well under 64 KiB each. */
export function toBatches(words) {
  const batches = [];
  let current = [];
  let chars = 0;
  for (const word of words) {
    if (current.length >= MAX_BATCH_SIZE || (current.length > 0 && chars + word.length > MAX_BATCH_CHARS)) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(word);
    chars += word.length;
  }
  if (current.length) batches.push(current);
  return batches;
}

export class ImlaError extends Error {
  constructor(message, { status, cause } = {}) {
    super(message, { cause });
    this.name = 'ImlaError';
    this.status = status;
  }
}

/**
 * Check words with Imla. Resolves to a `Map` from normalized word to Imla's
 * result: `{ word, normalized, correct, source, suggestions: [{ word, source,
 * distance, frequency }] }`.
 *
 * Batches run a few at a time; `onProgress(done, total)` reports words checked.
 * Pass an `AbortSignal` to cancel.
 */
export async function checkWords(words, {
  endpoint = imlaEndpoint(),
  fetchImpl = globalThis.fetch,
  signal,
  onProgress,
  concurrency = 3,
} = {}) {
  const results = new Map();
  const batches = toBatches(words);
  let done = 0;
  let version = null;
  onProgress?.(0, words.length);

  const runBatch = async (batch) => {
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words: batch }),
        signal,
      });
    } catch (error) {
      if (error?.name === 'AbortError') throw error;
      throw new ImlaError('Could not reach the Imla spelling service. Check your connection and try again.', { cause: error });
    }
    let payload = null;
    try {
      payload = await response.json();
    } catch {
      // handled below
    }
    if (!response.ok) {
      const message = payload && typeof payload.error === 'string'
        ? payload.error
        : `The Imla spelling service answered ${response.status}.`;
      throw new ImlaError(message, { status: response.status });
    }
    if (!payload || !Array.isArray(payload.results)) {
      throw new ImlaError('The Imla spelling service sent an unexpected answer.');
    }
    if (typeof payload.version === 'string') version = payload.version;
    for (const result of payload.results) {
      if (result && typeof result.normalized === 'string') {
        results.set(result.normalized, {
          ...result,
          suggestions: Array.isArray(result.suggestions) ? result.suggestions : [],
        });
      }
    }
    done += batch.length;
    onProgress?.(done, words.length);
  };

  let next = 0;
  const worker = async () => {
    while (next < batches.length) {
      const batch = batches[next];
      next += 1;
      await runBatch(batch);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, batches.length) }, worker));
  results.version = version;
  return results;
}

/**
 * The misspelled occurrences in `text`, given checked results. Each issue is
 * `{ start, end, original, normalized, source, suggestions }`. Words not yet
 * checked are counted in `unchecked`, so the caller can offer a re-check after
 * the text changes.
 */
export function findIssues(text, results, { ignored } = {}) {
  const issues = [];
  let unchecked = 0;
  for (const token of tokenize(text ?? '')) {
    const result = results.get(token.normalized);
    if (!result) {
      unchecked += 1;
      continue;
    }
    if (result.correct || ignored?.has(token.normalized)) continue;
    issues.push({
      start: token.start,
      end: token.end,
      original: token.text,
      normalized: token.normalized,
      source: result.source,
      suggestions: result.suggestions,
    });
  }
  return { issues, unchecked };
}

/** Replace one span of `text`. */
export function replaceSpan(text, { start, end }, replacement) {
  return text.slice(0, start) + replacement + text.slice(end);
}

/**
 * Replace every occurrence of a misspelled word (by normalized form) with
 * `replacement`. Works from the end so earlier offsets stay valid.
 */
export function replaceAll(text, normalized, replacement) {
  const tokens = tokenize(text).filter((token) => token.normalized === normalized);
  let out = text;
  for (let i = tokens.length - 1; i >= 0; i -= 1) out = replaceSpan(out, tokens[i], replacement);
  return { text: out, count: tokens.length };
}
