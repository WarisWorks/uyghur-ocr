/**
 * A minimal client-side router: two pages do not need a library.
 *
 * Moving between pages uses the History API, so it is instant, keeps the
 * app's state (theme, the open document) and works with Back/Forward. The
 * Guide's own `#guide-…` hash routing lives alongside it untouched: a hash
 * change never changes the pathname.
 */
import { useSyncExternalStore } from 'react';

export const ROUTES = { home: '/', ocr: '/ocr' };

const listeners = new Set();

function subscribe(listener) {
  listeners.add(listener);
  window.addEventListener('popstate', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('popstate', listener);
  };
}

const getPathname = () => window.location.pathname;

/** The current pathname, re-rendering on navigation and Back/Forward. */
export function usePathname() {
  return useSyncExternalStore(subscribe, getPathname, () => '/');
}

/** Which page a pathname shows: 'ocr' for /ocr (with or without a slash), else 'home'. */
export function routeFor(pathname) {
  const clean = pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '') || '/';
  return clean === ROUTES.ocr ? 'ocr' : 'home';
}

/** Go to `to` (a path, optionally with search and hash) without a reload. */
export function navigate(to, { replace = false } = {}) {
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (to === current) return;
  const samePath = new URL(to, window.location.href).pathname === window.location.pathname;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
  listeners.forEach((listener) => listener());
  // A new page starts at its top, as a full page load would.
  if (!samePath) window.scrollTo(0, 0);
}

/** Whether a click should be left to the browser (new tab, download, …). */
export function isModifiedClick(event) {
  return event.defaultPrevented
    || event.button !== 0
    || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}
