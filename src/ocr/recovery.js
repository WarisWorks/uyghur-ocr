/**
 * Recovering lines Tesseract's page segmentation skipped.
 *
 * On ordinary single-column pages Tesseract sometimes reports a text block
 * spanning the whole page but returns no lines for part of it — one or two
 * full lines silently vanish. On the benchmark (bench/) this was the largest
 * single source of character errors, and it is invisible to the user: the
 * output reads fluently, it is just missing a sentence.
 *
 * The gap is detectable from geometry alone. Inside one block, lines sit at a
 * steady pitch; a vertical gap with room for at least one more line is either
 * a paragraph break or a missed line. Re-recognising just that strip as a
 * single block (PSM 6) costs a fraction of a page and, on a paragraph break,
 * simply returns nothing. On the benchmark page that exposed the problem it
 * recovered both missing lines at confidence 92.
 *
 * Geometry decisions are pure functions, tested with synthetic boxes; only
 * `recoverMissedLines` touches a worker.
 */

/** A gap must leave room for this many line heights before it is re-read. */
const MIN_GAP_LINES = 0.8;

/** Recovered lines below this confidence are noise (specks, rules, images). */
const MIN_RECOVERED_CONFIDENCE = 45;

/** Upper bound on extra recognitions per page, so a sparse page stays cheap. */
const MAX_REGIONS = 12;

/** PSM 6 — "assume a single uniform block of text". */
const PSM_SINGLE_BLOCK = '6';

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Lines of a raw Tesseract block, in vertical order, with usable boxes. */
function blockLines(block) {
  return (block.paragraphs ?? [])
    .flatMap((p) => p.lines ?? [])
    .filter((l) => l.bbox && l.bbox.y1 > l.bbox.y0 && (l.text ?? '').trim())
    .sort((a, b) => a.bbox.y0 - b.bbox.y0);
}

/**
 * Find strips inside text blocks that probably hold lines Tesseract missed.
 *
 * @param {Array<{bbox: {x0:number,y0:number,x1:number,y1:number}, paragraphs?: Array<{lines?: Array<{bbox: object, text?: string}>}>}>} blocks
 *   Tesseract's `data.blocks`
 * @returns {Array<{blockIndex: number, left: number, top: number, width: number, height: number}>}
 */
export function findMissedRegions(blocks) {
  const regions = [];

  (blocks ?? []).forEach((block, blockIndex) => {
    const lines = blockLines(block);
    if (lines.length < 2) return;

    const lineHeight = median(lines.map((l) => l.bbox.y1 - l.bbox.y0));
    if (lineHeight <= 0) return;
    // Typical whitespace between consecutive lines. The median is robust to
    // the very gaps we are looking for, as long as most lines were found.
    const leading = Math.max(0, median(lines.slice(1).map((l, i) => l.bbox.y0 - lines[i].bbox.y1)));
    const threshold = leading + MIN_GAP_LINES * lineHeight;

    const x0 = Math.min(block.bbox.x0, ...lines.map((l) => l.bbox.x0));
    const x1 = Math.max(block.bbox.x1, ...lines.map((l) => l.bbox.x1));
    const pad = Math.round(leading / 3);

    const push = (top, bottom) => {
      const t = Math.round(top + pad);
      const b = Math.round(bottom - pad);
      if (b - t < lineHeight * 0.6) return;
      regions.push({ blockIndex, left: Math.round(x0), top: t, width: Math.round(x1 - x0), height: b - t });
    };

    // Above the first line and below the last, but still inside the block.
    if (lines[0].bbox.y0 - block.bbox.y0 > threshold) push(block.bbox.y0 - pad, lines[0].bbox.y0);
    for (let i = 1; i < lines.length; i++) {
      const gap = lines[i].bbox.y0 - lines[i - 1].bbox.y1;
      if (gap > threshold) push(lines[i - 1].bbox.y1, lines[i].bbox.y0);
    }
    const last = lines[lines.length - 1];
    if (block.bbox.y1 - last.bbox.y1 > threshold) push(last.bbox.y1, block.bbox.y1 + pad);
  });

  return regions.slice(0, MAX_REGIONS);
}

const overlapRatio = (a, b) => {
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  if (h <= 0 || w <= 0) return 0;
  const area = (a.x1 - a.x0) * (a.y1 - a.y0);
  return area > 0 ? (h * w) / area : 0;
};

/**
 * Insert recovered lines into their blocks and rebuild the page text.
 *
 * Returns `data` unchanged when nothing usable was recovered, so a clean page
 * keeps Tesseract's own text (and its paragraph decisions) byte for byte.
 *
 * @param {object} data  Tesseract page result (`data.blocks`, `data.text`)
 * @param {Array<{blockIndex: number, lines: Array<object>}>} recovered
 * @returns {object} a page result in the same shape, with `recoveredLines`
 */
export function mergeRecovered(data, recovered) {
  const existing = (data.blocks ?? []).flatMap(blockLines);
  const additions = new Map();

  for (const { blockIndex, lines } of recovered) {
    for (const line of lines ?? []) {
      if (!(line.text ?? '').trim() || !line.bbox) continue;
      if ((line.confidence ?? 0) < MIN_RECOVERED_CONFIDENCE) continue;
      // A line Tesseract already returned, seen again through a loose strip.
      if (existing.some((l) => overlapRatio(line.bbox, l.bbox) > 0.5)) continue;
      if (!additions.has(blockIndex)) additions.set(blockIndex, []);
      additions.get(blockIndex).push(line);
    }
  }
  if (!additions.size) return data;

  const blocks = data.blocks.map((block, index) => {
    const extra = additions.get(index);
    if (!extra) return block;
    const lines = [...blockLines(block), ...extra].sort((a, b) => a.bbox.y0 - b.bbox.y0);
    // Paragraph structure inside a repaired block is not trustworthy any more;
    // one paragraph in vertical order is the honest representation.
    return { ...block, paragraphs: [{ bbox: block.bbox, lines }] };
  });

  const text = blocks
    .map((block) => blockLines(block).map((l) => l.text.replace(/\n+$/, '')).join('\n'))
    .filter(Boolean)
    .join('\n\n');

  const recoveredLines = [...additions.values()].reduce((n, l) => n + l.length, 0);
  return { ...data, blocks, text: `${text}\n`, recoveredLines };
}

/**
 * Re-read the strips `findMissedRegions` reports and merge what comes back.
 *
 * @param {{recognize: Function, setParameters: Function}} worker  a tesseract.js worker
 * @param {*} image   what was passed to the first `recognize`
 * @param {object} data  that call's result
 * @param {{restorePsm: string|number}} options  the page mode to restore afterwards
 * @returns {Promise<object>} merged page result
 */
export async function recoverMissedLines(worker, image, data, { restorePsm }) {
  const regions = findMissedRegions(data.blocks);
  if (!regions.length) return data;

  const recovered = [];
  await worker.setParameters({ tessedit_pageseg_mode: PSM_SINGLE_BLOCK });
  try {
    for (const region of regions) {
      const { left, top, width, height, blockIndex } = region;
      const { data: part } = await worker.recognize(
        image,
        { rectangle: { left, top, width, height } },
        { text: false, blocks: true, hocr: false, tsv: false },
      );
      recovered.push({ blockIndex, lines: (part.blocks ?? []).flatMap(blockLines) });
    }
  } finally {
    await worker.setParameters({ tessedit_pageseg_mode: String(restorePsm) });
  }
  return mergeRecovered(data, recovered);
}
