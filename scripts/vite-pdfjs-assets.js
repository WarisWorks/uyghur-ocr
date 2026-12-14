/**
 * Vite plugin: serve pdf.js's WebAssembly image decoders from this origin.
 *
 * pdf.js fetches them by fixed file name from the `wasmUrl` directory (see
 * `src/pdf/assets.js`), so they are copied verbatim from `pdfjs-dist/wasm/`
 * rather than hashed: served from node_modules in dev, emitted into the build
 * under `assets/pdfjs-<version>/wasm/`.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { PDFJS_WASM_FILES, pdfjsWasmDir } from '../src/pdf/assets.js';

const require = createRequire(import.meta.url);

const CONTENT_TYPES = {
  '.wasm': 'application/wasm',
  '.js': 'text/javascript',
};

export function pdfjsAssets() {
  const pkgPath = require.resolve('pdfjs-dist/package.json');
  const { version } = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const sourceDir = join(dirname(pkgPath), 'wasm');
  const dir = pdfjsWasmDir(version);
  let base = '/';

  return {
    name: 'pdfjs-assets',

    configResolved(config) {
      base = config.base;
    },

    configureServer(server) {
      const prefix = `${base}${dir}`;
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (!path.startsWith(prefix)) return next();
        const name = path.slice(prefix.length);
        if (!PDFJS_WASM_FILES.includes(name)) return next();
        const ext = name.slice(name.lastIndexOf('.'));
        res.setHeader('Content-Type', CONTENT_TYPES[ext] ?? 'text/plain');
        res.end(readFileSync(join(sourceDir, name)));
      });
    },

    generateBundle() {
      for (const name of PDFJS_WASM_FILES) {
        this.emitFile({
          type: 'asset',
          fileName: `${dir}${name}`,
          source: readFileSync(join(sourceDir, name)),
        });
      }
    },
  };
}
