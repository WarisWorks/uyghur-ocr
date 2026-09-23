#!/usr/bin/env node
/**
 * Browser smoke test.
 *
 * The unit suite covers the preprocessing maths, but three things can only be
 * checked in a real browser: that the canvas bridge decodes and re-encodes
 * correctly, that the app shell renders without a runtime error, and that a
 * real Tesseract result normalises into the shape the rest of the app expects.
 * Those are exactly the integration points a unit test cannot reach.
 *
 * Usage:
 *   npm run dev            # in one terminal
 *   npm run test:smoke     # in another
 *
 * The OCR leg is skipped unless language models are available locally
 * (`npm run vendor:tesseract -- --lang eng`), so the test is still useful on a
 * machine or CI runner without them.
 */

import { existsSync, readdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE_URL = process.env.SMOKE_URL ?? 'http://localhost:5173';
const LANG_DIR = new URL('../public/tesseract/lang/', import.meta.url);

const failures = [];
const check = (name, condition, detail = '') => {
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
    failures.push(name);
  }
};

// Hosts the app intentionally reaches that may be blocked in a sandbox; their
// failure says nothing about the code under test.
const OPTIONAL_HOSTS = ['r2.dev', 'fonts.googleapis.com', 'fonts.gstatic.com'];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage();

const pageErrors = [];
const failedRequests = [];
page.on('pageerror', (e) => pageErrors.push(e.message));
page.on('requestfailed', (r) => {
  if (!OPTIONAL_HOSTS.some((h) => r.url().includes(h))) {
    failedRequests.push(`${r.url().slice(0, 80)} (${r.failure()?.errorText})`);
  }
});

console.log(`\nSmoke test against ${BASE_URL}\n`);
await page.goto(BASE_URL, { waitUntil: 'networkidle' });

console.log('app shell');
check('page has a title', (await page.title()).length > 0);
check('hero heading renders', (await page.locator('h1').first().innerText()).trim().length > 0);
check('no uncaught errors', pageErrors.length === 0, pageErrors.join('; '));
check('no unexpected failed requests', failedRequests.length === 0, failedRequests.join('; '));

console.log('\npreprocessing pipeline');
const pre = await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 300;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 800, 300);
  ctx.fillStyle = '#111';
  ctx.font = '48px serif';
  ctx.direction = 'rtl';
  ctx.fillText('ئۇيغۇر تىلى', 700, 90);
  ctx.fillText('رەسىمدىن تېكىست', 700, 170);
  const dataUrl = canvas.toDataURL('image/png');

  const mod = await import('/src/preprocess/index.js');
  const presets = {};
  for (const preset of mod.PRESETS) {
    const r = await mod.preprocessImage(dataUrl, { preset });
    presets[preset] = { ok: r.dataUrl.startsWith('data:image/png'), w: r.width, h: r.height, steps: r.steps.length };
  }
  const rotated = await mod.preprocessImage(dataUrl, { preset: 'none', adjustments: { rotation: 90 } });
  const brightened = await mod.preprocessImage(dataUrl, { preset: 'none', adjustments: { brightness: 150 } });
  return { presets, rotated: [rotated.width, rotated.height], brightened: brightened.dataUrl !== dataUrl, source: dataUrl };
});

for (const [preset, r] of Object.entries(pre.presets)) {
  check(`preset "${preset}" produces a valid image`, r.ok, JSON.stringify(r));
}
check('manual rotation is baked into the OCR input', pre.rotated[0] === 300 && pre.rotated[1] === 800, `got ${pre.rotated.join('x')}`);
check('manual brightness is baked into the OCR input', pre.brightened);

console.log('\nbox editor geometry');
const boxes = await page.evaluate(async () => {
  const geo = await import('/src/ocr/geometry.js');
  const docm = await import('/src/ocr/document.js');

  const result = {
    imageSize: { width: 1200, height: 800 },
    lines: [{
      text: 'ئۇيغۇر تىلى',
      confidence: 80,
      bbox: { x0: 100, y0: 200, x1: 500, y1: 260 },
      words: [
        { text: 'ئۇيغۇر', confidence: 90, bbox: { x0: 320, y0: 200, x1: 500, y1: 260 } },
        { text: 'تىلى', confidence: 45, bbox: { x0: 100, y0: 200, x1: 300, y1: 260 } },
      ],
    }],
  };

  const doc = docm.fromResult(result);
  // A realistic container: narrower than the image, so it scales down.
  const container = { width: 640, height: 360 };
  const t = geo.fitTransform(doc.imageSize, container);

  // For every word, project its box to the screen, take the visual centre, map
  // back, and confirm the hit test returns that same word. This is the property
  // that makes clicking a box actually select the word under the cursor.
  const roundTrips = docm.allWords(doc).map((word) => {
    const style = geo.boxToStyle(word.bbox, t);
    const centre = { x: style.left + style.width / 2, y: style.top + style.height / 2 };
    const hit = docm.wordAt(doc, geo.pointToImage(centre, t), 4);
    return hit?.id === word.id;
  });

  const edited = docm.updateWord(doc, 'w0-1', 'تىللار');

  return {
    scale: t.scale,
    allRoundTrip: roundTrips.every(Boolean),
    boxesOnScreen: docm.allWords(doc).map((w) => geo.boxToStyle(w.bbox, t)),
    readingOrder: docm.allWords(doc).map((w) => w.text),
    uncertain: docm.lowConfidenceWords(doc, 70).map((w) => w.text),
    textAfterEdit: docm.toText(edited),
    editedCount: docm.stats(edited).edited,
  };
});
check('boxes round-trip screen → image → hit test', boxes.allRoundTrip);
check('boxes land inside the container', boxes.boxesOnScreen.every((b) => b.left >= 0 && b.top >= 0 && b.width > 0 && b.height > 0), JSON.stringify(boxes.boxesOnScreen));
check('reading order is preserved for RTL', boxes.readingOrder.join(' ') === 'ئۇيغۇر تىلى', boxes.readingOrder.join(' '));
check('low-confidence words are identified', boxes.uncertain.join(',') === 'تىلى', boxes.uncertain.join(','));
check('editing a word regenerates the text', boxes.textAfterEdit === 'ئۇيغۇر تىللار', boxes.textAfterEdit);
check('edit is counted', boxes.editedCount === 1);

console.log('\ntext correction');
const correction = await page.evaluate(async () => {
  const mod = await import('/src/correction/index.js');
  const { Lexicon } = mod;
  const lex = new Lexicon(['كىتاب', 'ياخشى', 'مەكتەپ']);

  const clean = mod.normalize('کــىتاب  ١٢٣');
  const analysis = mod.analyze('بۇ كىتاپ هەم ياخشى', { lexicon: lex });
  const wordIssue = analysis.issues.find((i) => i.type === 'unknown-word');
  const charIssue = analysis.issues.find((i) => i.type === 'ambiguous-character');

  return {
    normalized: clean,
    inflected: mod.analyze('كىتابلىرىمىزدىن', { lexicon: lex }).stats,
    wordSuggestion: wordIssue?.suggestions[0]?.text ?? null,
    wordSpan: wordIssue ? analysis.text.slice(wordIssue.start, wordIssue.end) : null,
    charCandidates: charIssue?.suggestions.map((s) => s.text) ?? [],
    applied: wordIssue
      ? mod.applyCorrections(analysis.text, [{ start: wordIssue.start, end: wordIssue.end, replacement: 'كىتاب' }])
      : null,
    recorderOff: (await import('/src/correction/corpus.js')).recorder.enabled,
  };
});
check('normalisation cleans encoding variants', correction.normalized === 'كىتاب 123', JSON.stringify(correction.normalized));
check('morphology recognises a deeply inflected form', correction.inflected.known === 1, JSON.stringify(correction.inflected));
check('suggests the right word for a dot confusion', correction.wordSuggestion === 'كىتاب', String(correction.wordSuggestion));
check('issue span points at the misread word', correction.wordSpan === 'كىتاپ', String(correction.wordSpan));
check('offers both readings of a non-Uyghur letter', correction.charCandidates.join(',') === 'ھ,ە', correction.charCandidates.join(','));
check('applying a correction edits only that span', correction.applied === 'بۇ كىتاب هەم ياخشى', String(correction.applied));
check('correction recorder ships disabled', correction.recorderOff === false);

console.log('\nAI fallback client');
const ai = await page.evaluate(async () => {
  const mod = await import('/src/ai/index.js');
  // In `vite dev` there is no /api route, so the dev server answers with
  // index.html — a 200 carrying HTML. This is the same shape a static host
  // returns, and the client must read it as "unavailable" rather than
  // crashing or offering a button that cannot work.
  const availability = await mod.getFallbackAvailability({ force: true });
  return {
    availability,
    suggestsOnLowConfidence: mod.shouldSuggestFallback({ source: 'tesseract', confidence: 40, text: 'x' }),
    quietOnGoodResult: mod.shouldSuggestFallback({ source: 'tesseract', confidence: 95, text: 'x' }),
  };
});
check('availability probe degrades to unavailable without an API route', ai.availability.available === false, JSON.stringify(ai.availability));
check('probe returns a well-formed shape', ai.availability.provider === null && ai.availability.model === null);
check('low confidence suggests the fallback', ai.suggestsOnLowConfidence === true);
check('a good result does not', ai.quietOnGoodResult === false);

console.log('\nOCR engine');
const haveModels = existsSync(LANG_DIR) && readdirSync(LANG_DIR).some((f) => f.endsWith('.traineddata.gz'));
if (!haveModels) {
  console.log('  skip  no local language models (run: npm run vendor:tesseract -- --lang eng)');
} else {
  const lang = readdirSync(LANG_DIR).find((f) => f.endsWith('.traineddata.gz')).replace('.traineddata.gz', '');
  const ocr = await page.evaluate(async ({ lang }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 700;
    canvas.height = 140;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 700, 140);
    ctx.fillStyle = '#000';
    ctx.font = '56px serif';
    ctx.fillText('Uyghur OCR test', 30, 90);

    const pre = await import('/src/preprocess/index.js');
    const eng = await import('/src/ocr/engine.js');
    const prepared = await pre.preprocessImage(canvas.toDataURL('image/png'), { preset: 'auto' });
    try {
      const r = await eng.recognize(prepared.dataUrl, { language: lang, mode: 'line' });
      return { ok: true, text: r.text.trim(), confidence: r.confidence, lines: r.lines.length, words: r.lines[0]?.words.length ?? 0, bbox: r.lines[0]?.bbox };
    } catch (e) {
      return { ok: false, error: String(e).slice(0, 200) };
    }
  }, { lang });

  check('recognition completes', ocr.ok, ocr.error);
  if (ocr.ok) {
    check('text is recovered', /Uyghur/i.test(ocr.text), JSON.stringify(ocr.text));
    check('confidence is reported', ocr.confidence > 0, String(ocr.confidence));
    check('lines are normalised', ocr.lines > 0);
    check('per-word geometry is present', ocr.words > 0 && ocr.bbox?.x1 > 0);
  }
}

console.log('\nPDF input and exports');
const pdfFlow = await page.evaluate(async () => {
  // A two-page PDF from the app's own writer, so the check needs no fixture.
  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 800;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  const jpeg = canvas.toDataURL('image/jpeg');

  const { buildSearchablePdf } = await import('/src/export/pdf.js');
  const { dataUrlToBytes } = await import('/src/export/bytes.js');
  const image = { ...dataUrlToBytes(jpeg), width: 600, height: 800 };
  const bytes = buildSearchablePdf([
    { image, words: [{ text: 'ئۇيغۇر', bbox: { x0: 300, y0: 100, x1: 550, y1: 150 } }] },
    { image, words: [{ text: 'second', bbox: { x0: 50, y0: 100, x1: 250, y1: 150 } }] },
  ]);

  const { openPdf } = await import('/src/pdf/render.js');
  try {
    const pdf = await openPdf(new Blob([bytes], { type: 'application/pdf' }));
    const page1 = await pdf.renderPage(1);
    const thumb = await pdf.renderThumbnail(2);
    await pdf.close();
    return { ok: true, pages: pdf.pageCount, page1: page1.startsWith('data:image/jpeg'), thumb: thumb.startsWith('data:image/jpeg') };
  } catch (e) {
    return { ok: false, error: String(e).slice(0, 200) };
  }
});
check('a PDF opens in the browser build of pdf.js', pdfFlow.ok, pdfFlow.error);
if (pdfFlow.ok) {
  check('every page is counted', pdfFlow.pages === 2, String(pdfFlow.pages));
  check('pages render at OCR resolution and as thumbnails', pdfFlow.page1 && pdfFlow.thumb);
}

await browser.close();
console.log(failures.length ? `\n${failures.length} check(s) failed\n` : '\nAll checks passed\n');
process.exit(failures.length ? 1 : 0);
