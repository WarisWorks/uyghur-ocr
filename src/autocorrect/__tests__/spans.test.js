import { describe, expect, it } from 'vitest';
import { autocorrectSpans } from '../spans';

const corrected = 'ئۇيغۇر تىلى ناھايىتى گۈزەل';
const autocorrect = {
  changes: [
    { start: 0, end: 6, original: 'ئۇيغۇز', correction: 'ئۇيغۇر', suggestions: [], kind: 'corrected' },
    { start: 12, end: 20, original: 'ناھايىتى', correction: null, suggestions: ['ناھايەت'], kind: 'uncertain' },
  ],
};

describe('autocorrectSpans', () => {
  it('finds each change at its place in the untouched text', () => {
    expect(autocorrectSpans(corrected, autocorrect).map((s) => [s.start, s.end])).toEqual([[0, 6], [12, 20]]);
  });

  it('follows a word that an edit before it moved', () => {
    const edited = `بۇ ${corrected}`;
    const spans = autocorrectSpans(edited, autocorrect);
    expect(spans.map((s) => edited.slice(s.start, s.end))).toEqual(['ئۇيغۇر', 'ناھايىتى']);
  });

  it('drops a change whose word was edited away', () => {
    const edited = corrected.replace('ئۇيغۇر', 'ئۇيغۇرچە');
    expect(autocorrectSpans(edited, autocorrect).map((s) => s.original)).toEqual(['ناھايىتى']);
  });

  it('drops a change marked as reverted', () => {
    const reverted = { changes: [{ ...autocorrect.changes[0], reverted: true }, autocorrect.changes[1]] };
    expect(autocorrectSpans(corrected, reverted).map((s) => s.original)).toEqual(['ناھايىتى']);
  });

  it('gives nothing for a page with no corrections', () => {
    expect(autocorrectSpans(corrected, null)).toEqual([]);
  });
});
