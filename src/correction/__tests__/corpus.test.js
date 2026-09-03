import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { CorrectionRecorder, recorder } from '../corpus';

/** An in-memory stand-in for localStorage. */
function fakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    get size() { return map.size; },
  };
}

let storage;
beforeEach(() => { storage = fakeStorage(); });

describe('privacy guarantees', () => {
  it('records nothing by default', () => {
    // The default must be off. This is the guarantee the module documents, and
    // the one most likely to be broken by a well-meaning later change.
    const rec = new CorrectionRecorder({ storage });
    expect(rec.enabled).toBe(false);
    expect(rec.record({ before: 'a', after: 'b' })).toBe(false);
    expect(rec.count).toBe(0);
    expect(storage.size).toBe(0);
  });

  it('ships a disabled shared recorder', () => {
    expect(recorder.enabled).toBe(false);
  });

  it('treats any value other than true as off', () => {
    for (const value of ['yes', 1, {}, [], 'true']) {
      expect(new CorrectionRecorder({ enabled: value, storage }).enabled).toBe(false);
    }
    expect(new CorrectionRecorder({ enabled: true, storage }).enabled).toBe(true);
  });

  it('contains no network code at all', () => {
    // The strongest form of the promise: the capability is absent from the
    // file, so it cannot be switched on by configuration or by accident.
    const source = readFileSync(new URL('../corpus.js', import.meta.url), 'utf8');
    // Strip comments so prose about not uploading does not trip the check.
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');

    for (const forbidden of ['fetch(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'import(', 'navigator.']) {
      expect(code).not.toContain(forbidden);
    }
  });

  it('never stores image data', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    rec.record({
      before: 'a',
      after: 'b',
      // Even if a caller passes one, it must not be persisted: images are the
      // most sensitive thing this app handles.
      image: 'data:image/png;base64,AAAA',
    });
    const stored = rec.all()[0];
    expect(stored).not.toHaveProperty('image');
    expect(JSON.stringify(stored)).not.toContain('base64');
  });
});

describe('recording, when explicitly enabled', () => {
  it('stores a correction pair', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    expect(rec.record({ before: 'كىتاپ', after: 'كىتاب' })).toBe(true);

    const records = rec.all();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ before: 'كىتاپ', after: 'كىتاب', language: 'uig' });
    expect(typeof records[0].timestamp).toBe('number');
  });

  it('ignores a pair with no correction in it', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    expect(rec.record({ before: 'same', after: 'same' })).toBe(false);
    expect(rec.count).toBe(0);
  });

  it('ignores non-string input', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    expect(rec.record({ before: null, after: 'x' })).toBe(false);
    expect(rec.record({ before: 'x', after: undefined })).toBe(false);
  });

  it('caps how much it retains', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    for (let i = 0; i < 600; i++) rec.record({ before: `a${i}`, after: `b${i}` });
    expect(rec.count).toBe(500);
    // The most recent are the ones kept.
    expect(rec.all()[499].before).toBe('a599');
  });

  it('exports as JSON Lines, readable one record per line', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    rec.record({ before: 'كىتاپ', after: 'كىتاب' });
    rec.record({ before: 'مەكتەب', after: 'مەكتەپ' });

    const lines = rec.export().split('\n');
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]).before).toBe('كىتاپ');
  });

  it('exports empty when nothing is held', () => {
    expect(new CorrectionRecorder({ enabled: true, storage }).export()).toBe('');
  });

  it('clears everything on request', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage });
    rec.record({ before: 'a', after: 'b' });
    rec.clear();
    expect(rec.count).toBe(0);
  });

  it('keeps existing records when switched off', () => {
    // Turning recording off and deleting what was recorded are two separate
    // decisions, and the user makes each one.
    const rec = new CorrectionRecorder({ enabled: true, storage });
    rec.record({ before: 'a', after: 'b' });
    rec.setEnabled(false);
    expect(rec.count).toBe(1);
    expect(rec.record({ before: 'c', after: 'd' })).toBe(false);
  });
});

describe('resilience', () => {
  it('survives corrupt stored data', () => {
    storage.setItem('uyghur-ocr:corrections', 'not json');
    expect(new CorrectionRecorder({ enabled: true, storage }).all()).toEqual([]);
  });

  it('survives stored data of the wrong shape', () => {
    storage.setItem('uyghur-ocr:corrections', '{"not":"an array"}');
    expect(new CorrectionRecorder({ enabled: true, storage }).all()).toEqual([]);
  });

  it('survives storage being unavailable', () => {
    const rec = new CorrectionRecorder({ enabled: true, storage: null });
    expect(() => rec.record({ before: 'a', after: 'b' })).not.toThrow();
    expect(rec.all()).toEqual([]);
    expect(() => rec.clear()).not.toThrow();
  });

  it('survives a storage quota error without breaking the caller', () => {
    const throwing = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => {},
    };
    const rec = new CorrectionRecorder({ enabled: true, storage: throwing });
    expect(() => rec.record({ before: 'a', after: 'b' })).not.toThrow();
  });
});
