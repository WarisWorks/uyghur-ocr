#!/usr/bin/env node
/**
 * Copy the tesseract.js runtime assets out of node_modules and into
 * `public/tesseract/`, so the app can run OCR without contacting a CDN.
 *
 * Usage:
 *   npm run vendor:tesseract              # worker + WASM core (~5.7 MB)
 *   npm run vendor:tesseract -- --lang uig,eng,ara
 *
 * Language models are downloaded rather than copied, because they do not ship
 * with the npm package. They are the bulk of the payload (roughly 1-15 MB each,
 * `uig` being about 2 MB) which is why they are opt-in per language.
 *
 * After running, point the app at the vendored copies in `.env.local`:
 *   VITE_TESSERACT_WORKER_PATH=/tesseract/worker.min.js
 *   VITE_TESSERACT_CORE_PATH=/tesseract
 *   VITE_TESSERACT_LANG_PATH=/tesseract/lang
 */

import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, readdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'tesseract');
const langDir = join(outDir, 'lang');

/** Only the LSTM cores are needed: the app requests OEM 1 (LSTM only). */
const CORE_FILES = [
  'tesseract-core-lstm.wasm',
  'tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm',
  'tesseract-core-simd-lstm.wasm.js',
];

const LANG_BASE = 'https://tessdata.projectnaptha.com/4.0.0';

async function main() {
  const langArgIndex = process.argv.indexOf('--lang');
  const languages = langArgIndex !== -1 && process.argv[langArgIndex + 1]
    ? process.argv[langArgIndex + 1].split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  await mkdir(outDir, { recursive: true });

  await copyFile(
    join(root, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js'),
    join(outDir, 'worker.min.js'),
  );
  console.log('copied worker.min.js');

  const coreDir = join(root, 'node_modules', 'tesseract.js-core');
  for (const file of CORE_FILES) {
    await copyFile(join(coreDir, file), join(outDir, file));
    console.log(`copied ${file}`);
  }

  if (languages.length) {
    await mkdir(langDir, { recursive: true });
    for (const lang of languages) {
      const target = join(langDir, `${lang}.traineddata.gz`);
      const url = `${LANG_BASE}/${lang}.traineddata.gz`;
      process.stdout.write(`downloading ${lang}... `);
      const res = await fetch(url);
      if (!res.ok) {
        console.log(`FAILED (${res.status})`);
        continue;
      }
      await pipeline(Readable.fromWeb(res.body), createWriteStream(target));
      console.log('done');
    }
  } else {
    console.log('\nNo languages vendored. Re-run with e.g. --lang uig,eng,ara to');
    console.log('include language models and make OCR work fully offline.');
  }

  const total = await dirSize(outDir);
  console.log(`\npublic/tesseract is now ${(total / 1024 / 1024).toFixed(1)} MB`);
  console.log('Set these in .env.local to use it:');
  console.log('  VITE_TESSERACT_WORKER_PATH=/tesseract/worker.min.js');
  console.log('  VITE_TESSERACT_CORE_PATH=/tesseract');
  if (languages.length) console.log('  VITE_TESSERACT_LANG_PATH=/tesseract/lang');
}

async function dirSize(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    total += entry.isDirectory() ? await dirSize(full) : (await stat(full)).size;
  }
  return total;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
