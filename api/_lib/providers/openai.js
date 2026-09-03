/**
 * OpenAI vision provider.
 *
 * Deliberately implemented over `fetch` rather than the `openai` SDK: the
 * request shape used here is small and stable, and this keeps the package from
 * carrying an SDK for a provider the deployment may never enable. Swap in the
 * official SDK if the integration grows beyond a single call.
 */

import { buildSystemPrompt, buildUserPrompt } from '../prompt.js';

const ENDPOINT = 'https://api.openai.com/v1/chat/completions';

/** @type {import('./types.js').VisionProvider} */
export const openaiProvider = {
  id: 'openai',
  label: 'OpenAI',
  envKey: 'OPENAI_API_KEY',
  defaultModel: 'gpt-4o',
  docsUrl: 'https://platform.openai.com/docs/guides/vision',

  isConfigured(env) {
    return Boolean(env.OPENAI_API_KEY);
  },

  async transcribe({ imageBase64, mimeType, language, hint, model, signal }, env) {
    const resolved = model || env.OPENAI_OCR_MODEL || openaiProvider.defaultModel;

    const response = await fetch(ENDPOINT, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: resolved,
        max_tokens: 8000,
        messages: [
          { role: 'system', content: buildSystemPrompt(language) },
          {
            role: 'user',
            content: [
              { type: 'text', text: buildUserPrompt(hint) },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}`, detail: 'high' } },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      throw await providerError(response, 'OpenAI');
    }

    const data = await response.json();
    const choice = data.choices?.[0];

    return {
      text: choice?.message?.content ?? '',
      model: data.model ?? resolved,
      stopReason: choice?.finish_reason,
      usage: {
        inputTokens: data.usage?.prompt_tokens,
        outputTokens: data.usage?.completion_tokens,
      },
    };
  },
};

/**
 * Turn a non-2xx provider response into an Error carrying a safe status, never
 * echoing the provider's raw body (which can contain request context).
 */
async function providerError(response, label) {
  let detail = '';
  try {
    const body = await response.json();
    detail = body?.error?.message ?? '';
  } catch {
    // A non-JSON error body carries nothing worth surfacing.
  }
  const error = new Error(`${label} request failed (${response.status})${detail ? `: ${detail}` : ''}`);
  error.status = response.status === 429 ? 429 : 502;
  error.code = 'provider_error';
  return error;
}
