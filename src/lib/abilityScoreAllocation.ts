import {
  calculate2024BackgroundBonuses,
  BackgroundAbilityScoreAllocations
} from './backgroundUtils';

export const ABILITY_SCORE_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type AbilityScoreKey = typeof ABILITY_SCORE_KEYS[number];
export type AbilityScoreMethod = 'standard' | 'pointbuy' | 'rolled';
export type AbilityScores = Record<AbilityScoreKey, number>;

/** Base scores plus permanent species/background increases, excluding equipment modifiers. */
export function resolvePermanentAbilityScores(
  baseScores?: Partial<AbilityScores> | null,
  permanentBonuses?: Partial<AbilityScores> | null
): AbilityScores {
  const result = {} as AbilityScores;
  for (const key of ABILITY_SCORE_KEYS) {
    const base = baseScores?.[key];
    const bonus = permanentBonuses?.[key];
    result[key] =
      (typeof base === 'number' && Number.isFinite(base) ? base : 10) +
      (typeof bonus === 'number' && Number.isFinite(bonus) ? bonus : 0);
  }
  return result;
}

/** Checks the permanent score ceiling; temporary equipment bonuses are intentionally excluded. */
export function canApplyAbilityScoreIncrease(
  permanentScore: number,
  increase: number,
  maximum = 20
): boolean {
  return Number.isFinite(permanentScore) &&
    Number.isFinite(increase) &&
    increase >= 0 &&
    permanentScore + increase <= maximum;
}

/** True only when all six stored base scores are present and finite. */
export function hasCompleteAbilityScores(
  scores?: Partial<AbilityScores> | null
): scores is AbilityScores {
  return ABILITY_SCORE_KEYS.every(key =>
    typeof scores?.[key] === 'number' && Number.isFinite(scores[key])
  );
}

export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8] as const;
export const POINT_BUY_COSTS: Record<number, number> = {
  8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9
};
export const MAX_POINT_BUY = 27;

export interface AbilityScoreValidation {
  valid: boolean;
  reason?: string;
}

export function resolveAbilityScoreMethod(value: unknown): AbilityScoreMethod | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate === 'standard' || candidate === 'pointbuy' || candidate === 'rolled'
    ? candidate
    : null;
}

export function calculatePointBuySpentPoints(stats: Partial<AbilityScores> | undefined): number | null {
  if (!stats || !ABILITY_SCORE_KEYS.every(key => Number.isInteger(stats[key]))) return null;

  let total = 0;
  for (const key of ABILITY_SCORE_KEYS) {
    const score = stats[key] as number;
    if (score < 8 || score > 15) return null;
    total += POINT_BUY_COSTS[score];
  }
  return total;
}

export function validateAbilityScoreAllocation(
  stats: Partial<AbilityScores> | undefined,
  method: AbilityScoreMethod | null
): AbilityScoreValidation {
  if (!method) {
    return { valid: false, reason: 'Choose an ability-score method before continuing.' };
  }

  const missing = ABILITY_SCORE_KEYS.filter(key => !Number.isInteger(stats?.[key]));
  if (missing.length > 0) {
    return {
      valid: false,
      reason: `${missing.length} ability score(s) still need to be assigned or rolled.`
    };
  }

  const values = ABILITY_SCORE_KEYS.map(key => stats![key] as number);

  if (method === 'standard') {
    const actual = [...values].sort((a, b) => a - b);
    const expected = [...STANDARD_ARRAY].sort((a, b) => a - b);
    const matches = actual.every((value, index) => value === expected[index]);
    return matches
      ? { valid: true }
      : { valid: false, reason: 'Assign each Standard Array score exactly once: 15, 14, 13, 12, 10 and 8.' };
  }

  if (method === 'pointbuy') {
    const spent = calculatePointBuySpentPoints(stats);
    if (spent === null) {
      return { valid: false, reason: 'Point Buy scores must each be between 8 and 15.' };
    }
    return spent === MAX_POINT_BUY
      ? { valid: true }
      : { valid: false, reason: `Spend exactly 27 points in Point Buy (currently ${spent} / 27).` };
  }

  const invalidRoll = values.find(value => value < 3 || value > 18);
  return invalidRoll === undefined
    ? { valid: true }
    : { valid: false, reason: 'Each rolled ability score must be between 3 and 18.' };
}

/**
 * Persists rule-derived ability bonuses separately from the six base scores.
 * This keeps the original allocation intact and lets getEffectiveStats apply
 * each racial or background bonus exactly once.
 */
export function calculateAbilityScoreBonuses(args: {
  ruleset?: '2014' | '2024';
  speciesData?: any;
  subraceData?: any;
  backgroundChoices?: BackgroundAbilityScoreAllocations | string[];
  allowedBackgroundAbilities?: string[];
}): AbilityScores {
  const bonuses: AbilityScores = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };

  if (args.ruleset === '2024') {
    return {
      ...bonuses,
      ...calculate2024BackgroundBonuses(
        args.backgroundChoices,
        args.allowedBackgroundAbilities || []
      )
    };
  }

  for (const source of [args.speciesData, args.subraceData]) {
    for (const entry of source?.ability_bonuses || []) {
      const index = String(entry.ability_score?.index || '').toLowerCase();
      const name = String(entry.ability_score?.name || '').toLowerCase();
      const key = (ABILITY_SCORE_KEYS as readonly string[]).includes(index)
        ? index as AbilityScoreKey
        : ({
            strength: 'str',
            dexterity: 'dex',
            constitution: 'con',
            intelligence: 'int',
            wisdom: 'wis',
            charisma: 'cha'
          } as Record<string, AbilityScoreKey>)[name];

      if (key) bonuses[key] += Number(entry.bonus) || 0;
    }
  }

  return bonuses;
}
