/**
 * The correction engine.
 *
 * Produces suggestions; it never rewrites text. Every issue it reports carries
 * the exact span it refers to and a ranked list of candidates, and the caller
 * decides what, if anything, to apply.
 *
 * That restraint is deliberate and load-bearing. The bundled lexicon is a small
 * unreviewed seed (see `data/roots.js`), so a word being absent from it is weak
 * evidence of anything. An engine that silently "fixed" text on that basis
 * would inject errors into work the user believes it improved — strictly worse
 * than doing nothing.
 */

import { describeNormalization, findAmbiguousCharacters, normalize } from './normalize';
import { getLexicon, lookalikeSwaps } from './lexicon';
import { explainDifference } from './confusions';
import { editDistance, similarity } from './distance';
import { reattach, segment } from './morphology';
import { applyEdits, isArabicScript, isNumeric, tokenize } from './tokenize';

/**
 * Minimum similarity for a candidate to be offered at all.
 *
 * Below roughly this, the "correction" is usually a different word that happens
 * to be nearby in edit space, and offering it does more harm than good.
 */
const MIN_SIMILARITY = 0.6;

/** Letters Tesseract reads for a word-initial ئ, and what that slip costs. */
const INITIAL_HAMZA_MISREADS = new Set(['گ', 'ك', 'ق']);
const INITIAL_HAMZA_COST = 0.3;

/**
 * Ranking handicap for forms found only by swapping a letter and recognised
 * only through their suffixes: a fallback for when no attested word is close.
 */
const SWAP_PENALTY = 0.05;

/**
 * Ranking bonus for words in the user's personal dictionary. Small enough that
 * a clearly closer seed word still wins; large enough to break the frequent
 * near-ties between single-substitution candidates.
 */
const PREFERRED_BONUS = 0.05;

/**
 * Ranking bonus for common words, scaled by `Lexicon#commonness` (0..1). Kept
 * below PREFERRED_BONUS so a word the user confirmed still beats a merely
 * frequent one, and well below the similarity gap of one extra edit.
 */
const FREQUENCY_BONUS = 0.03;

/** Words shorter than this produce too many equally-plausible neighbours. */
const MIN_WORD_LENGTH = 3;

/**
 * @typedef {object} Suggestion
 * @property {string} text          the proposed replacement, in the original inflected form
 * @property {number} similarity    0..1
 * @property {string} [reason]      why the two were likely confused, when it is a single substitution
 *
 * @typedef {object} Issue
 * @property {'unknown-word'|'ambiguous-character'} type
 * @property {number} start
 * @property {number} end
 * @property {string} original
 * @property {Suggestion[]} suggestions
 * @property {string} [note]
 *
 * @typedef {object} Analysis
 * @property {string} text                    the text that was analysed
 * @property {string} normalized              the text with safe normalisations applied
 * @property {Array<object>} normalizations   what `normalize` would change
 * @property {Issue[]} issues
 * @property {{words: number, known: number, unknown: number}} stats
 */

/**
 * Analyse text and report what could be improved.
 *
 * @param {string} text
 * @param {{lexicon?: import('./lexicon').Lexicon, maxIssues?: number}} [options]
 * @returns {Analysis}
 */
export function analyze(text, { lexicon = getLexicon(), maxIssues = 200 } = {}) {
  const empty = {
    text: text ?? '',
    normalized: '',
    normalizations: [],
    issues: [],
    stats: { words: 0, known: 0, unknown: 0 },
  };
  if (typeof text !== 'string' || !text.trim()) return empty;

  const normalizations = describeNormalization(text);
  const normalized = normalize(text);

  // Analysis runs on the ORIGINAL text so that reported offsets address what
  // the user is actually looking at. Normalisation is offered separately.
  const issues = [];
  const stats = { words: 0, known: 0, unknown: 0 };

  for (const { char, index, candidates, note } of findAmbiguousCharacters(text)) {
    issues.push({
      type: 'ambiguous-character',
      start: index,
      end: index + char.length,
      original: char,
      note,
      suggestions: candidates.map((candidate) => ({ text: candidate, similarity: 1 })),
    });
  }

  for (const token of tokenize(text)) {
    if (!token.isWord) continue;
    if (!isArabicScript(token.text) || isNumeric(token.text)) continue;

    stats.words++;

    // Compare against the normalised form: the lexicon holds standard spellings,
    // and an encoding variant is not a spelling error.
    const candidate = normalize(token.text, { collapseWhitespace: false });
    const { known } = lexicon.analyze(candidate);

    if (known) {
      stats.known++;
      continue;
    }

    stats.unknown++;
    if (candidate.length < MIN_WORD_LENGTH) continue;
    if (issues.length >= maxIssues) continue;

    const suggestions = suggestFor(candidate, lexicon);
    // An unknown word with no near neighbour is far more likely to be a word
    // missing from the seed lexicon than a misspelling, so it is not reported.
    if (!suggestions.length) continue;

    issues.push({
      type: 'unknown-word',
      start: token.start,
      end: token.end,
      original: token.text,
      suggestions,
    });
  }

  issues.sort((a, b) => a.start - b.start);

  return { text, normalized, normalizations, issues, stats };
}

/**
 * Ranked replacements for one unknown word.
 *
 * Tries the whole word first, then each stem the morphology module can reach —
 * a correction found at the stem is reattached to the original suffixes so the
 * word keeps its grammar.
 *
 * @param {string} word
 * @param {import('./lexicon').Lexicon} lexicon
 * @returns {Suggestion[]}
 */
export function suggestFor(word, lexicon = getLexicon()) {
  /** @type {Map<string, Suggestion>} */
  const found = new Map();

  const consider = (text, similarityScore, original) => {
    if (text === word) return;
    if (similarityScore < MIN_SIMILARITY) return;
    const existing = found.get(text);
    if (existing && existing.similarity >= similarityScore) return;
    const explanation = explainDifference(original, text);
    found.set(text, {
      text,
      similarity: similarityScore,
      ...(explanation ? { reason: explanation.reason } : {}),
    });
  };

  for (const neighbour of lexicon.neighbours(word)) {
    consider(neighbour.word, neighbour.similarity, word);
  }

  // Tesseract reads a word-initial ئ as گ، ك or ق (گۇنىڭ for ئۇنىڭ). The
  // general distance prices that as a full substitution, so search from the
  // repaired spelling as well, charging the slip as a cheap one.
  if (INITIAL_HAMZA_MISREADS.has(word[0])) {
    const repaired = 'ئ' + word.slice(1);
    for (const neighbour of lexicon.neighbours(repaired, { limit: 3 })) {
      const distance = neighbour.distance + INITIAL_HAMZA_COST;
      consider(neighbour.word, similarity(word, neighbour.word, distance), word);
    }
  }

  // Correcting the stem of an inflected word: كىتاپلىرىم → كىتابلىرىم, by
  // finding كىتاب near كىتاپ and putting the suffixes back.
  for (const segmentation of segment(word)) {
    if (!segmentation.suffixes.length) continue;
    for (const neighbour of lexicon.neighbours(segmentation.stem, { limit: 3 })) {
      if (neighbour.word === segmentation.stem) continue;
      const candidate = reattach(neighbour.word, segmentation.suffixes);
      // The rebuilt form must itself be recognised: a corrected stem can clash
      // with the original suffixes' harmony (گۇرۇھش، ئورۇنلاشتۇرۇشڭ).
      if (!knows(lexicon, candidate)) continue;
      consider(candidate, neighbour.similarity, segmentation.stem);
    }
  }

  // Inflected forms the lexicon never saw whole (ئورۇنلاشتۇرۇڭ) are out of
  // reach of the neighbour search; try the word with one look-alike letter
  // swapped and keep the spellings the morphology recognises.
  if (lexicon.analyze && lookalikeSwaps) {
    for (const candidate of lookalikeSwaps(word)) {
      if (found.has(candidate) || !knows(lexicon, candidate)) continue;
      consider(candidate, similarity(word, candidate, editDistance(word, candidate)) - SWAP_PENALTY, word);
    }
  }

  // A word the user has confirmed before is the better guess for their
  // documents; it wins ties and near-ties against seed words.
  const rank = (suggestion) => suggestion.similarity
    + (suggestion.preferred ? PREFERRED_BONUS : 0)
    + FREQUENCY_BONUS * (lexicon.commonness?.(stemOf(suggestion.text, lexicon)) ?? 0);
  for (const suggestion of found.values()) {
    if (lexicon.isPreferred?.(suggestion.text) || lexicon.isPreferred?.(stemOf(suggestion.text, lexicon))) {
      suggestion.preferred = true;
    }
  }

  return [...found.values()]
    .sort((a, b) => rank(b) - rank(a) || a.text.localeCompare(b.text))
    .slice(0, 5);
}

/** Whether the lexicon recognises a form, through its suffixes if need be. */
function knows(lexicon, text) {
  return lexicon.analyze ? lexicon.analyze(text).known : lexicon.has(text);
}

/** The stem a known surface form was recognised through, if any. */
function stemOf(word, lexicon) {
  return lexicon.analyze?.(word)?.stem ?? word;
}

/**
 * Apply a chosen set of corrections to the text.
 *
 * @param {string} text
 * @param {Array<{start: number, end: number, replacement: string}>} accepted
 * @returns {string}
 */
export function applyCorrections(text, accepted) {
  return applyEdits(text, accepted);
}

/**
 * Convenience for the common UI action: accept the top suggestion for every
 * issue of the given types.
 *
 * Defaults to ambiguous characters only. Those are cases where the source
 * character is definitely not Uyghur, so replacing it is a real fix; unknown
 * words rest on the seed lexicon and should stay a per-word decision.
 *
 * @param {Analysis} analysis
 * @param {{types?: string[], minSimilarity?: number}} [options]
 * @returns {string}
 */
export function applyTopSuggestions(analysis, { types = ['ambiguous-character'], minSimilarity = 0.8 } = {}) {
  const edits = analysis.issues
    .filter((issue) => types.includes(issue.type))
    .map((issue) => ({ issue, best: issue.suggestions[0] }))
    .filter(({ best }) => best && best.similarity >= minSimilarity)
    .map(({ issue, best }) => ({ start: issue.start, end: issue.end, replacement: best.text }));

  return applyEdits(analysis.text, edits);
}
