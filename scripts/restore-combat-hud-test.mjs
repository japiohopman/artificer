#!/usr/bin/env node
import fs from 'fs';
import { execSync } from 'child_process';

const sha = '2aee5fa9c361e69727428b5bf562cbec114ad459';
const url = `https://raw.githubusercontent.com/japiohopman/artificer/${sha}/tests/combat_hud_layout.test.ts`;
let text = execSync(`curl -sL "${url}"`, { encoding: 'utf8' });
if (!text || text.length < 100) {
  console.error('Failed to download test from', url);
  process.exit(1);
}
const from = "expect(source).toContain('activeTurnActor.isAlly ? [RADIAL_ACTIONS[5]] : []');";
const to = "expect(source).toContain('activeTurnActor.isAlly ? [RADIAL_ACTIONS[6]] : []');";
if (text.includes(to)) {
  console.log('Already at [6]');
} else if (text.includes(from)) {
  text = text.replace(from, to);
  console.log('Patched index 5 -> 6');
} else if (text.includes('RADIAL_ACTIONS[5]')) {
  text = text.replace(
    'activeTurnActor.isAlly ? [RADIAL_ACTIONS[5]] : []',
    'activeTurnActor.isAlly ? [RADIAL_ACTIONS[6]] : []'
  );
  console.log('Patched loose match');
} else {
  console.warn('Index string not found; writing downloaded file as-is');
}
fs.writeFileSync('tests/combat_hud_layout.test.ts', text);
console.log('Wrote tests/combat_hud_layout.test.ts', text.length, 'chars');
