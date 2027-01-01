#!/usr/bin/env node
/**
 * Compress oversized equipment fallback images for inventory performance.
 *
 * Preferred: sharp  (npm.cmd i -D sharp   on Windows if npm.ps1 is blocked)
 * Fallbacks: cwebp, ImageMagick `magick` (NOT Windows system convert.exe)
 *
 * Usage (from repo root):
 *   node scripts/compress-equipment-images.mjs
 *   node scripts/compress-equipment-images.mjs --apply
 *   node scripts/compress-equipment-images.mjs --check-encoders
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const ROOT = path.resolve('public/assets/atlas/equipment/images');
const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check-encoders');
const maxKbArg = process.argv.find((a) => a.startsWith('--max-kb='));
const maxEdgeArg = process.argv.find((a) => a.startsWith('--max-edge='));
const MAX_KB = maxKbArg ? Number(maxKbArg.split('=')[1]) : 80;
const MAX_EDGE = maxEdgeArg ? Number(maxEdgeArg.split('=')[1]) : 512;
const THRESHOLD = MAX_KB * 1024;

const encoderErrors = [];

function whereBin(name) {
  const cmd = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(cmd, [name], { encoding: 'utf8', shell: false });
  if (r.status !== 0) return null;
  const line = (r.stdout || '').split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return line || null;
}

/** True ImageMagick — never Windows\System32\convert.exe */
function resolveMagickBin() {
  const magick = whereBin('magick');
  if (magick) return magick;
  if (process.platform === 'win32') {
    // Bare `convert` on Windows is almost always the filesystem utility, not IM.
    return null;
  }
  const convert = whereBin('convert');
  return convert;
}

async function loadSharp() {
  try {
    const mod = await import('sharp');
    return mod.default || mod;
  } catch (e) {
    encoderErrors.push(`sharp: ${e && e.message ? e.message : e}`);
    return null;
  }
}

async function trySharp(sharp, file, outTmp) {
  if (!sharp) return false;
  try {
    await sharp(file)
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75, effort: 4 })
      .toFile(outTmp);
    return true;
  } catch (e) {
    encoderErrors.push(`sharp encode ${path.basename(file)}: ${e && e.message ? e.message : e}`);
    return false;
  }
}

function tryCwebp(file, outTmp) {
  const bin = whereBin('cwebp');
  if (!bin) {
    encoderErrors.push('cwebp: not on PATH');
    return false;
  }
  const r = spawnSync(bin, ['-q', '75', '-resize', String(MAX_EDGE), '0', file, '-o', outTmp], {
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    encoderErrors.push(`cwebp: ${(r.stderr || r.stdout || 'failed').toString().trim()}`);
    return false;
  }
  return true;
}

function tryMagick(file, outTmp) {
  const bin = resolveMagickBin();
  if (!bin) {
    encoderErrors.push('ImageMagick: magick not on PATH (Windows convert.exe is ignored)');
    return false;
  }
  const r = spawnSync(bin, [file, '-resize', `${MAX_EDGE}x${MAX_EDGE}>`, '-quality', '75', outTmp], {
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    encoderErrors.push(`ImageMagick: ${(r.stderr || r.stdout || 'failed').toString().trim()}`);
    return false;
  }
  return true;
}

function hasAnyEncoder(sharp) {
  return Boolean(sharp || whereBin('cwebp') || resolveMagickBin());
}

async function main() {
  const sharp = await loadSharp();

  if (CHECK) {
    console.log('sharp:', sharp ? 'OK' : 'MISSING');
    console.log('cwebp:', whereBin('cwebp') ? 'OK' : 'MISSING');
    console.log('magick:', resolveMagickBin() ? 'OK' : 'MISSING');
    if (process.platform === 'win32' && whereBin('convert')) {
      console.log('convert: IGNORED (Windows system convert.exe, not ImageMagick)');
    }
    if (encoderErrors.length) {
      console.log('\nDetails:');
      for (const e of encoderErrors) console.log(' -', e);
    }
    if (!hasAnyEncoder(sharp)) {
      console.log('\nInstall one of:');
      console.log('  npm.cmd i -D sharp');
      console.log('  winget install Google.WebP');
      console.log('  winget install ImageMagick.ImageMagick');
      process.exit(1);
    }
    return;
  }

  if (!fs.existsSync(ROOT)) {
    console.error('Missing', ROOT);
    process.exit(1);
  }

  if (!hasAnyEncoder(sharp)) {
    console.error('No image encoder available.');
    console.error('On Windows PowerShell:  npm.cmd i -D sharp');
    console.error('Then:  node scripts/compress-equipment-images.mjs --check-encoders');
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
  let okCount = 0;
  let skipCount = 0;

  for (const { f, full, size } of big) {
    const mb = (size / 1e6).toFixed(2);
    if (!APPLY) {
      console.log(`  [dry] ${mb} MB  ${f}`);
      continue;
    }
    const tmp = full + '.tmp.webp';
    let ok = await trySharp(sharp, full, tmp);
    if (!ok) ok = tryCwebp(full, tmp);
    if (!ok) ok = tryMagick(full, tmp);
    if (!ok || !fs.existsSync(tmp)) {
      skipCount++;
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      continue;
    }
    const newSize = fs.statSync(tmp).size;
    if (newSize >= size * 0.98) {
      fs.unlinkSync(tmp);
      console.log(`  keep  ${mb} MB  ${f} (re-encode not smaller)`);
      continue;
    }
    fs.renameSync(tmp, full);
    saved += size - newSize;
    okCount++;
    console.log(`  OK    ${mb} MB -> ${(newSize / 1e6).toFixed(2)} MB  ${f}`);
  }

  if (!APPLY) {
    console.log('\nRe-run with --apply to rewrite files in place.');
    return;
  }

  console.log(`\nCompressed ${okCount}, skipped ${skipCount}, saved ~${(saved / 1e6).toFixed(1)} MB`);
  if (skipCount && encoderErrors.length) {
    console.log('\nEncoder notes (unique):');
    for (const e of [...new Set(encoderErrors)].slice(0, 12)) console.log(' -', e);
    if (!okCount) {
      console.log('\nFix: npm.cmd i -D sharp   then re-run with --apply');
      process.exit(1);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
