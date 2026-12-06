#!/usr/bin/env node
/**
 * Apply the rounded-vowel misspelling filter (scripts/lexicon-variants.mjs) to
 * an existing lexicon without rebuilding it from the Wikipedia dump.
 *
 * Usage: npm run clean:lexicon [-- path/to/lexicon.tsv] [--dry-run]
 *
 * Prints each dropped word beside the commoner spelling that outranked it, so
 * the change can be reviewed in the diff.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isExcluded } from './excluded-words.mjs';
import { dropRareVowelVariants } from './lexicon-variants.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => a !== '--');
const dryRun = args.includes('--dry-run');
const path = resolve(args.find((a) => !a.startsWith('--')) ?? resolve(ROOT, 'public/lexicon/ug-wiki.tsv'));

const counts = new Map();
for (const line of readFileSync(path, 'utf8').split('\n')) {
  const [word, n] = line.split('\t');
  if (word && n && !isExcluded(word)) counts.set(word, Number(n));
}

const { kept, dropped } = dropRareVowelVariants(counts);
for (const d of dropped) console.log(`${d.word}\t${d.count}\t→ ${d.preferred}\t${d.preferredCount}`);
console.error(`${dropped.length} of ${counts.size} words dropped${dryRun ? ' (dry run)' : ''}`);

if (!dryRun) writeFileSync(path, [...kept].map(([w, n]) => `${w}\t${n}`).join('\n') + '\n');
