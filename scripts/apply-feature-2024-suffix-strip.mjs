#!/usr/bin/env node
/** One-shot: strip _2024 in fetchFeatureData path candidates. Idempotent. */
import fs from 'fs';

const file = 'src/services/storageService.ts';
let src = fs.readFileSync(file, 'utf8');
if (src.includes("const bareIndex = cleanIndex.replace(/_2024$/, '')")) {
  console.log('SKIP already applied');
  process.exit(0);
}

const old = `  const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');
  const hyphenIndex = index.toLowerCase().replace(/[\\s_]/g, '-');

  // Prefer versioned paths; keep flat + _2024 suffix as temporary fallbacks
  // so migration can land without breaking live lookups.
  const candidatePaths: string[] = [
    \\`/assets/atlas/features/json/\${versionFolder}/\${cleanIndex}.json\\`,
    \\`/assets/atlas/features/json/\${versionFolder}/\${hyphenIndex}.json\\`,
  ];

  if (activeRuleset === '2024') {
    candidatePaths.push(
      \\`/assets/atlas/features/json/\${cleanIndex}_2024.json\\`,
      \\`/assets/atlas/features/json/\${hyphenIndex}_2024.json\\`,
    );
  }`;

const neu = `  const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');
  // Level tables often reference second_wind_2024 while the file is json/24/second_wind.json
  const bareIndex = cleanIndex.replace(/_2024$/, '');
  const hyphenIndex = bareIndex.replace(/_/g, '-');

  // Prefer versioned paths; also try legacy flat + _2024 suffix paths.
  const candidatePaths: string[] = [
    \\`/assets/atlas/features/json/\${versionFolder}/\${bareIndex}.json\\`,
    \\`/assets/atlas/features/json/\${versionFolder}/\${hyphenIndex}.json\\`,
  ];
  if (bareIndex !== cleanIndex) {
    candidatePaths.push(\\/assets/atlas/features/json/\${versionFolder}/\${cleanIndex}.json\\`);
  }

  if (activeRuleset === '2024') {
    candidatePaths.push(
      \\`/assets/atlas/features/json/\${cleanIndex}_2024.json\\`,
      \\`/assets/atlas/features/json/\${bareIndex}_2024.json\\`,
      \\`/assets/atlas/features/json/\${hyphenIndex}_2024.json\\`,
    );
  }`;

// Fix the botched template above - write correct strings without over-escaping
const old2 = [
  "  const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');",
  "  const hyphenIndex = index.toLowerCase().replace(/[\\s_]/g, '-');",
  '',
  '  // Prefer versioned paths; keep flat + _2024 suffix as temporary fallbacks',
  '  // so migration can land without breaking live lookups.',
  '  const candidatePaths: string[] = [',
  '    `/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`,',
  '    `/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json`,',
  '  ];',
  '',
  "  if (activeRuleset === '2024') {",
  '    candidatePaths.push(',
  '      `/assets/atlas/features/json/${cleanIndex}_2024.json`,',
  '      `/assets/atlas/features/json/${hyphenIndex}_2024.json`,',
  '    );',
  '  }',
].join('\n');

const neu2 = [
  "  const cleanIndex = index.toLowerCase().replace(/[\\s-]/g, '_');",
  '  // Level tables often reference second_wind_2024 while the file is json/24/second_wind.json',
  "  const bareIndex = cleanIndex.replace(/_2024$/, '');",
  "  const hyphenIndex = bareIndex.replace(/_/g, '-');",
  '',
  '  // Prefer versioned paths; also try legacy flat + _2024 suffix paths.',
  '  const candidatePaths: string[] = [',
  '    `/assets/atlas/features/json/${versionFolder}/${bareIndex}.json`,',
  '    `/assets/atlas/features/json/${versionFolder}/${hyphenIndex}.json`,',
  '  ];',
  '  if (bareIndex !== cleanIndex) {',
  '    candidatePaths.push(`/assets/atlas/features/json/${versionFolder}/${cleanIndex}.json`);',
  '  }',
  '',
  "  if (activeRuleset === '2024') {",
  '    candidatePaths.push(',
  '      `/assets/atlas/features/json/${cleanIndex}_2024.json`,',
  '      `/assets/atlas/features/json/${bareIndex}_2024.json`,',
  '      `/assets/atlas/features/json/${hyphenIndex}_2024.json`,',
  '    );',
  '  }',
].join('\n');

if (!src.includes(old2)) {
  console.error('Pattern not found — storageService may already differ');
  process.exit(1);
}
fs.writeFileSync(file, src.replace(old2, neu2));
console.log('OK storageService fetchFeatureData bareIndex');
