/**
 * OCR history, stored in IndexedDB.
 *
 * History used to live in localStorage with the full uploaded image in every
 * entry. localStorage holds about 5 MB in total, so a handful of phone photos
 * filled it and every later save failed silently. IndexedDB holds hundreds of
 * megabytes, and stores images as they are rather than as one huge string.
 *
 * Each entry keeps a small thumbnail for the list and a downscaled copy of the
 * first page, which is enough to re-run OCR from history.
 *
 * The old localStorage history is migrated on first load and then removed.
 * When IndexedDB is unavailable (some private-browsing modes) history is kept
 * in memory for the session instead of failing.
 */

import { mergeHistory, normalizeItem, parseHistoryImport, toExportJson } from './historyFormat';

const DB_NAME = 'uyghur-ocr';
const DB_VERSION = 1;
const STORE = 'history';
const LEGACY_KEY = 'ocrHistory';
export const MAX_HISTORY = 200;

let dbPromise = null;
/** In-memory fallback when IndexedDB cannot be opened. */
let memory = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB blocked'));
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

function tx(db, mode, run) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const store = transaction.objectStore(STORE);
    let result;
    Promise.resolve(run(store)).then((value) => { result = value; }, reject);
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

const req = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function readAll() {
  try {
    const db = await openDb();
    const items = await tx(db, 'readonly', (store) => req(store.getAll()));
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    memory ??= [];
    return [...memory];
  }
}

async function writeAll(items) {
  try {
    const db = await openDb();
    await tx(db, 'readwrite', (store) => {
      store.clear();
      for (const item of items) store.put(item);
    });
  } catch {
    memory = [...items];
  }
}

/** Move the legacy localStorage history into IndexedDB, once. */
async function migrateLegacy() {
  let raw = null;
  try {
    raw = localStorage.getItem(LEGACY_KEY);
  } catch {
    return;
  }
  if (!raw) return;

  try {
    const legacy = parseHistoryImport(raw);
    const { items } = mergeHistory(await readAll(), legacy, MAX_HISTORY);
    await writeAll(items);
  } catch {
    // Unreadable legacy data is dropped rather than retried forever.
  }
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Nothing further to try.
  }
}

/**
 * Every history item, newest first.
 * @returns {Promise<import('./historyFormat').HistoryItem[]>}
 */
export async function loadHistory() {
  await migrateLegacy();
  return readAll();
}

/**
 * Add an entry and return the new list.
 *
 * @param {Partial<import('./historyFormat').HistoryItem>} entry
 * @returns {Promise<import('./historyFormat').HistoryItem[]>}
 */
export async function addHistoryItem(entry) {
  const now = Date.now();
  const item = normalizeItem({ createdAt: now, updatedAt: now, ...entry });
  if (!item) return readAll();
  const items = [item, ...(await readAll()).filter((h) => h.id !== item.id)].slice(0, MAX_HISTORY);
  await writeAll(items);
  return items;
}

/** @param {string} id */
export async function removeHistoryItem(id) {
  const items = (await readAll()).filter((h) => h.id !== id);
  await writeAll(items);
  return items;
}

export async function clearHistory() {
  await writeAll([]);
  return [];
}

/**
 * Import a history file. Returns the merged list and how many entries were new.
 * @param {string} json
 */
export async function importHistory(json) {
  const incoming = parseHistoryImport(json);
  const { items, added } = mergeHistory(await readAll(), incoming, MAX_HISTORY);
  await writeAll(items);
  return { items, added, total: incoming.length };
}

/**
 * The shared-format export of every entry.
 * @param {{includeImages?: boolean}} [options]
 */
export async function exportHistory({ includeImages = false } = {}) {
  return toExportJson(await readAll(), { app: 'uyghur-ocr', includeImages });
}
