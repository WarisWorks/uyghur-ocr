/**
 * The reader's own edits to a reading copy.
 *
 * The formatter's output is regenerated from the OCR text on every change.
 * Once the reader edits the reading copy by hand, their text is kept as is,
 * separate from the OCR text (which feeds the searchable PDF and must stay
 * aligned with the scan). Each edit remembers the generated text it was
 * based on, so a later change upstream — a correction to the OCR text, a
 * different join choice — is reported rather than silently overwriting or
 * silently ignoring the reader's work.
 *
 * @typedef {{text: string, basedOn: string}} CopyEdit
 */

/**
 * What the reading copy shows now.
 *
 * @param {string} generated       the formatter's current output
 * @param {CopyEdit|null|undefined} edit
 * @returns {{text: string, edited: boolean, stale: boolean}}
 */
export function readingCopy(generated, edit) {
  if (!edit) return { text: generated, edited: false, stale: false };
  return { text: edit.text, edited: true, stale: edit.basedOn !== generated };
}

/**
 * Record a hand edit. Typing the copy back to exactly what was generated
 * (from the same base) counts as no edit at all.
 *
 * @param {CopyEdit|null|undefined} previous
 * @param {string} generated
 * @param {string} text
 * @returns {CopyEdit|null}
 */
export function editCopy(previous, generated, text) {
  const basedOn = previous?.basedOn ?? generated;
  if (text === basedOn && basedOn === generated) return null;
  return { text, basedOn };
}

/**
 * Keep the reader's copy after an upstream change, and stop reporting it.
 * @param {CopyEdit} edit
 * @param {string} generated
 * @returns {CopyEdit}
 */
export function keepCopy(edit, generated) {
  return { ...edit, basedOn: generated };
}
