/**
 * OCR engine: everything Tesseract-specific lives behind this module.
 *
 * Responsibilities kept here deliberately:
 *  - worker lifecycle (creation, reuse, termination)
 *  - page segmentation mode, which the previous implementation never set and
 *    which materially changes accuracy on anything that is not a full page
 *  - normalising the raw result into the shared `OcrResult` shape
 *
 * The UI should not import `tesseract.js` directly; swapping engines or adding
 * a second one then stays a change to this file alone.
 */

import { createWorker, PSM } from 'tesseract.js';
import { recoverMissedLines } from './recovery';
import { loadGray } from './pixels';
import { assetPaths } from './assets';
import { analyzeLayout, directionFor } from './layout';

/**
 * Page segmentation modes worth exposing.
 *
 * Tesseract's default (AUTO) runs full layout analysis, which is right for a
 * page but actively harmful on a single line or a photographed sign: it hunts
 * for columns that are not there and splits the text. Letting the user say what
 * they are looking at is one of the cheapest accuracy improvements available.
 */
export const SEGMENTATION_MODES = [
  { id: 'auto', psm: PSM.AUTO, label: 'Page', hint: 'Full layout analysis (default)' },
  // Same Tesseract mode as `auto`, but reading order is rebuilt from geometry
  // afterwards so columns read in script order — right to left for Uyghur.
  // Opt-in rather than automatic: a table also has gutters, and reading a table
  // column by column is worse than Tesseract's row order.
  { id: 'columns', psm: PSM.AUTO, label: 'Columns', hint: 'Newspapers and books — columns read in script order' },
  { id: 'block', psm: PSM.SINGLE_BLOCK, label: 'Block', hint: 'One uniform block of text' },
  { id: 'line', psm: PSM.SINGLE_LINE, label: 'Line', hint: 'A single line — signs, captions' },
  { id: 'word', psm: PSM.SINGLE_WORD, label: 'Word', hint: 'A single word' },
  { id: 'sparse', psm: PSM.SPARSE_TEXT, label: 'Sparse', hint: 'Scattered text, no layout' },
];

const DEFAULT_MODE = 'auto';

/** Modes that segment a whole page, where skipped lines can happen. */
const RECOVERY_MODES = new Set(['auto', 'columns', 'block']);

/** @type {{ worker: import('tesseract.js').Worker, language: string } | null} */
let cached = null;

/**
 * Get a worker for the requested language, reusing the previous one when the
 * language is unchanged.
 *
 * Worker startup dominates the cost of a short recognition — it downloads and
 * initialises the WASM core and the traineddata — so keeping one alive between
 * runs is the difference between a snappy tool and a sluggish one when the user
 * is iterating on the same image. The previous implementation created and
 * terminated a worker on every single run.
 *
 * Progress is reported as `onProgress(percent, phase)`: `phase` is 'load'
 * while the worker starts (and, the first time, downloads the language
 * model), then whatever `holder.phase` says while text is being recognised
 * ('read', or 'recover' while skipped lines are re-read).
 *
 * @param {string} language
 * @param {(progress: number, phase: string) => void} [onProgress]
 */
async function getWorker(language, onProgress) {
  if (cached && cached.language === language) {
    cached.onProgress = onProgress;
    cached.phase = 'read';
    return cached.worker;
  }
  await terminateWorker();

  const holder = { language, onProgress, phase: 'read' };
  const worker = await createWorker(language, 1, {
    // Self-hosted asset paths when configured; otherwise tesseract.js's CDN
    // defaults. See assets.js for why this is configurable.
    ...assetPaths(),
    logger: (m) => {
      if (typeof holder.onProgress !== 'function') return;
      const percent = Math.round((m.progress ?? 0) * 100);
      if (m.status === 'recognizing text') holder.onProgress(percent, holder.phase);
      else if (/^(loading|initializ)/.test(m.status ?? '')) holder.onProgress(percent, 'load');
    },
    errorHandler: (err) => {
      console.error('Tesseract worker error:', err);
    },
  });

  holder.worker = worker;
  cached = holder;
  return worker;
}

/**
 * Release the cached worker. Call when the page is being unloaded or when
 * memory needs reclaiming; the next `recognize` transparently starts a new one.
 */
export async function terminateWorker() {
  if (!cached) return;
  const { worker } = cached;
  cached = null;
  try {
    await worker.terminate();
  } catch {
    // Termination failures are not actionable — the worker is being discarded.
  }
}

/**
 * Run OCR on an image.
 *
 * @param {string | Blob} image  a data URL, object URL or Blob
 * @param {object} options
 * @param {string} options.language              traineddata code, e.g. 'uig'
 * @param {string} [options.mode]                id from SEGMENTATION_MODES
 * @param {(progress: number, phase: string) => void} [options.onProgress]
 *   percent of the current step, and the step: 'load', 'read' or 'recover'
 * @param {{width: number, height: number}} [options.imageSize]
 * @param {string[]} [options.preprocessSteps]
 * @param {boolean} [options.pdf]                also return a searchable-PDF byte array
 * @param {boolean} [options.recover]            re-read gaps where whole lines were skipped
 *                                               (page/columns/block modes; see recovery.js)
 * @returns {Promise<import('./types').OcrResult & {pdf?: number[]}>}
 */
export async function recognize(image, {
  language = 'uig',
  mode = DEFAULT_MODE,
  onProgress,
  imageSize,
  preprocessSteps,
  pdf = false,
  recover = true,
} = {}) {
  const started = Date.now();
  const worker = await getWorker(language, onProgress);

  const segmentation = SEGMENTATION_MODES.find((m) => m.id === mode) ?? SEGMENTATION_MODES[0];
  await worker.setParameters({ tessedit_pageseg_mode: segmentation.psm });

  let { data } = await worker.recognize(
    image,
    {},
    // `blocks` carries the per-word geometry the correction editor needs; the
    // other renderers are skipped because generating them is not free.
    { text: true, blocks: true, hocr: false, tsv: false, pdf },
  );

  // The searchable PDF Tesseract rendered above does not include recovered
  // lines, so recovery is skipped when the caller asked for it.
  if (recover && !pdf && RECOVERY_MODES.has(segmentation.id)) {
    if (cached?.worker === worker) cached.phase = 'recover';
    data = await recoverMissedLines(worker, image, data, {
      restorePsm: segmentation.psm,
      pixels: await loadGray(image),
    });
  }

  const normalized = applyReadingOrder(fixUyghurComma(normalize(data), language), {
    mode: segmentation.id,
    direction: directionFor(language),
  });

  return {
    ...normalized,
    language,
    source: 'tesseract',
    mode: segmentation.id,
    durationMs: Date.now() - started,
    imageSize: imageSize ?? { width: 0, height: 0 },
    preprocessSteps: preprocessSteps ?? [],
    recoveredLines: data.recoveredLines ?? 0,
    ...(pdf && data.pdf ? { pdf: data.pdf } : {}),
  };
}

/**
 * Flatten Tesseract's block/paragraph/line/word tree into the flat line list the
 * rest of the app works with, dropping the empty entries Tesseract emits for
 * layout regions that turned out to contain nothing.
 *
 * @param {import('tesseract.js').Page} data
 * @returns {{text: string, confidence: number, lines: import('./types').OcrLine[]}}
 */
export function normalize(data) {
  const lines = [];

  // Tesseract 5 returns geometry under `blocks`; older shapes exposed a flat
  // `lines` array. Accept either so the module is not pinned to one version.
  const rawLines = data.blocks
    ? data.blocks.flatMap((block) => (block.paragraphs ?? []).flatMap((p) => p.lines ?? []))
    : (data.lines ?? []);

  for (const line of rawLines) {
    const words = (line.words ?? [])
      .filter((w) => w.text && w.text.trim())
      .map((w) => ({
        text: w.text,
        confidence: w.confidence ?? 0,
        bbox: toBox(w.bbox),
      }));

    const text = (line.text ?? words.map((w) => w.text).join(' ')).replace(/\n+$/, '');
    if (!text.trim()) continue;

    lines.push({
      text,
      confidence: line.confidence ?? meanConfidence(words),
      bbox: toBox(line.bbox),
      words,
    });
  }

  // Prefer Tesseract's own text: it preserves the layout decisions (paragraph
  // breaks, reading order) that a naive join of the line list would lose.
  const text = typeof data.text === 'string' && data.text.trim()
    ? data.text
    : lines.map((l) => l.text).join('\n');

  return {
    text,
    confidence: Math.round(
      typeof data.confidence === 'number' && data.confidence > 0
        ? data.confidence
        : meanConfidence(lines),
    ),
    lines,
  };
}

/**
 * Rebuild reading order from geometry when the page has several columns.
 *
 * Only the `columns` mode is touched — see SEGMENTATION_MODES for why this is
 * opt-in. A page that turns out to have a single column keeps Tesseract's own
 * text, which carries its paragraph decisions.
 *
 * @param {{text: string, confidence: number, lines: import('./types').OcrLine[]}} result
 * @param {{mode: string, direction: 'rtl'|'ltr'}} options
 */
export function applyReadingOrder(result, { mode, direction }) {
  if (mode !== 'columns') return result;

  const layout = analyzeLayout(result.lines, { direction });
  if (layout.columns < 2) return { ...result, columns: 1 };

  return { ...result, text: layout.text, lines: layout.lines, columns: layout.columns };
}

/**
 * Tesseract's Uyghur model reads the Arabic comma ، as › (U+203A), which
 * Uyghur text never uses. Mapping it back is lossless, and it matters beyond
 * looks: the searchable PDF and every export carry the recognised characters.
 *
 * @template {{text: string, lines: Array<{text: string, words: Array<{text: string}>}>}} T
 * @param {T} result
 * @param {string} language
 * @returns {T}
 */
export function fixUyghurComma(result, language) {
  if (!String(language ?? '').split('+').includes('uig')) return result;
  const fix = (text) => (typeof text === 'string' ? text.replaceAll('›', '،') : text);
  return {
    ...result,
    text: fix(result.text),
    lines: result.lines.map((line) => ({
      ...line,
      text: fix(line.text),
      words: line.words.map((word) => ({ ...word, text: fix(word.text) })),
    })),
  };
}

function toBox(bbox) {
  if (!bbox) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return { x0: bbox.x0 ?? 0, y0: bbox.y0 ?? 0, x1: bbox.x1 ?? 0, y1: bbox.y1 ?? 0 };
}

function meanConfidence(items) {
  if (!items.length) return 0;
  return items.reduce((sum, i) => sum + (i.confidence ?? 0), 0) / items.length;
}
