import { describe, it, expect } from 'vitest';
import {
  arabicToUly, ulyToArabic, arabicToCyrillic, cyrillicToArabic,
  convertScript, detectScript, scriptOf, SCRIPTS,
} from '../scriptConverter';

describe('arabicToUly', () => {
  it('drops the word-initial hamza carrier', () => {
    expect(arabicToUly('ئۇيغۇر', { capitalize: false })).toBe('uyghur');
    expect(arabicToUly('ئەدەبىيات', { capitalize: false })).toBe('edebiyat');
  });

  it('writes a medial hamza as an apostrophe', () => {
    expect(arabicToUly('سائەت', { capitalize: false })).toBe("sa'et");
    expect(arabicToUly('مەسئۇل', { capitalize: false })).toBe("mes'ul");
  });

  it('separates letter pairs that would otherwise read as a digraph', () => {
    // ن + گ is not ڭ
    expect(arabicToUly('مەنگۈ', { capitalize: false })).toBe("men'gü");
    // ڭ stays a single digraph
    expect(arabicToUly('مىڭ', { capitalize: false })).toBe('ming');
    // س + ھ is not ش
    expect(arabicToUly('ئىسھاق', { capitalize: false })).toBe("is'haq");
  });

  it('maps every special vowel', () => {
    expect(arabicToUly('ئۆي', { capitalize: false })).toBe('öy');
    expect(arabicToUly('كۈن', { capitalize: false })).toBe('kün');
    expect(arabicToUly('يېزىق', { capitalize: false })).toBe('yëziq');
  });

  it('capitalises sentence starts and converts punctuation', () => {
    expect(arabicToUly('ياخشىمۇسىز؟ رەھمەت.')).toBe('Yaxshimusiz? Rehmet.');
    expect(arabicToUly('بىر، ئىككى')).toBe('Bir, ikki');
  });

  it('leaves non-Uyghur text untouched', () => {
    expect(arabicToUly('OCR 2024', { capitalize: false })).toBe('OCR 2024');
  });
});

describe('ulyToArabic', () => {
  it('restores the hamza carrier on word-initial vowels', () => {
    expect(ulyToArabic('Uyghur')).toBe('ئۇيغۇر');
    expect(ulyToArabic('edebiyat')).toBe('ئەدەبىيات');
  });

  it('turns an apostrophe before a vowel into a hamza, and drops a separator', () => {
    expect(ulyToArabic("sa'et")).toBe('سائەت');
    expect(ulyToArabic("men'gü")).toBe('مەنگۈ');
    expect(ulyToArabic("is'haq")).toBe('ئىسھاق');
  });

  it('inserts a carrier between adjacent vowels', () => {
    expect(ulyToArabic('muellim')).toBe('مۇئەللىم');
  });

  it('reads digraphs as single letters', () => {
    expect(ulyToArabic('chay')).toBe('چاي');
    expect(ulyToArabic('ming')).toBe('مىڭ');
    expect(ulyToArabic('sherqiy türkistan')).toBe('شەرقىي تۈركىستان');
  });

  it('accepts é as an alternative spelling of ë', () => {
    expect(ulyToArabic('yéziq')).toBe(ulyToArabic('yëziq'));
  });

  it('converts punctuation', () => {
    expect(ulyToArabic('bir, ikki?')).toBe('بىر، ئىككى؟');
  });
});

describe('Cyrillic', () => {
  it('converts Arabic script to USY', () => {
    expect(arabicToCyrillic('ئۇيغۇر')).toBe('Уйғур');
    expect(arabicToCyrillic('سائەت', { capitalize: false })).toBe('саәт');
    expect(arabicToCyrillic('يېزىق', { capitalize: false })).toBe('йезиқ');
  });

  it('folds y+a and y+u into я and ю', () => {
    expect(arabicToCyrillic('ياخشى', { capitalize: false })).toBe('яхши');
    expect(arabicToCyrillic('يۇرت', { capitalize: false })).toBe('юрт');
  });

  it('converts USY back to Arabic script', () => {
    expect(cyrillicToArabic('Уйғур')).toBe('ئۇيغۇر');
    expect(cyrillicToArabic('саәт')).toBe('سائەت');
    expect(cyrillicToArabic('яхши')).toBe('ياخشى');
    expect(cyrillicToArabic('юрт')).toBe('يۇرت');
  });

  it('reads ъ as an explicit hamza', () => {
    expect(cyrillicToArabic('мәсъул')).toBe('مەسئۇل');
  });
});

describe('round trips', () => {
  const samples = [
    'ئۇيغۇر تىلى',
    'سائەت ئون',
    'مەنگۈ ئىسھاق',
    'ياخشىمۇسىز',
    'كىتاب ئوقۇش',
    'يېزىق ۋە مەدەنىيەت',
  ];

  it.each(samples)('UEY → ULY → UEY preserves %s', (text) => {
    expect(ulyToArabic(arabicToUly(text))).toBe(text);
  });

  it.each(samples)('UEY → USY → UEY preserves %s', (text) => {
    expect(cyrillicToArabic(arabicToCyrillic(text))).toBe(text);
  });
});

describe('detectScript / convertScript', () => {
  it('detects all three scripts', () => {
    expect(detectScript('ئۇيغۇر تىلى')).toBe('arabic');
    expect(detectScript('Uyghur tili')).toBe('latin');
    expect(detectScript('Уйғур тили')).toBe('cyrillic');
    expect(detectScript('123')).toBe('unknown');
    expect(scriptOf('Уйғур')).toBe('usy');
  });

  it('counts every letter, not just the first match', () => {
    // One Latin letter against many Arabic ones must read as Arabic.
    expect(detectScript('A ئۇيغۇر تىلى')).toBe('arabic');
  });

  it('converts between any pair through the Arabic pivot', () => {
    expect(convertScript('Уйғур тили', 'uly')).toBe('Uyghur tili');
    expect(convertScript('Uyghur tili', 'usy')).toBe('Уйғур тили');
    expect(convertScript('ئۇيغۇر', 'uey')).toBe('ئۇيغۇر');
  });

  it('exposes one entry per script', () => {
    expect(SCRIPTS.map((s) => s.id)).toEqual(['uey', 'uly', 'usy']);
  });
});
