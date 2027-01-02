/**
 * Feature identity helpers — normalize hyphen/underscore indices and match on characters.
 */

export function normalizeFeatureIndex(index: string | undefined | null): string {
  if (!index) return '';
  return String(index)
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_');
}

/** Strip trailing _2024 used in level tables that point at versioned 24/ assets. */
export function stripRulesetFeatureSuffix(index: string): string {
  return normalizeFeatureIndex(index).replace(/_2024$/, '');
}

/** True if a and b refer to the same feature (ignoring - vs _ and optional _2024). */
export function featureIndexEquals(a: string | undefined | null, b: string | undefined | null): boolean {
  const na = stripRulesetFeatureSuffix(a || '');
  const nb = stripRulesetFeatureSuffix(b || '');
  if (!na || !nb) return false;
  return na === nb;
}

export function characterHasFeature(
  features: Array<{ index?: string; name?: string }> | undefined | null,
  ...candidates: string[]
): boolean {
  if (!features?.length) return false;
  return features.some((f) =>
    candidates.some((c) => featureIndexEquals(f.index, c) || featureIndexEquals(f.name, c))
  );
}

export function getFeatureDescription(feature: any): string {
  if (!feature) return '';
  const d = feature.desc;
  if (Array.isArray(d)) return d.filter(Boolean).join('\n');
  if (typeof d === 'string') return d;
  return '';
}

export type FeatureActionEconomy =
  | 'actions'
  | 'bonusActions'
  | 'reactions'
  | 'movement'
  | 'objectInteractions';

/**
 * Infer combat action economy from feature text / tags when explicit fields are missing.
 * Prefer activation wording. Returns null for passive / rider features with no activation cost.
 */
export function inferFeatureActionType(feature: any): FeatureActionEconomy | null {
  const explicit = feature?.action_type || feature?.feature_specific?.action_type;
  if (explicit === 'bonus' || explicit === 'bonusActions' || explicit === 'bonus_action') return 'bonusActions';
  if (explicit === 'reaction' || explicit === 'reactions') return 'reactions';
  if (explicit === 'movement') return 'movement';
  if (explicit === 'action' || explicit === 'actions') return 'actions';
  if (explicit === 'none' || explicit === 'passive') return null;

  const blob = `${feature?.name || ''} ${getFeatureDescription(feature)}`.toLowerCase();
  // Activation phrases only — avoid false positives like "cannot take a bonus action"
  if (/\bas a bonus action\b|\byou can take a bonus action\b|\bas your bonus action\b/.test(blob)) {
    return 'bonusActions';
  }
  if (/\bas a reaction\b|\byou can use your reaction\b|\buse your reaction\b/.test(blob)) {
    return 'reactions';
  }
  if (/\bas an action\b|\byou can take an action\b|\bas your action\b/.test(blob)) {
    return 'actions';
  }
  // No activation language → passive / rider (e.g. Sneak Attack) — do not charge an action
  return null;
}
