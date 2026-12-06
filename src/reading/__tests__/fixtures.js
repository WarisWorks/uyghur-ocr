/**
 * Synthetic pages for the reading formatter.
 *
 * All text here was written for these tests (plain, invented sentences), so
 * there are no rights to clear. Geometry imitates what Tesseract returns for
 * a right-to-left book page: one box per line, in image pixels.
 *
 * A line spec is { text, fill, indent, gap, height, align }:
 *   fill    line width as a share of the column width (default 1)
 *   indent  space before the line starts, as a share of the width (RTL: from the right)
 *   gap     extra vertical space before the line, in line heights
 *   height  line height multiplier (headings are taller)
 *   align   'start' (default) or 'centre'
 */

export function column(specs, {
  right = 1100, width = 800, top = 120, lineHeight = 40, leading = 14, direction = 'rtl',
} = {}) {
  let y = top;
  return specs.map((spec) => {
    const s = typeof spec === 'string' ? { text: spec } : spec;
    const h = lineHeight * (s.height ?? 1);
    y += (s.gap ?? 0) * lineHeight;
    const w = width * (s.fill ?? 1);
    let x1;
    if (s.align === 'centre') x1 = right - (width - w) / 2;
    else if (direction === 'rtl') x1 = right - width * (s.indent ?? 0);
    else x1 = right - width + width * (s.indent ?? 0) + w;
    const bbox = { x0: Math.round(x1 - w), y0: Math.round(y), x1: Math.round(x1), y1: Math.round(y + h) };
    y += h + leading;
    return { text: s.text, bbox, words: wordsIn(s.text, bbox, direction) };
  });
}

/** Word boxes spread across the line, in reading order (rightmost first for RTL). */
function wordsIn(text, box, direction) {
  const words = text.split(/\s+/).filter(Boolean);
  const step = (box.x1 - box.x0) / words.length;
  return words.map((word, i) => {
    const x1 = direction === 'rtl' ? box.x1 - i * step : box.x0 + (i + 1) * step;
    return { text: word, bbox: { x0: Math.round(x1 - step + 4), y0: box.y0, x1: Math.round(x1), y1: box.y1 } };
  });
}

/** OCR text as Tesseract would give it: one line per box, no blank lines. */
export const textOf = (lines) => lines.map((l) => l.text).join('\n');

// ── Wrapped article: a heading and two paragraphs, first lines indented. ─────
export const ARTICLE = column([
  { text: 'كىتاب ۋە ئوقۇش', fill: 0.35, align: 'centre', height: 1.6 },
  { text: 'كىتاب ئوقۇش ئادەمنىڭ تەپەككۇرىنى كېڭەيتىدۇ ۋە ئۇنىڭغا يېڭى', fill: 0.94, indent: 0.06, gap: 0.8 },
  { text: 'دۇنيالارنى ئاچىدۇ. 1985-يىلى چىققان بىر ماقالىدە «ئوقۇغان', fill: 1 },
  { text: 'ئادەم ھەرگىز يالغۇز قالمايدۇ» دېگەن سۆز بار. بۇ  سۆز بۈگۈنمۇ', fill: 1 },
  { text: 'ئۆز قىممىتىنى يوقاتمىدى.', fill: 0.4 },
  { text: 'ھەر كۈنى ئازراق ۋاقىت ئاجرىتىپ ئوقۇش ئادىتىنى يېتىلدۈرۈش', fill: 0.94, indent: 0.06 },
  { text: 'ناھايىتى مۇھىم. 20 مىنۇت ئوقۇش بىر يىلدا نۇرغۇن كىتابقا', fill: 1 },
  { text: 'تەڭ كېلىدۇ.', fill: 0.25 },
]);

export const ARTICLE_EXPECTED = [
  'كىتاب ۋە ئوقۇش',
  'كىتاب ئوقۇش ئادەمنىڭ تەپەككۇرىنى كېڭەيتىدۇ ۋە ئۇنىڭغا يېڭى دۇنيالارنى ئاچىدۇ. 1985-يىلى چىققان بىر ماقالىدە «ئوقۇغان ئادەم ھەرگىز يالغۇز قالمايدۇ» دېگەن سۆز بار. بۇ سۆز بۈگۈنمۇ ئۆز قىممىتىنى يوقاتمىدى.',
  'ھەر كۈنى ئازراق ۋاقىت ئاجرىتىپ ئوقۇش ئادىتىنى يېتىلدۈرۈش ناھايىتى مۇھىم. 20 مىنۇت ئوقۇش بىر يىلدا نۇرغۇن كىتابقا تەڭ كېلىدۇ.',
].join('\n\n');

// ── Story: narration, dialogue turns, one split word and one compound. ───────
export const STORY = column([
  { text: 'ئۇ ئىشىكنى ئېچىپ ئۆيگە كىردى ۋە ئانىسىغا قاراپ بىر ئاز', fill: 0.94, indent: 0.06 },
  { text: 'تۇرۇپ قالدى. ئانىسى ئۇنىڭغا كۈلۈمسىرەپ قاراپ تۇرۇپ', fill: 1 },
  { text: 'سورىدى:', fill: 0.2 },
  { text: '— بالام، بۈگۈن نېمىشقا بۇنچە بالدۇر قايتتىڭ؟ مەك-', fill: 1 },
  { text: 'تەپتە دەرس يوقمۇ؟', fill: 0.35 },
  { text: '— دەرس بار ئىدى، ئاپا. ئەمما مۇئەللىم بىزنى ئاتا-', fill: 1 },
  { text: 'ئانىمىزغا ياردەم بېرىشكە بالدۇر قويۇپ بەردى.', fill: 0.7 },
  { text: '— ياخشى، — دېدى ئانىسى، — ئۇنداق بولسا قولۇڭنى يۇيۇپ كەل.', fill: 1 },
]);

/** A tiny lexicon standing in for the app's: enough to judge the two splits. */
export const STORY_WORDS = new Set(['مەكتەپتە', 'ئاتا', 'ئانىمىزغا', 'ئاتائانىمىزغا']);

export const STORY_EXPECTED = [
  'ئۇ ئىشىكنى ئېچىپ ئۆيگە كىردى ۋە ئانىسىغا قاراپ بىر ئاز تۇرۇپ قالدى. ئانىسى ئۇنىڭغا كۈلۈمسىرەپ قاراپ تۇرۇپ سورىدى:',
  '— بالام، بۈگۈن نېمىشقا بۇنچە بالدۇر قايتتىڭ؟ مەكتەپتە دەرس يوقمۇ؟',
  // Both halves are words: a compound or a split, it cannot tell. Left for review.
  '— دەرس بار ئىدى، ئاپا. ئەمما مۇئەللىم بىزنى ئاتا-\nئانىمىزغا ياردەم بېرىشكە بالدۇر قويۇپ بەردى.',
  '— ياخشى، — دېدى ئانىسى، — ئۇنداق بولسا قولۇڭنى يۇيۇپ كەل.',
].join('\n\n');

// ── Poem: two stanzas, centred lines of uneven width, a gap between. ─────────
export const POEM = column([
  { text: 'تاڭ ئاتتى تاغلار ئۈستىدە', fill: 0.62, align: 'centre' },
  { text: 'نۇر چاچتى قۇياش ئالەمگە', fill: 0.6, align: 'centre' },
  { text: 'قۇشلار سايرىدى باغلاردا', fill: 0.58, align: 'centre' },
  { text: 'شادلىق كەلدى ھەر دەمگە', fill: 0.56, align: 'centre' },
  { text: 'دەريا ئاقار تىنماستىن', fill: 0.52, align: 'centre', gap: 1.4 },
  { text: 'يول ئىزدەيدۇ دېڭىزغا', fill: 0.5, align: 'centre' },
  { text: 'ئۈمىد بىلەن ياشىغان', fill: 0.5, align: 'centre' },
  { text: 'يېتەر ئاخىر مەنزىلگە', fill: 0.52, align: 'centre' },
], { width: 700 });

export const POEM_EXPECTED = [
  POEM.slice(0, 4).map((l) => l.text).join('\n'),
  POEM.slice(4).map((l) => l.text).join('\n'),
].join('\n\n');

// ── Two RTL columns. Tesseract gave the left column first. ───────────────────
const RIGHT_COLUMN = [
  { text: 'شەھەرنىڭ شەرقىي قىسمىدا يېڭى بىر كۇتۇپخانا', fill: 0.94, indent: 0.06 },
  { text: 'ئېچىلدى. كۇتۇپخانىدا ئون مىڭدىن ئارتۇق كىتاب', fill: 1 },
  { text: 'بار بولۇپ، ئۇلارنىڭ كۆپىنچىسى بالىلار ئۈچۈن', fill: 1 },
  { text: 'تەييارلانغان.', fill: 0.3 },
];
const LEFT_COLUMN = [
  { text: 'كۇتۇپخانا ھەر كۈنى سائەت 9 دىن 18 گىچە', fill: 0.94, indent: 0.06 },
  { text: 'ئوچۇق تۇرىدۇ. دەم ئېلىش كۈنلىرى ئالاھىدە', fill: 1 },
  { text: 'پائالىيەتلەر ئۇيۇشتۇرۇلىدۇ ۋە ھەممە ئادەم', fill: 1 },
  { text: 'قاتنىشالايدۇ.', fill: 0.3 },
];
export const TWO_COLUMNS = [
  ...column(LEFT_COLUMN, { right: 560, width: 420 }),
  ...column(RIGHT_COLUMN, { right: 1080, width: 420 }),
];
export const TWO_COLUMNS_EXPECTED = [
  'شەھەرنىڭ شەرقىي قىسمىدا يېڭى بىر كۇتۇپخانا ئېچىلدى. كۇتۇپخانىدا ئون مىڭدىن ئارتۇق كىتاب بار بولۇپ، ئۇلارنىڭ كۆپىنچىسى بالىلار ئۈچۈن تەييارلانغان.',
  'كۇتۇپخانا ھەر كۈنى سائەت 9 دىن 18 گىچە ئوچۇق تۇرىدۇ. دەم ئېلىش كۈنلىرى ئالاھىدە پائالىيەتلەر ئۇيۇشتۇرۇلىدۇ ۋە ھەممە ئادەم قاتنىشالايدۇ.',
].join('\n\n');

// ── Ambiguous: uneven widths, punctuated ends, no indents. Prose or verse? ───
export const AMBIGUOUS = column([
  { text: 'بىرىنچى، ئۆزىڭىزنى تونۇڭ.', fill: 0.86 },
  { text: 'ئىككىنچى، باشقىلارنى ھۆرمەتلەڭ،', fill: 0.62 },
  { text: 'ئۈچىنچى، ھەر كۈنى بىر نەرسە ئۆگىنىڭ', fill: 0.9 },
  { text: 'ۋە ئۇنى باشقىلار بىلەن ئورتاقلىشىڭ.', fill: 0.71 },
  { text: 'تۆتىنچى، سەۋر قىلىڭ.', fill: 0.88 },
]);

// ── Side-by-side couplets: two half-lines per row look like two columns. ─────
const HALF = (text, right, fill) => ({ text, right, fill });
export const COUPLETS = [
  HALF('گۈل ئېچىلدى باغدا', 1080, 0.8), HALF('بۇلبۇل سايرار شاختا', 520, 0.9),
  HALF('سۇ ئاقىدۇ تاغدا', 1080, 0.7), HALF('شامال چىقار ئاستا', 520, 0.6),
  HALF('كۈن نۇر چاچار ئەتىگەن', 1080, 1), HALF('ئاي كۆرۈنەر كەچتە', 520, 0.55),
].map((h, i) => column([{ text: h.text, fill: h.fill }], {
  right: h.right, width: 420, top: 120 + Math.floor(i / 2) * 60,
})[0]);

// ── Verse set flush to the start edge, ragged at the end, no punctuation. ────
export const RAGGED_POEM = column([
  { text: 'كۆك ئاسماندا ئۇچار قۇشلار توپ توپ بولۇپ', fill: 0.95 },
  { text: 'ئۆتەر يىللار ئىز قالدۇرۇپ', fill: 0.7 },
  { text: 'ئانا يۇرتنىڭ تۇپرىقىدا گۈللەر ئېچىلۇر', fill: 0.88 },
  { text: 'كۆڭۈل تولار نۇر بىلەن', fill: 0.6 },
  { text: 'يول ئۇزۇن ئەمما ئۈمىد بار ھەر قەدەمدە ھەر كۈنى', fill: 1 },
  { text: 'يېتىپ بارار ئارزۇ بىلەن', fill: 0.72 },
]);
