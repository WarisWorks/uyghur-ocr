/**
 * Find and replace in the recognised text, on one page or across every page
 * of a document. Pure functions; the panel and the page's Undo live elsewhere.
 *
 * Matching is literal (no patterns). "Match case" only matters for Latin and
 * Cyrillic script; Uyghur Arabic script has no case. "Whole word" treats
 * letters, combining marks and digits of any script as word characters, so
 * it works for Uyghur as well as for ULY and USY.
 */

const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** A regular expression for `query`, or null when there is nothing to find. */
export function matcher(query, { matchCase = false } = {}) {
  if (!query) return null;
  return new RegExp(escapeRegExp(query), matchCase ? 'gu' : 'giu');
}

function isWholeWord(text, start, end) {
  const before = start > 0 ? text.slice(Math.max(0, start - 2), start) : '';
  const after = text.slice(end, end + 2);
  const lastBefore = [...before].pop() ?? '';
  const firstAfter = [...after][0] ?? '';
  return !WORD_CHAR.test(lastBefore) && !WORD_CHAR.test(firstAfter);
}

/** Every occurrence of `query` in `text`: [{start, end}], in order. */
export function findAll(text, query, options = {}) {
  const re = matcher(query, options);
  if (!re || !text) return [];
  const found = [];
  for (const match of text.matchAll(re)) {
    const start = match.index;
    const end = start + match[0].length;
    if (options.wholeWord && !isWholeWord(text, start, end)) continue;
    found.push({ start, end });
  }
  return found;
}

/** Replace the occurrences in `spans` (from findAll on this text). */
export function replaceSpans(text, spans, replacement) {
  let out = '';
  let last = 0;
  for (const { start, end } of spans) {
    out += text.slice(last, start) + replacement;
    last = end;
  }
  return out + text.slice(last);
}

/** Replace every occurrence; returns the new text and how many were replaced. */
export function replaceAll(text, query, replacement, options = {}) {
  const spans = findAll(text, query, options);
  return { text: spans.length ? replaceSpans(text, spans, replacement) : text, count: spans.length };
}

/**
 * Occurrences across pages, as one list in reading order:
 * [{page, start, end}], plus how many pages have at least one.
 */
export function findInPages(texts, query, options = {}) {
  const matches = [];
  const pagesWithMatches = new Set();
  texts.forEach((text, page) => {
    for (const span of findAll(text ?? '', query, options)) {
      matches.push({ page, ...span });
      pagesWithMatches.add(page);
    }
  });
  return { matches, pageCount: pagesWithMatches.size };
}

/**
 * The match to go to from the caret: the first one at or after `{page, at}`
 * going forward, or the last one before it going back; wraps around.
 * Returns an index into `matches`, or -1 when there are none.
 */
export function nearestMatch(matches, { page, at }, direction = 1) {
  if (!matches.length) return -1;
  if (direction > 0) {
    const i = matches.findIndex((m) => m.page > page || (m.page === page && m.start >= at));
    return i === -1 ? 0 : i;
  }
  for (let i = matches.length - 1; i >= 0; i--) {
    const m = matches[i];
    if (m.page < page || (m.page === page && m.start < at)) return i;
  }
  return matches.length - 1;
}
