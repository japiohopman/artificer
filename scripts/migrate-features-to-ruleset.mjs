#!/usr/bin/env node
/**
 * Migrates public/assets/atlas/features/json from a flat layout into
 * json/14 and json/24, matching class / feats / spell conventions.
 *
 * Rules:
 * - Files ending with _2024.json  → json/24/<name without _2024>.json
 * - All other .json files         → json/14/<name>.json
 * - Skips _folder.json and index*.json at the root of features/
 *
 * Usage:
 *   node scripts/migrate-features-to-ruleset.mjs          # dry-run
 *   node scripts/migrate-features-to-ruleset.mjs --apply  # perform moves
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(process.cwd(), 'public/assets/atlas/features');
const JSON_DIR = path.join(ROOT, 'json');
const DIR_14 = path.join(JSON_DIR, '14');
const DIR_24 = path.join(JSON_DIR, '24');
const APPLY = process.argv.includes('--apply');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function listFlatJson() {
  if (!fs.existsSync(JSON_DIR)) {
    console.error('Missing', JSON_DIR);
    process.exit(1);
  }
  return fs
    .readdirSync(JSON_DIR, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.json'))
    .map((d) => d.name)
    .filter((name) => name !== '_folder.json' && !name.startsWith('index'));
}

function plan() {
  const files = listFlatJson();
  const moves = [];

  for (const name of files) {
    const is2024 = /_2024\.json$/i.test(name);
    const targetName = is2024 ? name.replace(/_2024\.json$/i, '.json') : name;
    const destDir = is2024 ? DIR_24 : DIR_14;
    moves.push({
      from: path.join(JSON_DIR, name),
      to: path.join(destDir, targetName),
      ruleset: is2024 ? '24' : '14',
      name,
      targetName,
    });
  }
  return moves;
}

function main() {
  const moves = plan();
  const to14 = moves.filter((m) => m.ruleset === '14');
  const to24 = moves.filter((m) => m.ruleset === '24');

  console.log(`Features migration plan (${APPLY ? 'APPLY' : 'dry-run'})`);
  console.log(`  → 14: ${to14.length} files`);
  console.log(`  → 24: ${to24.length} files`);
  console.log('');

  if (!APPLY) {
    console.log('Sample 14:', to14.slice(0, 5).map((m) => m.name).join(', ') || '(none)');
    console.log('Sample 24:', to24.slice(0, 5).map((m) => m.name).join(', ') || '(none)');
    console.log('\nRe-run with --apply to move files.');
    return;
  }

  ensureDir(DIR_14);
  ensureDir(DIR_24);

  let moved = 0;
  let skipped = 0;
  for (const m of moves) {
    if (fs.existsSync(m.to)) {
      console.warn(`skip (exists): ${m.to}`);
      skipped++;
      continue;
    }
    fs.renameSync(m.from, m.to);
    moved++;
  }

  console.log(`Moved ${moved}, skipped ${skipped}.`);
  console.log('Loader already supports both layouts; flat leftovers remain as fallback.');
}

main();
