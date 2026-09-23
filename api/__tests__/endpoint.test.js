/**
 * Exercises the handler over real HTTP with a stubbed provider.
 *
 * The unit tests cover validation and selection in isolation; this covers the
 * request path that joins them — routing, body reading, status mapping, header
 * hygiene — without spending a paid provider call.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer } from 'node:http';
import handler from '../ocr-fallback.js';
import { PROVIDERS } from '../_lib/providers/index.js';
import { resetRateLimit } from '../_lib/ratelimit.js';

const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA=';
const TEST_KEY = 'sk-ant-test-must-never-be-echoed';

const anthropic = PROVIDERS.find((p) => p.id === 'anthropic');
const realTranscribe = anthropic.transcribe;

let server;
let baseUrl;
/** The request the provider last received, for asserting what we hand it. */
let lastProviderRequest = null;

/** Replace the provider implementation for one test. */
function stubProvider(impl) {
  anthropic.transcribe = async (req, env) => {
    lastProviderRequest = req;
    return impl(req, env);
  };
}

function post(body, init = {}) {
  return fetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  });
}

beforeAll(async () => {
  server = createServer((req, res) => handler(req, res));
  await new Promise((resolve) => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/ocr-fallback`;
});

afterAll(() => {
  anthropic.transcribe = realTranscribe;
  server.close();
});

beforeEach(() => {
  resetRateLimit();
  lastProviderRequest = null;
  process.env.ANTHROPIC_API_KEY = TEST_KEY;
  delete process.env.OCR_FALLBACK_PROVIDER;
  stubProvider(async () => ({ text: 'ئۇيغۇر تىلى', model: 'claude-opus-5' }));
});

describe('GET /api/ocr-fallback', () => {
  it('reports the configured provider', async () => {
    const body = await (await fetch(baseUrl)).json();
    expect(body).toMatchObject({ available: true, provider: 'anthropic', label: 'Claude' });
  });

  it('never echoes the API key', async () => {
    const raw = await (await fetch(baseUrl)).text();
    expect(raw).not.toContain(TEST_KEY);
  });

  it('reports unavailable when nothing is configured', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const body = await (await fetch(baseUrl)).json();
    expect(body.available).toBe(false);
    expect(body.provider).toBeNull();
  });
});

describe('POST /api/ocr-fallback', () => {
  it('returns the transcription', async () => {
    const res = await post({ image: `data:image/png;base64,${TINY_PNG}`, language: 'uig' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.text).toBe('ئۇيغۇر تىلى');
    expect(body.provider).toBe('anthropic');
    expect(body.model).toBe('claude-opus-5');
  });

  it('strips a code fence the model wrapped the transcription in', async () => {
    stubProvider(async () => ({ text: '```\nline one\nline two\n```', model: 'm' }));
    const body = await (await post({ image: TINY_PNG })).json();
    expect(body.text).toBe('line one\nline two');
  });

  it('hands the provider raw base64 and the mime type, not a data URL', async () => {
    await post({ image: `data:image/jpeg;base64,${TINY_PNG}` });
    expect(lastProviderRequest.imageBase64).toBe(TINY_PNG);
    expect(lastProviderRequest.mimeType).toBe('image/jpeg');
  });

  it('marks responses no-store so user content is never cached', async () => {
    const res = await post({ image: TINY_PNG });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('rejects a request with no image', async () => {
    const res = await post({});
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('missing_image');
  });

  it('rejects malformed JSON', async () => {
    const res = await post('not json at all');
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('invalid_json');
  });

  it('rejects an unsupported method', async () => {
    const res = await fetch(baseUrl, { method: 'DELETE' });
    expect(res.status).toBe(405);
  });

  it('ignores a client-supplied provider and model', async () => {
    // The endpoint must not be usable as a relay to whichever provider keys the
    // deployment holds.
    const body = await (await post({ image: TINY_PNG, provider: 'openai', model: 'gpt-4o' })).json();
    expect(body.provider).toBe('anthropic');
    expect(lastProviderRequest.model).toBeUndefined();
  });

  it('returns 503 when no provider is configured', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await post({ image: TINY_PNG });
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe('not_configured');
  });

  it('propagates a provider rate limit', async () => {
    stubProvider(async () => {
      const error = new Error('rate limited upstream');
      error.status = 429;
      throw error;
    });
    expect((await post({ image: TINY_PNG })).status).toBe(429);
  });

  it('maps a safety refusal to 422', async () => {
    stubProvider(async () => {
      const error = new Error('declined');
      error.status = 422;
      error.code = 'provider_refusal';
      throw error;
    });
    const res = await post({ image: TINY_PNG });
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe('provider_refusal');
  });

  it('maps an unexpected provider failure to 502', async () => {
    stubProvider(async () => { throw new Error('something broke'); });
    expect((await post({ image: TINY_PNG })).status).toBe(502);
  });

  it('enforces the rate limit', async () => {
    const results = [];
    for (let i = 0; i < 12; i++) {
      results.push((await post({ image: TINY_PNG })).status);
    }
    expect(results.filter((s) => s === 200).length).toBe(10);
    expect(results.filter((s) => s === 429).length).toBe(2);
  });

  it('enforces the daily quota and reports what is left', async () => {
    process.env.OCR_FALLBACK_DAILY_LIMIT = '2';
    try {
      const first = await (await post({ image: TINY_PNG })).json();
      expect(first.quota).toMatchObject({ limit: 2, remaining: 1 });

      // A malformed request does not spend the allowance.
      expect((await post({})).status).toBe(400);

      expect((await post({ image: TINY_PNG })).status).toBe(200);
      const refused = await post({ image: TINY_PNG });
      expect(refused.status).toBe(429);
      const body = await refused.json();
      expect(body.code).toBe('quota_exceeded');
      expect(body.quota.remaining).toBe(0);

      const probe = await (await fetch(baseUrl)).json();
      expect(probe.quota).toMatchObject({ limit: 2, remaining: 0 });
    } finally {
      delete process.env.OCR_FALLBACK_DAILY_LIMIT;
    }
  });

  it('redacts the API key if a provider error message contains it', async () => {
    // A provider or SDK may include request context — including the key — in an
    // error message. The handler scrubs it unconditionally on the way out.
    stubProvider(async () => { throw new Error(`request failed for key ${TEST_KEY}`); });
    const raw = await (await post({ image: TINY_PNG })).text();
    expect(raw).not.toContain(TEST_KEY);
    expect(raw).toContain('[redacted]');
  });

  it('redacts credential-shaped strings from other sources', async () => {
    stubProvider(async () => { throw new Error('upstream said: AIzaSyD-EXAMPLE-KEY-VALUE-1234567'); });
    const raw = await (await post({ image: TINY_PNG })).text();
    expect(raw).not.toContain('AIzaSyD-EXAMPLE');
    expect(raw).toContain('[redacted]');
  });

  it('keeps the useful part of a provider error', async () => {
    stubProvider(async () => { throw new Error('image exceeds the 5MB limit'); });
    const body = await (await post({ image: TINY_PNG })).json();
    expect(body.error).toContain('image exceeds the 5MB limit');
  });
});
