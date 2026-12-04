import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dropRareVowelVariants, vowelVariants } from '../../../scripts/lexicon-variants.mjs';

describe('vowelVariants', () => {
  it('swaps one rounded vowel at a time, plus all of them', () => {
    const v = vowelVariants('كۆرۇپ');
    expect(v).toContain('كورۇپ');
    expect(v).toContain('كۆرۈپ');
    expect(v).toContain('كورۈپ');
    expect(v).not.toContain('كۆرۇپ');
  });

  it('returns nothing for a word without rounded vowels', () => {
    expect(vowelVariants('بىلەن').size).toBe(0);
  });
});

describe('dropRareVowelVariants', () => {
  const run = (entries, options) => dropRareVowelVariants(new Map(entries), options);

  it('drops a rare misspelling of a much commoner word', () => {
    const { kept, dropped } = run([['مۇمكىن', 2615], ['مۈمكىن', 79]]);
    expect(kept.has('مۇمكىن')).toBe(true);
    expect(kept.has('مۈمكىن')).toBe(false);
    expect(dropped).toEqual([{ word: 'مۈمكىن', count: 79, preferred: 'مۇمكىن', preferredCount: 2615 }]);
  });

  it('keeps both words when neither dominates', () => {
    const { kept } = run([['قول', 900], ['قۇل', 200]]);
    expect([...kept.keys()]).toEqual(['قول', 'قۇل']);
  });

  it('honours the ratio', () => {
    expect(run([['كۆپ', 100], ['كوپ', 10]], { ratio: 5 }).kept.has('كوپ')).toBe(false);
    expect(run([['كۆپ', 100], ['كوپ', 10]], { ratio: 20 }).kept.has('كوپ')).toBe(true);
  });

  it('keeps protected words and paradigms', () => {
    const { kept } = run([
      ['ئۈچ', 5000], ['ئۇچ', 20], // fly vs three
      ['بولۇپ', 19928], ['بۆلۈپ', 60], // divide vs be
    ]);
    expect(kept.has('ئۇچ')).toBe(true);
    expect(kept.has('بۆلۈپ')).toBe(true);
  });
});

describe('shipped lexicon', () => {
  const tsv = readFileSync(resolve(__dirname, '../../../public/lexicon/ug-wiki.tsv'), 'utf8');
  const counts = new Map(tsv.trim().split('\n').map((l) => l.split('\t')).map(([w, n]) => [w, Number(n)]));

  it('has been cleaned (npm run clean:lexicon)', () => {
    expect(dropRareVowelVariants(counts).dropped).toEqual([]);
  });

  it('lost the common misspellings but kept the real words', () => {
    for (const w of ['مۈمكىن', 'ئۇچۇن', 'كوپ', 'ئۈزۈن']) expect(counts.has(w)).toBe(false);
    for (const w of ['مۇمكىن', 'ئۈچۈن', 'كۆپ', 'ئۇزۇن', 'بولۇپ']) expect(counts.has(w)).toBe(true);
  });
});
