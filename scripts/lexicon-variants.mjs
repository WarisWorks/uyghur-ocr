/**
 * Remove common misspellings from a word-frequency list.
 *
 * Wikipedia text has recurring rounded-vowel slips: ۇ for ۈ and و for ۆ (and
 * back), as in مۈمكىن for مۇمكىن or كوپ for كۆپ. These are exactly the
 * confusions Tesseract makes, so while they sit in the lexicon an OCR error
 * that produces one is accepted as a correct word.
 *
 * Rule: drop a word when swapping one rounded vowel (or flipping all of them)
 * gives a word that is at least RATIO times more frequent. A real word whose
 * swap is also a real word is usually not that lopsided (قول/قۇل, تۇز/تۈز), and
 * the few that are, are listed in PROTECTED below so a reader can check them.
 */

const SWAP = { 'ۇ': 'ۈ', 'ۈ': 'ۇ', 'و': 'ۆ', 'ۆ': 'و' };

export const DEFAULT_RATIO = 20;

/**
 * Genuine words that a rounded-vowel swap turns into a much commoner word.
 * `words` are protected exactly; `prefixes` protect a whole verb paradigm.
 */
export const PROTECTED = {
  words: new Set([
    'ئۇچ', // fly (vs ئۈچ three)
    'ئۆت', // pass; gall (vs ئوت fire)
    'تۆر', // place of honour; net (vs تور)
    'توت', // mulberry (vs تۆت four)
    'پۈت', // finish (vs پۇت foot)
  ]),
  prefixes: [
    'بۆل', // divide: بۆلۈپ، بۆلدى، بۆلىدۇ… (vs بول- be)
  ],
};

/** Words one rounded-vowel change away, plus the all-vowels flip. */
export function vowelVariants(word) {
  const out = new Set();
  for (let i = 0; i < word.length; i++) {
    const swapped = SWAP[word[i]];
    if (swapped) out.add(word.slice(0, i) + swapped + word.slice(i + 1));
  }
  out.add([...word].map((ch) => SWAP[ch] ?? ch).join(''));
  out.delete(word);
  return out;
}

function isProtected(word, protect) {
  return protect.words.has(word) || protect.prefixes.some((p) => word.startsWith(p));
}

/**
 * @param {Map<string, number>} counts  word → frequency
 * @param {{ratio?: number, protect?: {words: Set<string>, prefixes: string[]}}} [options]
 * @returns {{kept: Map<string, number>, dropped: Array<{word: string, count: number, preferred: string, preferredCount: number}>}}
 */
export function dropRareVowelVariants(counts, { ratio = DEFAULT_RATIO, protect = PROTECTED } = {}) {
  const kept = new Map();
  const dropped = [];
  for (const [word, count] of counts) {
    let preferred = null;
    let preferredCount = 0;
    for (const variant of vowelVariants(word)) {
      const n = counts.get(variant) ?? 0;
      if (n > preferredCount) {
        preferred = variant;
        preferredCount = n;
      }
    }
    if (preferred && preferredCount >= ratio * count && !isProtected(word, protect)) {
      dropped.push({ word, count, preferred, preferredCount });
    } else {
      kept.set(word, count);
    }
  }
  return { kept, dropped };
}
