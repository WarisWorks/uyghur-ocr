import { describe, it, expect } from 'vitest';
import { analyzeLayout, findColumns, directionFor } from '../layout';
import { applyReadingOrder, SEGMENTATION_MODES } from '../engine';

/** A line of text at a position; height 20px unless given. */
function line(text, x0, y0, x1, height = 20) {
  return { text, confidence: 90, bbox: { x0, y0, x1, y1: y0 + height }, words: [] };
}

/**
 * Two columns, 400px wide each, with a 60px gutter. Lines are listed the way
 * Tesseract often emits them for RTL pages: left column first.
 */
function twoColumnPage() {
  return [
    line('L1', 20, 100, 420),
    line('L2', 20, 130, 420),
    line('L3', 20, 160, 420),
    line('R1', 480, 100, 880),
    line('R2', 480, 130, 880),
    line('R3', 480, 160, 880),
  ];
}

describe('directionFor', () => {
  it('reads Uyghur and Arabic right to left', () => {
    expect(directionFor('uig')).toBe('rtl');
    expect(directionFor('ara')).toBe('rtl');
    expect(directionFor('eng')).toBe('ltr');
    expect(directionFor('uig+eng')).toBe('rtl');
  });
});

describe('findColumns', () => {
  it('finds two columns separated by a gutter', () => {
    const boxes = twoColumnPage().map((l) => l.bbox);
    const columns = findColumns(boxes, { left: 20, right: 880, minGap: 20 });
    expect(columns).toHaveLength(2);
    expect(columns[0].x1).toBeLessThanOrEqual(480);
    expect(columns[1].x0).toBeGreaterThanOrEqual(420);
  });

  it('does not split on a gap narrower than the minimum', () => {
    const boxes = [
      { x0: 0, y0: 0, x1: 100, y1: 10 },
      { x0: 0, y0: 20, x1: 100, y1: 30 },
      { x0: 105, y0: 0, x1: 200, y1: 10 },
      { x0: 105, y0: 20, x1: 200, y1: 30 },
    ];
    expect(findColumns(boxes, { left: 0, right: 200, minGap: 20 })).toHaveLength(1);
  });

  it('ignores a single stray mark as a column', () => {
    const boxes = [
      ...twoColumnPage().slice(0, 3).map((l) => l.bbox),
      { x0: 800, y0: 900, x1: 820, y1: 920 }, // page number in the margin
    ];
    expect(findColumns(boxes, { left: 20, right: 820, minGap: 20 })).toHaveLength(1);
  });
});

describe('analyzeLayout', () => {
  it('reads the right column first for RTL scripts', () => {
    const result = analyzeLayout(twoColumnPage(), { direction: 'rtl' });
    expect(result.columns).toBe(2);
    expect(result.lines.map((l) => l.text)).toEqual(['R1', 'R2', 'R3', 'L1', 'L2', 'L3']);
    expect(result.text).toBe('R1\nR2\nR3\n\nL1\nL2\nL3');
  });

  it('reads the left column first for LTR scripts', () => {
    const shuffled = [...twoColumnPage()].reverse();
    const result = analyzeLayout(shuffled, { direction: 'ltr' });
    expect(result.lines.map((l) => l.text)).toEqual(['L1', 'L2', 'L3', 'R1', 'R2', 'R3']);
  });

  it('lets a full-width headline cut the page into bands', () => {
    const page = [
      line('Headline', 20, 40, 880, 30),
      ...twoColumnPage(),
      line('Rule', 20, 200, 880),
      line('L4', 20, 240, 420),
      line('L5', 20, 270, 420),
      line('R4', 480, 240, 880),
      line('R5', 480, 270, 880),
    ];
    const result = analyzeLayout(page, { direction: 'rtl' });
    expect(result.lines.map((l) => l.text)).toEqual([
      'Headline', 'R1', 'R2', 'R3', 'L1', 'L2', 'L3', 'Rule', 'R4', 'R5', 'L4', 'L5',
    ]);
  });

  it('keeps paragraph breaks from vertical gaps', () => {
    const page = [
      line('R1', 480, 100, 880),
      line('R2', 480, 130, 880),
      line('R3', 480, 220, 880), // big gap: new paragraph
      line('L1', 20, 100, 420),
      line('L2', 20, 130, 420),
    ];
    expect(analyzeLayout(page, { direction: 'rtl' }).text).toBe('R1\nR2\n\nR3\n\nL1\nL2');
  });

  it('leaves single-column pages and geometry-less results alone', () => {
    const single = twoColumnPage().slice(0, 3);
    expect(analyzeLayout(single).columns).toBe(1);

    const noGeometry = twoColumnPage().map((l) => ({ ...l, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } }));
    const result = analyzeLayout(noGeometry);
    expect(result.columns).toBe(1);
    expect(result.lines.map((l) => l.text)).toEqual(['L1', 'L2', 'L3', 'R1', 'R2', 'R3']);
  });
});

describe('applyReadingOrder', () => {
  const recognised = { text: 'L1\nL2\nL3\nR1\nR2\nR3', confidence: 90, lines: twoColumnPage() };

  it('reorders only in columns mode', () => {
    expect(applyReadingOrder(recognised, { mode: 'auto', direction: 'rtl' })).toBe(recognised);
    const reordered = applyReadingOrder(recognised, { mode: 'columns', direction: 'rtl' });
    expect(reordered.columns).toBe(2);
    expect(reordered.text.startsWith('R1')).toBe(true);
  });

  it('is offered as a segmentation mode', () => {
    expect(SEGMENTATION_MODES.some((m) => m.id === 'columns')).toBe(true);
  });
});
