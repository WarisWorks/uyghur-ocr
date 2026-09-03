/**
 * The transcription instruction sent to every vision provider.
 *
 * Kept in one place, and provider-independent, so that comparing providers
 * compares the models rather than three drifting prompts.
 *
 * The orthographic rules below are the part that actually matters for Uyghur.
 * Vision models are heavily trained on Arabic and Persian and will silently
 * substitute the visually similar letters from those scripts — ه for ھ, ی for
 * ى, ک for ك — producing text that looks right at a glance but is wrong, does
 * not match a Uyghur dictionary, and does not round-trip through the script
 * converter. Naming the exact code points is what prevents it.
 */

/**
 * The 32 letters of the Uyghur Arabic alphabet (Uyghur Ereb Yëziqi, UEY):
 * 8 vowels and 24 consonants, each an independent letter rather than a
 * diacritic as in standard Arabic.
 *
 * The hamza carrier ئ (U+0626) is NOT one of the 32 — it is a carrier for a
 * standalone vowel, listed separately below.
 *
 * Sources: Uyghur Arabic alphabet (Wikipedia); Uyghur orthography notes,
 * r12a.github.io/scripts/arab/ug.html.
 *
 * @type {Array<[letter: string, codePoint: string, latin: string]>}
 */
export const UEY_VOWELS = [
  ['ا', 'U+0627', 'a'],
  ['ە', 'U+06D5', 'e'],
  ['ې', 'U+06D0', 'ë'],
  ['ى', 'U+0649', 'i'],
  ['و', 'U+0648', 'o'],
  ['ۇ', 'U+06C7', 'u'],
  ['ۆ', 'U+06C6', 'ö'],
  ['ۈ', 'U+06C8', 'ü'],
];

/** @type {Array<[letter: string, codePoint: string, latin: string]>} */
export const UEY_CONSONANTS = [
  ['ب', 'U+0628', 'b'],
  ['پ', 'U+067E', 'p'],
  ['ت', 'U+062A', 't'],
  ['ج', 'U+062C', 'j'],
  ['چ', 'U+0686', 'ch'],
  ['خ', 'U+062E', 'x'],
  ['د', 'U+062F', 'd'],
  ['ر', 'U+0631', 'r'],
  ['ز', 'U+0632', 'z'],
  ['ژ', 'U+0698', 'zh'],
  ['س', 'U+0633', 's'],
  ['ش', 'U+0634', 'sh'],
  ['غ', 'U+063A', 'gh'],
  ['ف', 'U+0641', 'f'],
  ['ق', 'U+0642', 'q'],
  ['ك', 'U+0643', 'k'],
  ['گ', 'U+06AF', 'g'],
  ['ڭ', 'U+06AD', 'ng'],
  ['ل', 'U+0644', 'l'],
  ['م', 'U+0645', 'm'],
  ['ن', 'U+0646', 'n'],
  ['ھ', 'U+06BE', 'h'],
  ['ۋ', 'U+06CB', 'w'],
  ['ي', 'U+064A', 'y'],
];

/** The hamza carrier, which precedes a standalone vowel. Not one of the 32. */
export const UEY_HAMZA = ['ئ', 'U+0626'];

/** All 32 letters in the conventional order. */
export const UEY_ALPHABET = [...UEY_VOWELS, ...UEY_CONSONANTS];

const UYGHUR_RULES = `
The text is Uyghur written in the Arabic-based Uyghur alphabet (Uyghur Ereb
Yëziqi, UEY), which reads right to left. The alphabet has exactly 32 letters —
8 vowels and 24 consonants — and unlike standard Arabic, the vowels are full
letters rather than diacritics.

Vowels:
${UEY_VOWELS.map(([ch, cp, latin]) => `  ${ch}  ${cp}  ${latin}`).join('\n')}

Consonants:
${UEY_CONSONANTS.map(([ch, cp, latin]) => `  ${ch}  ${cp}  ${latin}`).join('\n')}

Plus the hamza carrier ${UEY_HAMZA[0]} (${UEY_HAMZA[1]}), which is not itself one of the 32
letters. A standalone vowel takes this carrier both when it begins a word and
when it directly follows another vowel — so a word starting with a vowel begins
ئا / ئە / ئې / ئى / ئو / ئۇ / ئۆ / ئۈ, and a vowel-vowel sequence inside a word
is written with the carrier too (as in مۇئەللىم).

Use only the letters listed above. Never substitute the visually similar Arabic
or Persian letters:
  - Use ھ (U+06BE), never ه (U+0647).
  - Use ك (U+0643), never ک (U+06A9).
  - Use ى (U+0649) for the vowel i, and ي (U+064A) only for the consonant y;
    never ی (U+06CC).
  - Use ې (U+06D0) for ë, which is distinct from ى.
  - Distinguish ۇ / ۆ / ۈ / ۋ / و by their diacritics rather than defaulting to و.

Pay close attention to the dots, which are frequently the only difference
between two letters: ب/پ/ت, ج/چ, ز/ژ, ك/گ/ڭ, and غ/خ.
`.trim();

const LANGUAGE_NOTES = {
  uig: UYGHUR_RULES,
  ara: 'The text is Arabic, written right-to-left. Preserve diacritics only where they are actually printed.',
  tur: 'The text is Turkish in the Latin alphabet. Preserve ç, ğ, ı, İ, ö, ş and ü exactly.',
  eng: 'The text is English in the Latin alphabet.',
};

/**
 * Build the system instruction for a transcription request.
 *
 * @param {string} language traineddata-style code, e.g. 'uig'
 * @returns {string}
 */
export function buildSystemPrompt(language) {
  const notes = LANGUAGE_NOTES[language] ?? LANGUAGE_NOTES.uig;

  return `You are a careful transcriber of scanned and photographed text.

${notes}

Rules:
1. Output ONLY the transcribed text. No commentary, no explanation, no
   translation, no markdown fences, no headings, no quotation marks around the
   result.
2. Preserve the original line breaks and paragraph breaks exactly as they
   appear in the image.
3. Preserve the original spelling, including anything that looks like an error
   in the source. You are transcribing, not correcting or modernising.
4. Do not invent text. If part of the image is illegible, transcribe what you
   can read and write ⟪?⟫ in place of what you cannot.
5. If the image contains no readable text at all, return an empty response.
6. Ignore page furniture that is not part of the body text — printer's marks,
   scan artefacts, the operator's fingers at the edge of the frame.`;
}

/** The user-turn instruction that accompanies the image. */
export function buildUserPrompt(hint) {
  const base = 'Transcribe all the text in this image.';
  return hint ? `${base}\n\nAdditional context from the user: ${hint}` : base;
}
