/**
 * Provider registry and selection.
 *
 * Selection order:
 *   1. An explicit `OCR_FALLBACK_PROVIDER` env value, if that provider has a key.
 *   2. Otherwise the first registered provider that has a key.
 *
 * A request may not name its own provider. Letting the client choose would turn
 * the endpoint into an open relay for whichever provider keys the deployment
 * happens to hold.
 */

import { anthropicProvider } from './anthropic.js';
import { openaiProvider } from './openai.js';
import { googleProvider } from './google.js';

/** Registration order doubles as the auto-selection preference order. */
export const PROVIDERS = [anthropicProvider, openaiProvider, googleProvider];

/**
 * @param {Record<string, string|undefined>} env
 * @returns {import('./types.js').VisionProvider | null}
 */
export function selectProvider(env) {
  const requested = env.OCR_FALLBACK_PROVIDER;

  if (requested) {
    const provider = PROVIDERS.find((p) => p.id === requested);
    // A named-but-unconfigured provider is a deployment mistake worth failing
    // loudly on, rather than silently sending traffic somewhere unintended.
    if (!provider || !provider.isConfigured(env)) return null;
    return provider;
  }

  return PROVIDERS.find((p) => p.isConfigured(env)) ?? null;
}

/**
 * Describe the endpoint's capability without disclosing anything sensitive.
 * Used by the client to decide whether to offer the feature at all.
 *
 * @param {Record<string, string|undefined>} env
 */
export function describeAvailability(env) {
  const provider = selectProvider(env);
  return {
    available: Boolean(provider),
    provider: provider ? provider.id : null,
    label: provider ? provider.label : null,
    // Never the key, and never the full model list — only what is in use.
    model: provider ? (env[`${provider.id.toUpperCase()}_OCR_MODEL`] || provider.defaultModel) : null,
  };
}
