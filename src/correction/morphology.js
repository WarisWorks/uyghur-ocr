/**
 * Uyghur suffix segmentation.
 *
 * Uyghur is agglutinative: a noun stem takes plural, then possessive, then case
 * suffixes, and a single stem can surface in dozens of inflected forms. A flat
 * word list is therefore close to useless on its own — كىتاب (book) also appears
 * as كىتابلار, كىتابىم, كىتابلىرىمىزدىن and many more, none of which a list of
 * roots would contain.
 *
 * Stripping suffixes before lexicon lookup is what makes a modest root list
 * cover real text. This module does not attempt full morphological analysis; it
 * peels recognised suffixes off the end of a word in the documented order and
 * reports the candidate stems that remain.
 *
 * Suffix order (stem → plural → possessive → case) and the harmony variants are
 * from the Uyghur grammar references listed in `docs/uyghur-references.md`.
 *
 * Vowel harmony means most suffixes have a back and a front form, and several
 * also have voiced/voiceless variants after a voiceless consonant. Both are
 * listed explicitly rather than derived, because deriving them correctly needs
 * the stem's vowel inventory, and listing them is auditable by a reader who
 * speaks the language.
 */

/**
 * Case suffixes, outermost in the noun.
 * @type {Array<{suffixes: string[], label: string}>}
 */
export const CASE_SUFFIXES = [
  { suffixes: ['نىڭ', 'نڭ'], label: 'genitive' },
  { suffixes: ['نى'], label: 'accusative' },
  { suffixes: ['غا', 'قا', 'گە', 'كە', 'ا', 'ە'], label: 'dative' },
  { suffixes: ['دا', 'تا', 'دە', 'تە'], label: 'locative' },
  { suffixes: ['دىن', 'تىن'], label: 'ablative' },
  { suffixes: ['دەك', 'تەك'], label: 'similitude' },
  { suffixes: ['چە'], label: 'equative' },
];

/**
 * Possessive suffixes, between plural and case.
 * @type {Array<{suffixes: string[], label: string}>}
 */
export const POSSESSIVE_SUFFIXES = [
  { suffixes: ['ىمىز', 'ىمىز', 'مىز', 'ۇمىز', 'ۈمىز'], label: '1pl' },
  { suffixes: ['ىڭلار', 'ىڭلەر', 'ڭلار', 'ڭلەر'], label: '2pl' },
  { suffixes: ['ىڭىز', 'ڭىز', 'ۇڭىز', 'ۈڭىز'], label: '2sg-formal' },
  { suffixes: ['ىم', 'م', 'ۇم', 'ۈم'], label: '1sg' },
  { suffixes: ['ىڭ', 'ڭ', 'ۇڭ', 'ۈڭ'], label: '2sg' },
  { suffixes: ['لىرى', 'سى', 'ى', 'ئى'], label: '3rd' },
];

/**
 * Plural suffixes, innermost of the three.
 * @type {Array<{suffixes: string[], label: string}>}
 */
export const PLURAL_SUFFIXES = [
  { suffixes: ['لار', 'لەر', 'لىر'], label: 'plural' },
];

/**
 * A small set of highly productive derivational suffixes. Kept separate from
 * inflection because they build new stems rather than inflecting one, so a
 * result that needs them is a weaker match.
 * @type {Array<{suffixes: string[], label: string}>}
 */
export const DERIVATIONAL_SUFFIXES = [
  { suffixes: ['چى', 'چى'], label: 'agent' },
  { suffixes: ['لىق', 'لىك', 'لۇق', 'لۈك'], label: 'adjectival' },
  { suffixes: ['سىز', 'سىز'], label: 'privative' },
  { suffixes: ['داش', 'تاش'], label: 'associative' },
  { suffixes: ['گەن', 'قان', 'كەن', 'غان'], label: 'participle' },
  { suffixes: ['ىش', 'ش'], label: 'verbal-noun' },
  { suffixes: ['ماق', 'مەك'], label: 'infinitive' },
];

/** The inflectional layers, outermost first — the order suffixes are peeled. */
const LAYERS = [
  { name: 'case', groups: CASE_SUFFIXES },
  { name: 'possessive', groups: POSSESSIVE_SUFFIXES },
  { name: 'plural', groups: PLURAL_SUFFIXES },
];

/** Stems shorter than this are not plausible Uyghur roots. */
const MIN_STEM_LENGTH = 2;

/**
 * @typedef {object} Segmentation
 * @property {string} stem            the candidate root
 * @property {Array<{suffix: string, label: string, layer: string}>} suffixes
 *   peeled outermost-first
 * @property {number} depth           how many suffixes were removed
 */

/**
 * Produce every plausible stem for a word by peeling inflectional suffixes.
 *
 * The full word is always the first candidate, since an uninflected word is the
 * commonest case and should be checked before any analysis is attempted.
 *
 * @param {string} word
 * @param {{includeDerivational?: boolean, maxDepth?: number}} [options]
 * @returns {Segmentation[]} ordered by increasing depth (shallowest first)
 */
export function segment(word, { includeDerivational = true, maxDepth = 4 } = {}) {
  if (typeof word !== 'string' || word.length < MIN_STEM_LENGTH) {
    return word ? [{ stem: word, suffixes: [], depth: 0 }] : [];
  }

  /** @type {Map<string, Segmentation>} */
  const seen = new Map();
  const results = [];

  const record = (segmentation) => {
    // The same stem can be reached by more than one path; keep the shallowest,
    // which is the analysis a reader would give.
    const key = segmentation.stem;
    const existing = seen.get(key);
    if (existing && existing.depth <= segmentation.depth) return;
    if (existing) {
      results.splice(results.indexOf(existing), 1);
    }
    seen.set(key, segmentation);
    results.push(segmentation);
  };

  record({ stem: word, suffixes: [], depth: 0 });

  /**
   * Peel from `layerIndex` outward. Each layer may be skipped, because a word
   * need not carry every layer.
   */
  const walk = (current, layerIndex, suffixes) => {
    if (suffixes.length >= maxDepth) return;

    for (let i = layerIndex; i < LAYERS.length; i++) {
      const layer = LAYERS[i];
      for (const group of layer.groups) {
        for (const suffix of group.suffixes) {
          if (!current.endsWith(suffix)) continue;
          const stem = current.slice(0, current.length - suffix.length);
          if (stem.length < MIN_STEM_LENGTH) continue;

          const next = [...suffixes, { suffix, label: group.label, layer: layer.name }];
          record({ stem, suffixes: next, depth: next.length });
          // Continue with the next layer inward, never the same one again.
          walk(stem, i + 1, next);
        }
      }
    }

    if (includeDerivational) {
      for (const group of DERIVATIONAL_SUFFIXES) {
        for (const suffix of group.suffixes) {
          if (!current.endsWith(suffix)) continue;
          const stem = current.slice(0, current.length - suffix.length);
          if (stem.length < MIN_STEM_LENGTH) continue;
          const next = [...suffixes, { suffix, label: group.label, layer: 'derivational' }];
          record({ stem, suffixes: next, depth: next.length });
        }
      }
    }
  };

  walk(word, 0, []);

  return results.sort((a, b) => a.depth - b.depth);
}

/**
 * The stems a word could reduce to, shallowest first.
 * @param {string} word
 * @returns {string[]}
 */
export function candidateStems(word) {
  return segment(word).map((s) => s.stem);
}

/**
 * Rebuild a surface form from a stem and the suffixes that were peeled.
 * Used to render a suggestion in the same inflected form as the original, so a
 * correction to a stem does not silently strip the grammar off the word.
 *
 * @param {string} stem
 * @param {Array<{suffix: string}>} suffixes as returned by `segment` (outermost first)
 * @returns {string}
 */
export function reattach(stem, suffixes) {
  // `segment` peels outermost-first, so reattaching runs in reverse.
  return [...suffixes].reverse().reduce((word, { suffix }) => word + suffix, stem);
}

const BACK_VOWELS = new Set(['ا', 'و', 'ۇ']);
const FRONT_VOWELS = new Set(['ە', 'ۆ', 'ۈ']);
const BACK_SUFFIX_LETTERS = new Set(['ا', 'و', 'ۇ', 'ق', 'غ']);
const FRONT_SUFFIX_LETTERS = new Set(['ە', 'ۆ', 'ۈ', 'ك', 'گ']);

/**
 * Suffixes with a single form whatever the stem (ئادەمدەك، بالىدەك، ئۇيغۇرچە).
 * كەن is also the evidential particle (ياخشىكەن), and a lone ا or ە is also
 * the vocative (ھەسرەتا, "alas"), so neither is checked.
 */
const INVARIANT_SUFFIXES = new Set(['دەك', 'تەك', 'چە', 'كەن', 'ا', 'ە']);

/** Endings after which suffixes take the front form, whatever came before. */
const FRONT_ENDINGS = ['كى', 'لىك'];

/**
 * The harmony class of a stem: 'back', 'front', or null when it cannot be told.
 *
 * The last non-neutral vowel decides (ى and ې are neutral). A stem with only
 * neutral vowels is back if it has ق، غ or خ, front if it has ك or گ, and
 * undecided otherwise — those take either form often enough in real text
 * that rejecting one would cost more than it saves. A stem ending in -كى or
 * -لىك is front (ئېقىمىدىكىلەر، مۇمكىنچىلىكلەر).
 *
 * @param {string} stem
 * @returns {'back'|'front'|null}
 */
export function stemHarmony(stem) {
  if (FRONT_ENDINGS.some((e) => stem.endsWith(e))) return 'front';
  for (let i = stem.length - 1; i >= 0; i--) {
    if (BACK_VOWELS.has(stem[i])) return 'back';
    if (FRONT_VOWELS.has(stem[i])) return 'front';
  }
  if (/[قغخ]/.test(stem)) return 'back';
  if (/[كگ]/.test(stem)) return 'front';
  return null;
}

/**
 * The harmony class a suffix form belongs to, or null for neutral and
 * invariant suffixes (نىڭ، نى، لىرى، دەك…).
 *
 * @param {string} suffix
 * @returns {'back'|'front'|null}
 */
export function suffixHarmony(suffix) {
  if (INVARIANT_SUFFIXES.has(suffix)) return null;
  let back = false;
  let front = false;
  for (const ch of suffix) {
    if (BACK_SUFFIX_LETTERS.has(ch)) back = true;
    if (FRONT_SUFFIX_LETTERS.has(ch)) front = true;
  }
  if (back === front) return null;
  return back ? 'back' : 'front';
}

/**
 * Whether every peeled suffix agrees with the stem's vowel harmony. Catches
 * OCR's rounded-vowel slips that would otherwise segment cleanly: دوستۈم
 * (front ۈم on a back stem) is not a form of دوست, while دوستۇم is.
 *
 * @param {string} stem
 * @param {Array<{suffix: string}>} suffixes
 * @returns {boolean}
 */
export function harmonizes(stem, suffixes) {
  const cls = stemHarmony(stem);
  if (!cls) return true;
  return suffixes.every(({ suffix }) => {
    const s = suffixHarmony(suffix);
    return s === null || s === cls;
  });
}

/**
 * Verb endings that Wikipedia prose rarely contains — second person, first
 * person, imperative, conditional, evidential — so their forms are missing
 * from a frequency list even when the verb is common. Each is stripped to the
 * verb root, and the root is accepted if the lexicon has one of its everyday
 * forms (ROOT_FORMS): ئىزدەيسىز is known because ئىزدەيدۇ or ئىزدەش is.
 * @type {Array<{suffixes: string[], label: string, invariant?: boolean, raisedOnly?: boolean}>}
 */
export const VERB_ENDINGS = [
  { suffixes: ['يسىز', 'ىسىز', 'يسىلەر', 'ىسىلەر'], label: '2sg-formal' },
  { suffixes: ['يمەن', 'ىمەن', 'يمىز', 'ىمىز', 'يسەن', 'ىسەن'], label: 'present' },
  // Invariant: يارىمايدىكەن, not *يارىمايدىكان.
  { suffixes: ['يدىكەن', 'ىدىكەن', 'دىكەن', 'غانىكەن', 'گەنىكەن'], label: 'evidential', invariant: true },
  { suffixes: ['سىڭىز', 'ساڭ', 'سەڭ', 'سام', 'سەم', 'ساق', 'سەك'], label: 'conditional' },
  { suffixes: ['دىڭىز', 'تىڭىز', 'دىم', 'تىم', 'دىڭ', 'تىڭ', 'دۇق', 'تۇق'], label: 'past' },
  // The plain past is common in prose, so it is only needed where the root's
  // last vowel was raised (قەدىرلىدى ← قەدىرلە-); a bare root would let
  // OCR slips like يۈرتى (يۈر + تى) through.
  { suffixes: ['دى', 'تى'], label: 'past', raisedOnly: true },
  { suffixes: ['غىلى', 'قىلى', 'گىلى', 'كىلى'], label: 'purpose' },
  { suffixes: ['ىڭ', 'ۇڭ', 'ۈڭ', 'ڭ', 'ىڭلار', 'ىڭلەر', 'ڭلار', 'ڭلەر', 'سۇن', 'سۈن', 'ايلى', 'ەيلى', 'يلى'], label: 'imperative' },
  { suffixes: ['ىۋاتىدۇ', 'ۋاتىدۇ', 'ىۋاتقان', 'ۋاتقان', 'ىۋېتىپ', 'ۋېتىپ'], label: 'progressive' },
];

/** Everyday forms of a verb root, any one of which shows the root is real. */
export const ROOT_FORMS = [
  'ىدۇ', 'يدۇ', 'ىش', 'ش', 'ۇش', 'ۈش', 'دى', 'تى', 'ىپ', 'پ', 'ۇپ', 'ۈپ',
  'غان', 'قان', 'گەن', 'كەن', 'ماق', 'مەك', 'سا', 'سە', 'مايدۇ', 'مەيدۇ',
];

/** Clitic particles that attach to any word: ئىشىنىپلا، سەنمۇ. */
export const PARTICLES = ['لا', 'مۇ', 'چۇ', 'غۇ'];

/**
 * Verb roots a word could have under VERB_ENDINGS, with the forms to look up
 * for each. Roots whose harmony clashes with the ending are skipped.
 *
 * @param {string} word
 * @returns {Array<{root: string, suffix: string, label: string, forms: string[]}>}
 */
export function verbRoots(word) {
  const out = [];
  for (const group of VERB_ENDINGS) {
    for (const suffix of new Set(group.suffixes)) {
      if (!word.endsWith(suffix)) continue;
      const root = word.slice(0, word.length - suffix.length);
      if (root.length < MIN_STEM_LENGTH) continue;
      if (!group.invariant && !harmonizes(root, [{ suffix }])) continue;
      const forms = group.raisedOnly ? [] : ROOT_FORMS.map((f) => root + f);
      // ئىشلىدىڭىز: the root ئىشلە- was raised before the ending.
      for (const r of unraise(root)) forms.push(r, ...ROOT_FORMS.map((f) => r + f));
      if (!forms.length) continue;
      out.push({ root, suffix, label: group.label, forms });
    }
  }
  return out;
}

/**
 * The word with a clitic particle removed, in each spelling the host may have:
 * a final ا or ە raises to ى before the particle (قىلغاندىلا ← قىلغاندا).
 *
 * @param {string} word
 * @returns {Array<{host: string, particle: string}>}
 */
export function particleHosts(word) {
  const out = [];
  for (const particle of PARTICLES) {
    if (!word.endsWith(particle)) continue;
    const host = word.slice(0, word.length - particle.length);
    if (host.length < MIN_STEM_LENGTH) continue;
    out.push({ host, particle });
    if (host.endsWith('ى')) {
      for (const v of ['ا', 'ە']) out.push({ host: host.slice(0, -1) + v, particle });
    }
  }
  return out;
}

const VOWELS = new Set(['ا', 'ە', 'و', 'ۇ', 'ۆ', 'ۈ', 'ې', 'ى']);

/**
 * Undo vowel raising: a stem's last ا or ە becomes ى when a suffix follows
 * (مەسىلە → مەسىلىسى، ئىشلە → ئىشلىدى، قەپەس → قەپىسى). Given the raised stem
 * as it appears before the suffix, returns the dictionary spellings it could
 * come from. Only an ى in the stem's last syllable can be a raised vowel.
 *
 * @param {string} stem
 * @returns {string[]}
 */
export function unraise(stem) {
  // Short stems give too many accidental matches (سىي → ساي).
  if (stem.length < 4) return [];
  const i = stem.lastIndexOf('ى');
  if (i < 1) return [];
  for (let j = i + 1; j < stem.length; j++) if (VOWELS.has(stem[j])) return [];
  return ['ا', 'ە'].map((v) => stem.slice(0, i) + v + stem.slice(i + 1));
}

/** Possessive forms that attach only after a vowel, or only after a consonant. */
const AFTER_VOWEL = new Set(['م', 'ڭ', 'مىز', 'ڭىز', 'ڭلار', 'ڭلەر', 'سى']);
const AFTER_CONSONANT = new Set(['ىم', 'ۇم', 'ۈم', 'ىڭ', 'ۇڭ', 'ۈڭ', 'ىمىز', 'ۇمىز', 'ۈمىز', 'ىڭىز', 'ۇڭىز', 'ۈڭىز', 'ىڭلار', 'ىڭلەر', 'ى']);

/**
 * Whether the suffix next to the stem has the right shape for how the stem
 * ends: كىتابىم but ئانام, never *كىتابم or *ئانائىم. OCR that drops or adds
 * an ى can otherwise produce a form that segments cleanly.
 *
 * @param {string} stem
 * @param {Array<{suffix: string}>} suffixes  outermost first, as from `segment`
 * @returns {boolean}
 */
export function attachesCleanly(stem, suffixes) {
  if (!suffixes.length) return true;
  const inner = suffixes[suffixes.length - 1].suffix;
  const endsInVowel = VOWELS.has(stem[stem.length - 1]);
  if (AFTER_VOWEL.has(inner)) return endsInVowel;
  if (AFTER_CONSONANT.has(inner)) return !endsInVowel;
  return true;
}
