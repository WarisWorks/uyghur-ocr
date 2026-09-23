/**
 * The shared history file format.
 *
 * Both UyghurAI OCR apps — this one (on-device Tesseract) and the Mistral-based
 * web app — export and import history in this shape, so a user can move their
 * work between them or keep a backup that either can read. The format is
 * deliberately plain JSON with a small, stable core:
 *
 *   {
 *     "format": "uyghurai-ocr-history",
 *     "version": 1,
 *     "app": "uyghur-ocr",
 *     "exportedAt": "2026-01-01T00:00:00.000Z",
 *     "items": [{
 *       "id": "…", "fileName": "…", "language": "uig", "text": "…", "note": "",
 *       "createdAt": 0, "updatedAt": 0,
 *       "pages": [{ "index": 1, "text": "…" }],   // optional
 *       "thumbnail": "data:image/jpeg;base64,…"   // optional
 *     }]
 *   }
 *
 * Importers ignore fields they do not understand, so either app may add
 * app-specific fields (this one stores `image` for re-running OCR) without a
 * version bump.
 *
 * Pure, so it is tested directly.
 */

export const HISTORY_FORMAT = 'uyghurai-ocr-history';
export const HISTORY_VERSION = 1;

/**
 * @typedef {object} HistoryItem
 * @property {string} id
 * @property {string} fileName
 * @property {string} language
 * @property {string} text
 * @property {string} note
 * @property {number} createdAt
 * @property {number} updatedAt
 * @property {Array<{index: number, text: string}>} [pages]
 * @property {string} [thumbnail]  small data URL for lists
 * @property {string} [image]      larger data URL, enough to re-run OCR
 * @property {string} [source]     which engine produced the text
 */

/**
 * Serialise history for download.
 *
 * @param {HistoryItem[]} items
 * @param {{app?: string, includeImages?: boolean, now?: Date}} [options]
 * @returns {string}
 */
export function toExportJson(items, { app = 'uyghur-ocr', includeImages = false, now = new Date() } = {}) {
  return JSON.stringify({
    format: HISTORY_FORMAT,
    version: HISTORY_VERSION,
    app,
    exportedAt: now.toISOString(),
    items: items.map((item) => {
      const { image, ...rest } = item;
      return includeImages && image ? item : rest;
    }),
  }, null, 2);
}

/**
 * Parse an imported file into history items.
 *
 * Accepts the shared format, a bare array of items, and this app's legacy
 * localStorage shape (`{id: number, image, text, language, date}`).
 *
 * @param {string | object} input
 * @returns {HistoryItem[]}
 * @throws {Error} when the input is not recognisably history
 */
export function parseHistoryImport(input) {
  let data = input;
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input);
    } catch {
      throw new Error('This file is not valid JSON.');
    }
  }

  let raw;
  if (Array.isArray(data)) raw = data;
  else if (data && typeof data === 'object' && Array.isArray(data.items)) {
    if (data.format && data.format !== HISTORY_FORMAT) {
      throw new Error('This file is not an OCR history export.');
    }
    if (typeof data.version === 'number' && data.version > HISTORY_VERSION) {
      throw new Error('This history file was made by a newer version of the app.');
    }
    raw = data.items;
  } else {
    throw new Error('This file is not an OCR history export.');
  }

  return raw.map(normalizeItem).filter(Boolean);
}

/**
 * Normalise one item from any supported source. Returns null for entries with
 * no text at all.
 *
 * @param {object} entry
 * @returns {HistoryItem | null}
 */
export function normalizeItem(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const text = typeof entry.text === 'string' ? entry.text : '';
  const pages = Array.isArray(entry.pages)
    ? entry.pages
      .filter((p) => p && typeof p.text === 'string')
      .map((p, i) => ({ index: Number.isInteger(p.index) ? p.index : i + 1, text: p.text }))
    : undefined;
  if (!text.trim() && !pages?.some((p) => p.text.trim())) return null;

  // Legacy entries carry a locale string date and a numeric id.
  const legacyTime = typeof entry.date === 'string' ? Date.parse(entry.date) : NaN;
  const createdAt = toTime(entry.createdAt) ?? (Number.isFinite(legacyTime) ? legacyTime : null)
    ?? (typeof entry.id === 'number' ? entry.id : Date.now());

  const item = {
    id: entry.id !== undefined && entry.id !== null ? String(entry.id) : randomId(),
    fileName: typeof entry.fileName === 'string' && entry.fileName ? entry.fileName : 'untitled',
    language: typeof entry.language === 'string' ? entry.language : 'uig',
    text: text || pages.map((p) => p.text).join('\n\n'),
    note: typeof entry.note === 'string' ? entry.note : '',
    createdAt,
    updatedAt: toTime(entry.updatedAt) ?? createdAt,
  };
  if (pages?.length) item.pages = pages;
  if (isImageDataUrl(entry.thumbnail)) item.thumbnail = entry.thumbnail;
  if (isImageDataUrl(entry.image)) item.image = entry.image;
  if (typeof entry.source === 'string') item.source = entry.source;
  return item;
}

/**
 * Merge imported items into existing history: imports never overwrite a newer
 * local edit, and the result is newest first and bounded.
 *
 * @param {HistoryItem[]} existing
 * @param {HistoryItem[]} incoming
 * @param {number} [max]
 * @returns {{items: HistoryItem[], added: number}}
 */
export function mergeHistory(existing, incoming, max = 500) {
  const byId = new Map(existing.map((item) => [item.id, item]));
  let added = 0;
  for (const item of incoming) {
    const current = byId.get(item.id);
    if (!current) {
      byId.set(item.id, item);
      added++;
    } else if (item.updatedAt > current.updatedAt) {
      byId.set(item.id, { ...current, ...item });
    }
  }
  const items = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, max);
  return { items, added };
}

function toTime(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isImageDataUrl(value) {
  return typeof value === 'string' && /^data:image\/[a-z+.-]+;base64,/i.test(value);
}

function randomId() {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `h-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
