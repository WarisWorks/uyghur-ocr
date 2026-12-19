# Uyghur word data and the correction test set

- `uyghur_wordfreq.py`: builds a word-frequency list from a folder of
  correct Uyghur text (`words.txt`, `wordlist.csv`, `suspicious.csv`,
  `summary.txt`). The corpus in [`uyghur-corpus/`](../../uyghur-corpus/)
  imports, cleans and de-duplicates texts from your sources and runs this
  script on them (`python3 -m uyghur_corpus build`). The app's normalization (`src/autocorrect/normalize.js`)
  is a port of its `normalize()`, held to it by
  `scripts/make-normalize-fixtures.py` and its test.
- `testset/` (yours to add): pairs of a page image and its exact text,
  `001.jpg` + `001.txt`, `002.png` + `002.txt`, ... Real pages that people
  upload, with the text typed or corrected by hand. 20-30 pages to start.
- `wordlist/` (written by `uyghur-corpus` build): the script's output for the
  clean corpus, and `SOURCES.txt` with the sources and their licences.
- `eval/` (generated, not committed): the report of
  `npm run eval:autocorrect`.

## Measure the automatic correction

```bash
npm run build
npm run eval:autocorrect                    # on data/uyghur/testset
npm run eval:autocorrect -- --demo 12       # a synthetic demo set, not a measurement
```

It reads each image with the app (correction off), applies the corrector to
that text, and reports CER and WER without and with correction, every word it
made worse, examples of fixed words, and per-page numbers, in
`data/uyghur/eval/report.md`.

## Use your own word list

The app uses `public/lexicon/ug-wiki.tsv` (word, tab, count; 60k words from
Wikipedia). To use the list from `uyghur_wordfreq.py`, write it in that shape:

```bash
python3 -c "import csv,sys; [print(r['word'], r['count'], sep='\t') for r in csv.DictReader(open('result/wordlist.csv', encoding='utf-8-sig'))]" > public/lexicon/ug-wiki.tsv
```

then run the evaluation again before and after, and keep the list that does better.
