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

/** Test seam: drop all recorded state, including daily quotas. */
export function resetRateLimit() {
  hits.clear();
  dailyUsage.clear();
  globalUsage.day = '';
  globalUsage.count = 0;
}

// ── Daily quota ─────────────────────────────────────────────────────────────
//
// The per-minute limit above stops bursts; it does nothing about a steady
// trickle that adds up to a large bill. A daily allowance per client, plus a
// ceiling across all clients, bounds what one day can cost. Same caveat as
// above: in-memory and per instance, so the true ceiling is the configured
// value times the number of warm instances. It is a guard, not an invoice.

/** Per-client AI transcriptions per UTC day when not configured. */
export const DEFAULT_DAILY_LIMIT = 30;
/** All clients together, per instance and UTC day, when not configured. */
export const DEFAULT_GLOBAL_DAILY_LIMIT = 500;

/** @type {Map<string, {day: string, count: number}>} */
const dailyUsage = new Map();
const globalUsage = { day: '', count: 0 };

/**
 * Read the configured limits. `0` disables a limit.
 * @param {Record<string, string|undefined>} env
 */
export function quotaLimits(env = {}) {
  const read = (name, fallback) => {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number.parseInt(raw, 10);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  };
  return {
    perClient: read('OCR_FALLBACK_DAILY_LIMIT', DEFAULT_DAILY_LIMIT),
    global: read('OCR_FALLBACK_GLOBAL_DAILY_LIMIT', DEFAULT_GLOBAL_DAILY_LIMIT),
  };
}

/**
 * @typedef {object} QuotaStatus
 * @property {boolean} allowed
 * @property {number|null} limit       per-client daily limit, null when unlimited
 * @property {number|null} remaining   for this client, null when unlimited
 * @property {string} resetAt          ISO time of the next UTC midnight
 * @property {'client'|'global'|null} exhausted  which limit refused the request
 */

/**
 * Check — and, with `consume`, spend — one unit of today's allowance.
 *
 * @param {string} key
 * @param {{env?: Record<string, string|undefined>, consume?: boolean, now?: number}} [options]
 * @returns {QuotaStatus}
 */
export function dailyQuota(key, { env = {}, consume = false, now = Date.now() } = {}) {
  const limits = quotaLimits(env);
  const day = new Date(now).toISOString().slice(0, 10);
  const resetAt = new Date(`${day}T00:00:00.000Z`);
  resetAt.setUTCDate(resetAt.getUTCDate() + 1);

  if (globalUsage.day !== day) {
    globalUsage.day = day;
    globalUsage.count = 0;
  }
  let usage = dailyUsage.get(key);
  if (!usage || usage.day !== day) {
    usage = { day, count: 0 };
    dailyUsage.set(key, usage);
  }

  const clientLimited = limits.perClient > 0;
  const status = (allowed, exhausted, count) => ({
    allowed,
    limit: clientLimited ? limits.perClient : null,
    remaining: clientLimited ? Math.max(0, limits.perClient - count) : null,
    resetAt: resetAt.toISOString(),
    exhausted,
  });

  if (clientLimited && usage.count >= limits.perClient) return status(false, 'client', usage.count);
  if (limits.global > 0 && globalUsage.count >= limits.global) return status(false, 'global', usage.count);

  if (consume) {
    usage.count++;
    globalUsage.count++;
  }

  // Yesterday's entries are dead weight once the day turns over.
  if (dailyUsage.size > 5000) {
    for (const [k, v] of dailyUsage) if (v.day !== day) dailyUsage.delete(k);
  }

  return status(true, null, usage.count);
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
