# Uyghur OCR benchmark

Measures recognition accuracy and how well the correction engine catches and
fixes OCR errors, so changes to either can be judged by numbers.

```sh
CHROMIUM_PATH=/path/to/chromium npm run bench              # 10 pages, clean + degraded, seed vs wiki lexicon
npm run bench -- --pages 30 --lexicon wiki
npm run bench -- --gt-dir path/to/ground-truth-export     # real scans: name.png + name.gt.txt
```

`CHROMIUM_PATH` is only needed when Playwright's own browser is not installed.

## Method

- **Text**: sentences from held-out Uyghur Wikipedia articles
  (`corpus/ugwiki-heldout.txt`). Every 20th article is excluded from the
  lexicon build, so the lexicon has never seen benchmark text.
- **Images**: rendered in Chromium with the app's bundled font (ALKATIP Gezit),
  `clean`, or `degraded` (blur, reduced contrast, 0.6° rotation, JPEG q55).
- **OCR**: tesseract.js with the `uig` LSTM model, as in the app.
- **Metrics**: CER/WER with unit-cost Levenshtein after safe normalisation
  (whitespace and line breaks ignored). For the correction engine, OCR words
  are aligned to reference words; *recall* = wrong words flagged, *precision* =
  flags that are real errors, *top-1/top-5* = true word among the suggestions.
- `--gt-dir` accepts the app's ground-truth ZIP export (tesstrain layout), so
  real corrected pages become benchmark data.

Results go to `bench/results/*.json` (git-ignored), including per-sample OCR
text so any surprising number can be traced.

## Results (3 synthetic pages — small sample, indicative only)

| condition | CER | WER | lexicon | recall | precision | top-1 | top-5 | analyse/page |
|---|---|---|---|---|---|---|---|---|
| clean | 9.9% | 15.6% | seed (344) | 26% | 12% | 4% | 4% | 15 ms |
| | | | wiki (60k) | 70% | 70% | 48% | 56% | 225 ms |
| degraded | 3.2% | 11.0% | seed | 28% | 15% | 6% | 9% | 5 ms |
| | | | wiki | 59% | 76% | 31% | 47% | 210 ms |

Observations from the per-sample output:

- The clean/degraded CER gap is page variance, not a real effect: on one clean
  page Tesseract's segmentation dropped most of a wrapped line. Line drops are
  the largest single error source — a target for layout work.
- Tesseract's `uig` model reads the Arabic comma ، as `›`; the engine now
  suggests ، for it (never applied automatically).
