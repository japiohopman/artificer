import {
  calculateAbilityScoreBonuses,
  calculatePointBuySpentPoints,
  canApplyAbilityScoreIncrease,
  hasCompleteAbilityScores,
  resolvePermanentAbilityScores,
  validateAbilityScoreAllocation
} from '../src/lib/abilityScoreAllocation';
import { calculateMaxSpellSlots, getEffectiveStats } from '../src/lib/statCalculations';
import { getActorSpellcastingStats } from '../src/domain/spells/spellResolver';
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

const permanentScores = resolvePermanentAbilityScores(
  { str: 15, dex: 18, con: 13, int: 12, wis: 10, cha: 8 },
  { dex: 2, con: 2 }
);
if (permanentScores.dex !== 20 || permanentScores.con !== 15) {
  throw new Error('Permanent ability-score resolution must include species/background bonuses once.');
}
if (canApplyAbilityScoreIncrease(permanentScores.dex, 1) ||
    !canApplyAbilityScoreIncrease(18, 2)) {
  throw new Error('ASI ceiling must use permanent bonuses but ignore temporary equipment bonuses.');
}
if (!hasCompleteAbilityScores(standardStats) || hasCompleteAbilityScores({ str: 10, dex: 10 })) {
  throw new Error('Ability-score completeness guard should accept all six scores only.');
}

const wizardSpellStats = getActorSpellcastingStats({
  class: 'Wizard',
  level: 1,
  spellcastingAbility: 'int',
  stats: { str: 8, dex: 12, con: 12, int: 14, wis: 10, cha: 10 },
  abilityScoreBonuses: { int: 2 }
});
if (!wizardSpellStats || wizardSpellStats.modifier !== 3 ||
    wizardSpellStats.attackBonus !== 5 || wizardSpellStats.saveDC !== 13) {
  throw new Error('Spell execution stats must include permanent Intelligence bonuses.');
}

const paladin2014Level1Slots = calculateMaxSpellSlots({ class: 'paladin', level: 1, ruleset: '2014' } as any);
const ranger2014Level1Slots = calculateMaxSpellSlots({ class: 'ranger', level: 1, ruleset: '2014' } as any);
const paladin2014Level2Slots = calculateMaxSpellSlots({ class: 'paladin', level: 2, ruleset: '2014' } as any);
const ranger2024Level1Slots = calculateMaxSpellSlots({ class: 'ranger', level: 1, ruleset: '2024' } as any);
if (Object.keys(paladin2014Level1Slots).length || Object.keys(ranger2014Level1Slots).length) {
  throw new Error('2014 Paladins and Rangers must not receive spell slots at level 1.');
}
if (paladin2014Level2Slots['1'] !== 2 || ranger2024Level1Slots['1'] !== 2) {
  throw new Error('2014 half-casters should gain slots at level 2 and 2024 half-casters at level 1.');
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
