/**
 * Where the OCR engine loads its runtime assets from.
 *
 * tesseract.js defaults to fetching its worker script, WASM core and language
 * models from a public CDN at first use. That has three consequences worth
 * controlling explicitly for this project:
 *
 *  1. The PWA cannot work offline, however much of the app shell is cached.
 *  2. Every recognition announces itself to a third party. For a tool whose
 *     users are frequently working with material they would rather not
 *     advertise, that is a real consideration, not a theoretical one.
 *  3. The CDN is a single point of failure the app cannot recover from.
 *
 * Self-hosting solves all three but costs roughly 5.6 MB of WASM in the deploy,
 * so it is opt-in rather than the default. Run `npm run vendor:tesseract` to
 * copy the assets into `public/tesseract/`, then set the env vars below.
 *
 * Any of these may be set in `.env` / `.env.local`:
 *   VITE_TESSERACT_WORKER_PATH  e.g. /tesseract/worker.min.js
 *   VITE_TESSERACT_CORE_PATH    e.g. /tesseract
 *   VITE_TESSERACT_LANG_PATH    e.g. /tesseract/lang
 *
 * Leaving a value unset keeps tesseract.js's own default for that asset, so the
 * three can be adopted independently — language models are by far the largest
 * and may reasonably stay remote while the core is self-hosted.
 */

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};

/**
 * Build the asset-path options for `createWorker`, omitting anything unset so
 * tesseract.js falls back to its own defaults.
 *
 * @returns {{workerPath?: string, corePath?: string, langPath?: string}}
 */
export function assetPaths() {
  const paths = {};
  if (env.VITE_TESSERACT_WORKER_PATH) paths.workerPath = env.VITE_TESSERACT_WORKER_PATH;
  if (env.VITE_TESSERACT_CORE_PATH) paths.corePath = env.VITE_TESSERACT_CORE_PATH;
  if (env.VITE_TESSERACT_LANG_PATH) paths.langPath = env.VITE_TESSERACT_LANG_PATH;
  return paths;
}

/** True when every asset is served from this origin, i.e. OCR can run offline. */
export function isSelfHosted() {
  const paths = assetPaths();
  return Boolean(paths.workerPath && paths.corePath && paths.langPath);
}
