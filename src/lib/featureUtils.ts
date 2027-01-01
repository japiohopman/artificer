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

/** True if a and b refer to the same feature (ignoring - vs _). */
export function featureIndexEquals(a: string | undefined | null, b: string | undefined | null): boolean {
  const na = normalizeFeatureIndex(a);
  const nb = normalizeFeatureIndex(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  // Tolerate trailing ruleset suffix stored on some 2024 assets
  const strip = (s: string) => s.replace(/_2024$/, '');
  return strip(na) === strip(nb);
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

/**
 * Infer combat action economy from feature text / tags when explicit fields are missing.
 */
export function inferFeatureActionType(
  feature: any
): 'actions' | 'bonusActions' | 'reactions' | 'movement' | 'objectInteractions' {
  const explicit = feature?.action_type || feature?.feature_specific?.action_type;
  if (explicit === 'bonus' || explicit === 'bonusActions' || explicit === 'bonus_action') return 'bonusActions';
  if (explicit === 'reaction' || explicit === 'reactions') return 'reactions';
  if (explicit === 'movement') return 'movement';

  const blob = `${feature?.name || ''} ${getFeatureDescription(feature)}`.toLowerCase();
  if (/\bbonus action\b/.test(blob)) return 'bonusActions';
  if (/\breaction\b/.test(blob)) return 'reactions';
  if (/\bpassive\b/.test(blob) || /\byou always\b/.test(blob)) return 'actions';
  return 'actions';
}
