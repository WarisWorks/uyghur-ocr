/**
 * Anthropic (Claude) vision provider.
 *
 * Uses the official SDK rather than raw fetch. The SDK is a server-only
 * dependency — nothing under `src/` imports it, so it never reaches the browser
 * bundle.
 */

import Anthropic from '@anthropic-ai/sdk';
import { buildSystemPrompt, buildUserPrompt } from '../prompt.js';

/**
 * Transcription is a perception task rather than a reasoning one, so the
 * default effort is deliberately below the API default of `high`. Raise it via
 * ANTHROPIC_OCR_EFFORT for badly degraded or handwritten material.
 */
const DEFAULT_EFFORT = 'medium';

/** A page of dense Uyghur text is comfortably under this. */
const MAX_TOKENS = 8000;

/** @type {import('./types.js').VisionProvider} */
export const anthropicProvider = {
  id: 'anthropic',
  label: 'Claude',
  envKey: 'ANTHROPIC_API_KEY',
  defaultModel: 'claude-opus-5',
  docsUrl: 'https://docs.claude.com/en/api/getting-started',

  isConfigured(env) {
    return Boolean(env.ANTHROPIC_API_KEY);
  },

  async transcribe({ imageBase64, mimeType, language, hint, model, signal }, env) {
    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

    const response = await client.messages.create(
      {
        model: model || env.ANTHROPIC_OCR_MODEL || anthropicProvider.defaultModel,
        max_tokens: MAX_TOKENS,
        output_config: { effort: env.ANTHROPIC_OCR_EFFORT || DEFAULT_EFFORT },
        system: buildSystemPrompt(language),
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: mimeType, data: imageBase64 } },
              { type: 'text', text: buildUserPrompt(hint) },
            ],
          },
        ],
      },
      { signal },
    );

    // A safety decline arrives as HTTP 200 with stop_reason 'refusal', so it has
    // to be checked before reading the content blocks.
    if (response.stop_reason === 'refusal') {
      const error = new Error('The vision model declined to transcribe this image.');
      error.code = 'provider_refusal';
      error.status = 422;
      throw error;
    }

    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');

    return {
      text,
      model: response.model,
      stopReason: response.stop_reason,
      usage: {
        inputTokens: response.usage?.input_tokens,
        outputTokens: response.usage?.output_tokens,
      },
    };
  },
};
