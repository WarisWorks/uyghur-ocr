import { describe, expect, it, vi } from 'vitest';
import {
  tokenize, uniqueWords, toBatches, checkWords, findIssues, replaceAll, ImlaError, MAX_BATCH_SIZE,
} from '../client';

function imlaResponse(words, misspelled = {}) {
  return {
    version: 'test',
    results: words.map((word) => ({
      word,
      normalized: word,
      correct: !(word in misspelled),
      source: word in misspelled ? 'dictionary' : 'explicit',
      suggestions: (misspelled[word] ?? []).map((w) => ({ word: w, source: 'dictionary', distance: 1, frequency: 10 })),
    })),
  };
}

function fakeFetch(misspelled = {}) {
  return vi.fn(async (_url, init) => {
    const { words } = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => imlaResponse(words, misspelled) };
  });
}

describe('tokenize', () => {
  it('finds Uyghur words with exact UTF-16 offsets', () => {
    const text = 'Page 1: ياخشى كىتاب، www.example.com/كىتاب';
    const tokens = tokenize(text);
    expect(tokens.map((t) => t.text)).toEqual(['ياخشى', 'كىتاب']);
    for (const token of tokens) expect(text.slice(token.start, token.end)).toBe(token.text);
  });

  it('keeps hyphen and apostrophe joined words together', () => {
    expect(tokenize('ئۆي-ئوچاق').map((t) => t.text)).toEqual(['ئۆي-ئوچاق']);
  });
});

describe('uniqueWords and toBatches', () => {
  it('deduplicates across pages', () => {
    expect(uniqueWords(['كىتاب ياخشى', 'كىتاب'])).toEqual(['كىتاب', 'ياخشى']);
  });

  it('never exceeds Imla\'s batch size', () => {
    const words = Array.from({ length: 300 }, (_, i) => `w${i}`);
    const batches = toBatches(words);
    expect(batches.every((b) => b.length <= MAX_BATCH_SIZE)).toBe(true);
    expect(batches.flat()).toEqual(words);
  });
});

describe('checkWords', () => {
  it('posts batches and maps results by normalized word', async () => {
    const fetchImpl = fakeFetch({ كىتاپ: ['كىتاب'] });
    const words = [...Array.from({ length: 200 }, (_, i) => `ب${'ا'.repeat(i % 5)}${i}`), 'كىتاپ'];
    const progress = vi.fn();
    const results = await checkWords(words, { fetchImpl, endpoint: 'https://imla.test/api/spellcheck', onProgress: progress });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://imla.test/api/spellcheck');
    expect(fetchImpl.mock.calls[0][1].headers['Content-Type']).toBe('application/json');
    expect(results.get('كىتاپ').correct).toBe(false);
    expect(results.get('كىتاپ').suggestions[0].word).toBe('كىتاب');
    expect(results.version).toBe('test');
    expect(progress).toHaveBeenLastCalledWith(words.length, words.length);
  });

  it('reports Imla\'s own error message', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: 'Dictionary unavailable' }) }));
    await expect(checkWords(['كىتاب'], { fetchImpl })).rejects.toMatchObject({ name: 'ImlaError', status: 503, message: 'Dictionary unavailable' });
  });

  it('explains a network failure', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
    await expect(checkWords(['كىتاب'], { fetchImpl })).rejects.toBeInstanceOf(ImlaError);
  });
});

describe('findIssues and replaceAll', () => {
  it('finds misspellings, skips ignored words, counts unchecked words', async () => {
    const text = 'كىتاپ ياخشى كىتاپ';
    const results = await checkWords(uniqueWords([text]), { fetchImpl: fakeFetch({ كىتاپ: ['كىتاب'] }) });
    const { issues, unchecked } = findIssues(`${text} يېڭى`, results);
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatchObject({ start: 0, end: 5, original: 'كىتاپ' });
    expect(unchecked).toBe(1);
    expect(findIssues(text, results, { ignored: new Set(['كىتاپ']) }).issues).toHaveLength(0);
  });

  it('replaces every occurrence and leaves the rest untouched', () => {
    const { text, count } = replaceAll('كىتاپ، ياخشى كىتاپ.', 'كىتاپ', 'كىتاب');
    expect(count).toBe(2);
    expect(text).toBe('كىتاب، ياخشى كىتاب.');
  });
});

describe('invisible characters inside OCR words', () => {
  it('keeps a word split by a zero-width non-joiner whole, and looks it up without it', () => {
    const text = 'مەن كە\u200Cراك.';
    const tokens = tokenize(text);
    expect(tokens.map((t) => t.normalized)).toEqual(['مەن', 'كەراك']);
    expect(tokens[1].text).toBe('كە\u200Cراك');
    const { text: fixed } = replaceAll(text, 'كەراك', 'كېرەك');
    expect(fixed).toBe('مەن كېرەك.');
  });

  it('does not swallow a trailing invisible after the word', () => {
    const tokens = tokenize('كىتاب\u200F ياخشى');
    expect(tokens.map((t) => t.text)).toEqual(['كىتاب', 'ياخشى']);
  });
});
