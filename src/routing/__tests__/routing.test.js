import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { routeFor } from '../router';
import { fillPageMeta, pageForHtml, faqJsonLd } from '../../../scripts/page-meta.mjs';
import { precacheFiles } from '../../../scripts/precache-manifest.mjs';
import { meta, faq } from '../../content/landing';

describe('routeFor', () => {
  it('maps /ocr, with or without a slash, to the OCR page', () => {
    expect(routeFor('/ocr')).toBe('ocr');
    expect(routeFor('/ocr/')).toBe('ocr');
    expect(routeFor('/ocr/index.html')).toBe('ocr');
  });
  it('maps everything else to the landing page', () => {
    expect(routeFor('/')).toBe('home');
    expect(routeFor('/index.html')).toBe('home');
    expect(routeFor('/ocrx')).toBe('home');
  });
});

describe('page meta', () => {
  it('tells the two HTML entries apart', () => {
    expect(pageForHtml('/repo/index.html')).toBe('home');
    expect(pageForHtml('/repo/ocr/index.html')).toBe('ocr');
  });

  it('fills both pages with their own title, description and URL', () => {
    for (const file of ['index.html', 'ocr/index.html']) {
      const page = pageForHtml(`/x/${file}`);
      const html = fillPageMeta(readFileSync(file, 'utf8'), page);
      expect(html).not.toMatch(/\{\{[A-Z_]+\}\}/);
      expect(html).toContain(`<title>${meta[page].title.replace(/&/g, "&amp;")}</title>`);
      expect(html).toContain(`<link rel="canonical" href="https://ocr.idirak.com${meta[page].path}" />`);
    }
  });

  it('no longer claims handwriting recognition', () => {
    for (const file of ['index.html', 'ocr/index.html']) {
      const html = fillPageMeta(readFileSync(file, 'utf8'), pageForHtml(`/x/${file}`));
      // Only the FAQ answer that says it is NOT supported may mention it.
      expect(html.replace(faqJsonLd(), '')).not.toMatch(/handwrit/i);
    }
  });

  it('turns the visible FAQ into FAQPage data', () => {
    const data = JSON.parse(faqJsonLd());
    expect(data['@type']).toBe('FAQPage');
    expect(data.mainEntity).toHaveLength(faq.items.length);
  });
});

describe('precacheFiles', () => {
  it('lists built JS and CSS but not pdf.js', () => {
    const bundle = {
      a: { fileName: 'assets/index-abc.js' },
      b: { fileName: 'assets/OcrPage-def.js' },
      c: { fileName: 'assets/index-ghi.css' },
      d: { fileName: 'assets/pdf-123.js' },
      e: { fileName: 'assets/pdf.worker.min-456.mjs' },
      f: { fileName: 'pdfjs/6/wasm/openjpeg.wasm' },
    };
    expect(precacheFiles(bundle)).toEqual(['/assets/OcrPage-def.js', '/assets/index-abc.js', '/assets/index-ghi.css']);
  });
});
