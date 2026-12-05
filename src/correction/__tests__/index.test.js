import { describe, it, expect, afterEach } from 'vitest';
import * as correction from '../index';
import { userDictionary, USER_DICTIONARY_KEY, getLexicon, loadLexicon, resetLexicon, analyze } from '../index';

describe('correction adapter over @uyghurcommunity/spell', () => {
  afterEach(() => {
    userDictionary.forget('توختىنياز');
    resetLexicon();
  });

  it('exposes everything the app and bench import', () => {
    for (const name of ['analyze', 'normalize', 'applyCorrections', 'ensureFullLexicon', 'getLexicon', 'loadLexicon', 'resetLexicon', 'parseLexiconTsv', 'words', 'userDictionary', 'recorder', 'CorrectionRecorder']) {
      expect(correction[name], name).toBeDefined();
    }
  });

  it('keeps the personal dictionary under the original storage key', () => {
    expect(USER_DICTIONARY_KEY).toBe('uyghur-ocr:user-dictionary');
    expect(userDictionary.storageKey).toBe(USER_DICTIONARY_KEY);
  });

  it('applies learned words to the default lexicon, including after it is rebuilt', () => {
    resetLexicon();
    expect(getLexicon().has('توختىنياز')).toBe(false);
    userDictionary.learn('توختىنياز');
    expect(getLexicon().has('توختىنياز')).toBe(true);
    expect(analyze('توختىنياز').issues.filter((i) => i.type === 'unknown-word')).toEqual([]);

    loadLexicon(['سۆز'], { name: 'rebuilt' });
    expect(getLexicon().name).toBe('rebuilt');
    expect(getLexicon().has('توختىنياز')).toBe(true);

    userDictionary.forget('توختىنياز');
    expect(getLexicon().has('توختىنياز')).toBe(false);
  });
});
