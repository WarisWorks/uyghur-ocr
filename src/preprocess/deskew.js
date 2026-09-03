/**
 * Skew estimation and correction.
 *
 * Photographs and flatbed scans of Uyghur books are routinely a degree or two
 * off horizontal. Tesseract's line finder assumes near-horizontal baselines, so
 * even a small skew merges adjacent lines and wrecks recognition — deskewing is
 * one of the cheapest accuracy wins available.
 *
 * Method: for each candidate angle, project the foreground pixels onto the
 * vertical axis and score how "peaky" the resulting profile is. When the page
 * is level, every text line contributes a sharp peak and every gutter a deep
 * trough; when it is skewed, lines smear across rows and the profile flattens.
 *
 * Rather than rotating the image once per candidate angle (O(pixels) resampling
 * each time), the projection is computed with a vertical shear — for small
 * angles `y' = y + x*tan(theta)` is an accurate stand-in for rotation and costs
 * one multiply-add per foreground pixel.
 */

import { toGrayArray } from './raster';
import { otsuThreshold } from './ops';
import { resize, rotate } from './ops';

/** Longest edge used for the search. Skew angle is scale-invariant, so working
 * on a downscaled copy costs nothing in accuracy and keeps the search fast. */
const ANALYSIS_MAX_EDGE = 800;

/**
 * Score a shear angle by the sharpness of the vertical projection profile.
 * @returns {number} higher is better aligned
 */
function scoreAngle(fg, width, height, tan) {
  // Shearing can push rows outside [0, height); the profile is widened to
  // cover the full excursion so no ink is discarded (which would bias the
  // score toward large angles).
  const spread = Math.ceil(Math.abs(tan) * width);
  const offset = spread;
  const rows = height + spread * 2;
  const profile = new Float64Array(rows);

  for (let y = 0; y < height; y++) {
    const base = y * width;
    for (let x = 0; x < width; x++) {
      if (fg[base + x] === 0) continue;
      const yy = offset + y + Math.round(x * tan);
      profile[yy] += 1;
    }
  }

  // Sum of squared first differences: maximised when ink is concentrated into
  // narrow bands separated by empty gutters.
  let score = 0;
  for (let i = 1; i < rows; i++) {
    const d = profile[i] - profile[i - 1];
    score += d * d;
  }
  return score;
}

/**
 * Estimate the skew of a page in degrees.
 *
 * @param {import('./raster').Raster} img
 * @param {{maxAngle?: number, coarseStep?: number, fineStep?: number}} [opts]
 * @returns {number} degrees; positive means the image must be rotated
 *   clockwise by this amount to level it. 0 when no reliable estimate exists.
 */
export function estimateSkew(img, { maxAngle = 8, coarseStep = 0.5, fineStep = 0.1 } = {}) {
  const scale = Math.min(1, ANALYSIS_MAX_EDGE / Math.max(img.width, img.height));
  const work = scale < 1
    ? resize(img, Math.round(img.width * scale), Math.round(img.height * scale))
    : img;

  const { width, height } = work;
  if (width < 8 || height < 8) return 0;

  const gray = toGrayArray(work);
  const threshold = otsuThreshold(work);

  // Foreground mask. If the image is light-on-dark the polarity is flipped so
  // that "foreground" always means ink.
  let dark = 0;
  for (let i = 0; i < gray.length; i++) if (gray[i] <= threshold) dark++;
  const inverted = dark / gray.length > 0.55;

  const fg = new Uint8Array(gray.length);
  let inkCount = 0;
  for (let i = 0; i < gray.length; i++) {
    const isDark = gray[i] <= threshold;
    const ink = inverted ? !isDark : isDark;
    if (ink) {
      fg[i] = 1;
      inkCount++;
    }
  }
  // Too little ink (or an almost entirely filled frame) to reason about.
  if (inkCount < width || inkCount > gray.length * 0.9) return 0;

  const search = (from, to, step) => {
    let bestAngle = 0;
    let bestScore = -Infinity;
    for (let a = from; a <= to + 1e-9; a += step) {
      const s = scoreAngle(fg, width, height, Math.tan((a * Math.PI) / 180));
      if (s > bestScore) {
        bestScore = s;
        bestAngle = a;
      }
    }
    return { bestAngle, bestScore };
  };

  const coarse = search(-maxAngle, maxAngle, coarseStep);
  const fine = search(
    Math.max(-maxAngle, coarse.bestAngle - coarseStep),
    Math.min(maxAngle, coarse.bestAngle + coarseStep),
    fineStep,
  );

  const baseline = scoreAngle(fg, width, height, 0);
  // Only claim a skew when correcting it measurably sharpens the profile.
  // Without this guard, noise in a level image yields a spurious fraction of a
  // degree and the page is rotated (and resampled) for nothing.
  if (fine.bestScore < baseline * 1.02) return 0;

  // The search finds the shear that flattens the page; the skew actually
  // present in the image is its negation. Returning the skew (rather than the
  // correcting shear) keeps the sign aligned with `ops.rotate`, so that
  // `rotate(img, -estimateSkew(img))` levels the page — the property asserted
  // in deskew.test.js.
  const skew = -fine.bestAngle;
  return Math.abs(skew) < fineStep ? 0 : skew;
}

/**
 * Estimate and correct skew in one step.
 *
 * @param {import('./raster').Raster} img
 * @param {{maxAngle?: number}} [opts]
 * @returns {{image: import('./raster').Raster, angle: number}}
 */
export function deskew(img, opts = {}) {
  const angle = estimateSkew(img, opts);
  if (angle === 0) {
    return { image: { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data) }, angle: 0 };
  }
  // `estimateSkew` reports the shear that best levels the page; undoing it means
  // rotating by the opposite sign.
  return { image: rotate(img, -angle), angle };
}
