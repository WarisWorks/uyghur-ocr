import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { PDFJS_WASM_FILES, pdfjsWasmDir, pdfjsWasmUrl } from '../assets.js';

const require = createRequire(import.meta.url);

describe('pdf.js decoder assets', () => {
  it('builds a versioned directory under /assets/ with a trailing slash', () => {
    expect(pdfjsWasmDir('6.3.289')).toBe('assets/pdfjs-6.3.289/wasm/');
    expect(pdfjsWasmUrl('6.3.289')).toBe('/assets/pdfjs-6.3.289/wasm/');
    expect(pdfjsWasmUrl('6.3.289', '/app/')).toBe('/app/assets/pdfjs-6.3.289/wasm/');
    expect(pdfjsWasmUrl('6.3.289', '/app')).toBe('/app/assets/pdfjs-6.3.289/wasm/');
  });

  it('refuses to build a path without a version', () => {
    expect(() => pdfjsWasmDir('')).toThrow();
  });

  // Guards a pdfjs-dist upgrade that renames or drops a decoder: the build
  // would otherwise fail, or worse, JPEG 2000 pages would render blank again.
  it('lists only files that the installed pdfjs-dist ships', () => {
    const wasmDir = join(dirname(require.resolve('pdfjs-dist/package.json')), 'wasm');
    for (const name of PDFJS_WASM_FILES) {
      expect(existsSync(join(wasmDir, name)), name).toBe(true);
    }
    expect(PDFJS_WASM_FILES).toContain('openjpeg.wasm');
  });

  it('pdfjs-dist runtime version matches the package version used for the path', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const { version } = JSON.parse(readFileSync(require.resolve('pdfjs-dist/package.json'), 'utf8'));
    expect(pdfjs.version).toBe(version);
  });
});
