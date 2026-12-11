/**
 * When to read the original photo instead of the preprocessed one.
 *
 * Preprocessing (binarisation above all) can wipe a page: pale text on a
 * coloured page used to come out blank. Preprocessing is meant to help, never
 * to be the reason a readable photo returns nothing, so when the processed
 * image reads as almost nothing the original is read too and the better
 * result kept. The second pass only runs in that failure case.
 */

/** Fewer letters than this and the processed read is treated as failed. */
export const MIN_LETTERS = 20;

const LETTER = /[\p{L}]/gu;

/** Letters in a text, ignoring punctuation, digits and stray marks. */
export function letterCount(text) {
  return (String(text ?? '').match(LETTER) ?? []).length;
}

/**
 * Whether a recognition result from a preprocessed image is too thin to keep
 * without also trying the original.
 * @param {{text?: string}} result
 */
export function needsOriginalFallback(result) {
  return letterCount(result?.text) < MIN_LETTERS;
}

/**
 * Which of two results to keep: the one with more confidently read letters.
 * Confidence (0..100) weights the count so a page of noise from the original
 * does not beat a short but clean processed read.
 *
 * @param {{text?: string, confidence?: number}} processed
 * @param {{text?: string, confidence?: number}} original
 * @returns {'processed'|'original'}
 */
export function betterResult(processed, original) {
  const score = (r) => letterCount(r?.text) * Math.max(0, Number(r?.confidence) || 0);
  return score(original) > score(processed) ? 'original' : 'processed';
}
