import { describe, it, expect } from 'vitest';
import { readingCopy, editCopy, keepCopy } from '../copy';
import { formatForReading } from '../format';
import { ARTICLE, textOf } from './fixtures';

describe('edited reading copy', () => {
  const generated = 'بىرىنچى ئابزاس.\n\nئىككىنچى ئابزاس.';

  it('shows the generated text until the reader edits it', () => {
    expect(readingCopy(generated, null)).toEqual({ text: generated, edited: false, stale: false });
  });

  it('keeps the reader\'s text, separate from the generated one', () => {
    const edit = editCopy(null, generated, `${generated} قوشۇمچە`);
    expect(readingCopy(generated, edit)).toEqual({ text: `${generated} قوشۇمچە`, edited: true, stale: false });
  });

  it('typing the copy back to the generated text is no edit', () => {
    const edit = editCopy(null, generated, 'x');
    expect(editCopy(edit, generated, generated)).toBeNull();
  });

  it('reports a change upstream instead of overwriting the edit', () => {
    const edit = editCopy(null, generated, 'مېنىڭ نۇسخام');
    const changed = `${generated}\n\nيېڭى قۇر`;
    expect(readingCopy(changed, edit)).toEqual({ text: 'مېنىڭ نۇسخام', edited: true, stale: true });
    const kept = keepCopy(edit, changed);
    expect(readingCopy(changed, kept)).toEqual({ text: 'مېنىڭ نۇسخام', edited: true, stale: false });
  });

  it('never touches the OCR text it was formatted from', () => {
    const ocr = textOf(ARTICLE);
    const { text } = formatForReading({ text: ocr, ocrLines: ARTICLE, mode: 'prose' });
    const edit = editCopy(null, text, text.replace('كىتاب', 'كىتابلار'));
    expect(readingCopy(text, edit).text).not.toBe(text);
    expect(textOf(ARTICLE)).toBe(ocr);
  });
});
