# Measuring accuracy on real scans

The accuracy figures in the README come from synthetic pages: Wikipedia
sentences rendered in one font. Real books, newspapers and phone photos are
harder, and we do not yet know by how much. This guide turns real pages,
corrected by hand in the app, into a benchmark that measures it. The same
pages are also the training data for a better Uyghur model later.

## 1. Choose the pages

Aim for 30–50 pages to start, spread over what people actually scan:

| Kind | Pages | Notes |
| --- | --- | --- |
| Printed books (scans) | 10–15 | different fonts and print ages |
| Newspapers and magazines | 5–10 | columns, small print |
| Phone photos of pages | 10–15 | angled, uneven light, curved pages |
| PDFs (scanned) | 5–10 | including JPEG 2000 scans from macOS Preview |

Use only pages you have the right to share. Keep a note of where each came
from (book, year, how it was captured).

## 2. Correct each page in the app

1. Open the page on ocr.idirak.com/ocr and read it with the usual settings
   (language Uyghur, Image Tools on Auto). Do not tune the settings per page:
   the benchmark should measure what a normal user gets.
2. Correct the text until it matches the page exactly. The Compare tab shows
   the image beside the text, Flagged marks unsure readings and spelling
   mistakes, and "Fix on image" corrects word by word on the page.
3. Export with Download → **Training data (.zip)**. The ZIP holds one image
   per text line and a `.gt.txt` file with its corrected text.

Name each ZIP after its source, for example `book-1985-kashgar-p12.zip`.

## 3. Run the benchmark

Put the unzipped `ground-truth/` folders together in one directory, then:

```sh
npm run bench -- --gt-dir path/to/real-scans
```

`CHROMIUM_PATH=/path/to/chromium` is needed only when Playwright's own
browser is not installed. Results go to `bench/results/*.json`, with the OCR
text of every line, so any surprising number can be traced.

## 4. What to look at

- **Character error rate (CER)** per kind of page: this says where the engine
  is weakest (photos, small print, old fonts).
- **Errors caught** by the correction engine: how many misread words it flags.
- The lines with the most errors: they show whether the problem is the image
  (light, angle, blur), the layout (columns, tables) or the model (letters it
  confuses).

Re-run the same set after each change to recognition, so improvements and
regressions show up as numbers rather than impressions.
