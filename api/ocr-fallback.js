/**
 * Vision-model OCR fallback.
 *
 *   GET  /api/ocr-fallback  → capability probe; tells the client whether to
 *                             offer the feature, without disclosing anything
 *                             about the credentials behind it.
 *   POST /api/ocr-fallback  → transcribe one image.
 *
 * Security posture:
 *   - API keys live only in server environment variables and are never sent to
 *     the client, echoed in a response, or written to a log.
 *   - The client cannot choose the provider or the model. Both are deployment
 *     configuration, so the endpoint cannot be used as a relay to whichever
 *     provider happens to be configured.
 *   - Images are held in memory for the duration of the request and are never
 *     written to disk, logged, or retained. Nothing here stores user content;
 *     any future corpus contribution must be a separate, explicitly opt-in path.
 *
 * Runs on the Node.js runtime because the Anthropic SDK expects it.
 */

import { selectProvider, describeAvailability } from './_lib/providers/index.js';
import { validateRequest, MAX_IMAGE_BYTES } from './_lib/validate.js';
import { rateLimit, clientKey, dailyQuota } from './_lib/ratelimit.js';

/** Providers can be slow on a dense page; give them room but not forever. */
const TIMEOUT_MS = 90_000;

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const availability = describeAvailability(process.env);
    return json(res, 200, {
      ...availability,
      // Only meaningful when the feature is on; a peek, never a spend.
      quota: availability.available ? publicQuota(dailyQuota(clientKey(req.headers), { env: process.env })) : null,
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return json(res, 405, { error: 'Method not allowed.', code: 'method_not_allowed' });
  }

  const client = clientKey(req.headers);
  const limit = rateLimit(client);
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSeconds));
    return json(res, 429, {
      error: 'Too many requests. Please wait a moment and try again.',
      code: 'rate_limited',
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }

  const provider = selectProvider(process.env);
  if (!provider) {
    return json(res, 503, {
      error: 'AI fallback is not configured on this deployment.',
      code: 'not_configured',
    });
  }

  const parsed = await readJsonBody(req);
  if (!parsed.ok) return json(res, parsed.error.status, { error: parsed.error.message, code: parsed.error.code });

  const validated = validateRequest(parsed.value);
  if (!validated.ok) {
    return json(res, validated.error.status, { error: validated.error.message, code: validated.error.code });
  }

  // Spent only once the request is known to be valid, so a malformed upload
  // does not eat into the user's allowance.
  const quota = dailyQuota(client, { env: process.env, consume: true });
  if (!quota.allowed) {
    return json(res, 429, {
      error: quota.exhausted === 'global'
        ? 'The AI reading service has reached its limit for today. Please try again tomorrow.'
        : 'You have used today\'s AI readings. The allowance resets at midnight UTC.',
      code: 'quota_exceeded',
      quota: publicQuota(quota),
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const started = Date.now();
    const result = await provider.transcribe(
      { ...validated.value, signal: controller.signal },
      process.env,
    );

    return json(res, 200, {
      text: normalizeOutput(result.text),
      provider: provider.id,
      providerLabel: provider.label,
      model: result.model,
      durationMs: Date.now() - started,
      usage: result.usage ?? null,
      quota: publicQuota(quota),
    });
  } catch (error) {
    return json(res, statusFor(error), {
      // `error.message` here is either one we wrote or a provider message with
      // the key already stripped by the provider module.
      error: safeMessage(error),
      code: error?.code ?? 'provider_error',
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The quota fields a client may see. */
function publicQuota(quota) {
  return { limit: quota.limit, remaining: quota.remaining, resetAt: quota.resetAt };
}

/**
 * Vision models are prone to wrapping a transcription in a code fence despite
 * being told not to. Stripping it here keeps that failure mode out of the
 * user's text box.
 */
export function normalizeOutput(text) {
  if (typeof text !== 'string') return '';
  let out = text.trim();

  const fence = /^```(?:[a-z]*)\n([\s\S]*?)\n?```$/i.exec(out);
  if (fence) out = fence[1];

  return out.trim();
}

/**
 * Read and size-limit the request body.
 *
 * Vercel parses JSON bodies automatically, but the function may also run behind
 * a runtime that does not, so both cases are handled. The streaming path
 * enforces the size cap while reading rather than after, so an oversized upload
 * is dropped instead of being buffered in full.
 */
async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return { ok: true, value: req.body };

  if (typeof req.body === 'string') {
    try {
      return { ok: true, value: JSON.parse(req.body) };
    } catch {
      return bodyError('Request body is not valid JSON.', 'invalid_json', 400);
    }
  }

  // Base64 inflates by ~4/3, and the JSON envelope adds a little more.
  const maxBytes = Math.ceil(MAX_IMAGE_BYTES * 1.4);
  const chunks = [];
  let total = 0;

  try {
    for await (const chunk of req) {
      total += chunk.length;
      if (total > maxBytes) {
        return bodyError('Request body is too large.', 'image_too_large', 413);
      }
      chunks.push(chunk);
    }
  } catch {
    return bodyError('Could not read the request body.', 'invalid_body', 400);
  }

  if (total === 0) return bodyError('Request body is empty.', 'invalid_body', 400);

  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) };
  } catch {
    return bodyError('Request body is not valid JSON.', 'invalid_json', 400);
  }
}

function bodyError(message, code, status) {
  return { ok: false, error: { message, code, status } };
}

function statusFor(error) {
  if (error?.name === 'AbortError') return 504;
  if (typeof error?.status === 'number' && error.status >= 400 && error.status < 600) return error.status;
  return 502;
}

function safeMessage(error) {
  if (error?.name === 'AbortError') return 'The transcription request timed out.';
  return redactSecrets(error?.message) || 'The transcription provider returned an error.';
}

/**
 * Remove credentials from a message before it leaves the server.
 *
 * Provider error messages are surfaced to the user because they are often
 * genuinely useful ("image exceeds 5MB", "model not found"). But an SDK or a
 * provider is free to include the request context — including the key — in a
 * message, and there is no way to audit that for every provider and version.
 * So the message is scrubbed unconditionally on the way out: first by exact
 * match against the values actually held in this environment, then by shape for
 * anything key-like that arrived from elsewhere.
 *
 * @param {unknown} message
 * @returns {string}
 */
export function redactSecrets(message) {
  if (typeof message !== 'string' || !message) return '';
  let out = message;

  // Exact values this deployment holds. Checked longest-first so that a key
  // which is a prefix of another cannot leave a fragment behind.
  const secrets = Object.entries(process.env)
    .filter(([name, value]) => SECRET_ENV_PATTERN.test(name) && typeof value === 'string' && value.length >= 8)
    .map(([, value]) => value)
    .sort((a, b) => b.length - a.length);

  for (const secret of secrets) {
    out = out.split(secret).join('[redacted]');
  }

  // Anything else shaped like a provider credential.
  return out.replace(SECRET_SHAPE_PATTERN, '[redacted]');
}

const SECRET_ENV_PATTERN = /(API_KEY|_TOKEN|_SECRET|PASSWORD)$/i;

/**
 * Recognisable credential shapes: Anthropic and OpenAI (`sk-...`), Google
 * (`AIza...`), and generic long bearer tokens.
 */
const SECRET_SHAPE_PATTERN = /\b(sk-[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{16,}|Bearer\s+[A-Za-z0-9._-]{16,})/g;

function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  // The image and its transcription are user content; never let a shared cache
  // hold either.
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}
