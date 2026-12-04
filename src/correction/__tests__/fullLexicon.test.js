import { afterEach, describe, expect, it, vi } from 'vitest';
import { editDistance, similarity } from '../distance';
import { indelCost, substitutionCost, CONFUSION_GROUPS, SKELETON_CLASS } from '../confusions';
import { Lexicon, getLexicon, resetLexicon } from '../lexicon';
import { ensureFullLexicon, parseLexiconTsv, resetFullLexicon } from '../lexiconLoader';
import { analyze, suggestFor } from '../suggest';

/** The original allocation-per-call implementation, kept as the oracle. */
function referenceDistance(a, b, maxCost = Infinity) {
  if (a === b) return 0;
  const all = (w) => [...w].reduce((s, c) => s + indelCost(c), 0);
  if (!a.length) return all(b);
  if (!b.length) return all(a);
  if (Math.abs(a.length - b.length) * 0.3 > maxCost) return Infinity;
  const n = a.length;
  const m = b.length;
  let twoAgo = new Float64Array(m + 1);
  let prev = new Float64Array(m + 1);
  let cur = new Float64Array(m + 1);
  for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + indelCost(b[j - 1]);
  for (let i = 1; i <= n; i++) {
    cur[0] = prev[0] + indelCost(a[i - 1]);
    let rowMin = cur[0];
    for (let j = 1; j <= m; j++) {
      let best = Math.min(
        prev[j] + indelCost(a[i - 1]),
        cur[j - 1] + indelCost(b[j - 1]),
        prev[j - 1] + substitutionCost(a[i - 1], b[j - 1]),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, twoAgo[j - 2] + 0.8);
      cur[j] = best;
      if (best < rowMin) rowMin = best;
    }
    if (rowMin > maxCost) return Infinity;
    [twoAgo, prev, cur] = [prev, cur, twoAgo];
  }
  return prev[m];
}

const LETTERS = [...'ابپتجچخدرزژسشغفقكگڭلمنھوۇۆۈۋېىيەئ'];

/** Deterministic PRNG so failures are reproducible. */
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
}

/** Perturb a word the way OCR does: confusable swaps, drops, insertions. */
function perturb(word, rand) {
  const chars = [...word];
  const edits = 1 + Math.floor(rand() * 3);
  for (let e = 0; e < edits; e++) {
    const i = Math.floor(rand() * chars.length);
    const r = rand();
    if (r < 0.5) {
      const group = CONFUSION_GROUPS.find((g) => g.letters.includes(chars[i]));
      chars[i] = group ? group.letters[Math.floor(rand() * group.letters.length)] : LETTERS[Math.floor(rand() * LETTERS.length)];
    } else if (r < 0.75 && chars.length > 2) {
      chars.splice(i, 1);
    } else {
      chars.splice(i, 0, LETTERS[Math.floor(rand() * LETTERS.length)]);
    }
  }
  return chars.join('');
}

function randomWord(rand) {
  const len = 3 + Math.floor(rand() * 8);
  return Array.from({ length: len }, () => LETTERS[Math.floor(rand() * LETTERS.length)]).join('');
}

describe('optimised editDistance', () => {
  it('matches the reference implementation exactly, with and without a budget', () => {
    const rand = rng(7);
    for (let t = 0; t < 3000; t++) {
      const a = randomWord(rand);
      const b = rand() < 0.6 ? perturb(a, rand) : randomWord(rand);
      expect(editDistance(a, b)).toBe(referenceDistance(a, b));
      expect(editDistance(a, b, 1.2)).toBe(referenceDistance(a, b, 1.2));
    }
  });

  it('handles characters outside the Arabic block', () => {
    expect(editDistance('abc', 'abd')).toBe(referenceDistance('abc', 'abd'));
    expect(editDistance('كىتاب', 'kitab')).toBe(referenceDistance('كىتاب', 'kitab'));
  });
});

describe('skeleton classes', () => {
  it('keep every cheap substitution inside one class', () => {
    for (const { letters } of CONFUSION_GROUPS) {
      const classes = new Set(letters.map((l) => SKELETON_CLASS.get(l)));
      expect(classes.size).toBe(1);
    }
  });
});

describe('Lexicon.neighbours with the lower-bound filter', () => {
  it('returns exactly what a brute-force scan returns', () => {
    const rand = rng(11);
    const vocabulary = Array.from({ length: 3000 }, () => randomWord(rand));
    const lexicon = new Lexicon(vocabulary);

    for (let t = 0; t < 150; t++) {
      const query = perturb(vocabulary[Math.floor(rand() * vocabulary.length)], rand);
      const brute = vocabulary
        .filter((w, i, all) => all.indexOf(w) === i)
        .map((w) => ({ word: w, distance: referenceDistance(query, w, 1.2) }))
        .filter((x) => x.distance <= 1.2)
        .sort((a, b) => a.distance - b.distance || a.word.localeCompare(b.word))
        .slice(0, 5)
        .map((x) => ({ ...x, similarity: similarity(query, x.word, x.distance) }));
      expect(lexicon.neighbours(query)).toEqual(brute);
    }
  });

  it('breaks distance ties by corpus frequency', () => {
    // كىتاپ is one cheap substitution from both كىتاب and كىتان.
    const plain = new Lexicon(['كىتان', 'كىتاب']);
    expect(plain.neighbours('كىتاپ')[0].word).toBe('كىتاب'); // alphabetical
    const weighted = new Lexicon(['كىتان', 'كىتاب'], { frequencies: new Map([['كىتان', 500], ['كىتاب', 3]]) });
    expect(weighted.neighbours('كىتاپ')[0].word).toBe('كىتان');
  });

  it('reports commonness on a 0..1 log scale', () => {
    const lexicon = new Lexicon(['a', 'b', 'c'], { frequencies: { a: 1000, b: 10 } });
    expect(lexicon.commonness('a')).toBe(1);
    expect(lexicon.commonness('b')).toBeGreaterThan(0);
    expect(lexicon.commonness('b')).toBeLessThan(0.5);
    expect(lexicon.commonness('c')).toBe(0);
  });
});

describe('parseLexiconTsv', () => {
  it('reads counts, plain lists and skips comments/blank lines', () => {
    const { words, frequencies } = parseLexiconTsv('# header\nۋە\t61536\nبىر\t46631\n\nيېڭى\n');
    expect(words).toEqual(['ۋە', 'بىر', 'يېڭى']);
    expect(frequencies.get('ۋە')).toBe(61536);
    expect(frequencies.has('يېڭى')).toBe(false);
  });
});

describe('ensureFullLexicon', () => {
  afterEach(() => {
    resetFullLexicon();
    resetLexicon();
    vi.restoreAllMocks();
  });

  it('fetches once, activates the list and keeps the seed', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, text: async () => 'تەتقىقات\t40\nكىتابخانا\t12\n' }));
    const [a, b] = await Promise.all([ensureFullLexicon({ fetchImpl }), ensureFullLexicon({ fetchImpl })]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(getLexicon()).toBe(a);
    expect(a.has('تەتقىقات')).toBe(true);
    expect(a.has('مەن')).toBe(true); // seed retained
    expect(analyze('تەتقىقاد').issues[0].suggestions[0].text).toBe('تەتقىقات');
  });

  it('falls back to the seed lexicon when the fetch fails, and can retry', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const seed = getLexicon();
    const failing = vi.fn(async () => ({ ok: false, status: 404 }));
    expect(await ensureFullLexicon({ fetchImpl: failing })).toBeNull();
    expect(getLexicon()).toBe(seed);

    const working = vi.fn(async () => ({ ok: true, text: async () => 'سۆز\t5\n' }));
    expect((await ensureFullLexicon({ fetchImpl: working })).has('سۆز')).toBe(true);
  });

  it('ranks the more common of two equally close suggestions first', () => {
    const lexicon = new Lexicon(['كىتان', 'كىتاب'], { frequencies: new Map([['كىتاب', 900], ['كىتان', 2]]) });
    expect(suggestFor('كىتاپ', lexicon)[0].text).toBe('كىتاب');
  });
});

describe('OCR comma artefact', () => {
  it('suggests ، for › without applying it', () => {
    const issue = analyze('بولوپ › بۇ').issues.find((i) => i.type === 'ambiguous-character');
    expect(issue.original).toBe('›');
    expect(issue.suggestions[0].text).toBe('،');
  });
});

describe('harmony in lookups', () => {
  it('does not accept a disharmonic suffix on a known stem', () => {
    const lexicon = new Lexicon(['دوست']);
    expect(lexicon.analyze('دوستۇم').known).toBe(true);
    expect(lexicon.analyze('دوستۈم').known).toBe(false);
  });
});

describe('verb forms and particles in lookups', () => {
  const lexicon = new Lexicon(['ئىزدەيدۇ', 'يارىمايدۇ', 'ئىشىنىپ', 'قىلغان']);

  it('accepts second-person and evidential forms of known verbs', () => {
    expect(lexicon.analyze('ئىزدەيسىز').known).toBe(true);
    expect(lexicon.analyze('يارىمايدىكەن').known).toBe(true);
  });

  it('accepts a known word carrying a particle', () => {
    expect(lexicon.analyze('ئىشىنىپلا').known).toBe(true);
    expect(lexicon.analyze('قىلغاندىلا').known).toBe(true);
  });

  it('still rejects unknown roots', () => {
    expect(lexicon.analyze('ئىزدۆيسىز').known).toBe(false);
    expect(lexicon.analyze('ئىشىنىتلا').known).toBe(false);
  });
});

describe('vowel raising in lookups', () => {
  const lexicon = new Lexicon(['مەسىلە', 'قەدىرلەش']);

  it('accepts suffixed forms whose stem vowel was raised', () => {
    expect(lexicon.analyze('مەسىلىسى').known).toBe(true);
    expect(lexicon.analyze('قەدىرلىدى').known).toBe(true);
  });
});

describe('shadowed forms', () => {
  const frequencies = new Map([['ئۇنىڭ', 11695], ['ئۈن', 40], ['گۇ', 20], ['ئەمما', 4446], ['كەم', 500], ['كىتاب', 900]]);
  const lexicon = new Lexicon(frequencies.keys(), { frequencies });

  it('flags a suffixed form that is one OCR slip from a very common word', () => {
    expect(lexicon.analyze('ئۈنىڭ')).toMatchObject({ known: false, shadow: 'ئۇنىڭ' });
  });

  it('undoes a word-initial ئ read as گ or ك', () => {
    expect(lexicon.analyze('گۇنىڭ')).toMatchObject({ known: false, shadow: 'ئۇنىڭ' });
    // كەم + م + ا is also ungrammatical (bare م after a consonant).
    expect(lexicon.analyze('كەمما').known).toBe(false);
    expect(suggestFor('كەمما', lexicon)[0]?.text).toBe('ئەمما');
  });

  it('keeps ordinary inflected forms', () => {
    expect(lexicon.analyze('كىتابلار').known).toBe(true);
  });

  it('suggests the common word', () => {
    expect(suggestFor('گۇنىڭ', lexicon)[0]?.text).toBe('ئۇنىڭ');
  });
});

describe('suggestion ranking for common OCR slips', () => {
  const frequencies = new Map([
    ['تۇرۇپ', 3646], ['تۈزۈپ', 400], ['يۈرۈپ', 542], ['ئۇنىڭ', 11695], ['ئىراق', 900], ['بىراق', 800],
    ['يىراق', 700], ['قۇرال', 600], ['قورال', 300], ['ئورۇنلاشتۇرۇش', 200], ['ئورۇنلاشتۇرىدۇ', 100],
  ]);
  const lexicon = new Lexicon(frequencies.keys(), { frequencies });

  it('prefers a vowel-mark slip over a consonant change', () => {
    expect(suggestFor('تۈرۈپ', lexicon)[0]?.text).toBe('تۇرۇپ');
  });

  it('repairs a word-initial ئ read as گ', () => {
    expect(suggestFor('گىراق', lexicon)[0]?.text).toBe('ئىراق');
  });

  it('reads Arabic ؤ as ۇ', () => {
    expect(suggestFor('قؤرال', lexicon)[0]?.text).toBe('قۇرال');
  });

  it('finds inflected forms the lexicon never saw whole', () => {
    expect(suggestFor('ئورۈنلاشتۇرۇڭ', lexicon).map((s) => s.text)).toContain('ئورۇنلاشتۇرۇڭ');
  });

  it('does not offer rebuilt forms the lexicon cannot recognise', () => {
    expect(suggestFor('ئورۈنلاشتۇرۇڭ', lexicon).map((s) => s.text)).not.toContain('ئورۇنلاشتۇرۇشڭ');
  });
});
