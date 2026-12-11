import { describe, expect, it } from 'vitest';
import { betterResult, letterCount, needsOriginalFallback } from '../fallback';

describe('letterCount', () => {
  it('counts letters in any script, not punctuation or digits', () => {
    expect(letterCount('ئۈچ ھۇرۇن.')).toBe(8);
    expect(letterCount(': ب ا / ® | 7')).toBe(2);
    expect(letterCount('')).toBe(0);
    expect(letterCount(undefined)).toBe(0);
  });
});

describe('needsOriginalFallback', () => {
  it('flags an empty or near-empty read', () => {
    expect(needsOriginalFallback({ text: '' })).toBe(true);
    expect(needsOriginalFallback({ text: '-\n\nهو »-جە ¦\n1\nى' })).toBe(true);
  });

  it('keeps a real page', () => {
    expect(needsOriginalFallback({ text: 'بورۇندا ئۈچ ھۈرۈن دوست ئىكەن. ئۇلار بىر-بىرىدىن ئەزمە' })).toBe(false);
  });
});

describe('betterResult', () => {
  const page = 'بورۇندا ئۈچ ھۈرۈن دوست ئىكەن. ئۇلار بىر-بىرىدىن ئەزمە ئىكەن.';

  it('takes the original when the processed read is empty', () => {
    expect(betterResult({ text: '', confidence: 95 }, { text: page, confidence: 81 })).toBe('original');
  });

  it('keeps the processed read when the original is noise', () => {
    expect(betterResult({ text: 'ئۈچ ھۇرۇن', confidence: 90 }, { text: 'ا ب ت ج د ر', confidence: 8 })).toBe('processed');
  });
});
