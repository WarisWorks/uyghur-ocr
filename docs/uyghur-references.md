# Uyghur orthography and morphology references

Sources for the linguistic data encoded in `src/correction/` and
`api/_lib/prompt.js`. Recorded here so the claims in the code can be checked
against something, and so a native speaker reviewing the data knows what it was
built from.

## Alphabet (UEY — Uyghur Ereb Yëziqi)

The Uyghur Arabic alphabet has **32 letters**: 8 vowels and 24 consonants.
Unlike standard Arabic, the vowels are full letters rather than diacritics.

The hamza carrier **ئ (U+0626)** is *not* one of the 32. It carries a standalone
vowel, and appears both when a word begins with a vowel and when a vowel
directly follows another vowel (as in مۇئەللىم).

- [Uyghur Arabic alphabet — Wikipedia](https://en.wikipedia.org/wiki/Uyghur_Arabic_alphabet)
- [Uyghur orthography notes — r12a.github.io](https://r12a.github.io/scripts/arab/ug.html)

### Letters that are NOT Uyghur

These appear constantly in text produced by Arabic/Persian keyboards, OCR
engines and vision models. The distinction between the two rows matters:

| Character | Status | Handling |
|---|---|---|
| ک U+06A9 | Same letter as ك U+0643, different code point | Normalised automatically — lossless |
| ـ U+0640 (tatweel) | Decorative elongation, no meaning | Removed automatically |
| ه U+0647 | Not a Uyghur letter | **Suggested**, not applied: could be ھ (h) or ە (e) |
| ی U+06CC | Not a Uyghur letter | **Suggested**, not applied: could be ى (i) or ي (y) |
| ة U+0629 | Arabic teh marbuta | **Suggested**: written ە or ت in Uyghur |

## Morphology

Uyghur is agglutinative. Noun suffixes attach in a fixed order:

```
stem → plural → possessive → case
```

Most suffixes have vowel-harmony variants (back/front) and several have
consonant-harmony variants after a voiceless consonant. In the notation used by
the LING073 reference: `D = d/t`, `G = gh/q/g/k`, `K = k/q`, `A = a/e`,
`I = i/u/ü`.

Cases: nominative, accusative, genitive, dative, locative, ablative (plus
further cases in fuller descriptions).

- [Uyghur grammar — Wikipedia](https://en.wikipedia.org/wiki/Uyghur_grammar)
- [Uyghur/Grammar — LING073, Swarthmore](https://wikis.swarthmore.edu/ling073/Uyghur/Grammar)
- [Uyghur — Languages Gulper](https://languagesgulper.com/eng/Uyghur.html)
- [Romanization of Uyghur — UK PCGN](https://assets.publishing.service.gov.uk/media/65f317e99d99de001d03df0c/Uyghur_romanization.pdf)

## Status of the bundled data

**The seed lexicon in `src/correction/data/roots.js` has not been reviewed by a
native speaker.** It exists so the engine has something to work against, not as
a dictionary. Two safeguards follow from that and are enforced in code:

1. A word missing from the lexicon is never reported as an error on its own —
   only a word that is both unknown *and* has a close known neighbour is
   surfaced, and only as a suggestion.
2. Lexicon-derived changes are never applied automatically.

Replacing it with a real word list (`loadLexicon()` in
`src/correction/lexicon.js`) is the single highest-value improvement available
to the correction engine. A list of 20–30k roots, paired with the morphology
module, is what it is designed for.

## Verification note

Several of these sources could not be fetched directly from the environment
this code was written in (network egress restricted), so the alphabet and
morphology facts above were taken from search-result summaries rather than the
full documents. They should be confirmed against the primary sources before the
data is relied on for anything beyond suggestions.
