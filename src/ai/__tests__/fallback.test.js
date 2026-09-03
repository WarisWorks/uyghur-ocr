import { describe, it, expect } from 'vitest';
import { shouldSuggestFallback, LOW_CONFIDENCE_THRESHOLD } from '../index.js';

const tesseract = (confidence, text = 'ئۇيغۇر') => ({ source: 'tesseract', confidence, text });

describe('shouldSuggestFallback', () => {
  it('suggests nothing without a result', () => {
    expect(shouldSuggestFallback(null)).toBe(false);
    expect(shouldSuggestFallback(undefined)).toBe(false);
  });

  it('suggests the fallback below the confidence threshold', () => {
    expect(shouldSuggestFallback(tesseract(LOW_CONFIDENCE_THRESHOLD - 1))).toBe(true);
    expect(shouldSuggestFallback(tesseract(40))).toBe(true);
  });

  it('stays quiet at or above the threshold', () => {
    expect(shouldSuggestFallback(tesseract(LOW_CONFIDENCE_THRESHOLD))).toBe(false);
    expect(shouldSuggestFallback(tesseract(95))).toBe(false);
  });

  it('suggests the fallback when recognition produced no text at all', () => {
    // High reported confidence on an empty result is meaningless, and this is
    // exactly the case where a second opinion is most useful.
    expect(shouldSuggestFallback({ source: 'tesseract', confidence: 99, text: '' })).toBe(true);
    expect(shouldSuggestFallback({ source: 'tesseract', confidence: 99, text: '   \n ' })).toBe(true);
  });

  it('never suggests escalating a result that already came from the fallback', () => {
    expect(shouldSuggestFallback({ source: 'anthropic', confidence: null, text: 'x' })).toBe(false);
    expect(shouldSuggestFallback({ source: 'openai', confidence: null, text: '' })).toBe(false);
  });

  it('handles a missing confidence without suggesting on a good result', () => {
    expect(shouldSuggestFallback({ source: 'tesseract', confidence: null, text: 'real text' })).toBe(false);
  });
});
