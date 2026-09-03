/**
 * The contract every vision provider implements.
 *
 * Adding a provider means adding one file that exports this shape and
 * registering it in `index.js`. Nothing else in the codebase — not the HTTP
 * handler, not the client, not the UI — needs to know which providers exist.
 *
 * @typedef {object} TranscribeRequest
 * @property {string} imageBase64   raw base64, no data-URL prefix
 * @property {string} mimeType      e.g. 'image/png'
 * @property {string} language      traineddata-style code, e.g. 'uig'
 * @property {string} [hint]        optional user-supplied context
 * @property {string} [model]       override the provider's default model
 * @property {AbortSignal} [signal]
 *
 * @typedef {object} TranscribeResult
 * @property {string} text
 * @property {string} model         the model that actually ran
 * @property {{inputTokens?: number, outputTokens?: number}} [usage]
 * @property {string} [stopReason]
 *
 * @typedef {object} VisionProvider
 * @property {string} id            stable identifier used in config and logs
 * @property {string} label         human-readable name
 * @property {string} envKey        the environment variable holding its API key
 * @property {string} defaultModel
 * @property {string} docsUrl
 * @property {(env: Record<string, string|undefined>) => boolean} isConfigured
 * @property {(req: TranscribeRequest, env: Record<string, string|undefined>) => Promise<TranscribeResult>} transcribe
 */

export {};
