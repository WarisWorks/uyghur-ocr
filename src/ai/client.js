/**
 * Client for the vision-model OCR fallback.
 *
 * This module talks only to this app's own `/api/ocr-fallback` endpoint. It
 * holds no API keys and knows nothing about which provider is behind it —
 * that is deployment configuration, and deliberately not something the browser
 * can influence.
 *
 * Sending an image here transmits user content off the device, so every call
 * must originate from an explicit user action. Nothing in this module should
 * ever be wired to run automatically.
 */

const ENDPOINT = '/api/ocr-fallback';

/** Cached capability probe; the answer cannot change within a page load. */
let availabilityPromise = null;

/**
 * @typedef {object} FallbackAvailability
 * @property {boolean} available
 * @property {string|null} provider
 * @property {string|null} label
 * @property {string|null} model
 * @property {Quota|null} quota
 *
 * @typedef {object} Quota
 * @property {number|null} limit      per-day allowance, null when unlimited
 * @property {number|null} remaining
 * @property {string} resetAt         ISO time the allowance resets
 */

/**
 * Ask the server whether the fallback is configured.
 *
 * Failures resolve to unavailable rather than rejecting: a deployment without
 * the endpoint at all (a static host, a preview build) should simply not offer
 * the feature, not surface an error.
 *
 * @param {{force?: boolean}} [opts]
 * @returns {Promise<FallbackAvailability>}
 */
export function getFallbackAvailability({ force = false } = {}) {
  if (force) availabilityPromise = null;
  if (availabilityPromise) return availabilityPromise;

  availabilityPromise = (async () => {
    try {
      const response = await fetch(ENDPOINT, { method: 'GET', headers: { Accept: 'application/json' } });
      if (!response.ok) return unavailable();

      const contentType = response.headers.get('content-type') ?? '';
      // A static host will happily serve index.html for an unknown path; that
      // is a 200 with HTML, not a configured endpoint.
      if (!contentType.includes('application/json')) return unavailable();

      const data = await response.json();
      return {
        available: Boolean(data.available),
        provider: data.provider ?? null,
        label: data.label ?? null,
        model: data.model ?? null,
        quota: data.quota ?? null,
      };
    } catch {
      return unavailable();
    }
  })();

  return availabilityPromise;
}

function unavailable() {
  return { available: false, provider: null, label: null, model: null, quota: null };
}

/**
 * Transcribe an image with the configured vision model.
 *
 * @param {object} params
 * @param {string} params.image     data URL or bare base64
 * @param {string} [params.language]
 * @param {string} [params.hint]    optional user-supplied context
 * @param {AbortSignal} [params.signal]
 * @returns {Promise<import('../ocr/types.js').OcrResult>}
 * @throws {FallbackError}
 */
export async function transcribeWithVisionModel({ image, language = 'uig', hint, signal }) {
  const started = Date.now();

  let response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ image, language, ...(hint ? { hint } : {}) }),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new FallbackError('Could not reach the transcription service.', 'network_error');
  }

  const data = await readJson(response);

  if (!response.ok) {
    throw new FallbackError(
      data?.error ?? `Transcription failed (${response.status}).`,
      data?.code ?? 'provider_error',
      response.status,
      data?.retryAfterSeconds,
      data?.quota ?? null,
    );
  }

  const text = typeof data.text === 'string' ? data.text : '';

  return {
    text,
    // A vision model reports no per-word confidence, and inventing one would
    // misrepresent it next to Tesseract's measured figure. The UI shows the
    // provider instead.
    confidence: null,
    lines: [],
    language,
    source: data.provider ?? 'vision-model',
    sourceLabel: data.providerLabel ?? 'AI',
    model: data.model ?? null,
    durationMs: data.durationMs ?? Date.now() - started,
    imageSize: { width: 0, height: 0 },
    preprocessSteps: [],
    quota: data.quota ?? null,
  };
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Error carrying the server's machine-readable code, for targeted UI copy. */
export class FallbackError extends Error {
  constructor(message, code = 'provider_error', status = 0, retryAfterSeconds = 0, quota = null) {
    super(message);
    this.name = 'FallbackError';
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.quota = quota;
  }
}
