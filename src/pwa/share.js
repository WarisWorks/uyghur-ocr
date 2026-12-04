/**
 * Files shared into the installed app from another app (Web Share Target).
 * The service worker (public/sw.js) parks them in Cache Storage; this reads
 * them back as File objects. Nothing is uploaded anywhere.
 */

export const SHARE_CACHE = 'uyghur-ocr-share';

/** Turn the parked responses back into Files, keeping names and types. */
export async function responsesToFiles(responses) {
  const files = [];
  for (const [i, response] of responses.entries()) {
    let name = `shared-${i + 1}`;
    const encoded = response.headers.get('X-File-Name');
    if (encoded) {
      try {
        name = decodeURIComponent(encoded);
      } catch {
        // keep the fallback name
      }
    }
    const type = response.headers.get('Content-Type') ?? '';
    files.push(new File([await response.blob()], name, { type }));
  }
  return files;
}

const sharedIndex = (url) => Number(new URL(url).pathname.split('/').pop()) || 0;

/**
 * Take the shared files, in the order shared, and remove the parked copies so
 * a reload does not add them again.
 */
export async function takeSharedFiles(cacheStorage = globalThis.caches) {
  if (!cacheStorage) return [];
  const cache = await cacheStorage.open(SHARE_CACHE);
  const keys = [...(await cache.keys())].sort((a, b) => sharedIndex(a.url) - sharedIndex(b.url));
  const responses = [];
  for (const key of keys) {
    const response = await cache.match(key);
    if (response) responses.push(response);
  }
  const files = await responsesToFiles(responses);
  await Promise.all(keys.map((key) => cache.delete(key)));
  return files;
}

/** True when the current URL is the app opened by a share. */
export function consumeShareParam(location = window.location, history = window.history) {
  const url = new URL(location.href);
  if (!url.searchParams.has('shared')) return false;
  url.searchParams.delete('shared');
  history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  return true;
}
