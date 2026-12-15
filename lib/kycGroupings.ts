// lib/kycGroupings.ts
// WHAT: Configurable KYC report grouping presets (Age brackets, Emotion Valence,
//     Merchandise Value Tiers, Social Group Size, Brand Placement, Brand Safety
//     Risk Tiers) with global defaults and optional per-partner overrides.
// WHY: Store atomic facts (raw integer `ageHistogram`, raw emotions, merch items,
//     group sizes, rejection reasons) and compute any sponsor/club grouping
//     dynamically at render time — zero GPU re-analysis when brackets change.

import type { Db } from 'mongodb';

export type KycGroupingDimension =
  | 'age'
  | 'emotion'
  | 'merchandise'
  | 'group_size'
  | 'brand_placement'
  | 'brand_safety';

export interface KycGroupingBucket {
  key: string;
  label: string;
  /** For numeric dimensions (`age`, `group_size`): inclusive integer bounds. */
  min?: number;
  max?: number;
  /** For birth-year anchored age presets (e.g. Generational): inclusive birth-year bounds. */
  birthYearMin?: number;
  birthYearMax?: number;
  /** For categorical dimensions (`emotion`, `merchandise`, `brand_placement`, `brand_safety`): source keys to sum. */
  sourceKeys?: string[];
}

export interface KycGroupingPreset {
  id: string;
  dimension: KycGroupingDimension;
  name: string;
  description: string;
  scope: 'global' | 'partner';
  partnerId?: string | null;
  isDefault?: boolean;
  enabled: boolean;
  buckets: KycGroupingBucket[];
  updatedAt?: string;
}

export interface EvaluatedBucketRow {
  key: string;
  label: string;
  count: number;
  sharePct: number;
}

export interface EvaluatedPresetResult {
  presetId: string;
  dimension: KycGroupingDimension;
  name: string;
  description: string;
  total: number;
  unknownCount: number;
  rows: EvaluatedBucketRow[];
  /** True when an age preset fell back from raw `ageHistogram` to coarse `ageProjection`. */
  approximate?: boolean;
}

export const KYC_GROUPINGS_COLLECTION = 'kyc_grouping_presets';

/**
 * Built-in recommended presets pre-populated for every KYC dimension.
 * Admins can customize, add, toggle, or override per partner in /admin/kyc.
 */
export const DEFAULT_KYC_GROUPING_PRESETS: readonly KycGroupingPreset[] = [
  // 1. AGE — Sponsor / IAB Media Brackets (default active sponsor preset)
  {
    id: 'age_sponsor_iab',
    dimension: 'age',
    name: 'Sponsor / IAB Media Brackets',
    description: 'Standard media-buying age brackets (<18, 18–24, 25–34, 35–44, 45–54, 55+) computed dynamically from observed integer ages.',
    scope: 'global',
    isDefault: true,
    enabled: true,
    buckets: [
      { key: 'under_18', label: '<18', min: 0, max: 17 },
      { key: '18_24', label: '18–24', min: 18, max: 24 },
      { key: '25_34', label: '25–34', min: 25, max: 34 },
      { key: '35_44', label: '35–44', min: 35, max: 44 },
      { key: '45_54', label: '45–54', min: 45, max: 54 },
      { key: '55_plus', label: '55+', min: 55, max: 120 },
    ],
  },
  // 2. AGE — Generational (Birth-Year Anchored)
  {
    id: 'age_generational',
    dimension: 'age',
    name: 'Generational (Birth-Year)',
    description: 'Date-relative generational cohorts anchored to birth years (never drifts year-over-year).',
    scope: 'global',
    isDefault: false,
    enabled: true,
    buckets: [
      { key: 'genBeta', label: 'Gen Beta (2025+)', birthYearMin: 2025, birthYearMax: 2039, sourceKeys: ['genBeta'] },
      { key: 'genAlpha', label: 'Gen Alpha (2013–2024)', birthYearMin: 2013, birthYearMax: 2024, sourceKeys: ['genAlpha'] },
      { key: 'genZ', label: 'Gen Z (1997–2012)', birthYearMin: 1997, birthYearMax: 2012, sourceKeys: ['genZ'] },
      { key: 'millennial', label: 'Millennials (1981–1996)', birthYearMin: 1981, birthYearMax: 1996, sourceKeys: ['millennial'] },
      { key: 'genX', label: 'Gen X (1965–1980)', birthYearMin: 1965, birthYearMax: 1980, sourceKeys: ['genX'] },
      { key: 'boomer', label: 'Baby Boomers (1946–1964)', birthYearMin: 1946, birthYearMax: 1964, sourceKeys: ['boomer'] },
      { key: 'silent', label: 'Silent Gen (≤1945)', birthYearMin: 1900, birthYearMax: 1945, sourceKeys: ['silent'] },
    ],
  },
  // 3. AGE — Classic Messmass 4-Bucket
  {
    id: 'age_classic_4',
    dimension: 'age',
    name: 'Classic Messmass 4-Bucket',
    description: 'Matches the 4 classic clicker variables (Gen Alpha, Gen Y/Z, Gen X, Boomer).',
    scope: 'global',
    isDefault: false,
    enabled: true,
    buckets: [
      { key: 'genAlpha', label: 'Gen Alpha (2013+)', birthYearMin: 2013, birthYearMax: 2039, sourceKeys: ['genAlpha', 'genBeta'] },
      { key: 'genYZ', label: 'Gen Y / Z (1981–2012)', birthYearMin: 1981, birthYearMax: 2012, sourceKeys: ['millennial', 'genZ'] },
      { key: 'genX', label: 'Gen X (1965–1980)', birthYearMin: 1965, birthYearMax: 1980, sourceKeys: ['genX'] },
      { key: 'boomer', label: 'Boomer (≤1964)', birthYearMin: 1900, birthYearMax: 1964, sourceKeys: ['boomer', 'silent'] },
    ],
  },
  // 4. AGE — Regulated Sponsor (Alcohol / Betting / Energy Drinks)
  {
    id: 'age_legal_regulated',
    dimension: 'age',
    name: 'Regulated Sponsor (Legal Age)',
    description: 'Compliance split for betting, alcohol, and age-restricted sponsors (<18 Minor, 18–20, 21+).',
    scope: 'global',
    isDefault: false,
    enabled: true,
    buckets: [
      { key: 'minor', label: 'Under 18 (Minor — Restricted)', min: 0, max: 17 },
      { key: 'young_adult_18_20', label: '18–20 (Legal EU/HU)', min: 18, max: 20 },
      { key: 'adult_21_plus', label: '21+ (Full Adult)', min: 21, max: 120 },
    ],
  },
  // 5. AGE — Life-Stage
  {
    id: 'age_life_stage',
    dimension: 'age',
    name: 'Life-Stage Segments',
    description: 'Consumer life-stage bands (Kids, Teens, Young Adults, Adults, Mature, Seniors).',
    scope: 'global',
    isDefault: false,
    enabled: true,
    buckets: [
      { key: 'kids', label: 'Kids (0–12)', min: 0, max: 12 },
      { key: 'teens', label: 'Teens (13–17)', min: 13, max: 17 },
      { key: 'young_adults', label: 'Young Adults (18–29)', min: 18, max: 29 },
      { key: 'adults', label: 'Adults (30–49)', min: 30, max: 49 },
      { key: 'mature', label: 'Mature (50–64)', min: 50, max: 64 },
      { key: 'seniors', label: 'Seniors (65+)', min: 65, max: 120 },
    ],
  },
  // 6. EMOTION — 3-Way Valence (Executive Sentiment)
  {
    id: 'emotion_valence_3',
    dimension: 'emotion',
    name: '3-Way Fan Sentiment (Valence)',
    description: 'Rolls up the 7 detected emotions into Positive, Neutral, and Negative for executive & sponsor readouts.',
    scope: 'global',
    isDefault: true,
    enabled: true,
    buckets: [
      { key: 'positive', label: 'Positive (Happy + Surprised)', sourceKeys: ['happy', 'surprised'] },
      { key: 'neutral', label: 'Neutral', sourceKeys: ['neutral'] },
      { key: 'negative', label: 'Negative (Sad + Angry + Fearful + Disgusted)', sourceKeys: ['sad', 'angry', 'fearful', 'disgusted'] },
    ],
  },
  // 7. MERCHANDISE — Commercial Value Tiers
  {
    id: 'merch_value_tiers',
    dimension: 'merchandise',
    name: 'Commercial Value Tiers',
    description: 'Groups detected club merchandise by retail value tier (High-Ticket Apparel, Accessories, Matchday Props, Other).',
    scope: 'global',
    isDefault: true,
    enabled: true,
    buckets: [
      { key: 'high_ticket', label: 'High-Ticket Apparel (Jersey + Kit)', sourceKeys: ['jersey', 'kit'] },
      { key: 'accessories', label: 'Mid-Ticket Accessories (Scarf + Cap)', sourceKeys: ['scarf', 'cap'] },
      { key: 'props', label: 'Matchday Props (Flag + Banner)', sourceKeys: ['flag', 'banner'] },
      { key: 'other', label: 'Other & Standalone Logos', sourceKeys: ['logo', 'other'] },
    ],
  },
  // 8. SOCIAL GROUP SIZE — Social Context
  {
    id: 'group_social_context',
    dimension: 'group_size',
    name: 'Social Group Context',
    description: 'Classifies photos by number of people together (Solo, Duo, Small Group, Crowd/Squad).',
    scope: 'global',
    isDefault: true,
    enabled: true,
    buckets: [
      { key: 'solo', label: 'Solo (1 person)', min: 1, max: 1 },
      { key: 'duo', label: 'Duo / Couple (2)', min: 2, max: 2 },
      { key: 'small_group', label: 'Small Group (3–4)', min: 3, max: 4 },
      { key: 'crowd', label: 'Squad / Crowd (5+)', min: 5, max: 500 },
    ],
  },
  // 9. BRAND PLACEMENT — Commercial Placement Categories
  {
    id: 'brand_placement_tiers',
    dimension: 'brand_placement',
    name: 'Brand Placement Categories',
    description: 'Groups commercial brand appearances by wearing surface (Apparel, Footwear, Accessories, Logos).',
    scope: 'global',
    isDefault: true,
    enabled: true,
    buckets: [
      { key: 'apparel', label: 'Apparel (Clothing)', sourceKeys: ['clothing'] },
      { key: 'footwear', label: 'Footwear (Shoes)', sourceKeys: ['shoes'] },
      { key: 'accessories', label: 'Accessories (Bag + Accessory)', sourceKeys: ['bag', 'accessory'] },
      { key: 'logos', label: 'Logos & Other', sourceKeys: ['logo', 'other'] },
    ],
  },
  // 10. BRAND SAFETY — Standard 3-Tier Risk Policy
  {
    id: 'safety_default_3tier',
    dimension: 'brand_safety',
    name: 'Standard 3-Tier Brand Safety',
    description: 'Separates Critical Reputation and Commercial/Sponsor risks from Quality/Spam rejections.',
    scope: 'global',
    isDefault: true,
    enabled: true,
    buckets: [
      { key: 'critical', label: 'Critical Reputation Risk', sourceKeys: ['offensive_gesture', 'nudity', 'hate', 'violence'] },
      { key: 'commercial', label: 'Commercial / Sponsor Risk', sourceKeys: ['competitor_brand', 'alcohol', 'drugs', 'political', 'forbidden'] },
      { key: 'quality', label: 'Quality / Operational', sourceKeys: ['poor_quality', 'spam_test', 'other', 'unspecified'] },
    ],
  },
  // 11. BRAND SAFETY — Beverage / Brewery Sponsor Policy
  {
    id: 'safety_beverage_sponsor',
    dimension: 'brand_safety',
    name: 'Beverage / Brewery Sponsor Policy',
    description: 'Treats alcohol as permitted operational/normal content while keeping competitor brands and critical risks blocked.',
    scope: 'global',
    isDefault: false,
    enabled: true,
    buckets: [
      { key: 'critical', label: 'Critical Reputation Risk', sourceKeys: ['offensive_gesture', 'nudity', 'hate', 'violence'] },
      { key: 'commercial', label: 'Commercial / Sponsor Risk (Excl. Alcohol)', sourceKeys: ['competitor_brand', 'drugs', 'political', 'forbidden'] },
      { key: 'quality', label: 'Quality / Non-Risk', sourceKeys: ['poor_quality', 'spam_test', 'other', 'alcohol', 'unspecified'] },
    ],
  },
];

const VALID_DIMENSIONS = new Set<KycGroupingDimension>([
  'age',
  'emotion',
  'merchandise',
  'group_size',
  'brand_placement',
  'brand_safety',
]);

const KEY_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;

export function validateKycGroupingPreset(
  raw: unknown,
): { ok: true; preset: KycGroupingPreset } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Preset must be an object.' };
  }
  const doc = raw as Record<string, unknown>;
  const id = typeof doc.id === 'string' ? doc.id.trim() : '';
  if (!KEY_PATTERN.test(id)) {
    return { ok: false, error: 'Preset id must be 1–64 characters of letters, digits, _ or -.' };
  }
  const dimension = doc.dimension as KycGroupingDimension;
  if (!VALID_DIMENSIONS.has(dimension)) {
    return { ok: false, error: `Invalid dimension "${String(doc.dimension)}".` };
  }
  const name = typeof doc.name === 'string' ? doc.name.trim() : '';
  if (name.length < 1 || name.length > 80) {
    return { ok: false, error: 'Preset name must be 1–80 characters.' };
  }
  const description = typeof doc.description === 'string' ? doc.description.trim().slice(0, 300) : '';
  const scope = doc.scope === 'partner' ? 'partner' : 'global';
  const partnerId = scope === 'partner' && typeof doc.partnerId === 'string' && doc.partnerId.trim()
    ? doc.partnerId.trim()
    : null;
  if (scope === 'partner' && !partnerId) {
    return { ok: false, error: 'Partner-scoped presets require a partnerId.' };
  }
  const enabled = typeof doc.enabled === 'boolean' ? doc.enabled : true;
  const isDefault = typeof doc.isDefault === 'boolean' ? doc.isDefault : false;

  if (!Array.isArray(doc.buckets) || doc.buckets.length === 0 || doc.buckets.length > 20) {
    return { ok: false, error: 'Preset must define between 1 and 20 buckets.' };
  }

  const seenKeys = new Set<string>();
  const buckets: KycGroupingBucket[] = [];
  const numericRanges: Array<{ lo: number; hi: number; label: string }> = [];

  for (const rawBucket of doc.buckets) {
    if (!rawBucket || typeof rawBucket !== 'object' || Array.isArray(rawBucket)) {
      return { ok: false, error: 'Each bucket must be an object.' };
    }
    const b = rawBucket as Record<string, unknown>;
    const key = typeof b.key === 'string' ? b.key.trim() : '';
    const label = typeof b.label === 'string' ? b.label.trim() : '';
    if (!KEY_PATTERN.test(key)) return { ok: false, error: `Invalid bucket key "${key}".` };
    if (seenKeys.has(key)) return { ok: false, error: `Duplicate bucket key "${key}".` };
    seenKeys.add(key);
    if (label.length < 1 || label.length > 80) return { ok: false, error: `Bucket "${key}" needs a label (1–80 chars).` };

    const bucket: KycGroupingBucket = { key, label };
    if (typeof b.min === 'number' && typeof b.max === 'number') {
      if (!Number.isInteger(b.min) || !Number.isInteger(b.max) || b.min < 0 || b.max < b.min || b.max > 1000) {
        return { ok: false, error: `Bucket "${label}" has invalid numeric range [${b.min}, ${b.max}].` };
      }
      bucket.min = b.min;
      bucket.max = b.max;
      numericRanges.push({ lo: b.min, hi: b.max, label });
    }
    if (typeof b.birthYearMin === 'number' && typeof b.birthYearMax === 'number') {
      if (!Number.isInteger(b.birthYearMin) || !Number.isInteger(b.birthYearMax) || b.birthYearMax < b.birthYearMin) {
        return { ok: false, error: `Bucket "${label}" has invalid birth-year range.` };
      }
      bucket.birthYearMin = b.birthYearMin;
      bucket.birthYearMax = b.birthYearMax;
    }
    if (Array.isArray(b.sourceKeys)) {
      bucket.sourceKeys = b.sourceKeys
        .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        .map((k) => k.trim());
    }
    if (
      bucket.min === undefined &&
      bucket.birthYearMin === undefined &&
      (!bucket.sourceKeys || bucket.sourceKeys.length === 0)
    ) {
      return { ok: false, error: `Bucket "${label}" must specify min/max, birthYearMin/birthYearMax, or sourceKeys.` };
    }
    buckets.push(bucket);
  }

  // Ensure numeric age/group_size ranges do not overlap
  if (numericRanges.length > 1) {
    const sorted = [...numericRanges].sort((a, b) => a.lo - b.lo);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].lo <= sorted[i - 1].hi) {
        return {
          ok: false,
          error: `Numeric ranges overlap between "${sorted[i - 1].label}" and "${sorted[i].label}".`,
        };
      }
    }
  }

  return {
    ok: true,
    preset: {
      id,
      dimension,
      name,
      description,
      scope,
      partnerId,
      isDefault,
      enabled,
      buckets,
    },
  };
}

/**
 * Load effective presets (built-in defaults merged with DB global presets and
 * optional partner overrides). Partner presets override global ones with the same `id`.
 */
export async function loadKycGroupingPresets(db: Db, partnerId?: string | null): Promise<KycGroupingPreset[]> {
  const byId = new Map<string, KycGroupingPreset>();
  for (const preset of DEFAULT_KYC_GROUPING_PRESETS) {
    byId.set(preset.id, { ...preset, buckets: preset.buckets.map((b) => ({ ...b })) });
  }

  try {
    const filter = partnerId
      ? { $or: [{ scope: 'global' }, { scope: 'partner', partnerId: String(partnerId) }] }
      : { scope: 'global' };
    const stored = await db.collection(KYC_GROUPINGS_COLLECTION).find(filter, { projection: { _id: 0 } }).toArray();
    // Apply global overrides first, then partner overrides so partner always wins
    for (const scope of ['global', 'partner'] as const) {
      for (const raw of stored) {
        if ((raw.scope || 'global') !== scope) continue;
        const parsed = validateKycGroupingPreset(raw);
        if (parsed.ok) {
          byId.set(parsed.preset.id, {
            ...parsed.preset,
            updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
          });
        }
      }
    }
  } catch {
    // Never fail a report read if DB config is unavailable
  }

  return [...byId.values()];
}

function asCountMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k] = Math.round(v);
    }
  }
  return out;
}

/**
 * Dynamically evaluate a KYC grouping preset against an event's AI summary.
 */
export function evaluateKycGroupingPreset(
  preset: KycGroupingPreset,
  summary: Record<string, unknown>,
  asOfYear = new Date().getFullYear(),
): EvaluatedPresetResult {
  const counts = new Map<string, number>(preset.buckets.map((b) => [b.key, 0]));
  let unknownCount = 0;
  let approximate = false;

  if (preset.dimension === 'age') {
    const ageHist = asCountMap(summary.ageHistogram);
    const hasHistogram = Object.keys(ageHist).some((k) => k !== 'unknown' && Number.isInteger(Number(k)));

    if (hasHistogram) {
      for (const [ageStr, n] of Object.entries(ageHist)) {
        if (ageStr === 'unknown') {
          unknownCount += n;
          continue;
        }
        const age = Number(ageStr);
        if (!Number.isInteger(age) || age < 0 || age > 120) {
          unknownCount += n;
          continue;
        }
        const birthYear = asOfYear - age;
        let matched = false;
        for (const bucket of preset.buckets) {
          if (bucket.min !== undefined && bucket.max !== undefined) {
            if (age >= bucket.min && age <= bucket.max) {
              counts.set(bucket.key, (counts.get(bucket.key) || 0) + n);
              matched = true;
              break;
            }
          } else if (bucket.birthYearMin !== undefined && bucket.birthYearMax !== undefined) {
            if (birthYear >= bucket.birthYearMin && birthYear <= bucket.birthYearMax) {
              counts.set(bucket.key, (counts.get(bucket.key) || 0) + n);
              matched = true;
              break;
            }
          }
        }
        if (!matched) unknownCount += n;
      }
    } else {
      // Fallback for legacy summaries that only have `ageProjection` generational keys
      const ageProj = asCountMap(summary.ageProjection);
      unknownCount = ageProj.unknown || 0;
      const usesSourceKeys = preset.buckets.some((b) => b.sourceKeys && b.sourceKeys.length > 0);
      if (usesSourceKeys) {
        for (const bucket of preset.buckets) {
          let sum = 0;
          for (const key of bucket.sourceKeys || []) sum += ageProj[key] || 0;
          counts.set(bucket.key, sum);
        }
      } else {
        approximate = true;
      }
    }
  } else {
    let sourceMap: Record<string, number> = {};
    if (preset.dimension === 'emotion') sourceMap = asCountMap(summary.emotionProjection);
    else if (preset.dimension === 'merchandise') sourceMap = asCountMap(summary.merchandiseCounts);
    else if (preset.dimension === 'group_size') sourceMap = asCountMap(summary.uploadGroupSizes);
    else if (preset.dimension === 'brand_placement') sourceMap = asCountMap(summary.brandAppearanceTypes);
    else if (preset.dimension === 'brand_safety') {
      const bs = summary.brandSafety as Record<string, unknown> | undefined;
      sourceMap = asCountMap(bs?.reasonCounts);
    }

    if (preset.dimension === 'group_size') {
      for (const [sizeStr, n] of Object.entries(sourceMap)) {
        const sz = Number(sizeStr);
        if (!Number.isInteger(sz) || sz < 1) {
          unknownCount += n;
          continue;
        }
        let matched = false;
        for (const bucket of preset.buckets) {
          if (bucket.min !== undefined && bucket.max !== undefined && sz >= bucket.min && sz <= bucket.max) {
            counts.set(bucket.key, (counts.get(bucket.key) || 0) + n);
            matched = true;
            break;
          }
        }
        if (!matched) unknownCount += n;
      }
    } else {
      unknownCount = sourceMap.unknown || 0;
      for (const bucket of preset.buckets) {
        let sum = 0;
        for (const key of bucket.sourceKeys || []) sum += sourceMap[key] || 0;
        counts.set(bucket.key, sum);
      }
    }
  }

  const total = [...counts.values()].reduce((s, n) => s + n, 0);
  const rows: EvaluatedBucketRow[] = preset.buckets.map((bucket) => {
    const count = counts.get(bucket.key) || 0;
    return {
      key: bucket.key,
      label: bucket.label,
      count,
      sharePct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0,
    };
  });

  return {
    presetId: preset.id,
    dimension: preset.dimension,
    name: preset.name,
    description: preset.description,
    total,
    unknownCount,
    rows,
    ...(approximate ? { approximate: true } : {}),
  };
}
