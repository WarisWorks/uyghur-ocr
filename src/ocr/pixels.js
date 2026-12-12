/**
 * The image being read, as one grey byte per pixel, for the skipped-row pass
 * in recovery.js.
 *
 * Browser-only (it needs createImageBitmap and a canvas). Anything that goes
 * wrong returns null: the skipped-row pass is an improvement, never a gate.
 *
 * @param {string | Blob} image  a data URL, object URL or Blob
 * @returns {Promise<{data: Uint8Array, width: number, height: number} | null>}
 */
export async function loadGray(image) {
  if (typeof createImageBitmap !== 'function') return null;
  try {
    const blob = image instanceof Blob ? image : await (await fetch(image)).blob();
    const bitmap = await createImageBitmap(blob);
    const { width, height } = bitmap;
    const canvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    bitmap.close?.();
    return { data: toGray(context.getImageData(0, 0, width, height).data), width, height };
  } catch (err) {
    console.warn('Could not read the page pixels; skipped-line recovery is off for this page:', err);
    return null;
  }
}

/** Luma from RGBA. */
export function toGray(rgba) {
  const gray = new Uint8Array(rgba.length >> 2);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
    gray[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return gray;
}
