import { describe, it, expect } from 'vitest';
import {
  fromResult,
  toText,
  updateWord,
  revertWord,
  revertAll,
  findWord,
  wordAt,
  lowConfidenceWords,
  allWords,
  stats,
  nextWord,
} from '../document';

/** A two-line Uyghur result with per-word geometry, as the engine returns it. */
function sampleResult() {
  return {
    text: 'ئۇيغۇر تىلى\nياخشى كىتاب',
    confidence: 80,
    imageSize: { width: 400, height: 200 },
    lines: [
      {
        text: 'ئۇيغۇر تىلى',
        confidence: 85,
        bbox: { x0: 100, y0: 10, x1: 300, y1: 40 },
        words: [
          // Reading order for RTL: rightmost word first.
          { text: 'ئۇيغۇر', confidence: 90, bbox: { x0: 220, y0: 10, x1: 300, y1: 40 } },
          { text: 'تىلى', confidence: 80, bbox: { x0: 100, y0: 10, x1: 210, y1: 40 } },
        ],
      },
      {
        text: 'ياخشى كىتاب',
        confidence: 60,
        bbox: { x0: 80, y0: 60, x1: 300, y1: 90 },
        words: [
          { text: 'ياخشى', confidence: 75, bbox: { x0: 200, y0: 60, x1: 300, y1: 90 } },
          { text: 'كىتاب', confidence: 45, bbox: { x0: 80, y0: 60, x1: 190, y1: 90 } },
        ],
      },
    ],
  };
}

describe('fromResult', () => {
  it('builds lines and words with stable ids', () => {
    const doc = fromResult(sampleResult());
    expect(doc.lines).toHaveLength(2);
    expect(doc.lines[0].words).toHaveLength(2);
    expect(doc.lines[0].words[0].id).toBe('w0-0');
    expect(doc.lines[1].words[1].id).toBe('w1-1');
  });

  it('records the original text alongside the current text', () => {
    const word = fromResult(sampleResult()).lines[0].words[0];
    expect(word.text).toBe('ئۇيغۇر');
    expect(word.originalText).toBe('ئۇيغۇر');
    expect(word.edited).toBe(false);
  });

  it('preserves reading order rather than sorting by x', () => {
    // Uyghur reads right to left, so the first word has the LARGER x. Sorting
    // by coordinate here would silently reverse every line.
    const words = fromResult(sampleResult()).lines[0].words;
    expect(words[0].text).toBe('ئۇيغۇر');
    expect(words[0].bbox.x0).toBeGreaterThan(words[1].bbox.x0);
  });

  it('carries the image size the boxes refer to', () => {
    expect(fromResult(sampleResult()).imageSize).toEqual({ width: 400, height: 200 });
  });

  it('reports whether usable geometry is present', () => {
    expect(fromResult(sampleResult()).hasGeometry).toBe(true);
  });

  it('reports no geometry for a vision-model result', () => {
    // The AI fallback returns text with no boxes at all.
    const doc = fromResult({ text: 'x', lines: [], imageSize: { width: 0, height: 0 } });
    expect(doc.hasGeometry).toBe(false);
    expect(doc.lines).toEqual([]);
  });

  it('derives a missing line box from its words', () => {
    const doc = fromResult({
      lines: [{
        text: 'a b',
        words: [
          { text: 'a', confidence: 50, bbox: { x0: 10, y0: 10, x1: 20, y1: 20 } },
          { text: 'b', confidence: 50, bbox: { x0: 30, y0: 5, x1: 40, y1: 25 } },
        ],
      }],
    });
    expect(doc.lines[0].bbox).toEqual({ x0: 10, y0: 5, x1: 40, y1: 25 });
  });

  it('handles a null or empty result', () => {
    expect(fromResult(null).lines).toEqual([]);
    expect(fromResult({}).hasGeometry).toBe(false);
  });
});

describe('toText', () => {
  it('joins words within a line and lines with newlines', () => {
    expect(toText(fromResult(sampleResult()))).toBe('ئۇيغۇر تىلى\nياخشى كىتاب');
  });

  it('reflects an edit', () => {
    const doc = updateWord(fromResult(sampleResult()), 'w1-1', 'كىتابلار');
    expect(toText(doc)).toBe('ئۇيغۇر تىلى\nياخشى كىتابلار');
  });

  it('drops a word emptied by the user without leaving a double space', () => {
    const doc = updateWord(fromResult(sampleResult()), 'w0-1', '');
    expect(toText(doc)).toBe('ئۇيغۇر\nياخشى كىتاب');
  });

  it('omits a line whose words were all emptied', () => {
    let doc = fromResult(sampleResult());
    doc = updateWord(doc, 'w0-0', '');
    doc = updateWord(doc, 'w0-1', '');
    expect(toText(doc)).toBe('ياخشى كىتاب');
  });

  it('returns empty for an empty document', () => {
    expect(toText(fromResult(null))).toBe('');
  });
});

describe('updateWord', () => {
  it('does not mutate the original document', () => {
    const doc = fromResult(sampleResult());
    const updated = updateWord(doc, 'w0-0', 'CHANGED');
    expect(doc.lines[0].words[0].text).toBe('ئۇيغۇر');
    expect(updated.lines[0].words[0].text).toBe('CHANGED');
    expect(updated).not.toBe(doc);
  });

  it('marks the word as edited', () => {
    const doc = updateWord(fromResult(sampleResult()), 'w0-0', 'CHANGED');
    expect(findWord(doc, 'w0-0').word.edited).toBe(true);
  });

  it('clears the edited flag when the text is typed back to the original', () => {
    let doc = updateWord(fromResult(sampleResult()), 'w0-0', 'CHANGED');
    doc = updateWord(doc, 'w0-0', 'ئۇيغۇر');
    expect(findWord(doc, 'w0-0').word.edited).toBe(false);
  });

  it('leaves other words alone', () => {
    const doc = updateWord(fromResult(sampleResult()), 'w0-0', 'CHANGED');
    expect(doc.lines[0].words[1].text).toBe('تىلى');
    expect(doc.lines[1].words[0].edited).toBe(false);
  });

  it('is a no-op for an unknown id', () => {
    const doc = fromResult(sampleResult());
    expect(toText(updateWord(doc, 'nope', 'x'))).toBe(toText(doc));
  });
});

describe('revertWord and revertAll', () => {
  it('restores one word', () => {
    let doc = updateWord(fromResult(sampleResult()), 'w0-0', 'CHANGED');
    doc = revertWord(doc, 'w0-0');
    expect(findWord(doc, 'w0-0').word.text).toBe('ئۇيغۇر');
    expect(findWord(doc, 'w0-0').word.edited).toBe(false);
  });

  it('restores every word', () => {
    let doc = fromResult(sampleResult());
    doc = updateWord(doc, 'w0-0', 'A');
    doc = updateWord(doc, 'w1-1', 'B');
    expect(toText(revertAll(doc))).toBe(toText(fromResult(sampleResult())));
    expect(stats(revertAll(doc)).edited).toBe(0);
  });
});

describe('wordAt', () => {
  const doc = fromResult(sampleResult());

  it('finds the word under a point', () => {
    expect(wordAt(doc, { x: 250, y: 25 }).text).toBe('ئۇيغۇر');
    expect(wordAt(doc, { x: 120, y: 75 }).text).toBe('كىتاب');
  });

  it('returns null outside every box', () => {
    expect(wordAt(doc, { x: 5, y: 5 })).toBeNull();
  });

  it('accepts a near miss when padded', () => {
    expect(wordAt(doc, { x: 305, y: 25 })).toBeNull();
    expect(wordAt(doc, { x: 305, y: 25 }, 10).text).toBe('ئۇيغۇر');
  });

  it('prefers the smallest box when boxes overlap', () => {
    const overlapping = fromResult({
      imageSize: { width: 100, height: 100 },
      lines: [{
        words: [
          { text: 'big', confidence: 50, bbox: { x0: 0, y0: 0, x1: 100, y1: 100 } },
          { text: 'small', confidence: 50, bbox: { x0: 40, y0: 40, x1: 60, y1: 60 } },
        ],
      }],
    });
    expect(wordAt(overlapping, { x: 50, y: 50 }).text).toBe('small');
  });

  it('ignores words with no geometry', () => {
    const noGeometry = fromResult({
      lines: [{ words: [{ text: 'x', confidence: 50, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 } }] }],
    });
    expect(wordAt(noGeometry, { x: 0, y: 0 })).toBeNull();
  });
});

describe('lowConfidenceWords', () => {
  it('finds words below the threshold, in reading order', () => {
    const found = lowConfidenceWords(fromResult(sampleResult()), 70);
    expect(found.map((w) => w.text)).toEqual(['كىتاب']);
  });

  it('widens with a higher threshold', () => {
    const found = lowConfidenceWords(fromResult(sampleResult()), 85);
    expect(found.map((w) => w.text)).toEqual(['تىلى', 'ياخشى', 'كىتاب']);
  });

  it('finds nothing in a confident result', () => {
    expect(lowConfidenceWords(fromResult(sampleResult()), 10)).toEqual([]);
  });
});

describe('stats', () => {
  it('counts words, edits and low-confidence words', () => {
    const doc = updateWord(fromResult(sampleResult()), 'w0-0', 'X');
    expect(stats(doc, 70)).toEqual({ words: 4, edited: 1, lowConfidence: 1 });
  });

  it('handles an empty document', () => {
    expect(stats(fromResult(null))).toEqual({ words: 0, edited: 0, lowConfidence: 0 });
  });
});

describe('nextWord', () => {
  const doc = fromResult(sampleResult());

  it('steps forward through reading order', () => {
    expect(nextWord(doc, 'w0-0').id).toBe('w0-1');
    expect(nextWord(doc, 'w0-1').id).toBe('w1-0');
  });

  it('steps backward', () => {
    expect(nextWord(doc, 'w0-1', { direction: -1 }).id).toBe('w0-0');
  });

  it('wraps at the end and the beginning', () => {
    expect(nextWord(doc, 'w1-1').id).toBe('w0-0');
    expect(nextWord(doc, 'w0-0', { direction: -1 }).id).toBe('w1-1');
  });

  it('can step through only the uncertain words', () => {
    // The workflow that makes the editor worth opening: jump between the
    // places the engine was unsure, ignoring everything it got right.
    const next = nextWord(doc, 'w0-0', { onlyLowConfidence: true, threshold: 80 });
    expect(next.confidence).toBeLessThan(80);
  });

  it('starts at the first word for an unknown id', () => {
    expect(nextWord(doc, 'nope').id).toBe('w0-0');
  });

  it('returns null when there is nothing to step to', () => {
    expect(nextWord(fromResult(null), 'x')).toBeNull();
  });
});

describe('allWords', () => {
  it('flattens in reading order', () => {
    expect(allWords(fromResult(sampleResult())).map((w) => w.id))
      .toEqual(['w0-0', 'w0-1', 'w1-0', 'w1-1']);
  });
});
