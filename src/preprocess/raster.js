/**
 * Raster: a minimal, environment-independent image buffer.
 *
 * Structurally compatible with the DOM `ImageData` (same `width`, `height`,
 * `data` fields, RGBA order), so a real `ImageData` can be passed directly into
 * any op in this module — but because it is a plain object it can also be
 * constructed and asserted on in Node, which is what makes the preprocessing
 * pipeline unit-testable without a canvas or a headless browser.
 *
 * @typedef {{ width: number, height: number, data: Uint8ClampedArray }} Raster
 */

/**
 * Allocate a Raster. Without `data` the buffer is opaque black.
 *
 * @param {number} width
 * @param {number} height
 * @param {Uint8ClampedArray | number[]} [data] RGBA bytes, length width*height*4
 * @returns {Raster}
 */
export function createRaster(width, height, data) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError(`createRaster: invalid dimensions ${width}x${height}`);
  }
  const expected = width * height * 4;
  if (data) {
    if (data.length !== expected) {
      throw new RangeError(`createRaster: expected ${expected} bytes, received ${data.length}`);
    }
    return { width, height, data: data instanceof Uint8ClampedArray ? data : Uint8ClampedArray.from(data) };
  }
  const buf = new Uint8ClampedArray(expected);
  for (let i = 3; i < expected; i += 4) buf[i] = 255;
  return { width, height, data: buf };
}

/**
 * Copy a Raster, optionally reusing the source dimensions with a fresh buffer.
 * @param {Raster} src
 * @returns {Raster}
 */
export function cloneRaster(src) {
  return { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
}

/**
 * Build a Raster from a single-channel (0-255) luminance array. Useful in tests
 * and for ops that reason about intensity only.
 *
 * @param {number} width
 * @param {number} height
 * @param {ArrayLike<number>} gray length width*height
 * @returns {Raster}
 */
export function rasterFromGray(width, height, gray) {
  const out = createRaster(width, height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const v = gray[i];
    out.data[p] = v;
    out.data[p + 1] = v;
    out.data[p + 2] = v;
    out.data[p + 3] = 255;
  }
  return out;
}

/**
 * Extract the luminance channel of a Raster as a flat Uint8ClampedArray.
 * Uses the red channel when the image is already grayscale, otherwise Rec.601.
 *
 * @param {Raster} img
 * @returns {Uint8ClampedArray} length width*height
 */
export function toGrayArray(img) {
  const { width, height, data } = img;
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  return out;
}
