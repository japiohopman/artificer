#!/usr/bin/env node
/**
 * Applies remaining combat/feature ruleset patches that were too large for remote API push.
 * Run from repo root on branch fix/combat-features-ruleset (or after featureUtils lands).
 *
 *   node scripts/apply-combat-feature-patches.mjs
 */
import fs from 'fs';
import path from 'path';

function patch(file, replacers) {
  const abs = path.resolve(file);
  let src = fs.readFileSync(abs, 'utf8');
  let n = 0;
  for (const [from, to] of replacers) {
    if (!src.includes(from)) {
      console.warn('MISS', file, from.slice(0, 60).replace(/\n/g, ' '));
      continue;
    }
    src = src.split(from).join(to);
    n++;
  }
  fs.writeFileSync(abs, src);
  console.log('OK', file, `(${n} replacements)`);
}

// progressionUtils
patch('src/lib/progressionUtils.ts', [
  ['await atlasService.loadFeature(f.index)', 'await atlasService.loadFeature(f.index, character.ruleset)'],
]);

// ChoicesStep
patch('src/components/character/CharacterCreator/ChoicesStep.tsx', [
  ['await atlasService.loadFeature(f.index)', 'await atlasService.loadFeature(f.index, newChar.ruleset)'],
  ['await atlasService.loadFeature(opt.index)', 'await atlasService.loadFeature(opt.index, newChar.ruleset)'],
  ['}, [newChar.class]);', '}, [newChar.class, newChar.ruleset]);'],
]);

// characterUtils
patch('src/lib/characterUtils.ts', [
  ['await atlasService.loadFeature(fRef.index)', 'await atlasService.loadFeature(fRef.index, ruleset)'],
]);

// CharacterCreator
patch('src/components/character/CharacterCreator.tsx', [
  ['atlasService.loadFeature(fRef.index)', 'atlasService.loadFeature(fRef.index, snapshotRuleset)'],
]);

// LevelUpOverlay
patch('src/components/character/LevelUpOverlay.tsx', [
  ['atlasService.loadFeature(opt.index)', 'atlasService.loadFeature(opt.index, (character as any)?.ruleset)'],
]);

// CombatActions — index normalization
patch('src/components/character/CombatActions.tsx', [
  [
    "import { cn } from '../../lib/utils';",
    "import { cn } from '../../lib/utils';\nimport { characterHasFeature, getFeatureDescription, normalizeFeatureIndex } from '../../lib/featureUtils';",
  ],
  [
    "const hasSneakAttack = activeCharacter.features?.some(f => f.index === 'sneak-attack');",
    "const hasSneakAttack = characterHasFeature(activeCharacter.features, 'sneak-attack', 'sneak_attack');",
  ],
  [
    "const hasUncannyDodge = activeCharacter.features?.some(f => f.index === 'uncanny-dodge' || f.index === 'uncanny_dodge');",
    "const hasUncannyDodge = characterHasFeature(activeCharacter.features, 'uncanny-dodge', 'uncanny_dodge');",
  ],
  [
    "const hasDualPersonalities = activeCharacter.features?.some(f => f.index === 'dual-personalities' || f.index === 'dual_personalities');",
    "const hasDualPersonalities = characterHasFeature(activeCharacter.features, 'dual-personalities', 'dual_personalities');",
  ],
]);

console.log('\nDone. Commit these files and push.');
