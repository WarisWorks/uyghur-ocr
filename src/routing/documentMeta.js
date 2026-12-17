/**
 * Keep the document's title, description and canonical URL in step with the
 * page on screen when moving between pages without a reload. The HTML each
 * page is served with already carries the same values (scripts/page-meta.mjs).
 */
import { useEffect } from 'react';
import { meta } from '../content/landing';

const SITE_URL = 'https://ocr.idirak.com';

function setAttr(selector, attr, value) {
  document.head.querySelector(selector)?.setAttribute(attr, value);
}

export function applyPageMeta(page, doc = document) {
  const { title, description, path } = meta[page] ?? meta.home;
  const url = SITE_URL + path;
  doc.title = title;
  for (const [selector, value] of [
    ['meta[name="title"]', title],
    ['meta[property="og:title"]', title],
    ['meta[name="twitter:title"]', title],
    ['meta[name="description"]', description],
    ['meta[property="og:description"]', description],
    ['meta[name="twitter:description"]', description],
    ['meta[property="og:url"]', url],
    ['meta[name="twitter:url"]', url],
  ]) setAttr(selector, 'content', value);
  setAttr('link[rel="canonical"]', 'href', url);
}

export function useDocumentMeta(page) {
  useEffect(() => { applyPageMeta(page); }, [page]);
}
