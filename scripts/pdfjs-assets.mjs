/**
 * Serve pdf.js's runtime data files from the app's own origin.
 *
 * pdf.js decodes some image formats with WebAssembly it loads at run time:
 * JPEG 2000 (OpenJPEG), which is what macOS Preview writes when it saves a
 * scan, and JBIG2, common in archive and library scans. Without `wasmUrl` it
 * cannot load them and silently renders those pages white. The fonts, CMaps
 * and colour profiles are the same kind of file, needed by PDFs with text in
 * fonts they do not embed.
 *
 * The files are served under a path carrying the pdf.js version, so a cached
 * copy can never be served to a newer pdf.js.
 */
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = dirname(require.resolve('pdfjs-dist/package.json'));
const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const FOLDERS = ['wasm', 'cmaps', 'standard_fonts', 'iccs'];

/** The URL folder the files are served under; the app derives the same from pdf.js. */
export const PDFJS_ASSET_PATH = `pdfjs/${VERSION}/`;

const TYPES = { '.wasm': 'application/wasm', '.js': 'text/javascript', '.json': 'application/json' };

function files() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(path);
    }
  };
  for (const folder of FOLDERS) walk(join(ROOT, folder));
  return out;
}

const urlPath = (file) => PDFJS_ASSET_PATH + relative(ROOT, file).split(sep).join('/');

export default function pdfjsAssets() {
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '');
        if (!path.startsWith(PDFJS_ASSET_PATH)) return next();
        const file = join(ROOT, path.slice(PDFJS_ASSET_PATH.length));
        if (!file.startsWith(ROOT + sep) || !FOLDERS.some((f) => file.startsWith(join(ROOT, f) + sep))) return next();
        try {
          statSync(file);
        } catch {
          return next();
        }
        const type = TYPES[file.slice(file.lastIndexOf('.'))];
        if (type) res.setHeader('Content-Type', type);
        createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const file of files()) {
        this.emitFile({ type: 'asset', fileName: urlPath(file), source: readFileSync(file) });
      }
    },
  };
}
