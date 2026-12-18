/**
 * Preprocessing Web Worker.
 *
 * `runPipeline` is pure pixel arithmetic — Sauvola thresholding, deskew
 * search, median filtering — and on a phone photo it can take a second or
 * more. On the main thread that second is a frozen page: the progress bar
 * stops, taps are dropped. Here it runs beside the UI instead.
 *
 * Pixels cross the boundary as transferred ArrayBuffers, so nothing is copied
 * in either direction.
 */

import { runPipeline } from './pipeline';

self.onmessage = (event) => {
  const { id, width, height, buffer, options } = event.data;
  try {
    const raster = { width, height, data: new Uint8ClampedArray(buffer) };
    const result = runPipeline(raster, options);

    // A transferable buffer must be exactly the image, not a view into a
    // larger allocation.
    let pixels = result.image.data;
    if (pixels.byteOffset !== 0 || pixels.byteLength !== pixels.buffer.byteLength) {
      pixels = new Uint8ClampedArray(pixels);
    }

    self.postMessage({
      id,
      ok: true,
      width: result.image.width,
      height: result.image.height,
      buffer: pixels.buffer,
      steps: result.steps,
      stats: result.stats,
      skewAngle: result.skewAngle,
      preset: result.preset,
      straightened: result.straightened,
    }, [pixels.buffer]);
  } catch (error) {
    self.postMessage({ id, ok: false, error: error?.message ?? String(error) });
  }
};
