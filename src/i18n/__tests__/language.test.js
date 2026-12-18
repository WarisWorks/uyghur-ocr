import { describe, expect, it } from 'vitest';
import { pick, applyLanguage, LANGUAGES } from '../language';

describe('pick', () => {
  it('takes the half for the language', () => {
    expect(pick({ ug: 'تىل', en: 'Language' }, 'ug')).toBe('تىل');
    expect(pick({ ug: 'تىل', en: 'Language' }, 'en')).toBe('Language');
  });
  it('falls back to English, then Uyghur, and passes plain strings through', () => {
    expect(pick({ en: 'Only English' }, 'ug')).toBe('Only English');
    expect(pick({ ug: 'پەقەت ئۇيغۇرچە' }, 'en')).toBe('پەقەت ئۇيغۇرچە');
    expect(pick('plain', 'ug')).toBe('plain');
    expect(pick(null, 'en')).toBe('');
  });
});

describe('applyLanguage', () => {
  it('sets the page language and direction', () => {
    const doc = { documentElement: {} };
    applyLanguage('ug', doc);
    expect(doc.documentElement).toEqual({ lang: 'ug', dir: 'rtl' });
    applyLanguage('en', doc);
    expect(doc.documentElement).toEqual({ lang: 'en', dir: 'ltr' });
    expect(LANGUAGES).toEqual(['ug', 'en']);
  });
});
