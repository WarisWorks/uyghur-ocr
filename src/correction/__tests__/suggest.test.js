import { describe, it, expect } from 'vitest';
import { editDistance, similarity } from '../distance';
import { Lexicon } from '../lexicon';
import { analyze, suggestFor, applyCorrections, applyTopSuggestions } from '../suggest';
import { substitutionCost, areConfusable, explainDifference } from '../confusions';
import { tokenize, applyEdits, isArabicScript, isNumeric } from '../tokenize';

/** A tiny fixed lexicon, so these tests do not depend on the seed list. */
const lexicon = new Lexicon(['كىتاب', 'مەكتەپ', 'ئۆي', 'ياخشى', 'ئۇيغۇر', 'تىل', 'بالا']);

describe('confusion model', () => {
  it('charges nothing to substitute a letter for itself', () => {
    expect(substitutionCost('ب', 'ب')).toBe(0);
  });

  it('charges little for letters differing only in dots', () => {
    // ب and پ share a skeleton; a lost dot turns one into the other.
    expect(substitutionCost('ب', 'پ')).toBeLessThan(0.5);
    expect(substitutionCost('ك', 'گ')).toBeLessThan(0.5);
    expect(substitutionCost('ۇ', 'ۆ')).toBeLessThan(0.5);
  });

  it('charges full price for unrelated letters', () => {
    expect(substitutionCost('ب', 'م')).toBe(1);
    expect(substitutionCost('ا', 'ش')).toBe(1);
  });

  it('is symmetric', () => {
    expect(substitutionCost('ب', 'پ')).toBe(substitutionCost('پ', 'ب'));
  });

  it('reports which pairs are confusable', () => {
    expect(areConfusable('ب', 'ت')).toBe(true);
    expect(areConfusable('ب', 'م')).toBe(false);
    expect(areConfusable('ب', 'ب')).toBe(false);
  });

  it('explains a single-letter difference', () => {
    const explanation = explainDifference('كىتاپ', 'كىتاب');
    expect(explanation).toMatchObject({ from: 'پ', to: 'ب' });
    expect(explanation.reason).toMatch(/dots/);
  });

  it('declines to explain a multi-letter difference', () => {
    expect(explainDifference('كىتاب', 'مەكتەپ')).toBeNull();
  });
});

describe('editDistance', () => {
  it('is zero for identical words', () => {
    expect(editDistance('كىتاب', 'كىتاب')).toBe(0);
  });

  it('costs less for a dot confusion than an unrelated substitution', () => {
    const dotError = editDistance('كىتاپ', 'كىتاب');
    const unrelated = editDistance('كىتام', 'كىتاب');
    expect(dotError).toBeLessThan(unrelated);
  });

  it('prices a transposition below two substitutions', () => {
    expect(editDistance('كتىاب', 'كىتاب')).toBeLessThan(2);
  });

  it('returns Infinity once the budget is exceeded', () => {
    expect(editDistance('كىتاب', 'مەكتەپخانا', 1)).toBe(Infinity);
  });

  it('handles empty strings', () => {
    expect(editDistance('', '')).toBe(0);
    expect(editDistance('كىتاب', '')).toBeGreaterThan(0);
    expect(editDistance('', 'كىتاب')).toBeGreaterThan(0);
  });

  it('is symmetric', () => {
    expect(editDistance('كىتاپ', 'كىتاب')).toBeCloseTo(editDistance('كىتاب', 'كىتاپ'), 6);
  });
});

describe('similarity', () => {
  it('is 1 for identical words', () => {
    expect(similarity('كىتاب', 'كىتاب', 0)).toBe(1);
  });

  it('penalises the same error more in a short word than a long one', () => {
    const shortWord = similarity('نان', 'نام', 1);
    const longWord = similarity('مەكتەپخانا', 'مەكتەپخانە', 1);
    expect(longWord).toBeGreaterThan(shortWord);
  });

  it('is 0 for an unreachable distance', () => {
    expect(similarity('a', 'b', Infinity)).toBe(0);
  });
});

describe('Lexicon', () => {
  it('reports exact membership', () => {
    expect(lexicon.has('كىتاب')).toBe(true);
    expect(lexicon.has('كىتاپ')).toBe(false);
  });

  it('recognises an inflected form via its stem', () => {
    const result = lexicon.analyze('كىتابلار');
    expect(result.known).toBe(true);
    expect(result.stem).toBe('كىتاب');
  });

  it('recognises a deeply inflected form', () => {
    expect(lexicon.analyze('كىتابلىرىمىزدىن').known).toBe(true);
  });

  it('does not recognise a word it has never seen', () => {
    expect(lexicon.analyze('قىزىلگۈل').known).toBe(false);
  });

  it('finds near neighbours ranked by distance', () => {
    const neighbours = lexicon.neighbours('كىتاپ');
    expect(neighbours[0].word).toBe('كىتاب');
    expect(neighbours[0].similarity).toBeGreaterThan(0.7);
  });

  it('finds nothing near an unrelated word', () => {
    expect(lexicon.neighbours('زۆھرەگۈل')).toEqual([]);
  });

  it('ignores duplicates and non-strings on construction', () => {
    const lex = new Lexicon(['ئا', 'ئا', null, undefined, 42, '  ']);
    expect(lex.size).toBe(1);
  });
});

describe('suggestFor', () => {
  it('suggests the correct word for a dot confusion', () => {
    const suggestions = suggestFor('كىتاپ', lexicon);
    expect(suggestions[0].text).toBe('كىتاب');
  });

  it('explains why the confusion happened', () => {
    expect(suggestFor('كىتاپ', lexicon)[0].reason).toMatch(/dots/);
  });

  it('corrects the stem while preserving the inflection', () => {
    // The whole point of pairing the lexicon with morphology: fixing كىتاپ
    // must not strip the plural off كىتاپلار.
    const suggestions = suggestFor('كىتاپلار', lexicon);
    expect(suggestions.map((s) => s.text)).toContain('كىتابلار');
  });

  it('never suggests the input itself', () => {
    expect(suggestFor('كىتاب', lexicon).map((s) => s.text)).not.toContain('كىتاب');
  });

  it('suggests nothing when nothing is close', () => {
    expect(suggestFor('زۆھرەگۈلنىڭ', lexicon)).toEqual([]);
  });

  it('caps the number of suggestions', () => {
    expect(suggestFor('كىتاپ', lexicon).length).toBeLessThanOrEqual(5);
  });
});

describe('analyze', () => {
  it('handles empty input', () => {
    expect(analyze('').issues).toEqual([]);
    expect(analyze(null).issues).toEqual([]);
    expect(analyze('   ').stats.words).toBe(0);
  });

  it('reports no issues for correct text', () => {
    expect(analyze('كىتاب ياخشى', { lexicon }).issues).toEqual([]);
  });

  it('counts known and unknown words', () => {
    const { stats } = analyze('كىتاب زۆھرەگۈل', { lexicon });
    expect(stats.words).toBe(2);
    expect(stats.known).toBe(1);
    expect(stats.unknown).toBe(1);
  });

  it('flags a misread word with the right span', () => {
    const text = 'بۇ كىتاپ ياخشى';
    const issue = analyze(text, { lexicon }).issues.find((i) => i.type === 'unknown-word');
    expect(text.slice(issue.start, issue.end)).toBe('كىتاپ');
    expect(issue.suggestions[0].text).toBe('كىتاب');
  });

  it('flags characters that are not Uyghur letters', () => {
    const issue = analyze('هىچ', { lexicon }).issues.find((i) => i.type === 'ambiguous-character');
    expect(issue.original).toBe('ه');
    expect(issue.suggestions.map((s) => s.text)).toEqual(['ھ', 'ە']);
  });

  it('stays silent about an unknown word with no plausible correction', () => {
    // Absence from a small seed lexicon is weak evidence. Reporting every
    // unrecognised word would bury the real errors in noise.
    const issues = analyze('زۆھرەگۈل', { lexicon }).issues;
    expect(issues.filter((i) => i.type === 'unknown-word')).toEqual([]);
  });

  it('ignores Latin text and numbers', () => {
    const { stats, issues } = analyze('hello 12345 ٣٤٥', { lexicon });
    expect(stats.words).toBe(0);
    expect(issues).toEqual([]);
  });

  it('reports issues in source order', () => {
    const starts = analyze('هىچ كىتاپ هەم', { lexicon }).issues.map((i) => i.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it('reports what normalisation would change without applying it', () => {
    const result = analyze('کىتاب', { lexicon });
    expect(result.text).toBe('کىتاب');           // untouched
    expect(result.normalized).toBe('كىتاب');      // available separately
    expect(result.normalizations.length).toBeGreaterThan(0);
  });

  it('does not flag a word that is only an encoding variant', () => {
    // کىتاب differs from كىتاب by code point alone; that is a normalisation
    // matter, not a spelling error.
    const issues = analyze('کىتاب', { lexicon }).issues.filter((i) => i.type === 'unknown-word');
    expect(issues).toEqual([]);
  });

  it('respects the issue cap', () => {
    const text = Array(300).fill('كىتاپ').join(' ');
    expect(analyze(text, { lexicon, maxIssues: 10 }).issues.length).toBeLessThanOrEqual(10);
  });
});

describe('applying corrections', () => {
  it('replaces exactly the given spans', () => {
    const text = 'بۇ كىتاپ ياخشى';
    const result = applyCorrections(text, [{ start: 3, end: 8, replacement: 'كىتاب' }]);
    expect(result).toBe('بۇ كىتاب ياخشى');
  });

  it('applies several edits without offsets drifting', () => {
    const text = 'كىتاپ ۋە كىتاپ';
    const result = applyCorrections(text, [
      { start: 0, end: 5, replacement: 'كىتاب' },
      { start: 9, end: 14, replacement: 'كىتاب' },
    ]);
    expect(result).toBe('كىتاب ۋە كىتاب');
  });

  it('handles replacements of differing length', () => {
    expect(applyCorrections('ab', [{ start: 0, end: 1, replacement: 'XYZ' }])).toBe('XYZb');
  });

  it('skips overlapping edits rather than corrupting the text', () => {
    // Edits are applied right-to-left, so the later span wins and the one that
    // overlaps it is dropped: 'abcdef' with [2,5) → 'Y' is 'ab' + 'Y' + 'f'.
    // Applying both would splice into already-rewritten text and garble it.
    const result = applyCorrections('abcdef', [
      { start: 0, end: 3, replacement: 'X' },
      { start: 2, end: 5, replacement: 'Y' },
    ]);
    expect(result).toBe('abYf');
    expect(result).not.toContain('X');
  });

  it('returns the text unchanged for no edits', () => {
    expect(applyCorrections('كىتاب', [])).toBe('كىتاب');
  });

  it('applies only ambiguous-character fixes by default', () => {
    // Those are certain — the source character is definitely not Uyghur.
    // Unknown-word suggestions rest on the seed lexicon and stay manual.
    const analysis = analyze('هىچ كىتاپ', { lexicon });
    const result = applyTopSuggestions(analysis);
    expect(result).toContain('ھىچ');
    expect(result).toContain('كىتاپ'); // the word suggestion was NOT applied
  });

  it('can be asked to apply word suggestions too', () => {
    const analysis = analyze('بۇ كىتاپ', { lexicon });
    const result = applyTopSuggestions(analysis, { types: ['unknown-word'], minSimilarity: 0.5 });
    expect(result).toBe('بۇ كىتاب');
  });
});

describe('tokenize', () => {
  it('preserves every character, so joining reproduces the input', () => {
    const text = 'بۇ  كىتاب،\nياخشى!';
    expect(tokenize(text).map((t) => t.text).join('')).toBe(text);
  });

  it('records accurate offsets', () => {
    const text = 'بۇ كىتاب';
    for (const token of tokenize(text)) {
      expect(text.slice(token.start, token.end)).toBe(token.text);
    }
  });

  it('separates words from punctuation', () => {
    const words = tokenize('كىتاب، ياخشى').filter((t) => t.isWord).map((t) => t.text);
    expect(words).toEqual(['كىتاب', 'ياخشى']);
  });

  it('handles empty input', () => {
    expect(tokenize('')).toEqual([]);
    expect(tokenize(null)).toEqual([]);
  });

  it('identifies script and numerics', () => {
    expect(isArabicScript('كىتاب')).toBe(true);
    expect(isArabicScript('hello')).toBe(false);
    expect(isNumeric('123')).toBe(true);
    expect(isNumeric('١٢٣')).toBe(true);
    expect(isNumeric('12a')).toBe(false);
  });
});

describe('applyEdits', () => {
  it('is a no-op for an empty edit list', () => {
    expect(applyEdits('abc', [])).toBe('abc');
  });

  it('applies edits given in any order', () => {
    const forwards = applyEdits('abcdef', [
      { start: 0, end: 1, replacement: 'X' },
      { start: 4, end: 5, replacement: 'Y' },
    ]);
    const backwards = applyEdits('abcdef', [
      { start: 4, end: 5, replacement: 'Y' },
      { start: 0, end: 1, replacement: 'X' },
    ]);
    expect(forwards).toBe('XbcdYf');
    expect(backwards).toBe(forwards);
  });
});
