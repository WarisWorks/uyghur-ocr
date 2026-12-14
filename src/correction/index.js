/**
 * Uyghur text post-correction for the app.
 *
 * The engine is the published package @uyghurcommunity/spell, which grew out
 * of this folder. This module re-exports it and adds the two app-specific
 * pieces:
 *
 *   userDictionary   the app's personal dictionary, kept in this browser's
 *                    localStorage under the key it has always used, and
 *                    applied to every default lexicon as it is built;
 *   recorder         the opt-in correction-corpus scaffolding (corpus.js).
 *
 * Two capabilities, deliberately kept apart because they carry different risk:
 *
 *   normalize(text)   Lossless encoding fixes. Safe to apply automatically.
 *   analyze(text)     Everything that involves a judgement. Returns
 *                     suggestions with spans; applies nothing.
 */

import { UserDictionary, addLexiconInitializer } from '@uyghurcommunity/spell';

export * from '@uyghurcommunity/spell';
export { CorrectionRecorder, recorder } from './corpus';
export { safeCorrections, applySafeCorrections } from './autocorrect';

/** The storage key from before the engine moved to the package, so saved words survive. */
export const USER_DICTIONARY_KEY = 'uyghur-ocr:user-dictionary';

function browserStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** The app's dictionary, applied to every default lexicon as it is built. */
export const userDictionary = new UserDictionary({ storage: browserStorage(), storageKey: USER_DICTIONARY_KEY });
addLexiconInitializer((lexicon) => userDictionary.apply(lexicon));
