#!/usr/bin/env node
/**
 * Applies the ruleset-aware fetchFeatureData into src/services/storageService.ts
 * Usage: node scripts/apply-fetchFeatureData-patch.mjs
 */
import fs from 'fs';
import path from 'path';

const target = path.resolve('src/services/storageService.ts');
const snippetPath = path.resolve('scripts/patches/fetchFeatureData.ts');

const src = fs.readFileSync(target, 'utf8');
const snippet = fs.readFileSync(snippetPath, 'utf8').trim() + '\n';

const startRe = /export async function fetchFeatureData\([\s\S]*?(?=\nexport async function )/;
if (!startRe.test(src)) {
  console.error('Could not find fetchFeatureData in', target);
  process.exit(1);
}

const next = src.replace(startRe, snippet + '\n');
if (next === src) {
  console.error('Replace made no changes');
  process.exit(1);
}

fs.writeFileSync(target, next);
console.log('Patched', target);
console.log('fetchFeatureData is now ruleset-aware (14/24 + legacy fallbacks).');
