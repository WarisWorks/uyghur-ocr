/**
 * PDF input: turn each page of a PDF into an image the OCR pipeline can read.
 *
 * Scanned Uyghur books and newspapers almost always arrive as PDFs, and a PDF
 * page is just an image as far as Tesseract is concerned — so this renders
 * pages with pdf.js and hands them to the same preprocess → recognise path as
 * a photo. Nothing leaves the device.
 *
 * Pages are rendered lazily: a 300-page book would otherwise hold hundreds of
 * megabytes of bitmaps before the first page is even read. `openPdf` returns
 * the page count straight away; each page is rendered at OCR resolution only
 * when it is about to be recognised or shown.
 */

/** Target longest edge for OCR renders — about 250 DPI for A4. */
const OCR_LONGEST_EDGE = 2800;

/** Thumbnails for the page strip. */
const THUMB_LONGEST_EDGE = 160;

/** More pages than this are refused rather than risking the tab's memory. */
export const MAX_PDF_PAGES = 300;

let pdfjsPromise = null;

/**
 * The legacy build, deliberately. pdf.js 6's default build calls brand-new
 * built-ins (`Map.prototype.getOrInsertComputed`, among others) that current
 * Safari and many Android browsers do not have yet, and fails at the first
 * page render there. The legacy build carries the polyfills.
 */
async function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const workerUrl = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

/**
 * Where pdf.js finds its run-time data, served by scripts/pdfjs-assets.mjs.
 * Without `wasmUrl` pdf.js cannot decode JPEG 2000 or JBIG2 images and
 * renders those pages white, with no error: every page of a book saved from
 * macOS Preview came out blank.
 *
 * @param {string} version  pdf.js's own version, which names the folder
 */
export function assetUrls(version, base = import.meta.env?.BASE_URL ?? '/') {
  const root = `${base.endsWith('/') ? base : `${base}/`}pdfjs/${version}/`;
  return {
    wasmUrl: `${root}wasm/`,
    cMapUrl: `${root}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${root}standard_fonts/`,
    iccUrl: `${root}iccs/`,
  };
}

/** @param {File | Blob | {name?: string, type?: string}} file */
export function isPdfFile(file) {
  return file?.type === 'application/pdf' || /\.pdf$/i.test(file?.name ?? '');
}

/**
 * @typedef {object} OpenedPdf
 * @property {number} pageCount
 * @property {(pageNumber: number) => Promise<string>} renderPage       1-based; JPEG data URL at OCR resolution
 * @property {(pageNumber: number) => Promise<string>} renderThumbnail  1-based; small JPEG data URL
 * @property {() => Promise<void>} close
 */

/**
 * Open a PDF for lazy page rendering.
 *
 * @param {File | Blob} file
 * @returns {Promise<OpenedPdf>}
 */
export async function openPdf(file) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, ...assetUrls(pdfjs.version) });
  const doc = await task.promise;

  if (doc.numPages > MAX_PDF_PAGES) {
    await task.destroy();
    throw new Error(`This PDF has ${doc.numPages} pages; the limit is ${MAX_PDF_PAGES}. Split it and try again.`);
  }

  const render = async (pageNumber, longestEdge, quality) => {
    const page = await doc.getPage(pageNumber);
    try {
      const base = page.getViewport({ scale: 1 });
      const scale = longestEdge / Math.max(base.width, base.height);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d');
      // Transparent PDF backgrounds would otherwise come out black in JPEG.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      return canvas.toDataURL('image/jpeg', quality);
    } finally {
      page.cleanup();
    }
  };

  return {
    pageCount: doc.numPages,
    renderPage: (pageNumber) => render(pageNumber, OCR_LONGEST_EDGE, 0.92),
    renderThumbnail: (pageNumber) => render(pageNumber, THUMB_LONGEST_EDGE, 0.7),
    close: () => task.destroy(),
  };
}
