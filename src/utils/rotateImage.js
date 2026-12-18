/**
 * A copy of an image rotated by any angle, as a data URL, on a canvas just
 * big enough to hold it. Used where a CSS rotation will not do: inside a
 * scrolling box, a CSS-rotated image keeps its unrotated size, so a page
 * turned 90° spills out of it and cannot be scrolled to.
 */

/** Canvas size that holds a w×h image rotated by `degrees`. */
export function rotatedSize(width, height, degrees) {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return {
    width: Math.round(width * cos + height * sin),
    height: Math.round(width * sin + height * cos),
  };
}

/** The angle as a whole turn-free number of degrees, 0–359. */
export function normalizeAngle(degrees) {
  const n = Math.round(Number(degrees) || 0) % 360;
  return n < 0 ? n + 360 : n;
}

export function rotateDataUrl(src, degrees) {
  const angle = normalizeAngle(degrees);
  if (!src || angle === 0) return Promise.resolve(src);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const { width, height } = rotatedSize(img.naturalWidth, img.naturalHeight, angle);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      // A white page behind the corners a non-right angle leaves empty.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width / 2, height / 2);
      ctx.rotate((angle * Math.PI) / 180);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('Could not rotate the image.'));
    img.src = src;
  });
}
