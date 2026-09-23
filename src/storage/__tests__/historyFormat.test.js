import { describe, it, expect } from 'vitest';
import {
  toExportJson, parseHistoryImport, normalizeItem, mergeHistory, HISTORY_FORMAT,
} from '../historyFormat';

const item = (overrides = {}) => ({
  id: 'a',
  fileName: 'page.jpg',
  language: 'uig',
  text: 'ئۇيغۇر تىلى',
  note: '',
  createdAt: 1000,
  updatedAt: 1000,
  ...overrides,
});

describe('toExportJson / parseHistoryImport', () => {
  it('round-trips through the shared format', () => {
    const json = toExportJson([item({ pages: [{ index: 1, text: 'ئۇيغۇر تىلى' }] })], { now: new Date(0) });
    const parsed = JSON.parse(json);
    expect(parsed.format).toBe(HISTORY_FORMAT);
    expect(parsed.version).toBe(1);
    expect(parsed.app).toBe('uyghur-ocr');
    expect(parseHistoryImport(json)).toEqual([item({ pages: [{ index: 1, text: 'ئۇيغۇر تىلى' }] })]);
  });

  it('leaves the full image out unless asked', () => {
    const withImage = item({ image: 'data:image/jpeg;base64,AAAA', thumbnail: 'data:image/jpeg;base64,BBBB' });
    expect(JSON.parse(toExportJson([withImage])).items[0].image).toBeUndefined();
    expect(JSON.parse(toExportJson([withImage])).items[0].thumbnail).toBeDefined();
    expect(JSON.parse(toExportJson([withImage], { includeImages: true })).items[0].image).toBeDefined();
  });

  it('reads the text-weaver app export, which uses the same format', () => {
    const json = JSON.stringify({
      format: HISTORY_FORMAT,
      version: 1,
      app: 'text-weaver',
      items: [{ id: 'x', fileName: 'scan.pdf', language: 'auto', text: 'Hello', note: 'n', createdAt: 5, updatedAt: 6, detectedLanguage: { code: 'eng' } }],
    });
    const [parsed] = parseHistoryImport(json);
    expect(parsed).toMatchObject({ id: 'x', fileName: 'scan.pdf', text: 'Hello', note: 'n', updatedAt: 6 });
  });

  it('migrates the legacy localStorage shape', () => {
    const legacy = [{ id: 1700000000000, image: 'data:image/png;base64,AAAA', text: 'كىتاب', language: 'uig', date: '1/1/2024' }];
    const [parsed] = parseHistoryImport(JSON.stringify(legacy));
    expect(parsed.id).toBe('1700000000000');
    expect(parsed.image).toBe('data:image/png;base64,AAAA');
    expect(parsed.createdAt).toBe(Date.parse('1/1/2024'));
  });

  it('rejects files that are not history', () => {
    expect(() => parseHistoryImport('not json')).toThrow(/JSON/);
    expect(() => parseHistoryImport('{"format":"something-else","items":[]}')).toThrow();
    expect(() => parseHistoryImport('{"hello":1}')).toThrow();
    expect(() => parseHistoryImport(`{"format":"${HISTORY_FORMAT}","version":99,"items":[]}`)).toThrow(/newer/);
  });
});

describe('normalizeItem', () => {
  it('drops empty entries and non-image data URLs', () => {
    expect(normalizeItem({ text: '   ' })).toBeNull();
    expect(normalizeItem({ text: 'x', image: 'javascript:alert(1)' }).image).toBeUndefined();
  });

  it('builds text from pages when only pages are present', () => {
    expect(normalizeItem({ pages: [{ text: 'a' }, { text: 'b' }] }).text).toBe('a\n\nb');
  });
});

describe('mergeHistory', () => {
  it('adds new items, keeps newer local edits and sorts newest first', () => {
    const local = [item({ id: 'a', text: 'local', updatedAt: 50 })];
    const incoming = [
      item({ id: 'a', text: 'stale', updatedAt: 10 }),
      item({ id: 'b', createdAt: 2000, updatedAt: 2000 }),
    ];
    const { items, added } = mergeHistory(local, incoming);
    expect(added).toBe(1);
    expect(items.map((i) => i.id)).toEqual(['b', 'a']);
    expect(items[1].text).toBe('local');
  });

  it('bounds the result', () => {
    const many = Array.from({ length: 10 }, (_, i) => item({ id: String(i), createdAt: i }));
    expect(mergeHistory([], many, 3).items).toHaveLength(3);
  });
});
