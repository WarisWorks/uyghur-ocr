import { describe, expect, it, vi } from 'vitest';
import { findMissedRegions, mergeRecovered, recoverMissedLines } from '../recovery';

const line = (y0, text = 'سۆز', { x0 = 100, x1 = 1200, h = 30, confidence = 90 } = {}) => ({
  text, confidence, bbox: { x0, y0, x1, y1: y0 + h },
});

const block = (lines, bbox) => ({
  bbox: bbox ?? { x0: 100, y0: lines[0].bbox.y0, x1: 1200, y1: lines[lines.length - 1].bbox.y1 },
  paragraphs: [{ lines }],
});

/** Lines every 60 px: 30 px tall with 30 px leading. */
const evenLines = (ys) => ys.map((y) => line(y, `L${y}`));

describe('findMissedRegions', () => {
  it('finds nothing on an evenly spaced block', () => {
    expect(findMissedRegions([block(evenLines([100, 160, 220, 280, 340]))])).toEqual([]);
  });

  it('finds the strip where two lines are missing', () => {
    // 220 and 280 missing: gap from 190 to 340.
    const regions = findMissedRegions([block(evenLines([100, 160, 340, 400, 460]))]);
    expect(regions).toHaveLength(1);
    const r = regions[0];
    expect(r.blockIndex).toBe(0);
    expect(r.top).toBeGreaterThanOrEqual(190);
    expect(r.top + r.height).toBeLessThanOrEqual(340);
    expect(r.height).toBeGreaterThan(100);
    expect(r).toMatchObject({ left: 100, width: 1100 });
  });

  it('checks the space inside the block above the first and below the last line', () => {
    const lines = evenLines([200, 260, 320]);
    const regions = findMissedRegions([block(lines, { x0: 100, y0: 100, x1: 1200, y1: 460 })]);
    expect(regions).toHaveLength(2);
    expect(regions[0].top).toBeLessThan(200);
    expect(regions[1].top).toBeGreaterThanOrEqual(350);
  });

  it('ignores single-line blocks and empty input', () => {
    expect(findMissedRegions([block([line(100)])])).toEqual([]);
    expect(findMissedRegions(undefined)).toEqual([]);
  });

  it('caps the number of regions per page', () => {
    const ys = Array.from({ length: 40 }, (_, i) => 100 + i * 150);
    expect(findMissedRegions([block(evenLines(ys).concat(evenLines([1e6, 1e6 + 60])))]).length).toBeLessThanOrEqual(12);
  });
});

describe('mergeRecovered', () => {
  const page = () => ({ text: 'L100\nL160\nL340\n', blocks: [block(evenLines([100, 160, 340]))] });

  it('inserts recovered lines in vertical order and rebuilds the text', () => {
    const merged = mergeRecovered(page(), [{ blockIndex: 0, lines: [line(280, 'B'), line(220, 'A')] }]);
    expect(merged.text).toBe('L100\nL160\nA\nB\nL340\n');
    expect(merged.recoveredLines).toBe(2);
  });

  it('returns the page untouched when nothing usable came back', () => {
    const original = page();
    expect(mergeRecovered(original, [])).toBe(original);
    expect(mergeRecovered(original, [{ blockIndex: 0, lines: [line(220, 'x', { confidence: 20 })] }])).toBe(original);
    expect(mergeRecovered(original, [{ blockIndex: 0, lines: [line(220, '   ')] }])).toBe(original);
  });

  it('drops lines that duplicate a line Tesseract already returned', () => {
    const original = page();
    expect(mergeRecovered(original, [{ blockIndex: 0, lines: [line(162, 'L160 again')] }])).toBe(original);
  });

  it('keeps other blocks and separates blocks with a blank line', () => {
    const data = { text: '', blocks: [block(evenLines([100, 160, 340])), block([line(900, 'X'), line(960, 'Y')])] };
    const merged = mergeRecovered(data, [{ blockIndex: 0, lines: [line(250, 'M')] }]);
    expect(merged.text).toBe('L100\nL160\nM\nL340\n\nX\nY\n');
    expect(merged.blocks[1]).toBe(data.blocks[1]);
  });
});

describe('recoverMissedLines', () => {
  it('re-reads each gap as a single block and restores the page mode', async () => {
    const data = { text: 'L100\nL160\nL340\n', blocks: [block(evenLines([100, 160, 340]))] };
    const calls = [];
    const worker = {
      setParameters: vi.fn(async (p) => calls.push(p.tessedit_pageseg_mode)),
      recognize: vi.fn(async (_image, { rectangle }) => ({
        data: { blocks: [block([line(rectangle.top + 10, 'found')])] },
      })),
    };
    const merged = await recoverMissedLines(worker, 'img', data, { restorePsm: 3 });
    expect(calls).toEqual(['6', '3']);
    expect(worker.recognize).toHaveBeenCalledTimes(1);
    expect(merged.text).toContain('found');
  });

  it('does no extra work on a clean page', async () => {
    const worker = { setParameters: vi.fn(), recognize: vi.fn() };
    const data = { text: 'a', blocks: [block(evenLines([100, 160, 220]))] };
    expect(await recoverMissedLines(worker, 'img', data, { restorePsm: 3 })).toBe(data);
    expect(worker.recognize).not.toHaveBeenCalled();
  });

  it('restores the page mode even if a re-read fails', async () => {
    const calls = [];
    const worker = {
      setParameters: vi.fn(async (p) => calls.push(p.tessedit_pageseg_mode)),
      recognize: vi.fn(async () => { throw new Error('boom'); }),
    };
    const data = { text: '', blocks: [block(evenLines([100, 160, 340]))] };
    await expect(recoverMissedLines(worker, 'img', data, { restorePsm: 3 })).rejects.toThrow('boom');
    expect(calls).toEqual(['6', '3']);
  });
});
