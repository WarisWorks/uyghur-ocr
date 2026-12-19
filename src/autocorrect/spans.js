/**
 * Where the automatic corrections of a page are in its text now.
 *
 * Changes are recorded with offsets in the corrected text. The person edits
 * that text afterwards, which moves words, so each change is found again: at
 * its recorded place if the word is still there, else at the nearest place
 * the word now stands (within a few hundred characters). A change whose word
 * is gone (edited away, or undone) is no longer shown.
 */

const SEARCH_WINDOW = 400;

/**
 * @param {string} text  the page's text now
 * @param {{changes: Array<{start: number, end: number, original: string, correction: string|null}>}} autocorrect
 * @returns {Array<object>} the changes still visible, with `start`/`end` in `text`, in order
 */
export function autocorrectSpans(text, autocorrect) {
  if (!autocorrect?.changes?.length || !text) return [];
  const taken = [];
  const out = [];
  for (const [i, change] of autocorrect.changes.entries()) {
    if (change.reverted) continue;
    const word = change.correction ?? change.original;
    let start = -1;
    if (text.slice(change.start, change.end) === word && isWordAt(text, change.start, word.length)) start = change.start;
    else start = nearest(text, word, change.start);
    if (start < 0 || taken.some(([a, b]) => start < b && a < start + word.length)) continue;
    taken.push([start, start + word.length]);
    out.push({ ...change, index: i, start, end: start + word.length });
  }
  return out.sort((a, b) => a.start - b.start);
}

const LETTER = /[\u0621-\u06FF]/;
function isWordAt(text, start, length) {
  return !LETTER.test(text[start - 1] ?? '') && !LETTER.test(text[start + length] ?? '');
}

function nearest(text, word, around) {
  let best = -1;
  let bestDistance = Infinity;
  let from = Math.max(0, around - SEARCH_WINDOW);
  const until = around + SEARCH_WINDOW;
  for (;;) {
    const at = text.indexOf(word, from);
    if (at < 0 || at > until) break;
    if (isWordAt(text, at, word.length) && Math.abs(at - around) < bestDistance) {
      best = at;
      bestDistance = Math.abs(at - around);
    }
    from = at + 1;
  }
  return best;
}
