/**
 * Public entry point for the AI fallback.
 *
 * @see ./client.js for the security and privacy posture — in short: no keys in
 * the browser, no automatic invocation, no retention of user content.
 */

export {
  transcribeWithVisionModel,
  getFallbackAvailability,
  FallbackError,
} from './client';

/**
 * Confidence at or below which Tesseract's output is worth a second opinion.
 *
 * Chosen from how tesseract.js reports on this material rather than as a round
 * number: above roughly 80 the text is usually usable with light editing, in
 * the 65-80 band it is patchy, and below 65 it is typically faster to retype
 * than to correct. The prompt to escalate belongs in that middle band, where
 * the user cannot yet tell which side of the line they are on.
 */
export const LOW_CONFIDENCE_THRESHOLD = 80;

/**
 * Whether a completed OCR result should prompt the user to try the AI fallback.
 *
 * @param {{confidence: number|null, text: string, source?: string} | null} result
 * @returns {boolean}
 */
export function shouldSuggestFallback(result) {
  if (!result) return false;
  // Never suggest escalating a result that already came from the fallback.
  if (result.source && result.source !== 'tesseract') return false;
  if (!result.text || !result.text.trim()) return true;
  return typeof result.confidence === 'number' && result.confidence < LOW_CONFIDENCE_THRESHOLD;
}
