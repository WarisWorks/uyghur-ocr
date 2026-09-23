import { describe, it, expect, beforeEach } from 'vitest';
import { UserDictionary } from '../userDictionary';
import { Lexicon } from '../lexicon';
import { analyze, suggestFor } from '../suggest';

/** An in-memory Storage. */
function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

describe('UserDictionary', () => {
  let storage;
  let lexicon;
  let dictionary;

  beforeEach(() => {
    storage = memoryStorage();
    lexicon = new Lexicon(['كىتاب', 'مەكتەپ']);
    dictionary = new UserDictionary({ storage });
  });

  it('learns Uyghur words and ignores Latin, numbers and short fragments', () => {
    const added = dictionary.learn(['ئەدەبىيات', 'OCR', '2024', 'ۋ', '«ئانا»']);
    expect(added).toBe(2);
    expect(dictionary.has('ئەدەبىيات')).toBe(true);
    expect(dictionary.has('ئانا')).toBe(true);
    expect(dictionary.has('OCR')).toBe(false);
  });

  it('persists across instances', () => {
    dictionary.learn('ئەدەبىيات');
    const reloaded = new UserDictionary({ storage });
    expect(reloaded.list()).toEqual(['ئەدەبىيات']);
  });

  it('orders words by how often they were confirmed', () => {
    dictionary.learn('بىر');
    dictionary.learn('ئىككى');
    dictionary.learn('ئىككى');
    expect(dictionary.list()[0]).toBe('ئىككى');
    expect(dictionary.export()).toBe('ئىككى\nبىر');
  });

  it('stops a learned word from being flagged', () => {
    // كىتاپ is one dot away from كىتاب, so it is flagged at first.
    expect(analyze('كىتاپ', { lexicon }).issues).toHaveLength(1);
    dictionary.learn('كىتاپ');
    dictionary.apply(lexicon);
    expect(analyze('كىتاپ', { lexicon }).issues).toHaveLength(0);
  });

  it('ranks a learned word ahead of an equally close seed word', () => {
    // Both candidates are one dot-confusion away from the query.
    const lex = new Lexicon(['كىتاب', 'كىتات']);
    const before = suggestFor('كىتاپ', lex).map((s) => s.text);
    const learned = before[1];
    dictionary.learn(learned);
    dictionary.apply(lex);
    const after = suggestFor('كىتاپ', lex);
    expect(after[0].text).toBe(learned);
    expect(after[0].preferred).toBe(true);
  });

  it('forgets words without removing seed entries', () => {
    dictionary.learn(['كىتاب', 'ئەدەبىيات']);
    dictionary.apply(lexicon);
    expect(lexicon.has('ئەدەبىيات')).toBe(true);

    dictionary.forget('ئەدەبىيات');
    dictionary.forget('كىتاب');
    // `forget` acts on the default lexicon; exercise the same path explicitly.
    dictionary.unapply(['ئەدەبىيات', 'كىتاب'], lexicon);
    expect(lexicon.has('ئەدەبىيات')).toBe(false);
    expect(lexicon.has('كىتاب')).toBe(true);
    expect(lexicon.isPreferred('كىتاب')).toBe(false);
  });

  it('clears everything and notifies subscribers', () => {
    let calls = 0;
    const unsubscribe = dictionary.subscribe(() => { calls++; });
    dictionary.learn('ئەدەبىيات');
    dictionary.clear();
    unsubscribe();
    dictionary.learn('بىر');
    expect(calls).toBe(2);
    expect(new UserDictionary({ storage }).list()).toEqual(['بىر']);
  });
});
