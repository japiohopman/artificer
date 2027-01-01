#!/usr/bin/env node
/**
 * Compress oversized equipment fallback images for inventory performance.
 *
 * Requires: sharp (npm i -D sharp) OR system `cwebp` / `magick`
 *
 * Usage (from repo root):
 *   node scripts/compress-equipment-images.mjs           # dry-run
 *   node scripts/compress-equipment-images.mjs --apply   # rewrite in place
 *   node scripts/compress-equipment-images.mjs --apply --max-kb=80 --max-edge=512
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const ROOT = path.resolve('public/assets/atlas/equipment/images');
const APPLY = process.argv.includes('--apply');
const maxKbArg = process.argv.find((a) => a.startsWith('--max-kb='));
const maxEdgeArg = process.argv.find((a) => a.startsWith('--max-edge='));
const MAX_KB = maxKbArg ? Number(maxKbArg.split('=')[1]) : 80;
const MAX_EDGE = maxEdgeArg ? Number(maxEdgeArg.split('=')[1]) : 512;
const THRESHOLD = MAX_KB * 1024;

function hasBin(name) {
  const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [name], { encoding: 'utf8' });
  return r.status === 0;
}

async function trySharp(file, outTmp) {
  try {
    const sharp = (await import('sharp')).default;
    await sharp(file)
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75, effort: 4 })
      .toFile(outTmp);
    return true;
  } catch {
    return false;
  }
}

function tryCwebp(file, outTmp) {
  if (!hasBin('cwebp')) return false;
  const r = spawnSync('cwebp', ['-q', '75', '-resize', String(MAX_EDGE), '0', file, '-o', outTmp], {
    encoding: 'utf8',
  });
  return r.status === 0;
}

function tryMagick(file, outTmp) {
  const bin = hasBin('magick') ? 'magick' : hasBin('convert') ? 'convert' : null;
  if (!bin) return false;
  const r = spawnSync(bin, [file, '-resize', `${MAX_EDGE}x${MAX_EDGE}>`, '-quality', '75', outTmp], {
    encoding: 'utf8',
  });
  return r.status === 0;
}

async function main() {
  if (!fs.existsSync(ROOT)) {
    console.error('Missing', ROOT);
    process.exit(1);
  }

  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.webp'));
  const big = [];
  for (const f of files) {
    const full = path.join(ROOT, f);
    const st = fs.statSync(full);
    if (st.size > THRESHOLD) big.push({ f, full, size: st.size });
  }
  big.sort((a, b) => b.size - a.size);

  console.log(`Found ${big.length} webp files over ${MAX_KB} KB in equipment/images`);
  if (!big.length) return;

  let saved = 0;
  for (const { f, full, size } of big) {
    const mb = (size / 1e6).toFixed(2);
    if (!APPLY) {
      console.log(`  [dry] ${mb} MB  ${f}`);
      continue;
    }
    const tmp = full + '.tmp.webp';
    let ok = await trySharp(full, tmp);
    if (!ok) ok = tryCwebp(full, tmp);
    if (!ok) ok = tryMagick(full, tmp);
    if (!ok || !fs.existsSync(tmp)) {
      console.warn(`  SKIP (no encoder) ${f}`);
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      continue;
    }
    const newSize = fs.statSync(tmp).size;
    if (newSize >= size) {
      fs.unlinkSync(tmp);
      console.log(`  keep  ${mb} MB  ${f} (re-encode not smaller)`);
      continue;
    }
    fs.renameSync(tmp, full);
    const savedThis = size - newSize;
    saved += savedThis;
    console.log(`  OK    ${mb} MB \u2192 ${(newSize / 1e6).toFixed(2)} MB  ${f}`);
  }

  if (APPLY) {
    console.log(`\nSaved ~${(saved / 1e6).toFixed(1)} MB total`);
  } else {
    console.log('\nRe-run with --apply to rewrite files in place.');
    console.log('Needs one of: npm i -D sharp  |  cwebp  |  ImageMagick');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
