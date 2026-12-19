# Uyghur corpus

A clean Uyghur text corpus that every Idirak project can share: import texts
from the sources you list, clean them, see what was removed and why, and build
the word list the OCR project uses.

Everything runs on your computer with free tools: Python 3.9+, PyYAML and
pypdf. Text is normalized with `normalize()` from
[`data/uyghur/uyghur_wordfreq.py`](../data/uyghur/uyghur_wordfreq.py), the same
function that builds the word list, so the corpus and the word list always
agree on what a word is.

## Set up

```bash
cd uyghur-corpus
pip install -r requirements.txt
cp sources.example.yaml sources.yaml   # then list your sources in it
```

`sources.yaml` and the `corpus/` folder are not committed: they hold your local
paths and the texts themselves, whose licences differ.

## Use

```bash
python3 -m uyghur_corpus run                  # import, clean and report, all sources
python3 -m uyghur_corpus import ugubuntu       # import one source again
python3 -m uyghur_corpus clean                 # clean all imported sources
python3 -m uyghur_corpus report                # write the report again
python3 -m uyghur_corpus remove-source NAME    # delete one source everywhere
python3 -m uyghur_corpus build                 # word list -> data/uyghur/wordlist/
python3 -m uyghur_corpus build --lexicon       # ... and replace the app's ug-wiki.tsv
python3 -m pytest                              # tests
```

`--config PATH` uses another source list; the corpus is written to `corpus/`
next to it (or `--corpus PATH`).

## What each step does

### 1. Import: `corpus/raw/<source>.jsonl`

One line per document:

```json
{"id": "ugubuntu:3f2a…", "source": "ugubuntu", "url": "gedit/ug.po", "title": "ug.po",
 "text": "…", "license": "GPL-2.0-or-later", "date": "2014-03-05", "script": "arabic"}
```

- `id` is stable: the same file or page gets the same id on every import.
- `url` is the web address for websites and the path inside the source folder
  for local files.
- `date` is the best date known: page or document metadata, the .po
  revision date, else the file's modification date.
- `script` is `arabic`, `latin`, `cyrillic` or `unknown`, by majority of letters.

| Type | Reads |
|---|---|
| `files` | `.txt`, `.md` (markup removed), `.html` (menus, ads and scripts removed, see below), `.docx` (paragraphs and tables), `.pdf` (text layer; scanned PDFs are listed as skipped) |
| `po` | every `.po` file under the folder: translated, non-fuzzy entries, one per line, without accelerators (`_File`), placeholders (`%s`, `{0}`) or markup; files whose header names another language are skipped |
| `website` | pages on the same site (and under `include`), only if `allowed: true`; robots.txt (including `Crawl-delay`) and `noindex`/`nofollow` are obeyed; at least 2 s between requests, whatever `delay` says; a site whose robots.txt cannot be read is not crawled |

HTML is reduced to its content: `<script>`, `<style>`, `<nav>`, `<header>`,
`<footer>`, `<aside>`, `<form>` and the like are dropped, as are ARIA
navigation/banner roles and elements whose class or id names a menu, ad,
banner, cookie notice, share bar or sidebar.

### 2. Clean: `corpus/clean/<source>.jsonl`

In order, for every document:

1. `normalize()` from `uyghur_wordfreq.py`: presentation forms to letters,
   Persian kaf to Uyghur kaf, no tatweel, harakat or zero-width marks.
2. **Boilerplate lines** removed: a line found in at least 30% of a source's
   different documents (and at least 3 of them), such as menus and footers that
   survived HTML extraction. Copies of one document count once, so an article
   stored three times is not mistaken for boilerplate.
3. **Email addresses and phone numbers** removed. A phone number has 9-15 digits
   and starts with `+`, `00` or `0`, or is an 11-digit mobile number; years,
   dates, page ranges like `(1648 - 1649)` and ISBNs are kept.
4. Dropped if **under 50 words**, or if **under 80% of its letters are Uyghur
   letters** (digits and punctuation do not count; Latin- and Cyrillic-script
   Uyghur is dropped here).
5. Dropped if an **exact duplicate** of a document already kept (ignoring spacing).
6. Dropped if a **near-duplicate**: Jaccard similarity of word 5-grams ≥ 0.8
   with a document already kept. MinHash and LSH find the candidates, and the
   exact similarity decides.

Sources are cleaned together, in the order of `sources.yaml`, so a text found in
two sources is kept in the first. The thresholds can be changed:
`clean --min-words 50 --min-uyghur 0.8 --near-duplicate 0.8`.

### 3. Report: `corpus/report/report.md` and `report.json`

Per source: documents and words before and after cleaning, documents removed
for each reason, boilerplate lines, emails and phone numbers removed, and files
that could not be imported, with the reason. `corpus/report/removed.jsonl`
lists every removed document, the reason and, for duplicates, the document it
repeats.

### 4. Remove a source

`remove-source NAME` deletes the source's raw and clean files and its entry in
`sources.yaml` (your comments stay), then cleans again: documents in other
sources that were dropped as duplicates of the removed source come back. If a
word list was built before, it is built again without the source. It asks
first; `--yes` skips the question.

### 5. Build the word list

`build` writes each clean document to `corpus/build/texts/`, runs
`uyghur_wordfreq.py` on it, and copies `words.txt`, `wordlist.csv`,
`suspicious.csv` and `summary.txt` to
[`data/uyghur/wordlist/`](../data/uyghur/), with `SOURCES.txt` listing the
sources and licences. `--min-count` (default 3) is the script's word minimum.

The app itself loads `public/lexicon/ug-wiki.tsv`. `build --lexicon` replaces
it from the new list, with the same rules as the app's own lexicon build: words
of 2+ letters, at least `--min-count` times, at most `--max-words` (60,000),
then `scripts/clean-lexicon.mjs` (needs Node) drops excluded words and rare
rounded-vowel misspellings. Measure first: run `npm run eval:autocorrect` with
the current list and with the new one, and keep the one that does better.

## Limits

- PDFs: only the text layer is read. Some PDF tools store Arabic-script text in
  visual order or with broken joining; check a PDF source's clean text before
  relying on it. Scanned PDFs need OCR first.
- Near-duplicate detection keeps every kept document's 5-gram set in memory:
  about 240 MB for 5,000 documents of 300 words (1.5 million words, cleaned in
  under 10 seconds). Very large corpora may need a disk-backed index.
- The corpus counts a word as a space-separated token with a letter; the word
  list script splits on Arabic-script letters, so its token count differs slightly.
