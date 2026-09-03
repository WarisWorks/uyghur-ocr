import { describe, it, expect } from 'vitest';
import { validateRequest, MAX_IMAGE_BYTES, ALLOWED_LANGUAGES } from '../_lib/validate.js';

/** Build a base64 payload of approximately `bytes` decoded size. */
function base64OfSize(bytes) {
  return 'A'.repeat(Math.ceil((bytes * 4) / 3 / 4) * 4);
}

const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA=';

describe('validateRequest', () => {
  it('accepts a data URL', () => {
    const result = validateRequest({ image: `data:image/png;base64,${TINY_PNG}` });
    expect(result.ok).toBe(true);
    expect(result.value.mimeType).toBe('image/png');
    expect(result.value.imageBase64).toBe(TINY_PNG);
    expect(result.value.language).toBe('uig');
  });

  it('accepts bare base64 and assumes PNG', () => {
    const result = validateRequest({ image: TINY_PNG });
    expect(result.ok).toBe(true);
    expect(result.value.mimeType).toBe('image/png');
  });

  it('rejects a missing image', () => {
    expect(validateRequest({}).error.code).toBe('missing_image');
    expect(validateRequest({ image: '' }).error.code).toBe('missing_image');
    expect(validateRequest({ image: 123 }).error.code).toBe('missing_image');
  });

  it('rejects a non-object body', () => {
    expect(validateRequest(null).error.code).toBe('invalid_body');
    expect(validateRequest('nope').error.code).toBe('invalid_body');
  });

  it('rejects a non-image data URL', () => {
    const result = validateRequest({ image: 'data:application/pdf;base64,QQ==' });
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe('invalid_image_type');
  });

  it('rejects an SVG data URL', () => {
    // SVG can carry script and is not something to forward to a provider.
    const result = validateRequest({ image: 'data:image/svg+xml;base64,QQ==' });
    expect(result.error.code).toBe('invalid_image_type');
  });

  it('rejects a non-base64 data URL', () => {
    const result = validateRequest({ image: 'data:image/png,raw-not-base64' });
    expect(result.error.code).toBe('invalid_image');
  });

  it('rejects payloads that are not valid base64', () => {
    expect(validateRequest({ image: 'not base64 at all!!' }).error.code).toBe('invalid_image');
  });

  it('tolerates whitespace inserted by line-wrapping encoders', () => {
    const wrapped = `${TINY_PNG.slice(0, 10)}\n${TINY_PNG.slice(10)}`;
    const result = validateRequest({ image: `data:image/png;base64,${wrapped}` });
    expect(result.ok).toBe(true);
    expect(result.value.imageBase64).toBe(TINY_PNG);
  });

  it('rejects images over the size cap with a 413', () => {
    const result = validateRequest({ image: base64OfSize(MAX_IMAGE_BYTES + 1024 * 1024) });
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe('image_too_large');
    expect(result.error.status).toBe(413);
  });

  it('accepts an image just under the cap', () => {
    expect(validateRequest({ image: base64OfSize(MAX_IMAGE_BYTES - 1024) }).ok).toBe(true);
  });

  it.each(ALLOWED_LANGUAGES)('accepts the language code %s', (language) => {
    expect(validateRequest({ image: TINY_PNG, language }).ok).toBe(true);
  });

  it('rejects an unknown language rather than passing it through', () => {
    const result = validateRequest({ image: TINY_PNG, language: 'klingon' });
    expect(result.error.code).toBe('invalid_language');
  });

  it('accepts and trims a hint', () => {
    const result = validateRequest({ image: TINY_PNG, hint: '  a shop sign  ' });
    expect(result.value.hint).toBe('a shop sign');
  });

  it('rejects an over-long hint', () => {
    const result = validateRequest({ image: TINY_PNG, hint: 'x'.repeat(501) });
    expect(result.error.code).toBe('invalid_hint');
  });

  it('rejects a non-string hint', () => {
    expect(validateRequest({ image: TINY_PNG, hint: { a: 1 } }).error.code).toBe('invalid_hint');
  });

  it('omits the hint entirely when not supplied', () => {
    expect(validateRequest({ image: TINY_PNG }).value).not.toHaveProperty('hint');
  });

  it('ignores client attempts to choose a provider or model', () => {
    // The endpoint must not be usable as a relay: provider and model are
    // deployment configuration, so extra fields are simply not carried over.
    const result = validateRequest({ image: TINY_PNG, provider: 'openai', model: 'gpt-4o' });
    expect(result.ok).toBe(true);
    expect(result.value).not.toHaveProperty('provider');
    expect(result.value).not.toHaveProperty('model');
  });
});
