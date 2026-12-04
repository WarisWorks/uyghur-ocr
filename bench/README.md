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

## Results (20 synthetic pages, 160 sentences, ~1,900 words per condition)

| condition | CER | WER | lexicon | recall | precision | top-1 | top-5 | analyse/page |
|---|---|---|---|---|---|---|---|---|
| clean | 3.4% | 7.8% | seed (344) | 29% | 11% | 8% | 11% | 5 ms |
| | | | wiki (60k) | 77% | 63% | 60% | 69% | 142 ms |
| degraded | 3.3% | 8.4% | seed | 31% | 13% | 8% | 9% | 4 ms |
| | | | wiki | 63% | 62% | 48% | 57% | 152 ms |

### Skipped-line recovery

Re-reading gaps where Tesseract returned no lines (`src/ocr/recovery.js`,
default since this change; `--no-recover` turns it off in the benchmark):

| condition | CER before | CER after | lines recovered | OCR time/page |
|---|---|---|---|---|
| clean | 3.4% | 2.3% | 3 | 974 → 991 ms |
| degraded | 3.3% | 2.7% | 3 | 938 → 955 ms |

Synthetic pages with one font are easier than real scans; treat these as a
regression baseline, not a claim about book accuracy. Run `--gt-dir` on real
corrected pages for that.

Observations from the per-sample output:

- Tesseract's segmentation sometimes drops whole lines inside a text block.
  That was the largest single error source; recovery now re-reads those gaps.
- Tesseract's `uig` model reads the Arabic comma ، as `›`; the engine now
  suggests ، for it (never applied automatically).
