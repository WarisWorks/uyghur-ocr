import { describe, expect, it } from 'vitest';
import { rotatedSize, normalizeAngle, rotateDataUrl } from '../rotateImage';

describe('rotatedSize', () => {
  it('swaps the sides for a quarter turn', () => {
    expect(rotatedSize(800, 300, 90)).toEqual({ width: 300, height: 800 });
    expect(rotatedSize(800, 300, 270)).toEqual({ width: 300, height: 800 });
  });
  it('keeps the size for a half turn', () => {
    expect(rotatedSize(800, 300, 180)).toEqual({ width: 800, height: 300 });
  });
  it('grows to hold a tilted page', () => {
    const { width, height } = rotatedSize(100, 100, 45);
    expect(width).toBe(141);
    expect(height).toBe(141);
  });
});

describe('normalizeAngle', () => {
  it('folds any angle into 0–359', () => {
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(-90)).toBe(270);
    expect(normalizeAngle('450')).toBe(90);
    expect(normalizeAngle(undefined)).toBe(0);
  });
});

describe('rotateDataUrl', () => {
  it('returns the image untouched when there is nothing to rotate', async () => {
    expect(await rotateDataUrl('data:image/png;base64,AAAA', 0)).toBe('data:image/png;base64,AAAA');
    expect(await rotateDataUrl('data:image/png;base64,AAAA', 360)).toBe('data:image/png;base64,AAAA');
  });
});
