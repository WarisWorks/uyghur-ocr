import { describe, expect, it } from 'vitest';
import { regionFromPoints, regionToPixels, isWholeImage, cropDataUrl, MIN_REGION } from '../cropImage';

describe('regionFromPoints', () => {
  it('spans two points dragged in any direction', () => {
    const r = regionFromPoints({ x: 0.6, y: 0.8 }, { x: 0.2, y: 0.3 });
    for (const [key, value] of Object.entries({ x: 0.2, y: 0.3, w: 0.4, h: 0.5 })) expect(r[key]).toBeCloseTo(value, 9);
  });
  it('keeps the region inside the image', () => {
    const r = regionFromPoints({ x: -0.2, y: 0.5 }, { x: 0.5, y: 1.4 });
    expect(r.x).toBe(0);
    expect(r.y + r.h).toBe(1);
  });
  it('ignores a stray click', () => {
    expect(regionFromPoints({ x: 0.5, y: 0.5 }, { x: 0.5 + MIN_REGION / 2, y: 0.7 })).toBeNull();
  });
});

describe('regionToPixels', () => {
  it('turns fractions into whole pixels inside the image', () => {
    expect(regionToPixels({ x: 0.25, y: 0.1, w: 0.5, h: 0.5 }, 800, 1000)).toEqual({ x: 200, y: 100, width: 400, height: 500 });
    const edge = regionToPixels({ x: 0.9, y: 0.9, w: 0.2, h: 0.2 }, 100, 100);
    expect(edge.x + edge.width).toBeLessThanOrEqual(100);
    expect(edge.y + edge.height).toBeLessThanOrEqual(100);
  });
});

describe('isWholeImage', () => {
  it('treats no region, or one covering everything, as the whole image', () => {
    expect(isWholeImage(null)).toBe(true);
    expect(isWholeImage({ x: 0, y: 0, w: 1, h: 1 })).toBe(true);
    expect(isWholeImage({ x: 0.1, y: 0, w: 0.9, h: 1 })).toBe(false);
  });
  it('leaves the image untouched when there is nothing to crop', async () => {
    expect(await cropDataUrl('data:image/png;base64,AAAA', null)).toBe('data:image/png;base64,AAAA');
  });
});
