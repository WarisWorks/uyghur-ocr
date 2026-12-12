import { describe, expect, it } from 'vitest';
import { connectedComponents, findDotLeaders, removeDotLeaders } from '../leaders';
import { createRaster } from '../raster';

/** A white page with filled rectangles; returns grey bytes and an RGBA raster. */
function page(rects, width = 600, height = 200) {
  const gray = new Uint8Array(width * height).fill(255);
  for (const { x, y, w, h } of rects) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) gray[yy * width + xx] = 0;
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < gray.length; i++) rgba.set([gray[i], gray[i], gray[i], 255], i * 4);
  return { gray, raster: createRaster(width, height, rgba), width, height };
}

/** A "word": a letter body 30 px tall with a dot above it. */
const word = (x, y = 50) => [{ x, y, w: 40, h: 30 }, { x: x + 15, y: y - 12, w: 6, h: 6 }];
/** A leader: `count` 6 px dots every 18 px on one level. */
const leader = (x, y, count) => Array.from({ length: count }, (_, i) => ({ x: x + i * 18, y, w: 6, h: 6 }));

describe('connectedComponents', () => {
  it('finds each separate mark with its box', () => {
    const { gray, width, height } = page([{ x: 10, y: 10, w: 5, h: 5 }, { x: 30, y: 10, w: 8, h: 3 }]);
    const comps = connectedComponents(gray, width, height, 128);
    expect(comps).toEqual([
      { x0: 10, y0: 10, x1: 15, y1: 15, n: 25 },
      { x0: 30, y0: 10, x1: 38, y1: 13, n: 24 },
    ]);
  });
});

describe('findDotLeaders', () => {
  const leadersOn = (rects) => {
    const { gray, width, height } = page(rects);
    return findDotLeaders(connectedComponents(gray, width, height, 128));
  };

  it('finds a row of evenly spaced dots standing alone between an entry and its number', () => {
    const found = leadersOn([...word(20), ...leader(100, 70, 12), ...word(420), ...word(500)]);
    expect(found).toHaveLength(1);
    expect(found[0]).toHaveLength(12);
  });

  it('leaves the dots of letters alone, even many in a row', () => {
    // Dots above a run of letter bodies, spaced like a leader.
    const letters = Array.from({ length: 10 }, (_, i) => [
      { x: 100 + i * 18, y: 50, w: 12, h: 30 }, { x: 103 + i * 18, y: 38, w: 6, h: 6 },
    ]).flat();
    expect(leadersOn([...word(20), ...letters])).toEqual([]);
  });

  it('keeps an ellipsis and unevenly spaced dots', () => {
    expect(leadersOn([...word(20), ...leader(100, 70, 3)])).toEqual([]);
    const uneven = [0, 18, 36, 100, 118].map((dx) => ({ x: 100 + dx, y: 70, w: 6, h: 6 }));
    expect(leadersOn([...word(20), ...uneven])).toEqual([]);
  });
});

describe('removeDotLeaders', () => {
  it('paints the leader white and leaves the words', () => {
    const { raster } = page([...word(20), ...leader(100, 70, 12), ...word(420)]);
    const { image, leaders } = removeDotLeaders(raster);
    expect(leaders).toBe(1);
    const at = (x, y) => image.data[(y * image.width + x) * 4];
    expect(at(103, 73)).toBe(255); // a leader dot
    expect(at(40, 60)).toBe(0); // a letter body
    expect(at(37, 41)).toBe(0); // a letter's own dot
  });

  it('returns the same image when there is nothing to remove', () => {
    const { raster } = page(word(20));
    const result = removeDotLeaders(raster);
    expect(result).toEqual({ image: raster, leaders: 0 });
  });
});
