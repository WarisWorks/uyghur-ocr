/**
 * Best-effort in-memory rate limiting.
 *
 * IMPORTANT LIMITATION: serverless functions scale horizontally and instances
 * are recycled, so this state is neither shared between instances nor durable.
 * It raises the cost of casual abuse of a paid endpoint; it is not a security
 * control. A deployment that needs a real limit should put one in front of the
 * function (Vercel Firewall, Upstash Redis, an API gateway) — this is a floor,
 * not a ceiling.
 */

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 10;

/** @type {Map<string, number[]>} */
const hits = new Map();

/**
 * Record a request and report whether it is permitted.
 *
 * @param {string} key usually the client IP
 * @param {{windowMs?: number, max?: number}} [opts]
 * @returns {{allowed: boolean, remaining: number, retryAfterSeconds: number}}
 */
export function rateLimit(key, { windowMs = WINDOW_MS, max = MAX_REQUESTS_PER_WINDOW } = {}) {
  const now = Date.now();
  const cutoff = now - windowMs;

  const timestamps = (hits.get(key) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= max) {
    const retryAfterSeconds = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
    hits.set(key, timestamps);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  timestamps.push(now);
  hits.set(key, timestamps);

  // Opportunistic sweep so a long-lived instance does not accumulate entries
  // for clients that never return.
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (v.every((t) => t <= cutoff)) hits.delete(k);
    }
  }

  return { allowed: true, remaining: max - timestamps.length, retryAfterSeconds: 0 };
}

/** Test seam: drop all recorded state. */
export function resetRateLimit() {
  hits.clear();
}

/**
 * Derive a client identifier from the request headers.
 * Falls back to a constant so a request with no usable header is still counted
 * (conservatively, against a shared bucket) rather than escaping the limit.
 */
export function clientKey(headers) {
  const get = (name) => (typeof headers.get === 'function' ? headers.get(name) : headers[name]);
  const forwarded = get('x-forwarded-for');
  if (forwarded) return String(forwarded).split(',')[0].trim();
  return String(get('x-real-ip') || 'unknown');
}
