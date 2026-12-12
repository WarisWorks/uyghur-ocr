/**
 * Dot leaders: the rows of dots in a table of contents that lead the eye from
 * an entry to its page number ("نۇر ............ 111").
 *
 * Tesseract reads a leader as a string of symbols, and the symbols spill into
 * the words beside them; on a test contents page whole entries were lost to
 * it. Erasing the leaders before recognition leaves the entry and its number
 * with white space between, which is how they are meant to be read.
 *
 * A leader is told apart from the dots of Uyghur letters by three things
 * together: at least four dots of like size on one level, evenly spaced, and
 * nothing else on that stretch of the line. Letter dots always sit above or
 * below a letter body, so the last test alone rules them out; the first two
 * keep an ellipsis ("...", three dots) and dotted rules of odd spacing.
 */

import { toGrayArray } from './raster';
import { otsuThreshold } from './ops';

/** Fewest dots that make a leader. An ellipsis has three. */
const MIN_DOTS = 4;

/**
 * Connected dark regions (4-connected), with their boxes and pixel counts.
 *
 * @param {Uint8Array|Uint8ClampedArray} gray  one byte per pixel
 * @returns {Array<{x0: number, y0: number, x1: number, y1: number, n: number}>}
 */
export function connectedComponents(gray, width, height, threshold) {
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const components = [];

  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] > threshold) continue;
    let x0 = width;
    let y0 = height;
    let x1 = 0;
    let y1 = 0;
    let n = 0;
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const p = stack[--top];
      const x = p % width;
      const y = (p - x) / width;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && !seen[p - 1] && gray[p - 1] <= threshold) { seen[p - 1] = 1; stack[top++] = p - 1; }
      if (x < width - 1 && !seen[p + 1] && gray[p + 1] <= threshold) { seen[p + 1] = 1; stack[top++] = p + 1; }
      if (y > 0 && !seen[p - width] && gray[p - width] <= threshold) { seen[p - width] = 1; stack[top++] = p - width; }
      if (y < height - 1 && !seen[p + width] && gray[p + width] <= threshold) { seen[p + width] = 1; stack[top++] = p + width; }
    }
    components.push({ x0, y0, x1: x1 + 1, y1: y1 + 1, n });
  }
  return components;
}

/**
 * The dot leaders on a page, each as the list of its dots' boxes.
 *
 * @param {Array<{x0: number, y0: number, x1: number, y1: number, n: number}>} components
 * @returns {Array<Array<{x0: number, y0: number, x1: number, y1: number}>>}
 */
export function findDotLeaders(components) {
  const heights = components.filter((c) => c.n > 4).map((c) => c.y1 - c.y0).sort((a, b) => a - b);
  if (!heights.length) return [];
  // The tall end of the height distribution is a line of type.
  const textHeight = heights[Math.floor(heights.length * 0.9)];
  const maxDot = Math.max(3, textHeight * 0.45);

  const dots = components
    .map((c, id) => ({ ...c, id, w: c.x1 - c.x0, h: c.y1 - c.y0 }))
    .filter((c) => c.w >= 2 && c.h >= 2 && c.w <= maxDot && c.h <= maxDot
      && c.w / c.h < 2.2 && c.h / c.w < 2.2 && c.n >= 0.4 * c.w * c.h)
    .map((c) => ({ ...c, cx: (c.x0 + c.x1) / 2, cy: (c.y0 + c.y1) / 2, s: Math.max(c.w, c.h) }))
    .sort((a, b) => a.cx - b.cx);

  const used = new Set();
  const leaders = [];
  for (let i = 0; i < dots.length; i++) {
    if (used.has(dots[i].id)) continue;

    // Chain dots of like size, on one level, left to right.
    const run = [dots[i]];
    let last = dots[i];
    for (let j = i + 1; j < dots.length && dots[j].cx - last.cx <= last.s * 6; j++) {
      const d = dots[j];
      if (used.has(d.id) || d.cx <= last.cx) continue;
      if (Math.abs(d.cy - last.cy) > Math.max(2, last.s * 0.6)) continue;
      if (d.s > last.s * 2 || last.s > d.s * 2) continue;
      run.push(d);
      last = d;
    }
    if (run.length < MIN_DOTS) continue;

    // Evenly spaced.
    const gaps = run.slice(1).map((d, k) => d.cx - run[k].cx).sort((a, b) => a - b);
    const median = gaps[gaps.length >> 1];
    if (gaps[gaps.length - 1] > median * 1.8 || gaps[0] < median * 0.5) continue;

    // Alone on the line: no letter body anywhere along the run.
    const ids = new Set(run.map((d) => d.id));
    const left = run[0].x0;
    const right = run[run.length - 1].x1;
    const level = run.reduce((sum, d) => sum + d.cy, 0) / run.length;
    const above = level - textHeight * 0.7;
    const below = level + textHeight * 0.7;
    const crowded = components.some((c, id) => !ids.has(id) && c.n > 4
      && c.x1 > left && c.x0 < right && c.y1 > above && c.y0 < below);
    if (crowded) continue;

    for (const d of run) used.add(d.id);
    leaders.push(run.map(({ x0, y0, x1, y1 }) => ({ x0, y0, x1, y1 })));
  }
  return leaders;
}

/**
 * Paint every dot leader white.
 *
 * @param {import('./raster').Raster} img
 * @returns {{image: import('./raster').Raster, leaders: number}}
 */
export function removeDotLeaders(img) {
  const { width, height } = img;
  const gray = toGrayArray(img);
  const leaders = findDotLeaders(connectedComponents(gray, width, height, otsuThreshold(img)));
  if (!leaders.length) return { image: img, leaders: 0 };

  const data = new Uint8ClampedArray(img.data);
  for (const dot of leaders.flat()) {
    // A margin takes the anti-aliased edge too, which would read as a speck.
    const m = Math.ceil(Math.max(dot.x1 - dot.x0, dot.y1 - dot.y0) * 0.4);
    for (let y = Math.max(0, dot.y0 - m); y < Math.min(height, dot.y1 + m); y++) {
      for (let x = Math.max(0, dot.x0 - m); x < Math.min(width, dot.x1 + m); x++) {
        const i = (y * width + x) * 4;
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
      }
    }
  }
  return { image: { width, height, data }, leaders: leaders.length };
}
