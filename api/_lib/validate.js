/**
 * Request validation for the OCR fallback endpoint.
 *
 * The endpoint accepts user-supplied images and forwards them to a paid API, so
 * validation here is a cost control as much as a correctness one.
 */

/**
 * Vision APIs reject images above roughly 5 MB of base64. Capping below that
 * gives a clear error instead of a provider-side failure, and bounds the memory
 * a single request can consume in the function.
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

/** Language codes the prompt builder has rules for, plus the engine's set. */
export const ALLOWED_LANGUAGES = ['uig', 'ara', 'tur', 'eng', 'rus', 'chi_sim'];

const MAX_HINT_LENGTH = 500;

/**
 * @typedef {object} ValidationError
 * @property {string} message
 * @property {string} code
 * @property {number} status
 */

/**
 * Validate and normalise the request body.
 *
 * @param {any} body
 * @returns {{ok: true, value: {imageBase64: string, mimeType: string, language: string, hint?: string}} | {ok: false, error: ValidationError}}
 */
export function validateRequest(body) {
  if (!body || typeof body !== 'object') {
    return fail('Request body must be a JSON object.', 'invalid_body');
  }

  const { image, language = 'uig', hint } = body;

  if (typeof image !== 'string' || !image) {
    return fail('`image` is required and must be a data URL or base64 string.', 'missing_image');
  }

  const parsed = parseImage(image);
  if (!parsed.ok) return parsed;

  if (typeof language !== 'string' || !ALLOWED_LANGUAGES.includes(language)) {
    return fail(`\`language\` must be one of: ${ALLOWED_LANGUAGES.join(', ')}.`, 'invalid_language');
  }

  if (hint !== undefined) {
    if (typeof hint !== 'string') {
      return fail('`hint` must be a string.', 'invalid_hint');
    }
    if (hint.length > MAX_HINT_LENGTH) {
      return fail(`\`hint\` must be at most ${MAX_HINT_LENGTH} characters.`, 'invalid_hint');
    }
  }

  return {
    ok: true,
    value: {
      imageBase64: parsed.value.data,
      mimeType: parsed.value.mimeType,
      language,
      ...(hint ? { hint: hint.trim() } : {}),
    },
  };
}

/**
 * Accept either a full data URL or bare base64, and reject anything whose
 * declared type is not an image we are willing to forward.
 */
function parseImage(image) {
  let mimeType = 'image/png';
  let data = image;

  const dataUrl = /^data:([a-z0-9.+/-]+);base64,(.*)$/is.exec(image);
  if (dataUrl) {
    mimeType = dataUrl[1].toLowerCase();
    data = dataUrl[2];
  } else if (image.startsWith('data:')) {
    return fail('Only base64-encoded data URLs are supported.', 'invalid_image');
  }

  if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
    return fail(`Unsupported image type "${mimeType}".`, 'invalid_image_type');
  }

  // Strip whitespace some encoders insert, then confirm the payload really is
  // base64 before spending a provider call on it.
  data = data.replace(/\s/g, '');
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
    return fail('`image` is not valid base64.', 'invalid_image');
  }

  const bytes = Math.floor((data.length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) {
    return fail(
      `Image is ${(bytes / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`,
      'image_too_large',
      413,
    );
  }

  return { ok: true, value: { mimeType, data } };
}

function fail(message, code, status = 400) {
  return { ok: false, error: { message, code, status } };
}
