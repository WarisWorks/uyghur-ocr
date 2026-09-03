/**
 * Coordinate mapping between OCR image space and screen space.
 *
 * Bounding boxes come back in the pixel coordinates of the image the engine
 * actually saw — which, after preprocessing, is usually neither the original
 * upload nor the size it is displayed at. Every overlay position and every
 * click therefore has to cross that boundary, and getting it wrong puts the
 * boxes subtly out of register with the text, which is worse than not drawing
 * them at all.
 *
 * Kept pure and separate from the React component so the mapping can be tested
 * directly rather than by eye.
 */

/**
 * @typedef {{x0: number, y0: number, x1: number, y1: number}} Box
 * @typedef {{width: number, height: number}} Size
 * @typedef {{scale: number, offsetX: number, offsetY: number}} Transform
 */

/**
 * Compute the transform that fits an image inside a container the way CSS
 * `object-fit: contain` does: scaled uniformly to fit, then centred.
 *
 * @param {Size} image
 * @param {Size} container
 * @returns {Transform}
 */
export function fitTransform(image, container) {
  if (!image?.width || !image?.height || !container?.width || !container?.height) {
    return { scale: 1, offsetX: 0, offsetY: 0 };
  }

  const scale = Math.min(container.width / image.width, container.height / image.height);
  return {
    scale,
    offsetX: (container.width - image.width * scale) / 2,
    offsetY: (container.height - image.height * scale) / 2,
  };
}

/**
 * Project a box from image space into container space.
 *
 * Returns left/top/width/height because that is what CSS absolute positioning
 * needs, and converting at the boundary keeps the arithmetic out of the JSX.
 *
 * @param {Box} box
 * @param {Transform} transform
 * @returns {{left: number, top: number, width: number, height: number}}
 */
export function boxToStyle(box, transform) {
  const normalized = normalizeBox(box);
  const { scale, offsetX, offsetY } = transform;
  return {
    left: normalized.x0 * scale + offsetX,
    top: normalized.y0 * scale + offsetY,
    width: (normalized.x1 - normalized.x0) * scale,
    height: (normalized.y1 - normalized.y0) * scale,
  };
}

/**
 * Project a point from container space back into image space, so a click can be
 * matched against the boxes.
 *
 * @param {{x: number, y: number}} point
 * @param {Transform} transform
 * @returns {{x: number, y: number}}
 */
export function pointToImage(point, transform) {
  const { scale, offsetX, offsetY } = transform;
  if (!scale) return { x: 0, y: 0 };
  return { x: (point.x - offsetX) / scale, y: (point.y - offsetY) / scale };
}

/**
 * Ensure x0 <= x1 and y0 <= y1.
 *
 * Tesseract's boxes are well-ordered, but a box that has been through a
 * rotation, or one supplied by another engine, may not be. Every consumer here
 * assumes ordering, so it is enforced once at the edge.
 *
 * @param {Box} box
 * @returns {Box}
 */
export function normalizeBox(box) {
  if (!box) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return {
    x0: Math.min(box.x0, box.x1),
    y0: Math.min(box.y0, box.y1),
    x1: Math.max(box.x0, box.x1),
    y1: Math.max(box.y0, box.y1),
  };
}

/**
 * Whether a point falls inside a box.
 *
 * `padding` grows the hit area without growing the drawn box: word boxes on a
 * dense page are only a few pixels tall on screen, and an exact hit test makes
 * them frustrating to click.
 *
 * @param {Box} box
 * @param {{x: number, y: number}} point
 * @param {number} [padding] in image-space pixels
 * @returns {boolean}
 */
export function boxContains(box, point, padding = 0) {
  const b = normalizeBox(box);
  return (
    point.x >= b.x0 - padding
    && point.x <= b.x1 + padding
    && point.y >= b.y0 - padding
    && point.y <= b.y1 + padding
  );
}

/** Area of a box, used to prefer the tightest match when boxes overlap. */
export function boxArea(box) {
  const b = normalizeBox(box);
  return Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0);
}

/**
 * The smallest box containing all of the given boxes, or null for none.
 * @param {Box[]} boxes
 * @returns {Box | null}
 */
export function boundingBox(boxes) {
  const valid = (boxes ?? []).filter(Boolean).map(normalizeBox);
  if (!valid.length) return null;

  return valid.reduce((acc, box) => ({
    x0: Math.min(acc.x0, box.x0),
    y0: Math.min(acc.y0, box.y0),
    x1: Math.max(acc.x1, box.x1),
    y1: Math.max(acc.y1, box.y1),
  }));
}

/**
 * Whether a box carries usable geometry.
 *
 * A vision-model result has no per-word boxes at all and normalises to zeroes;
 * the overlay must not draw a pile of degenerate rectangles in the corner.
 *
 * @param {Box} box
 * @returns {boolean}
 */
export function hasGeometry(box) {
  return boxArea(box) > 0;
}
