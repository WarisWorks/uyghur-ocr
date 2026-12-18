/**
 * Saved work: the documents being worked on, kept on this device so a long
 * job (a 100-page PDF, a book of photos) can be closed and continued later.
 *
 * History keeps finished text and a thumbnail. A saved job keeps what is
 * needed to carry on as if the tab had never closed: the source files (the
 * PDF itself, or each photo), every page's text and recognition result, the
 * cleaned image OCR read (for Compare and the word editor), the part of the
 * page chosen, and which pages have been reviewed.
 *
 * Its own IndexedDB database, so it never has to upgrade History's. The few
 * most recent jobs are kept. Without IndexedDB (some private modes) jobs live
 * in memory for the session.
 */

const DB_NAME = 'uyghur-ocr-jobs';
const DB_VERSION = 1;
const STORE = 'jobs';
export const MAX_JOBS = 5;

let dbPromise = null;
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
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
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

function run(mode, body) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const store = transaction.objectStore(STORE);
    let result;
    const request = body(store);
    if (request) request.onsuccess = () => { result = request.result; };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new Error('Saving was cancelled (storage may be full).'));
  }));
}

/** The summary shown in the "continue" list (no files, no page data). */
export function jobSummary(job) {
  const pages = job.pages ?? [];
  return {
    id: job.id,
    name: job.name,
    updatedAt: job.updatedAt,
    pageCount: pages.length,
    readCount: pages.filter((p) => p.text?.trim()).length,
    reviewedCount: pages.filter((p) => p.reviewed).length,
    activePage: job.activePage ?? 0,
    thumb: pages.find((p) => p.thumb)?.thumb ?? null,
  };
}

/** Whether a document has any work worth keeping: some text, or a review mark. */
export function worthSaving(pages) {
  return pages.some((p) => p.text?.trim() || p.reviewed);
}

/** Saved jobs, newest first, as summaries. */
export async function listJobs() {
  try {
    const jobs = await run('readonly', (store) => store.getAll());
    return (jobs ?? []).sort((a, b) => b.updatedAt - a.updatedAt).map(jobSummary);
  } catch {
    return (memory ?? []).slice().sort((a, b) => b.updatedAt - a.updatedAt).map(jobSummary);
  }
}

/** One saved job in full, or null. */
export async function loadJob(id) {
  try {
    return (await run('readonly', (store) => store.get(id))) ?? null;
  } catch {
    return memory?.find((j) => j.id === id) ?? null;
  }
}

/** Save (or replace) a job, then drop the oldest beyond MAX_JOBS. */
export async function saveJob(job) {
  const record = { ...job, updatedAt: job.updatedAt ?? Date.now() };
  try {
    await run('readwrite', (store) => store.put(record));
    const all = await run('readonly', (store) => store.getAll());
    const old = (all ?? []).sort((a, b) => b.updatedAt - a.updatedAt).slice(MAX_JOBS);
    if (old.length) await run('readwrite', (store) => { old.forEach((j) => store.delete(j.id)); });
  } catch (error) {
    if (typeof indexedDB !== 'undefined' && dbPromise) throw error;
    memory = [record, ...(memory ?? []).filter((j) => j.id !== record.id)].slice(0, MAX_JOBS);
  }
}

export async function removeJob(id) {
  try {
    await run('readwrite', (store) => store.delete(id));
  } catch {
    memory = (memory ?? []).filter((j) => j.id !== id);
  }
}
