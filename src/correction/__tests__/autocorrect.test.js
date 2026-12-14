import { describe, expect, it } from 'vitest';
import { Lexicon } from '@uyghurcommunity/spell';
import { applySafeCorrections, safeCorrections } from '../autocorrect';

/** A small lexicon with reference counts, like the full one. */
function lexicon() {
  const counts = {
    ئۇنىڭ: 11695, ئۇلار: 4190, يەنە: 8565, كىتاب: 1355, ئىزچىل: 455, شۇنچە: 791,
    نىيەت: 161, مۇۋەپپەقىيەت: 900, ئارقىلىق: 5000, قوبۇل: 3000, ئۇرۇش: 1190,
  };
  return new Lexicon(Object.keys(counts), { frequencies: new Map(Object.entries(counts)) });
}

describe('safeCorrections', () => {
  it('fixes the clear OCR slips', () => {
    const { text, corrections } = applySafeCorrections('ئۈنىڭ كىئاب يەئە گىزچىل', { lexicon: lexicon() });
    expect(text).toBe('ئۇنىڭ كىتاب يەنە ئىزچىل');
    expect(corrections.map((c) => c.original)).toEqual(['ئۈنىڭ', 'كىئاب', 'يەئە', 'گىزچىل']);
  });

  it('leaves the halves of a word split over two lines alone', () => {
    // "قىيەت" here is the end of مۇۋەپپە-قىيەت, not a misspelt نىيەت.
    const text = 'مۇۋەپپە-\nقىيەت ئارقىلىق';
    expect(safeCorrections(text, { lexicon: lexicon() })).toEqual([]);
  });

  it('leaves words when the replacement would be rare, or nothing is close', () => {
    const lex = lexicon();
    lex.add('قۇبۇلماق'); // in the dictionary, but never seen in the reference text
    expect(safeCorrections('قۇتۇلماق', { lexicon: lex })).toEqual([]);
    expect(safeCorrections('بۇ تامامەن باشقا سۆز', { lexicon: lex })).toEqual([]);
  });
});
