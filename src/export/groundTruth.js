/**
 * Ground-truth export for OCR model training.
 *
 * Every page a user corrects is a labelled example: the line image and the
 * human-verified text. Tesseract's training pipeline (tesstrain) consumes
 * exactly that — one `name.png` line image with a `name.gt.txt` transcription
 * beside it — so this writes a ZIP in that layout.
 *
 * Consistent with the rest of the app's privacy posture (see
 * `correction/corpus.js`), nothing here is sent anywhere: the archive is
 * assembled in memory from the page the user is looking at and handed back to
 * them as a download. What they do with it is their decision.
 */

import { lineSpans } from '../ocr/document';
import { createZip } from './zip';

/** Padding around each line crop, as a share of line height. */
const PADDING_RATIO = 0.15;

/**
 * @typedef {object} GroundTruthPage
 * @property {import('../ocr/document').OcrDocument} doc   aligned with the user's text
 * @property {{width: number, height: number}} imageSize
 *
 * @typedef {object} GroundTruthEntry
 * @property {string} name        base file name, without extension
 * @property {number} page        1-based
 * @property {number} line        1-based within the page
 * @property {string} text
 * @property {{x0: number, y0: number, x1: number, y1: number}} crop  padded, clamped
 */

/**
 * Decide which lines to export and where to crop them.
 *
 * @param {GroundTruthPage[]} pages
 * @returns {Array<GroundTruthEntry & {pageIndex: number}>}
 */
export function planGroundTruth(pages) {
  const entries = [];
  (pages ?? []).forEach((page, pageIndex) => {
    if (!page?.doc) return;
    const { width, height } = page.imageSize ?? page.doc.imageSize ?? {};
    lineSpans(page.doc).forEach((span, lineIndex) => {
      const box = span.bbox;
      const pad = Math.round((box.y1 - box.y0) * PADDING_RATIO);
      const crop = {
        x0: Math.max(0, Math.floor(box.x0 - pad)),
        y0: Math.max(0, Math.floor(box.y0 - pad)),
        x1: Math.min(width || Infinity, Math.ceil(box.x1 + pad)),
        y1: Math.min(height || Infinity, Math.ceil(box.y1 + pad)),
      };
      if (crop.x1 - crop.x0 < 2 || crop.y1 - crop.y0 < 2) return;

      const pageNo = pageIndex + 1;
      const lineNo = lineIndex + 1;
      entries.push({
        pageIndex,
        name: `p${String(pageNo).padStart(3, '0')}_l${String(lineNo).padStart(4, '0')}`,
        page: pageNo,
        line: lineNo,
        text: span.text,
        crop,
      });
    });
  });
  return entries;
}

/**
 * Build the training ZIP.
 *
 * @param {GroundTruthPage[]} pages
 * @param {{crop: (pageIndex: number, box: GroundTruthEntry['crop']) => Promise<Uint8Array>, language?: string, date?: Date}} options
 *   `crop` returns PNG bytes for a region of a page image
 * @returns {Promise<{zip: Uint8Array, lines: number}>}
 */
export async function buildGroundTruthZip(pages, { crop, language = 'uig', date = new Date() }) {
  const entries = planGroundTruth(pages);
  const files = [];
  const manifest = ['file\tpage\tline\ttext'];

  for (const entry of entries) {
    const png = await crop(entry.pageIndex, entry.crop);
    files.push({ name: `ground-truth/${entry.name}.png`, data: png });
    files.push({ name: `ground-truth/${entry.name}.gt.txt`, data: `${entry.text}\n` });
    manifest.push(`${entry.name}\t${entry.page}\t${entry.line}\t${entry.text.replace(/\t/g, ' ')}`);
  }

  files.push({ name: 'manifest.tsv', data: `${manifest.join('\n')}\n` });
  files.push({ name: 'README.txt', data: readme({ lines: entries.length, language, date }) });

  return { zip: createZip(files, { date }), lines: entries.length };
}

function readme({ lines, language, date }) {
  return [
    'Uyghur OCR — line-level ground truth',
    '====================================',
    '',
    `Exported:  ${date.toISOString()}`,
    `Language:  ${language}`,
    `Lines:     ${lines}`,
    '',
    'ground-truth/ holds one PNG per text line and a .gt.txt file with the',
    'corrected transcription of that line, in logical (reading) order.',
    'This is the layout tesstrain expects:',
    '',
    '  git clone https://github.com/tesseract-ocr/tesstrain',
    '  cp ground-truth/* tesstrain/data/uig-ground-truth/',
    '  make training MODEL_NAME=uig START_MODEL=uig TESSDATA=/path/to/tessdata',
    '',
    'Only lines you have reviewed are as good as your review. Check the',
    'transcriptions before training on them or sharing them.',
    '',
    'This file was created on your device. Nothing was uploaded.',
    '',
  ].join('\n');
}
