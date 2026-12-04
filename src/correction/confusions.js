/**
 * OCR confusion model for the Uyghur Arabic script.
 *
 * A plain edit distance treats every substitution as equally likely, which is
 * wrong for this script and wrong in a way that matters. In Arabic script most
 * letters are built from a small number of shared skeletons distinguished only
 * by dots: ب پ ت ن ي are one skeleton with different dotting, as are ج چ خ,
 * and ر ز ژ. An OCR engine that loses or invents a dot produces a different
 * letter, and that is by far the most common error on this material.
 *
 * Weighting those substitutions cheaply — and unrelated ones at full cost —
 * means the top suggestion for a misread word is usually the intended word,
 * rather than an unrelated word that happens to be one generic edit away.
 */

/**
 * Groups of letters that share a skeleton or a diacritic position and are
 * therefore mutually confusable. Each group carries the cost of substituting
 * one member for another.
 *
 * @type {Array<{letters: string[], cost: number, reason: string}>}
 */
export const CONFUSION_GROUPS = [
  {
    // The "tooth" skeleton: identical body, distinguished only by dots above
    // or below. The single largest source of OCR error in Uyghur.
    letters: ['ب', 'پ', 'ت', 'ن', 'ي', 'ى', 'ئ'],
    cost: 0.3,
    reason: 'shared tooth skeleton, differing only in dots',
  },
  {
    letters: ['ج', 'چ', 'خ'],
    cost: 0.3,
    reason: 'shared body, differing in dots',
  },
  {
    letters: ['ر', 'ز', 'ژ'],
    cost: 0.3,
    reason: 'shared body, differing in dots',
  },
  {
    letters: ['س', 'ش'],
    cost: 0.3,
    reason: 'shared body, differing in dots',
  },
  {
    letters: ['ف', 'ق'],
    cost: 0.4,
    reason: 'similar body, differing in dots',
  },
  {
    letters: ['ك', 'گ', 'ڭ'],
    cost: 0.3,
    reason: 'shared kaf skeleton, differing in stroke and dots',
  },
  {
    // Diacritics above waw. Frequently lost on low-resolution scans, which
    // collapses four distinct vowels into one.
    letters: ['و', 'ۇ', 'ۆ', 'ۈ', 'ۋ', 'ؤ'],
    cost: 0.3,
    reason: 'waw with differing diacritics',
  },
  {
    // The commonest single slip in Tesseract's Uyghur output: the two dots of
    // ۈ/ۆ lost or added. Cheaper than a consonant's dots, so تۈرۈپ ranks تۇرۇپ
    // (vowel marks only) above تۈزۈپ (a consonant changed). Arabic ؤ is read
    // for ۇ in the same way.
    letters: ['ۇ', 'ۈ'],
    cost: 0.15,
    reason: 'rounded vowels differing only in their dots',
  },
  {
    letters: ['و', 'ۆ'],
    cost: 0.15,
    reason: 'rounded vowels differing only in their dots',
  },
  {
    letters: ['ؤ', 'ۇ'],
    cost: 0.15,
    reason: 'Arabic waw with hamza read for ۇ',
  },
  {
    letters: ['ې', 'ى', 'ي'],
    cost: 0.35,
    reason: 'yeh-family vowels and glide',
  },
  {
    letters: ['ھ', 'ە'],
    cost: 0.4,
    reason: 'heh-family letters with similar contours',
  },
  {
    letters: ['غ', 'ع', 'خ'],
    cost: 0.4,
    reason: 'ain-family bodies, differing in dots',
  },
  {
    letters: ['د', 'ر'],
    cost: 0.5,
    reason: 'short descender bodies',
  },
  {
    letters: ['ا', 'ل'],
    cost: 0.6,
    reason: 'bare vertical strokes',
  },
];

/**
 * Substitution cost lookup, built once from the groups above.
 * @type {Map<string, number>}
 */
const substitutionCosts = buildCostTable();

function buildCostTable() {
  const table = new Map();
  for (const group of CONFUSION_GROUPS) {
    for (const a of group.letters) {
      for (const b of group.letters) {
        if (a === b) continue;
        const key = `${a} ${b}`;
        // A pair appearing in several groups takes the lowest (most forgiving)
        // cost, since any one of those relationships makes the confusion likely.
        const existing = table.get(key);
        if (existing === undefined || group.cost < existing) table.set(key, group.cost);
      }
    }
  }
  return table;
}

/**
 * Combining marks that OCR adds or drops far more readily than whole letters.
 * Written as escapes because they are invisible on their own in an editor.
 */
const COMBINING_MARKS = new Set([
  'ٔ', // hamza above
  'ٕ', // hamza below
  'ً', 'ٌ', 'ٍ', // tanween
  'َ', 'ُ', 'ِ', // short vowels
  'ّ', 'ْ', // shadda, sukun
]);

/**
 * Cost of substituting `b` for `a`. 0 when identical, 1 when unrelated.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function substitutionCost(a, b) {
  if (a === b) return 0;
  return substitutionCosts.get(`${a} ${b}`) ?? 1;
}

/**
 * Cost of inserting or deleting a character.
 *
 * The hamza carrier and combining marks are dropped and spuriously added far
 * more often than full letters, so they cost less to insert or delete.
 *
 * @param {string} char
 * @returns {number}
 */
export function indelCost(char) {
  if (char === 'ئ') return 0.5;
  if (COMBINING_MARKS.has(char)) return 0.3;
  return 1;
}

/**
 * Whether two letters are considered confusable at all.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function areConfusable(a, b) {
  return a !== b && substitutionCosts.has(`${a} ${b}`);
}

/**
 * Describe why two words might have been confused, for display next to a
 * suggestion. Returns null when the difference is not a single substitution.
 *
 * @param {string} a
 * @param {string} b
 * @returns {{from: string, to: string, reason: string} | null}
 */
export function explainDifference(a, b) {
  if (a.length !== b.length) return null;

  let diffIndex = -1;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (diffIndex !== -1) return null; // more than one difference
    diffIndex = i;
  }
  if (diffIndex === -1) return null;

  const from = a[diffIndex];
  const to = b[diffIndex];
  const group = CONFUSION_GROUPS.find((g) => g.letters.includes(from) && g.letters.includes(to));
  return group ? { from, to, reason: group.reason } : null;
}

/**
 * Skeleton classes: the confusion groups merged wherever they share a letter,
 * so that every cheap substitution stays inside one class. Used to bound edit
 * distance from below without running it (see `skeletonLowerBound`).
 *
 * @type {Map<string, number>} letter → class index
 */
export const SKELETON_CLASS = (() => {
  const parent = new Map();
  const find = (x) => {
    while (parent.get(x) !== x) x = parent.get(x);
    return x;
  };
  for (const { letters } of CONFUSION_GROUPS) {
    for (const l of letters) if (!parent.has(l)) parent.set(l, l);
    for (const l of letters.slice(1)) parent.set(find(l), find(letters[0]));
  }
  const ids = new Map();
  const classes = new Map();
  for (const l of parent.keys()) {
    const root = find(l);
    if (!ids.has(root)) ids.set(root, ids.size);
    classes.set(l, ids.get(root));
  }
  return classes;
})();

/** Number of skeleton classes, plus one shared bucket for every other letter. */
export const SKELETON_CLASS_COUNT = Math.max(-1, ...SKELETON_CLASS.values()) + 1;

