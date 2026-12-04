/**
 * Unicode normalisation for Uyghur Arabic-script text.
 *
 * Split deliberately into two tiers, because they carry very different risk:
 *
 *   SAFE     Transformations that cannot change which letter was meant. These
 *            are encoding-level fixes — a presentation form and its base letter
 *            ARE the same letter, and U+06A9 and U+0643 ARE the same letter.
 *            Applying them automatically loses nothing.
 *
 *   AMBIGUOUS  Characters that are wrong in Uyghur but whose correct
 *            replacement depends on the word. ه could be intended as ھ (the
 *            consonant h) or as ە (the vowel e); ی could be ى (the vowel i) or
 *            ي (the consonant y). Guessing silently would corrupt text while
 *            appearing to fix it, so these are surfaced as suggestions and
 *            resolved against the lexicon instead.
 *
 * That division is the whole point of this file: `normalize()` is safe to run
 * on every result, and nothing else is.
 */

/**
 * Characters that are always encoding variants of a Uyghur letter, never a
 * different letter. Mapping them is lossless.
 *
 * @type {Record<string, string>}
 */
export const SAFE_REPLACEMENTS = {
  // Arabic/Persian keyboards produce U+06A9; the Uyghur standard is U+0643.
  // Same letter, same shape, different code point.
  'ک': 'ك', // ک → ك
  // Arabic kaf variants seen in older documents.
  'ـ': '', // ـ tatweel/kashida — decorative elongation, carries no meaning
  // Arabic-Indic and extended Arabic-Indic digits → ASCII, so that numbers in
  // recognised text are usable as numbers.
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

/**
 * Characters that are not Uyghur letters, each with the candidates a Uyghur
 * reader would consider. Order is by prior likelihood, but the lexicon decides.
 *
 * @type {Record<string, {candidates: string[], note: string}>}
 */
export const AMBIGUOUS_REPLACEMENTS = {
  'ه': { // ه ARABIC LETTER HEH
    candidates: ['ھ', 'ە'], // ھ (h) or ە (e)
    note: 'ه is not a Uyghur letter; it is either ھ (the consonant h) or ە (the vowel e).',
  },
  'ی': { // ی FARSI YEH
    candidates: ['ى', 'ي'], // ى (i) or ي (y)
    note: 'ی is not a Uyghur letter; it is either ى (the vowel i) or ي (the consonant y).',
  },
  'ئ': { // yeh + hamza above, seen instead of the composed ئ
    candidates: ['ئ'],
    note: 'Decomposed hamza should be the composed carrier ئ.',
  },
  '›': { // U+203A — Tesseract's uig model reads the Arabic comma ، as this
    candidates: ['،'],
    note: '› is not used in Uyghur text; OCR commonly produces it for the Arabic comma ،.',
  },
  'ة': { // ة TEH MARBUTA — Arabic loanword ending
    candidates: ['ە', 'ت'], // ە or ت
    note: 'ة is Arabic; in Uyghur the ending is written ە or ت.',
  },
};

/**
 * Zero-width and directional characters that survive OCR and PDF extraction.
 *
 * Written as escapes rather than literals so the set is auditable — these are
 * invisible in an editor, and a stray one in a character class is impossible to
 * spot by eye.
 *
 *   U+200B zero-width space      U+200C zero-width non-joiner
 *   U+200D zero-width joiner     U+200E left-to-right mark
 *   U+200F right-to-left mark    U+2060 word joiner
 *   U+FEFF byte-order mark
 *
 * The directional marks go too: the app renders with `dir="auto"`, which infers
 * direction from the text itself, so embedded marks only cause the kind of
 * bidi artefacts that make copied text behave strangely elsewhere.
 */
// Alternation rather than a character class: a class containing the joiners can
// silently match a joined grapheme sequence, which is not what we want here —
// each of these is removed on its own.
const ZERO_WIDTH = /\u200B|\u200C|\u200D|\u200E|\u200F|\u2060|\uFEFF/g;

/**
 * Apply only the lossless normalisations.
 *
 * @param {string} text
 * @param {{collapseWhitespace?: boolean}} [options]
 * @returns {string}
 */
export function normalize(text, { collapseWhitespace = true } = {}) {
  if (typeof text !== 'string' || !text) return '';

  // NFKC folds the Arabic Presentation Forms (U+FB50-FDFF, U+FE70-FEFF) that
  // appear in text extracted from older PDFs back to their base letters. Those
  // forms are positional glyphs, not distinct letters, and every downstream
  // step — lexicon lookup, edit distance, the script converter — expects base
  // letters.
  let out = text.normalize('NFKC');

  out = out.replace(ZERO_WIDTH, '');

  for (const [from, to] of Object.entries(SAFE_REPLACEMENTS)) {
    if (out.includes(from)) out = out.split(from).join(to);
  }

  if (collapseWhitespace) {
    // OCR routinely emits runs of spaces where the layout had none, and space
    // before punctuation where the glyph spacing confused it.
    out = out
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ +([،؛؟!.:؍])/g, '$1')
      .replace(/\n{3,}/g, '\n\n')
      .split('\n')
      .map((line) => line.trim())
      .join('\n');
  }

  return out;
}

/**
 * Report which safe normalisations a piece of text would undergo, so the change
 * can be shown rather than merely applied.
 *
 * @param {string} text
 * @returns {Array<{type: string, from: string, to: string, count: number, note: string}>}
 */
export function describeNormalization(text) {
  if (typeof text !== 'string' || !text) return [];
  const changes = [];

  const nfkc = text.normalize('NFKC');
  if (nfkc !== text) {
    // Count the characters that actually moved rather than reporting a bare
    // "something changed".
    let moved = 0;
    for (const ch of text) if (ch.normalize('NFKC') !== ch) moved++;
    changes.push({
      type: 'presentation-forms',
      from: '',
      to: '',
      count: moved,
      note: 'Arabic presentation forms folded to base letters.',
    });
  }

  const zeroWidth = (text.match(ZERO_WIDTH) ?? []).length;
  if (zeroWidth) {
    changes.push({ type: 'zero-width', from: '', to: '', count: zeroWidth, note: 'Zero-width characters removed.' });
  }

  for (const [from, to] of Object.entries(SAFE_REPLACEMENTS)) {
    const count = countOccurrences(nfkc, from);
    if (count > 0) {
      changes.push({
        type: 'encoding-variant',
        from,
        to,
        count,
        note: to
          ? `${from} replaced with the Uyghur standard ${to}.`
          : `${from} removed.`,
      });
    }
  }

  return changes;
}

/**
 * Find characters that are not Uyghur letters and cannot be resolved without
 * knowing the word. These become suggestions, never automatic edits.
 *
 * @param {string} text
 * @returns {Array<{index: number, char: string, candidates: string[], note: string}>}
 */
export function findAmbiguousCharacters(text) {
  if (typeof text !== 'string' || !text) return [];
  const found = [];

  for (const [char, spec] of Object.entries(AMBIGUOUS_REPLACEMENTS)) {
    let index = text.indexOf(char);
    while (index !== -1) {
      found.push({ index, char, candidates: spec.candidates, note: spec.note });
      index = text.indexOf(char, index + char.length);
    }
  }

  return found.sort((a, b) => a.index - b.index);
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  return haystack.split(needle).length - 1;
}
