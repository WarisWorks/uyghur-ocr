/**
 * Correction-corpus scaffolding.
 *
 * ── WHAT THIS DOES NOT DO ───────────────────────────────────────────────────
 * This module contains no network code. Not a `fetch`, not a beacon, not a
 * queued upload waiting for a flag to flip. Nothing here can transmit anything,
 * and that is a property of the file rather than of its configuration — the
 * safest way to guarantee a privacy promise is to make the capability absent.
 *
 * ── WHAT IT IS FOR ──────────────────────────────────────────────────────────
 * Every correction a user makes is, in principle, a labelled training pair: the
 * OCR output and the human-verified truth. Accumulated with consent, that is
 * how a Uyghur OCR model gets better, and it is a public good for a language
 * with very little annotated data.
 *
 * Realising that requires informed, specific, revocable consent — not a checkbox
 * buried in settings. So the design here is:
 *
 *   1. Recording is OFF unless explicitly switched on. The default constructor
 *      produces a recorder that discards everything.
 *   2. Records stay on the user's device. `export()` hands them back as a file
 *      the user can inspect before deciding to share anything.
 *   3. No image data is ever recorded — only text pairs, and only if asked.
 *      Images are the most sensitive artefact the app touches.
 *   4. `clear()` is always available and always complete.
 *
 * When contribution is eventually built, it belongs in a separate module with
 * its own consent flow, reading from this one. It does not belong here.
 */

/**
 * @typedef {object} CorrectionRecord
 * @property {string} before      the text as recognised
 * @property {string} after       the text after the user's corrections
 * @property {string} language
 * @property {string} source      which engine produced `before`
 * @property {number} timestamp
 */

const STORAGE_KEY = 'uyghur-ocr:corrections';

/** Bound on retained records, so an enabled recorder cannot grow without limit. */
const MAX_RECORDS = 500;

export class CorrectionRecorder {
  /**
   * @param {{enabled?: boolean, storage?: Storage}} [options]
   */
  constructor({ enabled = false, storage = defaultStorage() } = {}) {
    /**
     * Recording is opt-in. A recorder constructed with no arguments is inert:
     * `record()` returns without doing anything.
     */
    this.enabled = enabled === true;
    this.storage = storage;
  }

  /**
   * Note a correction, if and only if recording is enabled.
   *
   * @param {{before: string, after: string, language?: string, source?: string}} correction
   * @returns {boolean} whether anything was stored
   */
  record({ before, after, language = 'uig', source = 'tesseract' }) {
    if (!this.enabled) return false;
    if (typeof before !== 'string' || typeof after !== 'string') return false;
    // An unchanged pair teaches nothing.
    if (before === after) return false;

    const records = this.all();
    records.push({ before, after, language, source, timestamp: Date.now() });

    // Keep the most recent.
    const trimmed = records.slice(-MAX_RECORDS);
    this.write(trimmed);
    return true;
  }

  /**
   * Every record held, oldest first.
   * @returns {CorrectionRecord[]}
   */
  all() {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // Corrupt or unavailable storage is not worth failing a transcription over.
      return [];
    }
  }

  /** How many records are held. */
  get count() {
    return this.all().length;
  }

  /**
   * Serialise the records for the user to inspect or keep.
   *
   * JSON Lines because it is the format a training pipeline actually wants, and
   * because it is readable one record per line — someone deciding whether to
   * share this should be able to read exactly what it contains.
   *
   * @returns {string}
   */
  export() {
    return this.all().map((record) => JSON.stringify(record)).join('\n');
  }

  /** Discard everything. Always available, always complete. */
  clear() {
    if (!this.storage) return;
    try {
      this.storage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing further to try.
    }
  }

  /**
   * Turn recording on or off. Switching off does not delete what was already
   * recorded — that is `clear()`, so the two decisions stay separate.
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this.enabled = enabled === true;
  }

  /** @private */
  write(records) {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // Quota exhaustion here must not break the app; the records are a nicety.
    }
  }
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    // Blocked by browser settings.
    return null;
  }
}

/**
 * The app's recorder. Disabled, as the default must be.
 * @type {CorrectionRecorder}
 */
export const recorder = new CorrectionRecorder({ enabled: false });
