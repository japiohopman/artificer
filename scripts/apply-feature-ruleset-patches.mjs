#!/usr/bin/env node
/**
 * Applies ruleset-aware feature loading patches:
 * 1) src/services/storageService.ts  — fetchFeatureData
 * 2) src/services/atlasService.ts    — loadFeature
 *
 * Usage (from repo root, on branch fix/features-ruleset-inventory-perf):
 *   node scripts/apply-feature-ruleset-patches.mjs
 *   node scripts/migrate-features-to-ruleset.mjs          # dry-run
 *   node scripts/migrate-features-to-ruleset.mjs --apply
 */
import fs from 'fs';
import path from 'path';

function mustRead(p) {
  const abs = path.resolve(p);
  if (!fs.existsSync(abs)) {
    console.error('Missing', abs);
    process.exit(1);
  }
  return fs.readFileSync(abs, 'utf8');
}

function patchStorage() {
  const target = path.resolve('src/services/storageService.ts');
  const snippet = mustRead('scripts/patches/fetchFeatureData.ts').trim() + '\n';
  const src = mustRead(target);
  const re = /export async function fetchFeatureData\([\s\S]*?(?=\nexport async function )/;
  if (!re.test(src)) {
    console.error('fetchFeatureData not found in storageService.ts');
    process.exit(1);
  }
  const next = src.replace(re, snippet + '\n');
  fs.writeFileSync(target, next);
  console.log('OK  storageService.ts → fetchFeatureData (ruleset-aware)');
}

function patchAtlas() {
  const target = path.resolve('src/services/atlasService.ts');
  const snippet = mustRead('scripts/patches/loadFeature.snippet.ts').trimEnd() + '\n';
  const src = mustRead(target);
  const re = /  async loadFeature\([\s\S]*?\n  \}\n(?=\n  async loadSubclass)/;
  if (!re.test(src)) {
    // try without lookahead to loadSubclass
    const re2 = /  async loadFeature\(index: string\): Promise[\s\S]*?\n  \}/;
    if (!re2.test(src)) {
      console.error('loadFeature not found in atlasService.ts');
      process.exit(1);
    }
    const next = src.replace(re2, snippet.trimEnd());
    fs.writeFileSync(target, next);
  } else {
    const next = src.replace(re, snippet + '\n');
    fs.writeFileSync(target, next);
  }
  console.log('OK  atlasService.ts → loadFeature (ruleset-aware)');
}

patchStorage();
patchAtlas();
console.log('\nNext: node scripts/migrate-features-to-ruleset.mjs --apply');
