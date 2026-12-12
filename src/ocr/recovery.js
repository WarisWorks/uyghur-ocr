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

/** PSM 13 — "raw line": no layout analysis at all, so a verse number set far
 * from its line is read with it instead of being split off and lost. */
const PSM_RAW_LINE = '13';

/** PSM 7 — "single text line", the fallback when the raw read is unsure. */
const PSM_SINGLE_LINE = '7';

/** A skipped row is known to hold ink of line height, so its read is trusted
 * at a lower confidence than a speculative gap re-read. */
const MIN_SKIPPED_LINE_CONFIDENCE = 35;

/** A row counts as inked when this share of a typical text row is dark. */
const INK_LEVEL = 0.2;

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

/** Page text from blocks: lines joined by newlines, blocks by a blank line. */
function pageText(blocks) {
  const text = blocks
    .map((block) => blockLines(block).map((l) => l.text.replace(/\n+$/, '')).join('\n'))
    .filter(Boolean)
    .join('\n\n');
  return `${text}\n`;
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

  for (const { blockIndex, lines, trusted } of recovered) {
    for (const line of lines ?? []) {
      if (!(line.text ?? '').trim() || !line.bbox) continue;
      if (!trusted && (line.confidence ?? 0) < MIN_RECOVERED_CONFIDENCE) continue;
      // A line Tesseract already returned, seen again through a loose strip.
      if (existing.some((l) => overlapRatio(line.bbox, l.bbox) > 0.5)) continue;
      if (!additions.has(blockIndex)) additions.set(blockIndex, []);
      additions.get(blockIndex).push(line);
    }
  }
  if (!additions.size) return data;

  const blocks = (data.blocks ?? []).map((block, index) => {
    const extra = additions.get(index);
    if (!extra) return block;
    const lines = [...blockLines(block), ...extra].sort((a, b) => a.bbox.y0 - b.bbox.y0);
    // Paragraph structure inside a repaired block is not trustworthy any more;
    // one paragraph in vertical order is the honest representation.
    return { ...block, paragraphs: [{ bbox: block.bbox, lines }] };
  });

  // Lines that fell between blocks become blocks of their own, placed before
  // the first block that starts below them.
  for (const line of (additions.get(-1) ?? []).sort((a, b) => a.bbox.y0 - b.bbox.y0)) {
    const own = { bbox: line.bbox, paragraphs: [{ bbox: line.bbox, lines: [line] }] };
    const at = blocks.findIndex((b) => b.bbox && b.bbox.y0 > line.bbox.y0);
    blocks.splice(at < 0 ? blocks.length : at, 0, own);
  }

  const text = pageText(blocks);

  const recoveredLines = [...additions.values()].reduce((n, l) => n + l.length, 0);
  return { ...data, blocks, text, recoveredLines };
}

/**
 * Otsu's threshold for a grey-level image: the level that best separates ink
 * from paper.
 *
 * @param {Uint8Array|Uint8ClampedArray} data  one byte per pixel
 * @returns {number}
 */
export function otsuThreshold(data) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < data.length; i++) hist[data[i]]++;
  let total = 0;
  for (let i = 0; i < 256; i++) total += i * hist[i];

  let below = 0;
  let belowSum = 0;
  let best = -1;
  let threshold = 128;
  for (let t = 0; t < 256; t++) {
    below += hist[t];
    if (!below) continue;
    const above = data.length - below;
    if (!above) break;
    belowSum += t * hist[t];
    const spread = below * above * (belowSum / below - (total - belowSum) / above) ** 2;
    if (spread > best) {
      best = spread;
      threshold = t;
    }
  }
  return threshold;
}

/**
 * Rows of the page that carry ink, from the horizontal ink profile.
 *
 * A row is inked when its dark share reaches a fifth of a typical text row's,
 * so the faint strokes and specks between lines do not join neighbouring lines
 * into one band.
 *
 * @param {{data: Uint8Array|Uint8ClampedArray, width: number, height: number}} gray
 * @returns {Array<{top: number, bottom: number, left: number, right: number}>}
 */
export function inkBands(gray) {
  const { data, width, height } = gray ?? {};
  if (!data || !width || !height) return [];

  const threshold = otsuThreshold(data);
  const rows = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    let dark = 0;
    const offset = y * width;
    for (let x = 0; x < width; x++) if (data[offset + x] <= threshold) dark++;
    rows[y] = dark / width;
  }

  const inked = [...rows].filter((r) => r > 0.002).sort((a, b) => a - b);
  if (!inked.length) return [];
  const level = Math.max(0.004, INK_LEVEL * inked[Math.floor(inked.length * 0.75)]);

  const bands = [];
  let start = -1;
  for (let y = 0; y <= height; y++) {
    const on = y < height && rows[y] > level;
    if (on && start < 0) start = y;
    if (!on && start >= 0) {
      bands.push({ top: start, bottom: y, ...inkColumns(data, width, threshold, start, y) });
      start = -1;
    }
  }
  return bands;
}

/** Leftmost and rightmost columns with ink between two rows. */
function inkColumns(data, width, threshold, top, bottom) {
  let left = width;
  let right = 0;
  for (let y = top; y < bottom; y++) {
    const offset = y * width;
    for (let x = 0; x < left; x++) {
      if (data[offset + x] <= threshold) { left = x; break; }
    }
    for (let x = width - 1; x > right; x--) {
      if (data[offset + x] <= threshold) { right = x + 1; break; }
    }
  }
  return left < right ? { left, right } : { left: 0, right: width };
}

/**
 * Rows of ink no recognised line covers: whole lines Tesseract's layout
 * analysis dropped. This catches what `findMissedRegions` cannot, because it
 * does not depend on the lost line sharing a block with others: a heading
 * line under a heading, a couplet set apart with its verse number, a body
 * line between two blocks.
 *
 * @param {Array<{top: number, bottom: number, left: number, right: number}>} bands  from `inkBands`
 * @param {Array<{bbox: {x0:number,y0:number,x1:number,y1:number}}>} lines  every recognised line
 * @param {{width: number, height: number}} size  the image
 * @returns {Array<{left: number, top: number, width: number, height: number}>}
 */
export function findSkippedLines(bands, lines, { width, height }) {
  const boxes = (lines ?? []).map((l) => l.bbox).filter((b) => b && b.y1 > b.y0);
  if (!boxes.length || !bands?.length) return [];
  const lineHeight = median(boxes.map((b) => b.y1 - b.y0));

  // Strokes that dip below a line (descenders, dots) can open a hairline gap
  // inside one line of type; close those before measuring.
  const merged = [];
  for (const band of bands) {
    const last = merged[merged.length - 1];
    if (last && band.top - last.bottom < lineHeight * 0.12) {
      last.bottom = band.bottom;
      last.left = Math.min(last.left, band.left);
      last.right = Math.max(last.right, band.right);
    } else {
      merged.push({ ...band });
    }
  }

  const pad = Math.round(lineHeight * 0.2);
  return merged
    // One line of type: shorter is a rule or specks, taller is a picture or
    // lines too close to read apart, both of which a line read turns to noise.
    .filter((b) => b.bottom - b.top > lineHeight * 0.35 && b.bottom - b.top < lineHeight * 1.8)
    .filter((b) => !boxes.some((box) => Math.min(b.bottom, box.y1) - Math.max(b.top, box.y0) > (b.bottom - b.top) * 0.5))
    .slice(0, MAX_REGIONS)
    .map((b) => {
      // A full line height of margin at the sides: without white space beside
      // it, the edge glyph is misread (a verse number 273 comes back as 3).
      // A rectangle starting at column 0 is ignored by tesseract.js, which
      // then reads the whole page; keep a one-pixel margin there.
      const side = Math.round(lineHeight);
      const left = Math.max(1, b.left - side);
      const top = Math.max(0, b.top - pad);
      const right = Math.min(width - 1, b.right + side);
      const bottom = Math.min(height, b.bottom + pad);
      return { left, top, width: right - left, height: bottom - top };
    });
}

/** Specks read as text at the ends of a line: bars, ticks, underscores. */
const EDGE_JUNK = /^[^\p{L}\p{N}]*[|_`~^¬¥©®°‰\\][^\p{L}\p{N}]*$|^[^\p{L}\p{N}]{4,}$/u;

/**
 * Drop the junk a raw line read picks up at either end (the page edge, a
 * stray mark), keeping the words between.
 *
 * @returns {object|null} the line, or null when nothing is left
 */
export function trimLineEdges(line) {
  if (!line) return null;
  if (!line.words?.length) return (line.text ?? '').trim() ? line : null;
  const words = [...line.words];
  while (words.length && EDGE_JUNK.test(words[0].text.trim())) words.shift();
  while (words.length && EDGE_JUNK.test(words[words.length - 1].text.trim())) words.pop();
  if (!words.length) return null;
  if (words.length === line.words.length) return line;
  return {
    ...line,
    words,
    text: words.map((w) => w.text).join(' '),
    bbox: {
      x0: Math.min(...words.map((w) => w.bbox.x0)),
      y0: Math.min(...words.map((w) => w.bbox.y0)),
      x1: Math.max(...words.map((w) => w.bbox.x1)),
      y1: Math.max(...words.map((w) => w.bbox.y1)),
    },
    confidence: words.reduce((n, w) => n + (w.confidence ?? 0), 0) / words.length,
  };
}

/** Upper bound on number-led lines re-read per page. */
const MAX_NUMBERED_LINES = 24;

/**
 * Lines that begin with a number: verse numbers, numbered list items,
 * footnote marks. Page layout analysis tends to split a number set apart from
 * its line and read only its last digit or two (4152 comes back as 2); a raw
 * line read of the same strip keeps the whole number.
 *
 * @param {Array<object>} blocks  Tesseract's `data.blocks`
 * @returns {Array<object>} the raw lines, in page order
 */
export function numberedLines(blocks) {
  return (blocks ?? []).flatMap(blockLines)
    .filter((l) => /^\d+$/.test((l.words?.[0]?.text ?? '').trim()))
    .slice(0, MAX_NUMBERED_LINES);
}

/**
 * The line with its leading number completed from a raw re-read, or null.
 *
 * Only the number changes, and only when the re-read number is longer and
 * ends with the digits first read: layout analysis lost the leading digits
 * (4152 read as 2), it did not misread them. The rest of the line keeps the
 * first read, which had the page context.
 */
export function completeLeadingNumber(original, reread) {
  const first = original.words?.[0];
  const digits = (first?.text ?? '').trim();
  const lead = (reread?.words ?? []).find((w) => /\d/.test(w.text));
  const full = (lead?.text ?? '').trim().match(/^\d+/)?.[0] ?? '';
  if (!/^\d+$/.test(digits) || full.length <= digits.length || !full.endsWith(digits)) return null;

  const bbox = {
    x0: Math.min(first.bbox.x0, lead.bbox.x0),
    y0: Math.min(first.bbox.y0, lead.bbox.y0),
    x1: Math.max(first.bbox.x1, lead.bbox.x1),
    y1: Math.max(first.bbox.y1, lead.bbox.y1),
  };
  return {
    ...original,
    words: [{ ...first, text: full, bbox }, ...original.words.slice(1)],
    text: original.text.replace(digits, full),
  };
}

/** Swap lines in the block tree by identity, keeping everything else. */
function replaceLines(blocks, replacements) {
  return blocks.map((block) => ({
    ...block,
    paragraphs: (block.paragraphs ?? []).map((p) => ({
      ...p,
      lines: (p.lines ?? []).map((l) => replacements.get(l) ?? l),
    })),
  }));
}

/** The block a recovered line belongs in, or -1 when it falls between blocks. */
function containingBlock(blocks, box) {
  const middle = (box.y0 + box.y1) / 2;
  return (blocks ?? []).findIndex((b) => b.bbox
    && b.bbox.y0 <= middle && middle <= b.bbox.y1
    && Math.min(b.bbox.x1, box.x1) > Math.max(b.bbox.x0, box.x0));
}

/** Read one skipped row as a raw line, then as a single line if that is unsure. */
async function readSkippedLine(worker, image, rectangle) {
  for (const psm of [PSM_RAW_LINE, PSM_SINGLE_LINE]) {
    await worker.setParameters({ tessedit_pageseg_mode: psm });
    const { data: part } = await worker.recognize(
      image,
      { rectangle },
      { text: false, blocks: true, hocr: false, tsv: false },
    );
    const line = trimLineEdges((part.blocks ?? []).flatMap(blockLines)
      .sort((a, b) => (b.text ?? '').length - (a.text ?? '').length)[0]);
    if (line && (line.confidence ?? 0) >= MIN_SKIPPED_LINE_CONFIDENCE) return line;
  }
  return null;
}

/**
 * Re-read the strips `findMissedRegions` reports and merge what comes back.
 *
 * @param {{recognize: Function, setParameters: Function}} worker  a tesseract.js worker
 * @param {*} image   what was passed to the first `recognize`
 * @param {object} data  that call's result
 * @param {{restorePsm: string|number, pixels?: {data: Uint8Array|Uint8ClampedArray, width: number, height: number}}} options
 *   the page mode to restore afterwards, and the image as one grey byte per
 *   pixel (enables the skipped-row pass; without it only gaps inside blocks
 *   are re-read)
 * @returns {Promise<object>} merged page result
 */
export async function recoverMissedLines(worker, image, data, { restorePsm, pixels } = {}) {
  const regions = findMissedRegions(data.blocks);
  const numbered = numberedLines(data.blocks);
  const replacements = new Map();

  const recovered = [];
  try {
    if (regions.length) {
      await worker.setParameters({ tessedit_pageseg_mode: PSM_SINGLE_BLOCK });
      for (const region of regions) {
        const { left, top, width, height, blockIndex } = region;
        const { data: part } = await worker.recognize(
          image,
          { rectangle: { left, top, width, height } },
          { text: false, blocks: true, hocr: false, tsv: false },
        );
        recovered.push({ blockIndex, lines: (part.blocks ?? []).flatMap(blockLines) });
      }
    }

    // Second pass, from the pixels: rows of ink that no line covers, even
    // after the gap re-reads above.
    if (pixels?.data) {
      const found = [
        ...(data.blocks ?? []).flatMap(blockLines),
        ...recovered.flatMap((r) => r.lines ?? []).filter((l) => (l.confidence ?? 0) >= MIN_RECOVERED_CONFIDENCE),
      ];
      for (const rectangle of findSkippedLines(inkBands(pixels), found, pixels)) {
        const line = await readSkippedLine(worker, image, rectangle);
        if (line) recovered.push({ blockIndex: containingBlock(data.blocks, line.bbox), lines: [line], trusted: true });
      }
    }

    // Third pass: lines led by a number, re-read whole so the number is too.
    if (numbered.length) {
      await worker.setParameters({ tessedit_pageseg_mode: PSM_RAW_LINE });
      for (const line of numbered) {
        const { x0, y0, x1, y1 } = line.bbox;
        const height = y1 - y0;
        const pad = Math.round(height * 0.2);
        const left = Math.max(1, x0 - height);
        const top = Math.max(0, y0 - pad);
        const right = pixels?.width ? Math.min(pixels.width - 1, x1 + height) : x1 + height;
        const bottom = pixels?.height ? Math.min(pixels.height, y1 + pad) : y1 + pad;
        const { data: part } = await worker.recognize(
          image,
          { rectangle: { left, top, width: right - left, height: bottom - top } },
          { text: false, blocks: true, hocr: false, tsv: false },
        );
        const reread = (part.blocks ?? []).flatMap(blockLines)
          .sort((a, b) => (b.text ?? '').length - (a.text ?? '').length)[0];
        const completed = completeLeadingNumber(line, reread);
        if (completed) replacements.set(line, completed);
      }
    }
  } finally {
    if (regions.length || pixels?.data || numbered.length) {
      await worker.setParameters({ tessedit_pageseg_mode: String(restorePsm) });
    }
  }
  let result = data;
  if (replacements.size) {
    const blocks = replaceLines(data.blocks, replacements);
    result = { ...data, blocks, text: pageText(blocks), rereadLines: replacements.size };
  }
  return recovered.length ? mergeRecovered(result, recovered) : result;
}
