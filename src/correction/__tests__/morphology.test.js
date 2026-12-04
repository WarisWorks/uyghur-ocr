import { describe, it, expect } from 'vitest';
import { segment, candidateStems, reattach, stemHarmony, suffixHarmony, harmonizes, verbRoots, particleHosts, unraise, attachesCleanly } from '../morphology';

/** Does any analysis of `word` reduce it to `stem`? */
const reducesTo = (word, stem) => candidateStems(word).includes(stem);

describe('segment', () => {
  it('always offers the unanalysed word first', () => {
    const result = segment('كىتاب');
    expect(result[0]).toEqual({ stem: 'كىتاب', suffixes: [], depth: 0 });
  });

  it('handles empty and very short input', () => {
    expect(segment('')).toEqual([]);
    expect(segment('ا')).toEqual([{ stem: 'ا', suffixes: [], depth: 0 }]);
  });

  it('strips the plural suffix', () => {
    // كىتابلار (books) → كىتاب (book)
    expect(reducesTo('كىتابلار', 'كىتاب')).toBe(true);
    // ئۆيلەر (houses) → ئۆي (house), the front-vowel harmony variant
    expect(reducesTo('ئۆيلەر', 'ئۆي')).toBe(true);
  });

  it('strips case suffixes', () => {
    expect(reducesTo('كىتابنى', 'كىتاب')).toBe(true);     // accusative
    expect(reducesTo('كىتابنىڭ', 'كىتاب')).toBe(true);    // genitive
    expect(reducesTo('كىتابتا', 'كىتاب')).toBe(true);     // locative
    expect(reducesTo('كىتابدىن', 'كىتاب')).toBe(true);    // ablative
    expect(reducesTo('مەكتەپكە', 'مەكتەپ')).toBe(true);   // dative, voiceless variant
  });

  it('strips possessive suffixes', () => {
    expect(reducesTo('كىتابىم', 'كىتاب')).toBe(true);     // my book
    expect(reducesTo('كىتابىمىز', 'كىتاب')).toBe(true);   // our book
  });

  it('peels stacked suffixes in the documented order', () => {
    // stem → plural → possessive → case
    // كىتابلىرىمىزدىن  "from our books"
    expect(reducesTo('كىتابلىرىمىزدىن', 'كىتاب')).toBe(true);
  });

  it('records which suffix was removed and at which layer', () => {
    const analysis = segment('كىتابلار').find((s) => s.stem === 'كىتاب');
    expect(analysis.suffixes).toHaveLength(1);
    expect(analysis.suffixes[0]).toMatchObject({ suffix: 'لار', label: 'plural', layer: 'plural' });
  });

  it('orders analyses shallowest first', () => {
    const depths = segment('كىتابلىرىمىزدىن').map((s) => s.depth);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
  });

  it('never produces an implausibly short stem', () => {
    for (const { stem } of segment('كىتابلار')) {
      expect(stem.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('respects the depth limit', () => {
    for (const { depth } of segment('كىتابلىرىمىزدىن', { maxDepth: 2 })) {
      expect(depth).toBeLessThanOrEqual(2);
    }
  });

  it('can skip derivational suffixes', () => {
    const withDerivation = segment('ئىشچى');
    const without = segment('ئىشچى', { includeDerivational: false });
    expect(withDerivation.length).toBeGreaterThanOrEqual(without.length);
  });

  it('does not invent an analysis for a word with no recognised suffix', () => {
    expect(segment('نان')).toEqual([{ stem: 'نان', suffixes: [], depth: 0 }]);
  });

  it('returns each stem only once, at its shallowest depth', () => {
    const stems = segment('كىتابلىرىمىزدىن').map((s) => s.stem);
    expect(new Set(stems).size).toBe(stems.length);
  });
});

describe('reattach', () => {
  it('rebuilds the surface form from a stem and its peeled suffixes', () => {
    const analysis = segment('كىتابلار').find((s) => s.stem === 'كىتاب');
    expect(reattach('كىتاب', analysis.suffixes)).toBe('كىتابلار');
  });

  it('round-trips a multi-suffix word', () => {
    const word = 'كىتابلىرىمىزدىن';
    const analysis = segment(word).find((s) => s.stem === 'كىتاب');
    expect(reattach(analysis.stem, analysis.suffixes)).toBe(word);
  });

  it('substitutes a corrected stem while keeping the grammar', () => {
    // This is the property the suggestion engine depends on: fixing the stem
    // must not strip the inflection off the word.
    const analysis = segment('كىتاپلار').find((s) => s.stem === 'كىتاپ');
    expect(reattach('كىتاب', analysis.suffixes)).toBe('كىتابلار');
  });

  it('returns the stem unchanged when nothing was peeled', () => {
    expect(reattach('كىتاب', [])).toBe('كىتاب');
  });
});

describe('vowel harmony', () => {
  it('classifies stems by their last full vowel, then by velars', () => {
    expect(stemHarmony('دوست')).toBe('back');
    expect(stemHarmony('كۆز')).toBe('front');
    expect(stemHarmony('قىز')).toBe('back');
    expect(stemHarmony('كىم')).toBe('front');
    expect(stemHarmony('بىر')).toBe(null);
    expect(stemHarmony('مۇمكىنچىلىك')).toBe('front');
    expect(stemHarmony('ئېقىمىدىكى')).toBe('front');
  });

  it('classifies suffix forms, leaving neutral and invariant ones open', () => {
    expect(suffixHarmony('لار')).toBe('back');
    expect(suffixHarmony('لەر')).toBe('front');
    expect(suffixHarmony('ۈم')).toBe('front');
    expect(suffixHarmony('غا')).toBe('back');
    expect(suffixHarmony('نىڭ')).toBe(null);
    expect(suffixHarmony('دەك')).toBe(null);
    expect(suffixHarmony('كەن')).toBe(null);
  });

  it('rejects rounded-vowel slips that segment cleanly', () => {
    expect(harmonizes('دوست', [{ suffix: 'ۇم' }])).toBe(true);
    expect(harmonizes('دوست', [{ suffix: 'ۈم' }])).toBe(false);
    expect(harmonizes('كىتاب', [{ suffix: 'دا' }, { suffix: 'لار' }])).toBe(true);
    expect(harmonizes('كىتاب', [{ suffix: 'دە' }, { suffix: 'لار' }])).toBe(false);
    expect(harmonizes('بىر', [{ suffix: 'گە' }])).toBe(true);
  });
});

describe('verbRoots', () => {
  const roots = (w) => verbRoots(w).map((r) => r.root);

  it('strips person, mood and evidential endings to the root', () => {
    expect(roots('ئىزدەيسىز')).toContain('ئىزدە');
    expect(roots('يارىمايدىكەن')).toContain('يارىما');
    expect(roots('قوللانسىڭىز')).toContain('قوللان');
    expect(roots('سۈرگىلى')).toContain('سۈر');
  });

  it('lists everyday forms of each root to look up', () => {
    const r = verbRoots('ئىزدەيسىز').find((x) => x.root === 'ئىزدە');
    expect(r.forms).toContain('ئىزدەيدۇ');
    expect(r.forms).toContain('ئىزدەش');
  });

  it('skips roots that clash with a harmonising ending', () => {
    expect(roots('سۇرگىلى')).not.toContain('سۇر');
  });
});

describe('particleHosts', () => {
  it('removes the particle, undoing vowel raising', () => {
    const hosts = particleHosts('قىلغاندىلا').map((h) => h.host);
    expect(hosts).toContain('قىلغاندى');
    expect(hosts).toContain('قىلغاندا');
    expect(particleHosts('ئىشىنىپلا').map((h) => h.host)).toEqual(['ئىشىنىپ']);
  });
});

describe('unraise', () => {
  it('restores the last-syllable vowel a suffix raised', () => {
    expect(unraise('مەسىلى')).toContain('مەسىلە');
    expect(unraise('قەپىس')).toContain('قەپەس');
    expect(unraise('قەدىرلى')).toContain('قەدىرلە');
  });

  it('leaves short stems and earlier syllables alone', () => {
    expect(unraise('سىي')).toEqual([]);
    expect(unraise('كىتاب')).toEqual([]);
  });
});

describe('attachesCleanly', () => {
  it('matches possessive shape to how the stem ends', () => {
    expect(attachesCleanly('كىتاب', [{ suffix: 'ىم' }])).toBe(true);
    expect(attachesCleanly('كىتاب', [{ suffix: 'م' }])).toBe(false);
    expect(attachesCleanly('ئانا', [{ suffix: 'م' }])).toBe(true);
    expect(attachesCleanly('ئانا', [{ suffix: 'ىم' }])).toBe(false);
    expect(attachesCleanly('ئورۇنلاشتۇرۇش', [{ suffix: 'ڭ' }])).toBe(false);
  });

  it('checks only the suffix next to the stem', () => {
    expect(attachesCleanly('كىتاب', [{ suffix: 'دا' }, { suffix: 'ىم' }])).toBe(true);
  });
});
