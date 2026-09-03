/**
 * The only part of the preprocessing module that touches the DOM.
 *
 * Isolating canvas access here keeps `pipeline.js`, `ops.js`, `analyze.js` and
 * `deskew.js` runnable (and testable) in plain Node.
 */

/**
 * Decode any image source into a Raster.
 *
 * @param {string | Blob | HTMLImageElement | ImageBitmap} source data URL, object URL, Blob or decoded image
 * @returns {Promise<import('./raster').Raster>}
 */
export async function toRaster(source) {
  const bitmap = await decode(source);
  const canvas = createCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  if (typeof bitmap.close === 'function') bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Encode a Raster back to a data URL.
 *
 * @param {import('./raster').Raster} raster
 * @param {{type?: string, quality?: number}} [opts]
 * @returns {string}
 */
export function toDataUrl(raster, { type = 'image/png', quality } = {}) {
  const canvas = createCanvas(raster.width, raster.height);
  const ctx = canvas.getContext('2d');
  ctx.putImageData(toImageData(raster), 0, 0);
  return canvas.toDataURL(type, quality);
}

/**
 * Encode a Raster to a Blob. Preferred over a data URL for large images —
 * base64 inflates the payload by a third and the string has to be held whole
 * in memory, which is what makes big scans fail on mobile.
 *
 * @param {import('./raster').Raster} raster
 * @param {{type?: string, quality?: number}} [opts]
 * @returns {Promise<Blob>}
 */
export function toBlob(raster, { type = 'image/png', quality } = {}) {
  const canvas = createCanvas(raster.width, raster.height);
  const ctx = canvas.getContext('2d');
  ctx.putImageData(toImageData(raster), 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Canvas encoding failed'))),
      type,
      quality,
    );
  });
}

/**
 * Convert a plain Raster into a real `ImageData` for `putImageData`.
 * A Raster produced by `getImageData` is already one and passes through.
 *
 * @param {import('./raster').Raster} raster
 * @returns {ImageData}
 */
export function toImageData(raster) {
  if (typeof ImageData !== 'undefined' && raster instanceof ImageData) return raster;
  const image = new ImageData(raster.width, raster.height);
  image.data.set(raster.data);
  return image;
}

/**
 * Downscale a source image so its longest edge fits `maxEdge`, returning a data
 * URL. Replaces the ad-hoc compression helper that previously lived in App.jsx,
 * and unlike it, preserves aspect ratio when the constraint is on height.
 *
 * @param {string | Blob} source
 * @param {number} maxEdge
 * @param {number} [quality]
 * @returns {Promise<string>}
 */
export async function downscaleToDataUrl(source, maxEdge, quality = 0.85) {
  const bitmap = await decode(source);
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  if (typeof bitmap.close === 'function') bitmap.close();
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Read the intrinsic dimensions of an image source without keeping it decoded.
 * @param {string | Blob} source
 * @returns {Promise<{width: number, height: number}>}
 */
export async function getDimensions(source) {
  const bitmap = await decode(source);
  const size = { width: bitmap.width, height: bitmap.height };
  if (typeof bitmap.close === 'function') bitmap.close();
  return size;
}

/**
 * Prefer OffscreenCanvas where available so preprocessing does not contend with
 * the main thread's layout work; fall back to a detached <canvas>.
 */
function createCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const canvas = new OffscreenCanvas(width, height);
      // Some older engines expose the constructor but not the encoders the
      // callers here rely on; fall through to <canvas> in that case.
      if (typeof canvas.convertToBlob === 'function' || typeof canvas.toDataURL === 'function') {
        return wrapOffscreen(canvas);
      }
    } catch {
      // fall through
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Give an OffscreenCanvas the `toDataURL`/`toBlob` surface the callers expect.
 */
function wrapOffscreen(canvas) {
  if (typeof canvas.toDataURL !== 'function') {
    // OffscreenCanvas has no synchronous encoder; a <canvas> is required for
    // callers that need a data URL, so decline the optimisation entirely
    // rather than half-support it.
    const fallback = document.createElement('canvas');
    fallback.width = canvas.width;
    fallback.height = canvas.height;
    return fallback;
  }
  return canvas;
}

/**
 * Decode a source into something `drawImage` accepts.
 * @param {string | Blob | HTMLImageElement | ImageBitmap} source
 */
async function decode(source) {
  if (typeof source === 'object' && source !== null && 'width' in source && 'height' in source && !(source instanceof Blob)) {
    return source;
  }
  if (source instanceof Blob) {
    if (typeof createImageBitmap === 'function') return createImageBitmap(source);
    const url = URL.createObjectURL(source);
    try {
      return await loadImageElement(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return loadImageElement(String(source));
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Needed so `getImageData` is not blocked by an origin taint when the
    // source is a remote URL rather than a data/object URL.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to decode image: ${String(src).slice(0, 64)}`));
    img.src = src;
  });
}
