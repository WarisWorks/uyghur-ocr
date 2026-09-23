/**
 * Reading order for multi-column pages.
 *
 * Tesseract's layout analysis finds columns reasonably well, but it orders
 * them for left-to-right scripts. On a two-column Uyghur newspaper page that
 * means the left column comes out first — the second half of the article
 * before the first — and on some pages it interleaves lines from both columns
 * outright. Either way the text is unusable until someone reorders it by hand.
 *
 * This module rebuilds reading order from line geometry alone:
 *
 *   1. Lines much wider than a column (headlines, section rules) are
 *      "spanners". They cut the page into horizontal bands.
 *   2. Within the non-spanning lines, columns are found from vertical gutters:
 *      runs of x positions that no line covers.
 *   3. Each band is read column by column — right to left for Uyghur and
 *      Arabic, left to right otherwise — and top to bottom within a column.
 *
 * Pure and geometry-only, so it is tested directly with synthetic pages.
 */

import { normalizeBox, hasGeometry } from './geometry';

/** Lines wider than this share of the content width span several columns. */
const SPANNER_RATIO = 0.6;

/** Minimum lines on a page before column detection is attempted at all. */
const MIN_LINES = 4;

/** Histogram resolution across the content width. */
const BUCKETS = 400;

/** Traineddata codes that read right to left. */
const RTL_LANGUAGES = new Set(['uig', 'ara', 'fas', 'urd', 'heb', 'yid', 'pus', 'snd']);

/**
 * @param {string} language traineddata code
 * @returns {'rtl' | 'ltr'}
 */
export function directionFor(language) {
  return String(language ?? '')
    .split('+')
    .some((code) => RTL_LANGUAGES.has(code)) ? 'rtl' : 'ltr';
}

/**
 * @typedef {object} LayoutResult
 * @property {import('./types').OcrLine[]} lines  lines in reading order
 * @property {number} columns                     columns detected (1 when none)
 * @property {'rtl'|'ltr'} direction
 * @property {string} text                        the lines joined in order
 */

/**
 * Order lines for reading.
 *
 * @param {import('./types').OcrLine[]} lines
 * @param {{direction?: 'rtl'|'ltr', imageSize?: {width: number, height: number}}} [options]
 * @returns {LayoutResult}
 */
export function analyzeLayout(lines, { direction = 'rtl' } = {}) {
  const all = (lines ?? []).filter((line) => line && line.text && line.text.trim());
  const withGeometry = all.filter((line) => hasGeometry(line.bbox));
  const single = { lines: all, columns: 1, direction, text: joinLines(all) };

  if (withGeometry.length < MIN_LINES || withGeometry.length !== all.length) return single;

  const boxes = withGeometry.map((line) => normalizeBox(line.bbox));
  const left = Math.min(...boxes.map((b) => b.x0));
  const right = Math.max(...boxes.map((b) => b.x1));
  const contentWidth = right - left;
  if (contentWidth <= 0) return single;

  const lineHeight = median(boxes.map((b) => b.y1 - b.y0)) || 1;
  const isSpanner = (box) => (box.x1 - box.x0) > contentWidth * SPANNER_RATIO;

  const columns = findColumns(
    boxes.filter((box) => !isSpanner(box)),
    { left, right, minGap: Math.max(lineHeight * 0.8, contentWidth * 0.02) },
  );

  if (columns.length < 2) return single;

  // Walk the page top to bottom; each spanner closes the current band.
  const entries = withGeometry
    .map((line, index) => ({ line, box: boxes[index] }))
    .sort((a, b) => a.box.y0 - b.box.y0);

  const ordered = [];
  let band = [];

  const flushBand = () => {
    if (!band.length) return;
    const byColumn = columns.map(() => []);
    for (const entry of band) {
      byColumn[columnIndex(entry.box, columns)].push(entry);
    }
    const columnOrder = columns
      .map((column, index) => ({ column, index }))
      .sort((a, b) => (direction === 'rtl' ? b.column.x0 - a.column.x0 : a.column.x0 - b.column.x0));

    for (const { index } of columnOrder) {
      const inColumn = byColumn[index].sort((a, b) => a.box.y0 - b.box.y0);
      if (!inColumn.length) continue;
      ordered.push({ entries: inColumn, columnBreak: true });
    }
    band = [];
  };

  for (const entry of entries) {
    if (isSpanner(entry.box)) {
      flushBand();
      ordered.push({ entries: [entry], columnBreak: true });
    } else {
      band.push(entry);
    }
  }
  flushBand();

  const orderedLines = ordered.flatMap((group) => group.entries.map((entry) => entry.line));
  const text = ordered
    .map((group) => joinLines(group.entries.map((e) => e.line), lineHeight))
    .join('\n\n');

  return { lines: orderedLines, columns: columns.length, direction, text };
}

/**
 * Find columns as the x ranges between gutters no line crosses.
 *
 * @param {import('./geometry').Box[]} boxes
 * @param {{left: number, right: number, minGap: number}} bounds
 * @returns {Array<{x0: number, x1: number}>}
 */
export function findColumns(boxes, { left, right, minGap }) {
  const width = right - left;
  if (!boxes.length || width <= 0) return [];

  const bucketWidth = width / BUCKETS;
  const coverage = new Array(BUCKETS).fill(0);
  for (const box of boxes) {
    const from = Math.max(0, Math.floor((box.x0 - left) / bucketWidth));
    const to = Math.min(BUCKETS - 1, Math.ceil((box.x1 - left) / bucketWidth) - 1);
    for (let i = from; i <= to; i++) coverage[i]++;
  }

  const minGapBuckets = Math.max(1, Math.ceil(minGap / bucketWidth));
  const columns = [];
  let start = null;
  let emptyRun = 0;

  for (let i = 0; i < BUCKETS; i++) {
    if (coverage[i] > 0) {
      if (start === null) start = i;
      else if (emptyRun >= minGapBuckets) {
        columns.push({ from: start, to: i - emptyRun - 1 });
        start = i;
      }
      emptyRun = 0;
    } else if (start !== null) {
      emptyRun++;
    }
  }
  if (start !== null) columns.push({ from: start, to: BUCKETS - 1 - emptyRun });

  // A "column" holding a sliver of a single line is noise — a page number or a
  // stray mark in the margin — not a column of text.
  const counted = columns
    .map((c) => ({ x0: left + c.from * bucketWidth, x1: left + (c.to + 1) * bucketWidth }))
    .map((column) => ({
      ...column,
      lines: boxes.filter((box) => columnContains(column, box)).length,
    }));

  return counted
    .filter((column) => column.lines >= 2)
    .map(({ x0, x1 }) => ({ x0, x1 }));
}

function columnContains(column, box) {
  const centre = (box.x0 + box.x1) / 2;
  return centre >= column.x0 && centre <= column.x1;
}

function columnIndex(box, columns) {
  const centre = (box.x0 + box.x1) / 2;
  let best = 0;
  let bestDistance = Infinity;
  columns.forEach((column, index) => {
    const distance = centre < column.x0 ? column.x0 - centre : centre > column.x1 ? centre - column.x1 : 0;
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

/**
 * Join lines, keeping a blank line where the vertical gap says a new
 * paragraph starts.
 */
function joinLines(lines, lineHeight) {
  let out = '';
  let previous = null;
  for (const line of lines) {
    const text = line.text.replace(/\s+$/, '');
    if (!text) continue;
    if (previous !== null) {
      const gap = lineHeight
        ? normalizeBox(line.bbox).y0 - normalizeBox(previous.bbox).y1
        : 0;
      out += gap > lineHeight * 1.2 ? '\n\n' : '\n';
    }
    out += text;
    previous = line;
  }
  return out;
}

function median(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
