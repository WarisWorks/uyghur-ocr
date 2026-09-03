/**
 * Synthetic image fixtures. Building test images procedurally keeps the suite
 * dependency-free and lets each test state exactly the property it relies on
 * (line spacing, stroke weight, noise level) instead of hiding it in a binary.
 */

import { createRaster } from '../raster';

/**
 * A white page with evenly spaced horizontal bars standing in for text lines.
 *
 * @param {object} [opts]
 * @param {number} [opts.width]
 * @param {number} [opts.height]
 * @param {number} [opts.lineHeight]  bar thickness in pixels
 * @param {number} [opts.gap]         blank pixels between bars
 * @param {number} [opts.margin]      blank border
 * @param {boolean} [opts.inverted]   white bars on black instead
 */
export function makeTextPage({
  width = 240,
  height = 200,
  lineHeight = 8,
  gap = 10,
  margin = 20,
  inverted = false,
  ink = 0,
  paper = 255,
} = {}) {
  const bg = inverted ? ink : paper;
  const fg = inverted ? paper : ink;
  const img = createRaster(width, height);
  fill(img, bg);

  for (let y = margin; y + lineHeight <= height - margin; y += lineHeight + gap) {
    for (let dy = 0; dy < lineHeight; dy++) {
      for (let x = margin; x < width - margin; x++) {
        setPixel(img, x, y + dy, fg);
      }
    }
  }
  return img;
}

/** A uniform field of one intensity. */
export function makeFlat(width, height, value) {
  const img = createRaster(width, height);
  fill(img, value);
  return img;
}

/**
 * A two-tone image: left half dark, right half light. Useful for asserting
 * threshold selection, which should land between the two levels.
 */
export function makeBimodal(width, height, dark = 40, light = 210) {
  const img = createRaster(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setPixel(img, x, y, x < width / 2 ? dark : light);
    }
  }
  return img;
}

/**
 * Sprinkle isolated opposite-polarity pixels onto an image to simulate speckle.
 * Uses a deterministic LCG so failures are reproducible.
 */
export function addSpeckle(img, amount = 0.02, seed = 12345) {
  const out = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
  let state = seed >>> 0;
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const total = img.width * img.height;
  const count = Math.round(total * amount);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(next() * img.width);
    const y = Math.floor(next() * img.height);
    const p = (y * img.width + x) * 4;
    const value = out.data[p] > 127 ? 0 : 255;
    out.data[p] = value;
    out.data[p + 1] = value;
    out.data[p + 2] = value;
  }
  return out;
}

/**
 * Apply an illumination gradient, as in a photo lit from one side.
 *
 * The gradient is multiplicative rather than additive because that is how real
 * lighting behaves: a shadow scales reflected luminance, it does not subtract a
 * constant. The distinction matters for these tests — an additive shade clamps
 * at 0 and leaves ink separable by a single global threshold, so it would not
 * actually exercise the case adaptive thresholding exists to handle.
 *
 * @param {import('../raster').Raster} img
 * @param {number} strength 0..1; the illumination runs from (1-strength) on the
 *   left to (1+strength) on the right.
 */
export function addGradient(img, strength = 0.5) {
  const out = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) };
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const p = (y * img.width + x) * 4;
      const factor = 1 - strength + (2 * strength * x) / img.width;
      out.data[p] *= factor;
      out.data[p + 1] *= factor;
      out.data[p + 2] *= factor;
    }
  }
  return out;
}

export function getPixel(img, x, y) {
  return img.data[(y * img.width + x) * 4];
}

function setPixel(img, x, y, value) {
  const p = (y * img.width + x) * 4;
  img.data[p] = value;
  img.data[p + 1] = value;
  img.data[p + 2] = value;
  img.data[p + 3] = 255;
}

function fill(img, value) {
  for (let p = 0; p < img.data.length; p += 4) {
    img.data[p] = value;
    img.data[p + 1] = value;
    img.data[p + 2] = value;
    img.data[p + 3] = 255;
  }
}
