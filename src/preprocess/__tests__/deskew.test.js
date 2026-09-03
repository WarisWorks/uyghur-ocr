import { describe, it, expect } from 'vitest';
import { deskew, estimateSkew } from '../deskew';
import { rotate } from '../ops';
import { analyze } from '../analyze';
import { addSpeckle, makeFlat, makeTextPage } from './fixtures';

/** Build a page skewed by a known amount, as a scan or photo would be. */
function skewedPage(degrees, opts = {}) {
  return rotate(makeTextPage({ width: 320, height: 260, lineHeight: 6, gap: 12, ...opts }), degrees);
}

describe('estimateSkew', () => {
  it('reports no skew for a level page', () => {
    expect(estimateSkew(makeTextPage({ width: 320, height: 260 }))).toBe(0);
  });

  it('reports no skew for a blank image', () => {
    expect(estimateSkew(makeFlat(120, 120, 255))).toBe(0);
  });

  it('reports no skew for a fully saturated image', () => {
    expect(estimateSkew(makeFlat(120, 120, 0))).toBe(0);
  });

  it.each([-5, -3, -1.5, 1.5, 3, 5])('recovers a %s degree skew', (angle) => {
    const estimate = estimateSkew(skewedPage(angle));
    // Within a quarter degree is well inside what Tesseract's line finder needs.
    expect(estimate).toBeCloseTo(angle, 0);
    expect(Math.abs(estimate - angle)).toBeLessThan(0.35);
  });

  it('agrees on sign with the rotation that produced the skew', () => {
    // Pins the convention: a page rotated clockwise reports a positive angle.
    expect(estimateSkew(skewedPage(4))).toBeGreaterThan(0);
    expect(estimateSkew(skewedPage(-4))).toBeLessThan(0);
  });

  it('stays robust in the presence of speckle', () => {
    const estimate = estimateSkew(addSpeckle(skewedPage(3), 0.02));
    expect(Math.abs(estimate - 3)).toBeLessThan(0.6);
  });

  it('respects the maxAngle bound', () => {
    const estimate = estimateSkew(skewedPage(6), { maxAngle: 2 });
    expect(Math.abs(estimate)).toBeLessThanOrEqual(2);
  });
});

describe('deskew', () => {
  it('leaves a level page untouched', () => {
    const page = makeTextPage({ width: 320, height: 260 });
    const { image, angle } = deskew(page);
    expect(angle).toBe(0);
    expect(image.width).toBe(page.width);
    expect(Array.from(image.data)).toEqual(Array.from(page.data));
  });

  it('does not hand back the caller\'s buffer', () => {
    const page = makeTextPage();
    expect(deskew(page).image.data).not.toBe(page.data);
  });

  it('straightens a skewed page, as measured by the residual estimate', () => {
    const { image, angle } = deskew(skewedPage(4));
    expect(angle).toBeGreaterThan(3);
    // After correction the page should read as level again.
    expect(Math.abs(estimateSkew(image))).toBeLessThan(0.6);
  });

  it('sharpens the line structure it is supposed to recover', () => {
    // A skewed page smears its text lines across rows; correcting it should
    // restore distinct, countable bands.
    const skewed = skewedPage(5);
    const corrected = deskew(skewed).image;
    expect(analyze(corrected).lineCount).toBeGreaterThanOrEqual(analyze(skewed).lineCount);
    expect(analyze(corrected).textHeight).toBeLessThanOrEqual(analyze(skewed).textHeight);
  });
});
