#!/usr/bin/env node
/**
 * Idempotent post-checkout helpers for combat/feature ruleset work.
 * Safe to re-run: skips replacements that already landed.
 *
 *   node scripts/apply-combat-feature-patches.mjs
 */
import fs from 'fs';
import path from 'path';

function read(file) {
  return fs.readFileSync(path.resolve(file), 'utf8');
}

function write(file, src) {
  fs.writeFileSync(path.resolve(file), src);
}

function patchOnce(file, from, to, label) {
  const src = read(file);
  if (src.includes(to) && !src.includes(from)) {
    console.log('SKIP (already applied)', file, label);
    return;
  }
  if (!src.includes(from)) {
    console.warn('MISS', file, label);
    return;
  }
  write(file, src.split(from).join(to));
  console.log('OK', file, label);
}

// storageService: strip _2024 when resolving versioned feature paths
{
  const file = 'src/services/storageService.ts';
  const src = read(file);
  const needle = "const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');\n  const hyphenIndex = index.toLowerCase().replace(/[\\s_]/g, '-');\n\n  // Prefer versioned paths; keep flat + _2024 suffix as temporary fallbacks\n  // so migration can land without breaking live lookups.\n  const candidatePaths: string[] = [\n    `/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`,\n    `/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json`,\n  ];";

  const replacement = `const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');
  // Level tables often reference second_wind_2024 while the file is json/24/second_wind.json
  const bareIndex = cleanIndex.replace(/_2024$/, '');
  const hyphenIndex = bareIndex.replace(/_/g, '-');

  // Prefer versioned paths; also try legacy flat + _2024 suffix paths.
  const candidatePaths: string[] = [
    \`/assets/atlas/features/json/${versionFolder}/${bareIndex}.json\`,
    \`/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json\`,
  ];
  if (bareIndex !== cleanIndex) {
    candidatePaths.push(\`/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json\`);
  }`;

  if (src.includes('const bareIndex = cleanIndex.replace(/_2024$/, \'\')')) {
    console.log('SKIP (already applied)', file, 'bareIndex');
  } else if (!src.includes("const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');")) {
    console.warn('MISS', file, 'fetchFeatureData cleanIndex block');
  } else {
    // More resilient: line-oriented fix
    const lines = src.split('\n');
    const out = [];
    let i = 0;
    let applied = false;
    while (i < lines.length) {
      const line = lines[i];
      if (
        !applied &&
        line.includes("export async function fetchFeatureData") &&
        true
      ) {
        // find cleanIndex within function
      }
      if (
        !applied &&
        line.trim() === "const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');" &&
        lines[i + 1]?.includes('hyphenIndex')
      ) {
        out.push("  const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');");
        out.push('  // Level tables often reference second_wind_2024 while the file is json/24/second_wind.json');
        out.push("  const bareIndex = cleanIndex.replace(/_2024$/, '');");
        out.push("  const hyphenIndex = bareIndex.replace(/_/g, '-');");
        // skip old hyphenIndex line
        i += 2;
        // skip blank + comments until candidatePaths
        while (i < lines.length && !lines[i].includes('const candidatePaths')) {
          // keep non-old comments? drop the Prefer versioned paths block until candidatePaths
          if (lines[i].includes('Prefer versioned') || lines[i].includes('migration can land') || lines[i].trim() === '') {
            i++;
            continue;
          }
          out.push(lines[i]);
          i++;
        }
        out.push('  // Prefer versioned paths; also try legacy flat + _2024 suffix paths.');
        out.push('  const candidatePaths: string[] = [');
        // skip old array open and first two entries if present
        if (lines[i].includes('const candidatePaths')) {
          i++; // const candidatePaths line
          // skip until ]; of this array - rebuild
          while (i < lines.length && lines[i].trim() !== '];') i++;
          if (lines[i]?.trim() === '];') i++;
        }
        out.push('    `/assets/atlas/features/json/${versionFolder}/${bareIndex}.json`,');
        out.push('    `/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json`,');
        out.push('  ];');
        out.push('  if (bareIndex !== cleanIndex) {');
        out.push('    candidatePaths.push(`/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`);');
        out.push('  }');
        applied = true;
        continue;
      }
      out.push(line);
      i++;
    }
    if (applied) {
      write(file, out.join('\n'));
      console.log('OK', file, 'bareIndex strip');
    } else {
      console.warn('MISS', file, 'could not locate cleanIndex block');
    }
  }
}

// atlasService loadFeature slug bare
{
  const file = 'src/services/atlasService.ts';
  const src = read(file);
  if (src.includes("replace(/_2024$/, '')")) {
    console.log('SKIP (already applied)', file);
  } else {
    const from = "const slug = index.toLowerCase().replace(/[\\s-]/g, '_');";
    const to = "const slug = index.toLowerCase().replace(/[\\s-]/g, '_').replace(/_2024$/, '');";
    if (src.includes(from)) {
      write(file, src.split(from).join(to));
      console.log('OK', file, 'slug strip');
    } else {
      console.warn('MISS', file, 'slug line');
    }
  }
}

console.log('\nDone.');
