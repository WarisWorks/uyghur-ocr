import { describe, it, expect } from 'vitest';
import { normalize, describeNormalization, findAmbiguousCharacters } from '../normalize';

describe('normalize', () => {
  it('returns empty for non-strings', () => {
    expect(normalize(null)).toBe('');
    expect(normalize(undefined)).toBe('');
    expect(normalize(42)).toBe('');
  });

  it('leaves already-correct Uyghur text untouched', () => {
    const text = 'ئۇيغۇر تىلى';
    expect(normalize(text)).toBe(text);
  });

  it('replaces Persian kaf with the Uyghur standard kaf', () => {
    // U+06A9 and U+0643 are the same letter; only the code point differs.
    expect(normalize('کىتاب')).toBe('كىتاب');
    expect(normalize('کىتاب').charCodeAt(0)).toBe(0x0643);
  });

  it('removes tatweel, which is decorative only', () => {
    expect(normalize('كــىتاب')).toBe('كىتاب');
  });

  it('folds Arabic presentation forms back to base letters', () => {
    // U+FEDF is the initial-form lam that appears in text extracted from older
    // PDFs; every downstream step expects the base letter.
    const presentation = 'ﻟﺎ';
    const normalized = normalize(presentation);
    expect(normalized).not.toContain('ﻟ');
    expect(normalized).toContain('ل');
  });

  it('removes zero-width and directional marks', () => {
    expect(normalize('ئۇيغۇر​تىل‏ى')).toBe('ئۇيغۇرتىلى');
  });

  it('converts Arabic-Indic digits to ASCII', () => {
    expect(normalize('١٢٣')).toBe('123');
    expect(normalize('۴۵۶')).toBe('456');
  });

  it('collapses runs of spaces without touching line structure', () => {
    expect(normalize('بىر    ئىككى')).toBe('بىر ئىككى');
    expect(normalize('بىر\n\n\n\nئىككى')).toBe('بىر\n\nئىككى');
  });

  it('removes space before punctuation', () => {
    expect(normalize('سالام ،')).toBe('سالام،');
  });

  it('can be asked to leave whitespace alone', () => {
    expect(normalize('بىر    ئىككى', { collapseWhitespace: false })).toBe('بىر    ئىككى');
  });

  it('does NOT guess at ambiguous characters', () => {
    // ه could be ھ or ە and ی could be ى or ي. Silently picking one would
    // corrupt text while appearing to fix it.
    expect(normalize('هىچ')).toContain('ه');
    expect(normalize('یاخشى')).toContain('ی');
  });

  it('is idempotent', () => {
    const messy = 'کــىتاب​  ١٢٣';
    expect(normalize(normalize(messy))).toBe(normalize(messy));
  });
});

describe('describeNormalization', () => {
  it('reports nothing for clean text', () => {
    expect(describeNormalization('ئۇيغۇر تىلى')).toEqual([]);
  });

  it('reports the encoding variants it would replace, with counts', () => {
    const changes = describeNormalization('کىتاب کۆز');
    const kaf = changes.find((c) => c.from === 'ک');
    expect(kaf).toBeDefined();
    expect(kaf.to).toBe('ك');
    expect(kaf.count).toBe(2);
  });

  it('reports zero-width removals', () => {
    const changes = describeNormalization('ئا​ب​ج');
    expect(changes.find((c) => c.type === 'zero-width').count).toBe(2);
  });

  it('reports presentation-form folding', () => {
    const changes = describeNormalization('ﻟﺎ');
    expect(changes.some((c) => c.type === 'presentation-forms')).toBe(true);
  });

  it('handles a non-string', () => {
    expect(describeNormalization(null)).toEqual([]);
  });
});

describe('findAmbiguousCharacters', () => {
  it('finds nothing in correct Uyghur', () => {
    expect(findAmbiguousCharacters('ئۇيغۇر تىلى')).toEqual([]);
  });

  it('finds Arabic heh and offers both readings', () => {
    const found = findAmbiguousCharacters('هىچ');
    expect(found).toHaveLength(1);
    expect(found[0].index).toBe(0);
    expect(found[0].candidates).toEqual(['ھ', 'ە']);
  });

  it('finds Farsi yeh and offers both readings', () => {
    const found = findAmbiguousCharacters('یاخشى');
    expect(found[0].candidates).toEqual(['ى', 'ي']);
  });

  it('finds every occurrence, in source order', () => {
    const found = findAmbiguousCharacters('هاه');
    expect(found.map((f) => f.index)).toEqual([0, 2]);
  });

  it('sorts mixed ambiguous characters by position', () => {
    const found = findAmbiguousCharacters('یاه');
    expect(found.map((f) => f.index)).toEqual([0, 2]);
  });

  it('explains why each is a problem', () => {
    expect(findAmbiguousCharacters('هىچ')[0].note).toMatch(/not a Uyghur letter/);
  });
});
