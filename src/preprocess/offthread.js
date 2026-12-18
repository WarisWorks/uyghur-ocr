/**
 * Run the preprocessing pipeline in a Web Worker, falling back to the main
 * thread where workers are unavailable (tests, very old browsers) or fail.
 *
 * The fallback is not an error path the user should notice: preprocessing
 * produces the same pixels either way, only the responsiveness differs.
 */

import { runPipeline } from './pipeline';

let worker = null;
let workerBroken = false;
let nextId = 0;
/** @type {Map<number, {resolve: Function, reject: Function}>} */
const pending = new Map();

function getWorker() {
  if (workerBroken || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => {
      const { id, ok, error, ...rest } = event.data;
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) entry.resolve(rest);
      else entry.reject(new Error(error));
    };
    worker.onerror = (event) => {
      // A worker that cannot even load (CSP, bundler mismatch) is abandoned
      // for the session; every waiting call falls back to the main thread.
      event.preventDefault?.();
      workerBroken = true;
      for (const entry of pending.values()) entry.reject(new Error('worker failed'));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
    return worker;
  } catch {
    workerBroken = true;
    return null;
  }
}

/**
 * Same contract as `runPipeline`, but asynchronous and off the main thread
 * when possible. The input raster's buffer is transferred to the worker and
 * must not be used by the caller afterwards.
 *
 * @param {import('./raster').Raster} raster
 * @param {import('./pipeline').PreprocessOptions} options
 * @returns {Promise<import('./pipeline').PreprocessResult & {offThread: boolean}>}
 */
export async function runPipelineOffThread(raster, options = {}) {
  const target = getWorker();
  if (!target) return { ...runPipeline(raster, options), offThread: false };

  // Keep a copy only for the fallback: if the worker dies mid-job the
  // transferred buffer is gone with it.
  const backup = new Uint8ClampedArray(raster.data);
  const id = nextId++;

  try {
    const result = await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      const buffer = raster.data.buffer;
      target.postMessage(
        { id, width: raster.width, height: raster.height, buffer, options },
        [buffer],
      );
    });
    return {
      image: { width: result.width, height: result.height, data: new Uint8ClampedArray(result.buffer) },
      steps: result.steps,
      stats: result.stats,
      skewAngle: result.skewAngle,
      preset: result.preset,
      straightened: result.straightened ?? null,
      offThread: true,
    };
  } catch {
    const restored = { width: raster.width, height: raster.height, data: backup };
    return { ...runPipeline(restored, options), offThread: false };
  }
}
