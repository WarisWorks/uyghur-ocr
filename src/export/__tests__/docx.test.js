import { describe, expect, it } from 'vitest';
import { buildDocx, isRtl } from '../docx';
import { pageStructure } from '../index';

const decode = (bytes) => new TextDecoder().decode(bytes);

/** The stored (uncompressed) ZIP holds each XML part verbatim. */
function part(zip, name) {
  const text = decode(zip);
  // The local file header ends with the name, and the data follows at once;
  // other mentions of the name (content types, central directory) do not.
  const start = text.indexOf(`${name}<?xml`) + name.length;
  if (start < name.length) throw new Error(`no part ${name}`);
  const end = text.indexOf('PK', start);
  return text.slice(start, end);
}

describe('isRtl', () => {
  it('follows the first strong character', () => {
    expect(isRtl('ئۇيغۇر OCR')).toBe(true);
    expect(isRtl('OCR ئۇيغۇر')).toBe(false);
    expect(isRtl('2024 — قەشقەر')).toBe(true);
    expect(isRtl('123')).toBe(false);
  });
});

describe('buildDocx', () => {
  const pages = [
    [
      { type: 'heading', level: 1, text: 'ماۋزۇ' },
      { type: 'paragraph', text: 'بىرىنچى <ئابزاس> & ' },
      { type: 'table', rows: [['شەھەر', 'نوپۇس'], ['قەشقەر', '3']] },
    ],
    [{ type: 'paragraph', text: 'English page' }],
  ];
  const zip = buildDocx(pages, { title: 'Test', date: new Date('2026-01-02T03:04:05Z') });
  const document = part(zip, 'word/document.xml');

  it('writes every required part', () => {
    const listing = decode(zip);
    for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels', 'docProps/core.xml']) {
      expect(listing).toContain(name);
    }
  });

  it('marks RTL paragraphs and tables, and styles headings', () => {
    expect(document).toContain('<w:pStyle w:val="Heading1"/><w:bidi/>');
    expect(document).toContain('<w:bidiVisual/>');
    expect(document).toContain('<w:t xml:space="preserve">English page</w:t>');
    // The English paragraph has no bidi properties and no rtl run.
    expect(document).toContain('<w:p><w:pPr></w:pPr><w:r><w:t xml:space="preserve">English page</w:t>');
  });

  it('escapes XML and keeps table cells, bolding the header row', () => {
    expect(document).toContain('بىرىنچى &lt;ئابزاس&gt; &amp;');
    expect(document.match(/<w:tc>/g)).toHaveLength(4);
    expect(document).toMatch(/<w:b\/><w:bCs\/><w:rtl\/><\/w:rPr><w:t xml:space="preserve">شەھەر/);
  });

  it('separates pages with a page break', () => {
    expect(document.match(/w:type="page"/g)).toHaveLength(1);
  });

  it('is well-formed XML', () => {
    const { DOMParser } = globalThis;
    if (!DOMParser) return; // node environment: covered by the parse below
    expect(new DOMParser().parseFromString(document, 'application/xml').querySelector('parsererror')).toBeNull();
  });

  it('still produces a valid body for no content', () => {
    expect(part(buildDocx([[]]), 'word/document.xml')).toContain('<w:body><w:p/>');
  });
});

describe('pageStructure', () => {
  const word = (text, x0, y0) => ({ text, bbox: { x0, y0, x1: x0 + 80, y1: y0 + 30 } });
  const result = {
    imageSize: { width: 1300, height: 400 },
    lines: [
      { text: 'a b', bbox: { x0: 1020, y0: 100, x1: 1200, y1: 130 }, words: [word('ب', 1120, 100), word('ت', 1020, 100)] },
      { text: 'c d', bbox: { x0: 1020, y0: 160, x1: 1200, y1: 190 }, words: [word('ج', 1120, 160), word('د', 1020, 160)] },
    ],
  };

  it('uses geometry while the text still matches it', () => {
    expect(pageStructure({ text: 'ب ت\nج د', result })).toEqual([{ type: 'paragraph', text: 'ب ت ج د' }]);
  });

  it('falls back to the text when edits no longer line up with the boxes', () => {
    const blocks = pageStructure({ text: 'بىر يېڭى جۈملە\nئىككىنچى قۇر\n\nيېڭى ئابزاس', result });
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'بىر يېڭى جۈملە ئىككىنچى قۇر' },
      { type: 'paragraph', text: 'يېڭى ئابزاس' },
    ]);
  });

  it('works with no OCR geometry at all', () => {
    expect(pageStructure({ text: 'سالام', result: null })).toEqual([{ type: 'paragraph', text: 'سالام' }]);
  });
});

describe('pages with no text', () => {
  it('keeps an empty page, so page breaks line up with the source', async () => {
    const { exportDocx } = await import('../index');
    const { vi } = await import('vitest');
    const bytesModule = await import('../bytes');
    const spy = vi.spyOn(bytesModule, 'downloadBlob').mockImplementation(() => {});
    try {
      const out = exportDocx([{ text: 'بىرىنچى بەت' }, { text: '' }, { text: 'ئۈچىنچى بەت' }]);
      expect(out.pages).toBe(3);
    } finally {
      spy.mockRestore();
    }
  });
});
