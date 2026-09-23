import { describe, it, expect, beforeEach } from 'vitest';
import { normalizeOutput, redactSecrets } from '../ocr-fallback.js';
import {
  rateLimit, resetRateLimit, clientKey, dailyQuota, quotaLimits, DEFAULT_DAILY_LIMIT,
} from '../_lib/ratelimit.js';

describe('normalizeOutput', () => {
  it('trims surrounding whitespace', () => {
    expect(normalizeOutput('  ئۇيغۇر  ')).toBe('ئۇيغۇر');
  });

  it('strips a markdown code fence the model added despite instructions', () => {
    expect(normalizeOutput('```\nئۇيغۇر تىلى\n```')).toBe('ئۇيغۇر تىلى');
    expect(normalizeOutput('```text\nhello\n```')).toBe('hello');
  });

  it('preserves internal line breaks, which carry the page layout', () => {
    expect(normalizeOutput('```\nline one\nline two\n```')).toBe('line one\nline two');
  });

  it('leaves a stray backtick inside real text alone', () => {
    expect(normalizeOutput('a ` b')).toBe('a ` b');
  });

  it('handles a non-string safely', () => {
    expect(normalizeOutput(null)).toBe('');
    expect(normalizeOutput(undefined)).toBe('');
    expect(normalizeOutput(42)).toBe('');
  });

  it('returns empty for an empty transcription', () => {
    expect(normalizeOutput('   ')).toBe('');
  });
});

describe('rateLimit', () => {
  beforeEach(() => resetRateLimit());

  it('allows requests up to the limit', () => {
    for (let i = 0; i < 10; i++) {
      expect(rateLimit('1.2.3.4').allowed).toBe(true);
    }
  });

  it('blocks the request after the limit', () => {
    for (let i = 0; i < 10; i++) rateLimit('1.2.3.4');
    const result = rateLimit('1.2.3.4');
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('counts each client separately', () => {
    for (let i = 0; i < 10; i++) rateLimit('1.2.3.4');
    expect(rateLimit('5.6.7.8').allowed).toBe(true);
  });

  it('reports the remaining allowance', () => {
    expect(rateLimit('a', { max: 3 }).remaining).toBe(2);
    expect(rateLimit('a', { max: 3 }).remaining).toBe(1);
    expect(rateLimit('a', { max: 3 }).remaining).toBe(0);
    expect(rateLimit('a', { max: 3 }).allowed).toBe(false);
  });

  it('lets requests through again once the window passes', () => {
    for (let i = 0; i < 3; i++) rateLimit('b', { max: 3, windowMs: 20 });
    expect(rateLimit('b', { max: 3, windowMs: 20 }).allowed).toBe(false);
    // A window of 0 means every prior hit is already outside it.
    expect(rateLimit('b', { max: 3, windowMs: 0 }).allowed).toBe(true);
  });
});

describe('clientKey', () => {
  it('reads the first address from x-forwarded-for', () => {
    expect(clientKey({ 'x-forwarded-for': '203.0.113.1, 70.41.3.18' })).toBe('203.0.113.1');
  });

  it('falls back to x-real-ip', () => {
    expect(clientKey({ 'x-real-ip': '203.0.113.9' })).toBe('203.0.113.9');
  });

  it('supports a Headers-like object', () => {
    const headers = new Map([['x-forwarded-for', '198.51.100.7']]);
    expect(clientKey(headers)).toBe('198.51.100.7');
  });

  it('buckets unidentifiable clients together rather than exempting them', () => {
    // Failing open here would make the limit trivially bypassable by stripping
    // a header.
    expect(clientKey({})).toBe('unknown');
  });
});

describe('redactSecrets', () => {
  it('removes an exact key value held in the environment', () => {
    process.env.TEST_PROVIDER_API_KEY = 'sk-ant-abcdefghijklmnop';
    try {
      expect(redactSecrets('failed with sk-ant-abcdefghijklmnop')).toBe('failed with [redacted]');
    } finally {
      delete process.env.TEST_PROVIDER_API_KEY;
    }
  });

  it('removes credential-shaped strings not present in the environment', () => {
    expect(redactSecrets('key sk-proj-ABCDEFGHIJKLMNOPQRST failed')).toBe('key [redacted] failed');
    expect(redactSecrets('AIzaSyABCDEFGHIJKLMNOPQRSTUV rejected')).toBe('[redacted] rejected');
    expect(redactSecrets('sent Bearer abcdefghijklmnopqrstuvwx')).toBe('sent [redacted]');
  });

  it('leaves an ordinary message intact', () => {
    expect(redactSecrets('Image exceeds the 5 MB limit.')).toBe('Image exceeds the 5 MB limit.');
  });

  it('handles a non-string safely', () => {
    expect(redactSecrets(null)).toBe('');
    expect(redactSecrets(undefined)).toBe('');
  });

  it('ignores short environment values that would over-redact', () => {
    // A short or empty value must not turn every message into [redacted].
    process.env.TEST_SHORT_API_KEY = 'abc';
    try {
      expect(redactSecrets('abcdefg is fine')).toBe('abcdefg is fine');
    } finally {
      delete process.env.TEST_SHORT_API_KEY;
    }
  });
});

describe('dailyQuota', () => {
  beforeEach(() => resetRateLimit());

  const noon = Date.parse('2026-03-10T12:00:00Z');

  it('allows up to the per-client limit, then refuses until the next UTC day', () => {
    const env = { OCR_FALLBACK_DAILY_LIMIT: '2' };
    expect(dailyQuota('a', { env, consume: true, now: noon }).remaining).toBe(1);
    expect(dailyQuota('a', { env, consume: true, now: noon }).remaining).toBe(0);
    const refused = dailyQuota('a', { env, consume: true, now: noon });
    expect(refused.allowed).toBe(false);
    expect(refused.exhausted).toBe('client');
    expect(refused.resetAt).toBe('2026-03-11T00:00:00.000Z');

    const tomorrow = Date.parse('2026-03-11T00:00:01Z');
    expect(dailyQuota('a', { env, consume: true, now: tomorrow }).allowed).toBe(true);
  });

  it('only spends when asked to', () => {
    const env = { OCR_FALLBACK_DAILY_LIMIT: '1' };
    dailyQuota('a', { env, now: noon });
    dailyQuota('a', { env, now: noon });
    expect(dailyQuota('a', { env, consume: true, now: noon }).allowed).toBe(true);
  });

  it('enforces a ceiling across all clients', () => {
    const env = { OCR_FALLBACK_DAILY_LIMIT: '10', OCR_FALLBACK_GLOBAL_DAILY_LIMIT: '2' };
    dailyQuota('a', { env, consume: true, now: noon });
    dailyQuota('b', { env, consume: true, now: noon });
    const refused = dailyQuota('c', { env, consume: true, now: noon });
    expect(refused.allowed).toBe(false);
    expect(refused.exhausted).toBe('global');
  });

  it('treats 0 as unlimited and ignores nonsense values', () => {
    expect(quotaLimits({ OCR_FALLBACK_DAILY_LIMIT: '0' }).perClient).toBe(0);
    expect(dailyQuota('a', { env: { OCR_FALLBACK_DAILY_LIMIT: '0' }, consume: true }).remaining).toBeNull();
    expect(quotaLimits({ OCR_FALLBACK_DAILY_LIMIT: 'lots' }).perClient).toBe(DEFAULT_DAILY_LIMIT);
  });
});
