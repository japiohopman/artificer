import {
  calculateAbilityScoreBonuses,
  calculatePointBuySpentPoints,
  validateAbilityScoreAllocation
} from '../src/lib/abilityScoreAllocation';
import { getEffectiveStats } from '../src/lib/statCalculations';
import { migrateCharacterV1ToV2 } from '../src/lib/migrationUtils';
import fs from 'fs';
import path from 'path';

const standardStats = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
const pointBuyStats = { str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 };
const rolledStats = { str: 3, dex: 18, con: 11, int: 9, wis: 14, cha: 6 };

if (!validateAbilityScoreAllocation(standardStats, 'standard').valid) {
  throw new Error('A complete Standard Array should be valid.');
}
if (validateAbilityScoreAllocation(
  { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  'standard'
).valid) {
  throw new Error('Six placeholder 10s must not pass Standard Array validation.');
}
if (validateAbilityScoreAllocation({ str: 15, dex: 14 }, 'standard').valid) {
  throw new Error('A partially assigned Standard Array must be rejected.');
}
if (calculatePointBuySpentPoints(pointBuyStats) !== 27 ||
    !validateAbilityScoreAllocation(pointBuyStats, 'pointbuy').valid) {
  throw new Error('A valid 27-point Point Buy allocation should pass.');
}
if (calculatePointBuySpentPoints({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }) !== 0 ||
    validateAbilityScoreAllocation(
      { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
      'pointbuy'
    ).valid) {
  throw new Error('An under-spent Point Buy allocation must be rejected.');
}
if (!validateAbilityScoreAllocation(rolledStats, 'rolled').valid ||
    validateAbilityScoreAllocation({ ...rolledStats, cha: 19 }, 'rolled').valid) {
  throw new Error('Rolled ability scores must contain six values from 3 to 18.');
}

const bonuses2014 = calculateAbilityScoreBonuses({
  ruleset: '2014',
  speciesData: { ability_bonuses: [{ ability_score: { index: 'con' }, bonus: 2 }] },
  subraceData: { ability_bonuses: [{ ability_score: { index: 'wis' }, bonus: 1 }] }
});
if (bonuses2014.con !== 2 || bonuses2014.wis !== 1) {
  throw new Error('2014 species and subrace bonuses should be combined once.');
}
const bonuses2024 = calculateAbilityScoreBonuses({
  ruleset: '2024',
  backgroundChoices: ['con', 'con', 'wis'],
  allowedBackgroundAbilities: ['con', 'wis', 'str']
});
if (bonuses2024.con !== 2 || bonuses2024.wis !== 1) {
  throw new Error('2024 background bonuses should be derived from the validated choice.');
}

const effective = getEffectiveStats({
  id: 'ability_bonus_test',
  stats: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  abilityScoreBonuses: { con: 2, wis: 1 }
} as any);
if (effective.con !== 15 || effective.wis !== 11) {
  throw new Error('Persisted ability score bonuses should apply exactly once in effective stats.');
}

const legacyPath = path.resolve(process.cwd(), 'public/data/character_save/json/slot2.json');
if (fs.existsSync(legacyPath)) {
  const rawBefore = fs.readFileSync(legacyPath, 'utf8');
  const legacySave = JSON.parse(rawBefore);
  const legacyStats = { ...legacySave.stats };
  const legacyLevel = legacySave.level;
  const legacyValidation = validateAbilityScoreAllocation(legacySave.stats, null);
  if (legacyValidation.valid) {
    throw new Error('Legacy slot2 data without an allocation method must not pass new-character validation.');
  }
  const migrated = migrateCharacterV1ToV2(legacySave as any);
  if (JSON.stringify(migrated.stats) !== JSON.stringify(legacyStats) || migrated.level !== legacyLevel) {
    throw new Error('V2 migration must not silently rewrite legacy ability scores or level.');
  }
  if (fs.readFileSync(legacyPath, 'utf8') !== rawBefore) {
    throw new Error('Validating or migrating a legacy save must not modify the source save file.');
  }
}

console.log('Ability score allocation integrity tests passed.');
