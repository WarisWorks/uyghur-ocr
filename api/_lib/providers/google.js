/**
 * Google (Gemini) vision provider.
 *
 * Implemented over `fetch` for the same reason as the OpenAI provider — see the
 * note at the top of that file.
 */

import { buildSystemPrompt, buildUserPrompt } from '../prompt.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

/** @type {import('./types.js').VisionProvider} */
export const googleProvider = {
  id: 'google',
  label: 'Gemini',
  envKey: 'GOOGLE_API_KEY',
  defaultModel: 'gemini-2.0-flash',
  docsUrl: 'https://ai.google.dev/gemini-api/docs/vision',

  isConfigured(env) {
    return Boolean(env.GOOGLE_API_KEY);
  },

  async transcribe({ imageBase64, mimeType, language, hint, model, signal }, env) {
    const resolved = model || env.GOOGLE_OCR_MODEL || googleProvider.defaultModel;

    const response = await fetch(`${BASE}/${resolved}:generateContent`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        // Header auth rather than a query parameter, so the key cannot leak
        // into request logs or error messages that echo the URL.
        'x-goog-api-key': env.GOOGLE_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildSystemPrompt(language) }] },
        contents: [
          {
            role: 'user',
            parts: [
              { inline_data: { mime_type: mimeType, data: imageBase64 } },
              { text: buildUserPrompt(hint) },
            ],
          },
        ],
        generationConfig: { maxOutputTokens: 8000, temperature: 0 },
      }),
    });

    if (!response.ok) {
      let detail = '';
      try {
        detail = (await response.json())?.error?.message ?? '';
      } catch {
        // Non-JSON error body; nothing safe to surface.
      }
      const error = new Error(`Gemini request failed (${response.status})${detail ? `: ${detail}` : ''}`);
      error.status = response.status === 429 ? 429 : 502;
      error.code = 'provider_error';
      throw error;
    }

    const data = await response.json();
    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('');

    return {
      text,
      model: resolved,
      stopReason: candidate?.finishReason,
      usage: {
        inputTokens: data.usageMetadata?.promptTokenCount,
        outputTokens: data.usageMetadata?.candidatesTokenCount,
      },
    };
  },
};
