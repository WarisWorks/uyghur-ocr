/**
 * Part of a page: a rectangle kept as fractions of the image (0–1), so it
 * stays right whatever size the image is shown or read at.
 *
 * @typedef {{x: number, y: number, w: number, h: number}} Region
 */

/** Smaller than this share of either side, a selection is a stray click. */
export const MIN_REGION = 0.02;

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/**
 * The region spanned by two points (as fractions, in any order), clamped to
 * the image; null when it is too small to be a real selection.
 *
 * @returns {Region|null}
 */
export function regionFromPoints(a, b) {
  const x0 = clamp01(Math.min(a.x, b.x));
  const y0 = clamp01(Math.min(a.y, b.y));
  const x1 = clamp01(Math.max(a.x, b.x));
  const y1 = clamp01(Math.max(a.y, b.y));
  if (x1 - x0 < MIN_REGION || y1 - y0 < MIN_REGION) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The region in pixels of a width×height image, whole pixels, inside it. */
export function regionToPixels(region, width, height) {
  const x = Math.max(0, Math.floor(region.x * width));
  const y = Math.max(0, Math.floor(region.y * height));
  const right = Math.min(width, Math.ceil((region.x + region.w) * width));
  const bottom = Math.min(height, Math.ceil((region.y + region.h) * height));
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

/** Whether a region covers (nearly) the whole image, so cropping changes nothing. */
export function isWholeImage(region) {
  return !region || (region.x <= 0.005 && region.y <= 0.005 && region.w >= 0.99 && region.h >= 0.99);
}

/** The region of an image cut out, as a PNG data URL. */
export function cropDataUrl(src, region) {
  if (!src || isWholeImage(region)) return Promise.resolve(src);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const r = regionToPixels(region, img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = r.width;
      canvas.height = r.height;
      canvas.getContext('2d').drawImage(img, r.x, r.y, r.width, r.height, 0, 0, r.width, r.height);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Could not crop the image.'));
    img.src = src;
  });
}
