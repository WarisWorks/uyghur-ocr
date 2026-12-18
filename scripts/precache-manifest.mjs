/**
 * List the built app's JavaScript and CSS in dist/precache-manifest.json, so
 * the service worker can cache the whole app shell when it installs, the
 * lazily loaded OCR page included. Without it, someone who only opened the
 * landing page could not open the installed app (which starts at /ocr)
 * offline.
 *
 * pdf.js and its worker are left out: they are large, needed only for PDFs,
 * and cached on first use as before. The OCR engine's own files and language
 * models are cached when first used, too.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = /(^|\/)pdf[.-]/;

export function precacheFiles(bundle) {
  return Object.values(bundle)
    .map((item) => item.fileName)
    .filter((name) => name.startsWith('assets/') && /\.(js|css)$/.test(name) && !SKIP.test(name))
    .map((name) => `/${name}`)
    .sort();
}

export default function precacheManifest() {
  return {
    name: 'precache-manifest',
    apply: 'build',
    // After writing, when the bundle lists only the files that exist (Vite
    // drops the empty entry chunks of the HTML pages before that).
    writeBundle(options, bundle) {
      writeFileSync(
        join(options.dir, 'precache-manifest.json'),
        `${JSON.stringify({ files: precacheFiles(bundle) }, null, 2)}\n`,
      );
    },
  };
}
