# ئۇيغۇرچە OCR · Uyghur OCR

رەسىم ۋە PDF ھۆججەتلىرىدىكى ئۇيغۇرچە يېزىقنى تونۇپ، تەھرىرلىگىلى بولىدىغان Unicode تېكىستكە ئايلاندۇرىدىغان ھەقسىز، ئوچۇق مەنبەلىك قورال.

Free, open-source OCR for printed Uyghur in Arabic script. It turns photos, scans and PDFs into editable, searchable Unicode text, then helps you correct it with a Uyghur-aware spelling engine. Recognition runs in your browser, so your documents stay on your device.

**Try it:** [ocr.idirak.com](https://ocr.idirak.com) · Part of [Idirak](https://www.idirak.com)

## Features

- **Images and PDFs.** Drop in photos, scans or multi-page PDFs, or share them to the installed app from other apps on your phone.
- **Image clean-up before recognition.** Straightens tilted pages and keeps pale text on coloured paper.
- **Layout-aware recognition** with [Tesseract](https://github.com/tesseract-ocr/tesseract)'s Uyghur model.
  - Modes for full pages, newspaper columns, single blocks, lines, words and scattered text.
  - Re-reads lines Tesseract skips.
  - Detects headings, paragraphs and tables.
- **Uyghur correction engine.** Flags likely OCR errors and suggests fixes using:
  - a 60,000-word lexicon built from Uyghur Wikipedia;
  - Uyghur morphology (suffixes, vowel harmony, verb forms);
  - a table of common OCR confusions.
- **Spelling check with [Imla](https://imla.idirak.com).** After recognition, press *Check spelling with Imla* to check the Uyghur words of the page, or of every page of a PDF, against Imla's 441,000-word spelling dictionary and its list of common misspellings (data from [UyghurEdit++](https://github.com/gheyret/UyghurEditPP)).
  - Misspelled words are grouped, with the pages they are on; one click replaces every occurrence, and Undo still works.
  - After a check, the page image and the results sit side by side for comparison (stacked on narrow screens; a *Stacked* / *Side by side* button switches). Clicking a page number shows that page's image.
  - In that layout an *Original file* / *Extracted text* switch shows, in place of the image, the page's extracted text with the flagged words underlined. Pointing at a word in the list highlights it in the text; clicking it in the text finds it in the list.
  - Only the distinct words are sent to imla.idirak.com, and only when you press the button. The image never leaves the device.
- **Personal dictionary.** Words you confirm are remembered, so corrections improve as you use it.
- **Word-level editor.** Fix the text directly on the page image, box by box.
- **Format for reading.** A separate reading copy of the page: *Auto*, *Article / Story* or *Poem*.
  - It joins wrapped lines into paragraphs, using the line boxes (gaps, indents, short lines, columns). It keeps headings, lists, dialogue turns, verse lines and stanzas.
  - It rejoins a word split at a line end only when the word list knows the joined word. Uncertain splits and stray marks are listed for review, and any line break can be joined or kept by hand.
  - The reading copy can also be edited by hand. Those edits stay in the reading copy, and a later change to the OCR text is flagged rather than merged in silently.
  - It runs in the browser only. The OCR text, the boxes and the searchable PDF stay as recognised, and *Copy formatted text* and *Formatted text (.txt)* are labelled separately.
- **Three Uyghur scripts.** Convert the result between Arabic (UEY), Latin (ULY) and Cyrillic (USY) script.
- **Export** as plain text, Markdown, Word (.docx) or searchable PDF.
  - You can also export a ground-truth ZIP in the [tesstrain](https://github.com/tesseract-ocr/tesstrain) format, so corrected pages become training data for better models.
- **Other languages:** Arabic, English, Russian and Turkish.
- **Offline and private.** It installs as an app, and history is kept in your browser only.
- **Optional AI reading.** For hard pages there is an "Improve with AI" button. It only appears if the server has an AI provider key configured.
  - The image is sent to that provider only when you press the button, and it is not stored.
  - Usage is rate-limited per visitor and per day.

## Accuracy

`bench/` measures recognition and correction on synthetic pages rendered from held-out Uyghur Wikipedia sentences. These are the current results on 20 pages:

| Page condition | Character error rate | Word error rate | Errors caught | Correct fix in top suggestion |
|---|---|---|---|---|
| Clean | 3.4% | 7.8% | 84% | 71% |
| Degraded (blur, tilt, JPEG) | 3.3% | 8.4% | 80% | 69% |

Re-reading skipped lines then lowers the character error rate to 2.3% (clean) and 2.7% (degraded). Synthetic single-font pages are easier than real book scans. Treat these numbers as a regression baseline, not a claim about real books. Methods and the full tables are in [bench/README.md](bench/README.md). To measure real books, newspapers and phone photos, follow [docs/real-scan-benchmark.md](docs/real-scan-benchmark.md).

## Run it locally

You need Node.js 20 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run build` | Production build in `dist/` |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run bench` | Accuracy benchmark (needs Chromium; see `bench/README.md`) |
| `npm run build:lexicon` | Rebuild the word list from a Uyghur Wikipedia dump |
| `npm run vendor:tesseract` | Copy the Tesseract engine and models into `public/` for fully offline use |

Configuration is optional and described in [.env.example](.env.example):

- Self-hosted Tesseract files.
- An AI provider key (Anthropic, OpenAI or Google) for the AI reading button. Keys are server-side only; never give them a `VITE_` prefix.
- Daily AI usage limits.

## How it is built

| Path | Contents |
|---|---|
| `src/pages/` | The two pages: the landing page (`/`) and the OCR tool (`/ocr`, loaded on demand so the landing page stays light) |
| `src/content/landing.js` | All landing-page text (Uyghur and English) and each page's search title and description |
| `src/preprocess/` | Image analysis, deskewing and binarisation, run off the main thread |
| `src/ocr/` | Tesseract engine wrapper, layout and structure detection, skipped-line recovery |
| `src/correction/` | The app's spell-checking setup: the engine (tokeniser, lexicon, morphology, OCR-confusion model, suggestion ranking) is the published [`@uyghurcommunity/spell`](https://github.com/UyghurCommunity/uyghur-spell) package, plus the personal dictionary and the opt-in correction recorder |
| `src/reading/` | Format for reading: the reading copy built from the OCR text and line boxes |
| `src/export/` | Text, Markdown, Word, searchable PDF and ground-truth ZIP export |
| `src/utils/scriptConverter.js` | UEY / ULY / USY conversion |
| `api/` | Serverless functions: the optional AI fallback and the share target |
| `bench/` | Accuracy benchmark and held-out test text |
| `uyghur-corpus/` | Shared Uyghur text corpus: import, clean, de-duplicate and report, then build the word list (Python) |

The app is React and Vite, deployed on Vercel.

## Contributing

Bug reports, corrections to the word list and real scanned pages with corrected text are all welcome.

Real pages help most. Export them from the app with the ground-truth ZIP option and open an issue. Please share only pages you have the right to share.

## License

- **Source code:** [MIT](LICENSE).
- **Word list and benchmark text** (`public/lexicon/`, `bench/corpus/`): derived from Uyghur Wikipedia under CC BY-SA 4.0.
- **Bundled font:** keeps its own terms.

See [NOTICE](NOTICE) for details.
