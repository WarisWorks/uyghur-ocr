import { describe, expect, it } from 'vitest';
import { splitLines, lineAt, linkLines, similarity, textLineFor } from '../lineLink';

const ocr = [
  { text: 'ئۇيغۇر تىلى ناھايىتى گۈزەل تىل ۋە' },
  { text: 'ئۇنىڭ تارىخى ئۇزۇن بولۇپ كىتابلار' },
  { text: 'كىتابلار ئۇيغۇر تىلىدا يېزىلغان' },
];

describe('splitLines', () => {
  it('gives each line with its offsets', () => {
    expect(splitLines('ab\n\ncd')).toEqual([
      { start: 0, end: 2, text: 'ab' },
      { start: 3, end: 3, text: '' },
      { start: 4, end: 6, text: 'cd' },
    ]);
  });

  it('finds the line of a caret position', () => {
    const lines = splitLines('ab\n\ncd');
    expect(lineAt(lines, 0)).toBe(0);
    expect(lineAt(lines, 2)).toBe(0);
    expect(lineAt(lines, 3)).toBe(1);
    expect(lineAt(lines, 5)).toBe(2);
  });
});

describe('linkLines', () => {
  it('links the untouched text line for line', () => {
    const text = ocr.map((l) => l.text).join('\n');
    expect(linkLines(splitLines(text), ocr)).toEqual([0, 1, 2]);
  });

  it('skips blank lines', () => {
    const text = `${ocr[0].text}\n\n${ocr[1].text}\n${ocr[2].text}`;
    expect(linkLines(splitLines(text), ocr)).toEqual([0, -1, 1, 2]);
  });

  it('still links a corrected line', () => {
    const text = `${ocr[0].text}\nئۇنىڭ تارىخى ئۇزۇن بولۇپ، كىتابلار\n${ocr[2].text}`;
    expect(linkLines(splitLines(text), ocr)).toEqual([0, 1, 2]);
  });

  it('leaves a new line unlinked and keeps the rest in step', () => {
    const text = `${ocr[0].text}\nبۇ يېڭى قۇر\n${ocr[1].text}\n${ocr[2].text}`;
    expect(linkLines(splitLines(text), ocr)).toEqual([0, -1, 1, 2]);
  });

  it('copes with a deleted line', () => {
    const text = `${ocr[0].text}\n${ocr[2].text}`;
    expect(linkLines(splitLines(text), ocr)).toEqual([0, 2]);
  });

  it('maps back from an OCR line to its text line', () => {
    const links = [0, -1, 1, 2];
    expect(textLineFor(links, 1)).toBe(2);
    expect(textLineFor(links, 5)).toBe(-1);
  });
});

describe('similarity', () => {
  it('is 1 for the same text and low for different text', () => {
    expect(similarity(ocr[0].text, ocr[0].text)).toBe(1);
    expect(similarity(ocr[0].text, ocr[1].text)).toBeLessThan(0.45);
  });
});
