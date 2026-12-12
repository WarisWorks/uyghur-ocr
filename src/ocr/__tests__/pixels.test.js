import { describe, expect, it } from 'vitest';
import { loadGray, toGray } from '../pixels';

describe('toGray', () => {
  it('turns RGBA into one luma byte per pixel', () => {
    const gray = toGray(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]));
    expect([...gray]).toEqual([255, 0, 76]);
  });
});

describe('loadGray', () => {
  it('returns null where there is no image decoding, so recovery carries on without it', async () => {
    expect(await loadGray('data:image/png;base64,')).toBeNull();
  });
});
