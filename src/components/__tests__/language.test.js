import { describe, expect, it } from 'vitest';
import { reviewNotes } from '../ReadingFormat';
import { spellNote, spellNotes } from '../../content/ocr';

const ARABIC = /[\u0600-\u06FF]/;
const LATIN_WORD = /[A-Za-z]{3,}/;

describe('reading-format review notes', () => {
  const review = [
    { kind: 'columns', text: '2' },
    { kind: 'columns-unsure' },
    { kind: 'no-layout' },
    { kind: 'unsure-block', lines: [2, 5] },
    { kind: 'split-word', text: 'ئوقۇ-' },
    { kind: 'isolated', text: '3', lines: [4] },
    { kind: 'stray-mark', text: '›', lines: [7] },
  ];

  it('gives every note in Uyghur and in English', () => {
    for (const direction of ['rtl', 'ltr']) {
      const notes = reviewNotes({ review, direction });
      expect(notes).toHaveLength(review.length);
      for (const { message } of notes) {
        expect(message.ug).toMatch(ARABIC);
        expect(message.ug).not.toMatch(LATIN_WORD);
        expect(message.en).not.toMatch(ARABIC);
      }
    }
  });

  it('names the column read first by the script direction', () => {
    expect(reviewNotes({ review: [review[0]], direction: 'rtl' })[0].message.en).toMatch(/right column first/);
    expect(reviewNotes({ review: [review[0]], direction: 'ltr' })[0].message.en).toMatch(/left column first/);
  });
});

describe('spelling-library notes', () => {
  it('translates every known note into Uyghur', () => {
    for (const note of Object.keys(spellNotes)) {
      const ug = spellNote(note, 'ug');
      expect(ug).toMatch(ARABIC);
      expect(ug).not.toMatch(LATIN_WORD);
      expect(spellNote(note, 'en')).toBe(note);
    }
  });

  it('translates the replacement notes the library builds', () => {
    expect(spellNote('ك replaced with the Uyghur standard ك.', 'ug')).not.toMatch(LATIN_WORD);
    expect(spellNote('ـ removed.', 'ug')).not.toMatch(LATIN_WORD);
  });

  it('shows an unknown note as written', () => {
    expect(spellNote('Something new.', 'ug')).toBe('Something new.');
  });
});
