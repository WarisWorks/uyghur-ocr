/**
 * Undo / redo for a page's result text.
 *
 * The text box's own undo covers typing, but it is lost the moment the app
 * replaces the text itself: accepting a Text check suggestion, applying the
 * word editor, restoring the recognised text. Those are exactly the changes a
 * reader most wants to take back, so the app keeps its own history.
 *
 * A snapshot is whatever the page needs restored together: the text and, when
 * the word editor produced it, the edited document that the searchable PDF
 * aligns to. Typing is coalesced: a burst of keystrokes is one step, so Undo
 * does not walk back one letter at a time.
 *
 * Pure and immutable; the caller keeps one history per page.
 */

/** Keystrokes closer together than this are one undo step. */
export const TYPING_PAUSE_MS = 1200;
/** Steps kept per page. */
export const MAX_STEPS = 100;

/**
 * @typedef {{text: string, doc?: object|null}} Snapshot
 * @typedef {{past: Snapshot[], future: Snapshot[], lastKind: string|null, lastAt: number}} History
 */

/** @returns {History} */
export function createHistory() {
  return { past: [], future: [], lastKind: null, lastAt: 0 };
}

/**
 * Note that the page is about to change from `before`.
 *
 * @param {History} history
 * @param {Snapshot} before   the state being replaced
 * @param {{kind?: string, at?: number}} [options]  kind 'typing' coalesces
 * @returns {History}
 */
export function record(history, before, { kind = 'edit', at = Date.now() } = {}) {
  const h = history ?? createHistory();
  const continuing = kind === 'typing' && h.lastKind === 'typing' && at - h.lastAt < TYPING_PAUSE_MS;
  if (continuing) return { ...h, lastAt: at, future: [] };
  const last = h.past[h.past.length - 1];
  const past = last && sameSnapshot(last, before) ? h.past : [...h.past, before].slice(-MAX_STEPS);
  return { past, future: [], lastKind: kind, lastAt: at };
}

/**
 * Step back.
 * @param {History} history
 * @param {Snapshot} current
 * @returns {{history: History, snapshot: Snapshot} | null}
 */
export function undo(history, current) {
  if (!history?.past.length) return null;
  const snapshot = history.past[history.past.length - 1];
  return {
    snapshot,
    history: {
      past: history.past.slice(0, -1), future: [current, ...history.future], lastKind: null, lastAt: 0,
    },
  };
}

/**
 * Step forward again.
 * @param {History} history
 * @param {Snapshot} current
 * @returns {{history: History, snapshot: Snapshot} | null}
 */
export function redo(history, current) {
  if (!history?.future.length) return null;
  const [snapshot, ...future] = history.future;
  return {
    snapshot,
    history: {
      past: [...history.past, current].slice(-MAX_STEPS), future, lastKind: null, lastAt: 0,
    },
  };
}

export const canUndo = (history) => Boolean(history?.past.length);
export const canRedo = (history) => Boolean(history?.future.length);

function sameSnapshot(a, b) {
  return a.text === b.text && (a.doc ?? null) === (b.doc ?? null);
}
