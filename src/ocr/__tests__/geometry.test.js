import { describe, it, expect } from 'vitest';
import {
  fitTransform,
  boxToStyle,
  pointToImage,
  normalizeBox,
  boxContains,
  boxArea,
  boundingBox,
  hasGeometry,
} from '../geometry';

describe('fitTransform', () => {
  it('scales to fit a wider container, centring horizontally', () => {
    // 100x100 image in a 400x200 container: height binds, so scale is 2.
    const t = fitTransform({ width: 100, height: 100 }, { width: 400, height: 200 });
    expect(t.scale).toBe(2);
    expect(t.offsetX).toBe(100); // (400 - 200) / 2
    expect(t.offsetY).toBe(0);
  });

  it('scales to fit a taller container, centring vertically', () => {
    const t = fitTransform({ width: 100, height: 100 }, { width: 200, height: 400 });
    expect(t.scale).toBe(2);
    expect(t.offsetX).toBe(0);
    expect(t.offsetY).toBe(100);
  });

  it('shrinks an image larger than its container', () => {
    const t = fitTransform({ width: 2000, height: 1000 }, { width: 400, height: 400 });
    expect(t.scale).toBe(0.2);
  });

  it('returns an identity transform for degenerate sizes', () => {
    const identity = { scale: 1, offsetX: 0, offsetY: 0 };
    expect(fitTransform({ width: 0, height: 100 }, { width: 10, height: 10 })).toEqual(identity);
    expect(fitTransform(null, { width: 10, height: 10 })).toEqual(identity);
    expect(fitTransform({ width: 10, height: 10 }, null)).toEqual(identity);
  });
});

describe('boxToStyle', () => {
  it('projects a box into container coordinates', () => {
    const t = { scale: 2, offsetX: 10, offsetY: 20 };
    expect(boxToStyle({ x0: 5, y0: 5, x1: 15, y1: 10 }, t)).toEqual({
      left: 20,   // 5*2 + 10
      top: 30,    // 5*2 + 20
      width: 20,  // (15-5)*2
      height: 10, // (10-5)*2
    });
  });

  it('handles an inverted box', () => {
    const t = { scale: 1, offsetX: 0, offsetY: 0 };
    const style = boxToStyle({ x0: 15, y0: 10, x1: 5, y1: 5 }, t);
    expect(style).toEqual({ left: 5, top: 5, width: 10, height: 5 });
  });
});

describe('pointToImage', () => {
  it('inverts boxToStyle', () => {
    const t = { scale: 2.5, offsetX: 13, offsetY: 7 };
    const original = { x: 42, y: 91 };
    const view = { x: original.x * t.scale + t.offsetX, y: original.y * t.scale + t.offsetY };
    const back = pointToImage(view, t);
    expect(back.x).toBeCloseTo(original.x);
    expect(back.y).toBeCloseTo(original.y);
  });

  it('survives a zero scale', () => {
    expect(pointToImage({ x: 10, y: 10 }, { scale: 0, offsetX: 0, offsetY: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('round-trips through a real fit transform', () => {
    // The property that actually matters: a click at the visual position of a
    // box must map back inside that box.
    const image = { width: 1200, height: 800 };
    const container = { width: 600, height: 300 };
    const t = fitTransform(image, container);
    const box = { x0: 100, y0: 200, x1: 300, y1: 260 };

    const style = boxToStyle(box, t);
    const centre = { x: style.left + style.width / 2, y: style.top + style.height / 2 };
    expect(boxContains(box, pointToImage(centre, t))).toBe(true);
  });
});

describe('normalizeBox', () => {
  it('orders the corners', () => {
    expect(normalizeBox({ x0: 10, y0: 20, x1: 5, y1: 8 })).toEqual({ x0: 5, y0: 8, x1: 10, y1: 20 });
  });

  it('leaves a well-ordered box alone', () => {
    const box = { x0: 1, y0: 2, x1: 3, y1: 4 };
    expect(normalizeBox(box)).toEqual(box);
  });

  it('handles a missing box', () => {
    expect(normalizeBox(null)).toEqual({ x0: 0, y0: 0, x1: 0, y1: 0 });
  });
});

describe('boxContains', () => {
  const box = { x0: 10, y0: 10, x1: 20, y1: 20 };

  it('accepts a point inside and on the edge', () => {
    expect(boxContains(box, { x: 15, y: 15 })).toBe(true);
    expect(boxContains(box, { x: 10, y: 10 })).toBe(true);
    expect(boxContains(box, { x: 20, y: 20 })).toBe(true);
  });

  it('rejects a point outside', () => {
    expect(boxContains(box, { x: 9, y: 15 })).toBe(false);
    expect(boxContains(box, { x: 15, y: 21 })).toBe(false);
  });

  it('grows the hit area by the padding', () => {
    // Word boxes on a dense page are only a few pixels tall on screen; an
    // exact hit test makes them almost unclickable.
    expect(boxContains(box, { x: 8, y: 15 })).toBe(false);
    expect(boxContains(box, { x: 8, y: 15 }, 3)).toBe(true);
  });
});

describe('boxArea', () => {
  it('multiplies the sides', () => {
    expect(boxArea({ x0: 0, y0: 0, x1: 10, y1: 5 })).toBe(50);
  });

  it('is zero for a degenerate box', () => {
    expect(boxArea({ x0: 5, y0: 5, x1: 5, y1: 5 })).toBe(0);
  });
});

describe('boundingBox', () => {
  it('unions several boxes', () => {
    expect(boundingBox([
      { x0: 10, y0: 10, x1: 20, y1: 20 },
      { x0: 5, y0: 15, x1: 15, y1: 30 },
    ])).toEqual({ x0: 5, y0: 10, x1: 20, y1: 30 });
  });

  it('returns null for nothing', () => {
    expect(boundingBox([])).toBeNull();
    expect(boundingBox(null)).toBeNull();
  });

  it('skips null entries', () => {
    expect(boundingBox([null, { x0: 1, y0: 1, x1: 2, y1: 2 }])).toEqual({ x0: 1, y0: 1, x1: 2, y1: 2 });
  });
});

describe('hasGeometry', () => {
  it('is false for the zero box a geometry-free result produces', () => {
    // A vision-model result carries no per-word boxes; the overlay must not
    // draw a pile of degenerate rectangles in the corner.
    expect(hasGeometry({ x0: 0, y0: 0, x1: 0, y1: 0 })).toBe(false);
  });

  it('is true for a real box', () => {
    expect(hasGeometry({ x0: 1, y0: 1, x1: 10, y1: 5 })).toBe(true);
  });
});
