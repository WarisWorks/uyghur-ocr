import { describe, it, expect } from 'vitest';
import {
  createHistory, record, undo, redo, canUndo, canRedo, TYPING_PAUSE_MS, MAX_STEPS,
} from '../history';

const s = (text, doc) => ({ text, doc });

describe('edit history', () => {
  it('undoes and redoes a replacement', () => {
    let h = record(createHistory(), s('ئالما'), { kind: 'check', at: 0 });
    expect(canUndo(h)).toBe(true);
    const back = undo(h, s('ئالما!'));
    expect(back.snapshot.text).toBe('ئالما');
    h = back.history;
    expect(canRedo(h)).toBe(true);
    const fwd = redo(h, back.snapshot);
    expect(fwd.snapshot.text).toBe('ئالما!');
    expect(canRedo(fwd.history)).toBe(false);
  });

  it('treats a burst of typing as one step', () => {
    let h = createHistory();
    h = record(h, s('a'), { kind: 'typing', at: 0 });
    h = record(h, s('ab'), { kind: 'typing', at: 300 });
    h = record(h, s('abc'), { kind: 'typing', at: 600 });
    expect(h.past.map((x) => x.text)).toEqual(['a']);
    h = record(h, s('abcd'), { kind: 'typing', at: 600 + TYPING_PAUSE_MS + 1 });
    expect(h.past.map((x) => x.text)).toEqual(['a', 'abcd']);
  });

  it('a non-typing change always starts a new step', () => {
    let h = record(createHistory(), s('a'), { kind: 'typing', at: 0 });
    h = record(h, s('ab'), { kind: 'check', at: 10 });
    h = record(h, s('ac'), { kind: 'typing', at: 20 });
    expect(h.past.map((x) => x.text)).toEqual(['a', 'ab', 'ac']);
  });

  it('a new change clears redo', () => {
    let h = record(createHistory(), s('a'), { kind: 'check', at: 0 });
    h = undo(h, s('b')).history;
    h = record(h, s('a'), { kind: 'check', at: 5 });
    expect(canRedo(h)).toBe(false);
  });

  it('restores the document together with the text', () => {
    const doc = { lines: [] };
    const h = record(createHistory(), s('x', doc), { kind: 'words', at: 0 });
    expect(undo(h, s('y', null)).snapshot.doc).toBe(doc);
  });

  it('keeps a bounded number of steps and skips duplicates', () => {
    let h = createHistory();
    for (let i = 0; i < MAX_STEPS + 20; i++) h = record(h, s(String(i)), { kind: 'check', at: i });
    expect(h.past).toHaveLength(MAX_STEPS);
    const same = record(h, s(String(MAX_STEPS + 19)), { kind: 'check', at: 999 });
    expect(same.past).toHaveLength(MAX_STEPS);
    expect(undo(createHistory(), s('a'))).toBeNull();
    expect(redo(createHistory(), s('a'))).toBeNull();
  });
});
