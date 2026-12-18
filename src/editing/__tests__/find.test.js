import { describe, expect, it } from 'vitest';
import { findAll, replaceAll, findInPages, nearestMatch, replaceSpans } from '../find';

describe('findAll', () => {
  it('finds every occurrence of a Uyghur word, literally', () => {
    const text = 'ئۇيغۇر تىلى ۋە ئۇيغۇر يېزىقى';
    expect(findAll(text, 'ئۇيغۇر')).toEqual([{ start: 0, end: 6 }, { start: 15, end: 21 }]);
  });

  it('treats the query as text, not a pattern', () => {
    expect(findAll('a.b axb (c)', '.')).toHaveLength(1);
    expect(findAll('a.b axb (c)', '(c)')).toEqual([{ start: 8, end: 11 }]);
  });

  it('ignores case in Latin script unless asked', () => {
    expect(findAll('Uyghur uyghur UYGHUR', 'uyghur')).toHaveLength(3);
    expect(findAll('Uyghur uyghur UYGHUR', 'uyghur', { matchCase: true })).toHaveLength(1);
  });

  it('matches whole Uyghur words only when asked', () => {
    const text = 'تىل تىلى تىللار تىل.';
    expect(findAll(text, 'تىل')).toHaveLength(4);
    expect(findAll(text, 'تىل', { wholeWord: true })).toEqual([{ start: 0, end: 3 }, { start: 16, end: 19 }]);
  });

  it('finds nothing for an empty query', () => {
    expect(findAll('abc', '')).toEqual([]);
  });
});

describe('replace', () => {
  it('replaces every occurrence and counts them', () => {
    expect(replaceAll('ئۇيغۇر ۋە ئۇيغۇر', 'ئۇيغۇر', 'ئۇيغۇرچە')).toEqual({ text: 'ئۇيغۇرچە ۋە ئۇيغۇرچە', count: 2 });
  });

  it('leaves the text as it is when nothing matches', () => {
    expect(replaceAll('abc', 'x', 'y')).toEqual({ text: 'abc', count: 0 });
  });

  it('replaces only the spans given', () => {
    const text = 'aa aa aa';
    expect(replaceSpans(text, [{ start: 3, end: 5 }], 'b')).toBe('aa b aa');
  });

  it('can delete by replacing with nothing', () => {
    expect(replaceAll('a›b›c', '›', '').text).toBe('abc');
  });
});

describe('across pages', () => {
  const pages = ['bir ikki', '', 'ikki ikki', 'üch'];

  it('lists the matches in reading order, with their page', () => {
    const { matches, pageCount } = findInPages(pages, 'ikki');
    expect(matches.map((m) => [m.page, m.start])).toEqual([[0, 4], [2, 0], [2, 5]]);
    expect(pageCount).toBe(2);
  });

  it('goes to the next match from the caret, wrapping round', () => {
    const { matches } = findInPages(pages, 'ikki');
    expect(nearestMatch(matches, { page: 0, at: 0 }, 1)).toBe(0);
    expect(nearestMatch(matches, { page: 0, at: 5 }, 1)).toBe(1);
    expect(nearestMatch(matches, { page: 3, at: 0 }, 1)).toBe(0);
  });

  it('goes back to the previous match, wrapping round', () => {
    const { matches } = findInPages(pages, 'ikki');
    expect(nearestMatch(matches, { page: 2, at: 5 }, -1)).toBe(1);
    expect(nearestMatch(matches, { page: 0, at: 0 }, -1)).toBe(2);
  });

  it('has nowhere to go without matches', () => {
    expect(nearestMatch([], { page: 0, at: 0 }, 1)).toBe(-1);
  });
});
