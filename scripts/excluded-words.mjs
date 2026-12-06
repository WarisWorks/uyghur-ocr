/**
 * Words this project does not use. The project names the region
 * شەرقىي تۈركىستان (East Turkistan), so the Chinese administrative name for it
 * and all its inflected forms are left out of the word list, and benchmark
 * sentences that contain it are skipped. The name is written as escapes so it
 * does not appear as text in the source.
 */
export const EXCLUDED_PREFIXES = Object.freeze(['\u0634\u0649\u0646\u062c\u0627\u06ad']);

export const isExcluded = (word) => EXCLUDED_PREFIXES.some((p) => word.startsWith(p));
export const mentionsExcluded = (text) => EXCLUDED_PREFIXES.some((p) => text.includes(p));
