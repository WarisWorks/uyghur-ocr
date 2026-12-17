/**
 * Write each page's title, description and URL into its HTML at build (and
 * dev) time, from src/content/landing.js, so crawlers see the right text
 * without running JavaScript and the text lives in one place.
 *
 * Placeholders: {{PAGE_TITLE}}, {{PAGE_DESCRIPTION}}, {{PAGE_URL}}, and on the
 * landing page {{FAQ_JSONLD}} (the visible FAQ as FAQPage structured data).
 */
import { sep } from 'node:path';
import { meta, faq } from '../src/content/landing.js';

export const SITE_URL = 'https://ocr.idirak.com';

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Which page an HTML entry file is: ocr/index.html is 'ocr', anything else 'home'. */
export function pageForHtml(filename = '') {
  return filename.split(sep).join('/').endsWith('/ocr/index.html') ? 'ocr' : 'home';
}

/** The FAQ as schema.org FAQPage JSON, in both languages. */
export function faqJsonLd() {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.items.map(({ q, a }) => ({
      '@type': 'Question',
      name: `${q.en} · ${q.ug}`,
      acceptedAnswer: { '@type': 'Answer', text: `${a.en} ${a.ug}` },
    })),
  }, null, 2).replace(/</g, '\\u003c');
}

export function fillPageMeta(html, page) {
  const { title, description, path } = meta[page];
  return html
    .replaceAll('{{PAGE_TITLE}}', escapeHtml(title))
    .replaceAll('{{PAGE_DESCRIPTION}}', escapeHtml(description))
    .replaceAll('{{PAGE_URL}}', escapeHtml(SITE_URL + path))
    .replaceAll('{{FAQ_JSONLD}}', faqJsonLd());
}

/**
 * Serve ocr/index.html for /ocr (without the slash) in `vite` and
 * `vite preview`, as the host does in production (see vercel.json), rather
 * than falling back to the landing page's HTML.
 */
function serveOcrHtml(req, _res, next) {
  const [path, query] = (req.url ?? '').split('?');
  if (path === '/ocr') req.url = `/ocr/index.html${query ? `?${query}` : ''}`;
  next();
}

export default function pageMeta() {
  return {
    name: 'page-meta',
    configureServer(server) { server.middlewares.use(serveOcrHtml); },
    configurePreviewServer(server) { server.middlewares.use(serveOcrHtml); },
    transformIndexHtml: {
      order: 'pre',
      handler: (html, ctx) => fillPageMeta(html, pageForHtml(ctx.filename)),
    },
  };
}
