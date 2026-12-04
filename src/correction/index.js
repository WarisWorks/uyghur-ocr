/**
 * Public entry point for Uyghur text post-correction.
 *
 * Two independent capabilities, deliberately kept apart because they carry very
 * different risk:
 *
 *   normalize(text)   Lossless encoding fixes — presentation forms folded to
 *                     base letters, ک → ك, tatweel and zero-width characters
 *                     removed. Safe to apply automatically.
 *
 *   analyze(text)     Everything that involves a judgement: characters that are
 *                     not Uyghur but whose replacement depends on the word, and
 *                     words the lexicon does not recognise. Returns suggestions
 *                     with spans; applies nothing.
 */

export { normalize, describeNormalization, findAmbiguousCharacters } from './normalize';
export { analyze, suggestFor, applyCorrections, applyTopSuggestions } from './suggest';
export { Lexicon, getLexicon, loadLexicon, resetLexicon, addLexiconInitializer } from './lexicon';
export { parseLexiconTsv, ensureFullLexicon, DEFAULT_LEXICON_URL } from './lexiconLoader';
export { segment, candidateStems, reattach } from './morphology';
export { tokenize, words, applyEdits, isArabicScript, isNumeric } from './tokenize';
export { editDistance, similarity } from './distance';
export { CONFUSION_GROUPS, substitutionCost, areConfusable, explainDifference } from './confusions';
export { CorrectionRecorder, recorder } from './corpus';
export { UserDictionary, userDictionary } from './userDictionary';
