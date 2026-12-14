/**
 * Where pdf.js loads its image decoders from.
 *
 * pdf.js 6 decodes JPEG 2000 (OpenJPEG), JBIG2 and ICC colour (QCMS) with
 * WebAssembly modules it fetches at runtime from `wasmUrl`. Without that
 * option the decoders never load and every such image is skipped: a scanned
 * book saved by macOS Preview (JPEG 2000 throughout) renders as blank white
 * pages and the OCR reads nothing.
 *
 * The files ship in `pdfjs-dist/wasm/` under fixed names, so they cannot go
 * through Vite's hashed-asset pipeline. The `pdfjsAssets` Vite plugin
 * (`scripts/vite-pdfjs-assets.js`) serves them in dev and copies them into the
 * build at the path below. The pdf.js version is part of the path, so the
 * service worker's cache-first rule for `/assets/` stays safe across upgrades
 * and the decoders keep working offline.
 */

/** The decoder files pdf.js may request from `wasmUrl`, plus their licences. */
export const PDFJS_WASM_FILES = [
  'openjpeg.wasm',
  'openjpeg_nowasm_fallback.js',
  'jbig2.wasm',
  'jbig2_nowasm_fallback.js',
  'qcms_bg.wasm',
  'LICENSE_OPENJPEG',
  'LICENSE_PDFJS_OPENJPEG',
  'LICENSE_JBIG2',
  'LICENSE_PDFJS_JBIG2',
  'LICENSE_QCMS',
  'LICENSE_PDFJS_QCMS',
];

/**
 * Directory of the decoder files, relative to the site root, with a trailing
 * slash as pdf.js requires.
 *
 * @param {string} version  pdf.js version, e.g. "6.3.289"
 */
export function pdfjsWasmDir(version) {
  if (!version) throw new Error('pdfjsWasmDir: pdf.js version is required');
  return `assets/pdfjs-${version}/wasm/`;
}

/**
 * Absolute URL path for `getDocument({ wasmUrl })`.
 *
 * @param {string} version  pdf.js version
 * @param {string} [base]   the app's base URL (Vite's `import.meta.env.BASE_URL`)
 */
export function pdfjsWasmUrl(version, base = '/') {
  const root = base.endsWith('/') ? base : `${base}/`;
  return `${root}${pdfjsWasmDir(version)}`;
}
