import { describe, expect, it } from 'vitest';
import fixtures from './normalize.fixtures.json';
import { normalize, isClean, UYGHUR_LETTERS } from '../normalize';
import { tokenize } from '../tokenize';

describe('normalize: the same as the word-list script', () => {
  it.each(fixtures.map((f, i) => [i, f]))('fixture %i', (_, { input, expected }) => {
    expect(normalize(input)).toBe(expected);
  });

  it('has the 32 Uyghur letters plus the hamza carrier', () => {
    expect(UYGHUR_LETTERS.size).toBe(33);
  });

  it('tells clean words from ones with foreign letters', () => {
    expect(isClean('ئۇيغۇر')).toBe(true);
    expect(isClean('كىتابه')).toBe(false);
  });
});

describe('tokenize', () => {
  const text = 'بۇ 2026-يىلى، «ئۇيغۇر» OCR ۋە Уйғур!\nئىككىنچى  قۇر۔';

  it('gives the text back exactly when joined', () => {
    expect(tokenize(text).map((t) => t.text).join('')).toBe(text);
  });

  it('marks only Uyghur letter runs as words', () => {
    expect(tokenize(text).filter((t) => t.type === 'word').map((t) => t.text))
      .toEqual(['بۇ', 'يىلى', 'ئۇيغۇر', 'ۋە', 'ئىككىنچى', 'قۇر']);
  });

  it('keeps punctuation, digits, Latin, Cyrillic, spaces and line breaks as other text', () => {
    const others = tokenize(text).filter((t) => t.type === 'other').map((t) => t.text);
    expect(others).toContain(' 2026-');
    expect(others).toContain('، «');
    expect(others.join('')).toContain('OCR');
    expect(others.join('')).toContain('Уйғур!\n');
    expect(others.at(-1)).toBe('۔');
  });

  it('gives each token its offsets', () => {
    for (const t of tokenize(text)) expect(text.slice(t.start, t.end)).toBe(t.text);
  });
});
