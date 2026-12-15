// lib/brandSafetyAnalytics.ts
// WHAT: Pure Brand & Club Reputation Protection metrics and 3-cohort (`approved`,
//     `rejected`, `all`) flat report stat derivation from per-photo AI results.
// WHY: Rejected photos that carry valid opt-in consent (`rejectedWithConsent`)
//     are analysed by Fanmass alongside approved photos. Separating reputation-
//     critical and sponsor-commercial rejections from blurry/spam operational
//     rejections gives sponsors and clubs accurate, observed (zero synthetic)
//     Brand & Club Safety KPIs without inflating threat counts.

export type VettingStatus = 'approved' | 'rejected';
export type RiskTier = 'critical' | 'commercial' | 'quality' | 'clean';

export const CRITICAL_REPUTATION_REASONS = new Set([
  'offensive_gesture',
  'nudity',
  'hate',
  'violence',
]);

export const CRITICAL_AI_FLAGS = new Set([
  'nudity',
  'sexualContent',
  'middleFinger',
  'hateSymbols',
  'hateWords',
  'violence',
  'weapons',
]);

export const COMMERCIAL_RISK_REASONS = new Set([
  'competitor_brand',
  'alcohol',
  'drugs',
  'political',
  'forbidden',
]);

export const COMMERCIAL_AI_FLAGS = new Set([
  'alcohol',
  'drugs',
]);

export const QUALITY_REASONS = new Set([
  'poor_quality',
  'spam_test',
  'other',
]);

export interface EntityProtectionRow {
  name: string;
  approved: number;
  interceptedUnsafe: number;
  interceptedQuality: number;
  protectedPct: number;
}

export interface BrandSafetySummary {
  totalAnalysed: number;
  approvedPhotos: number;
  rejectedPhotos: number;
  publishedSafePhotos: number;
  publishedFlaggedPhotos: number;
  publishedSafetyPct: number;
  reputationThreatsIntercepted: number;
  reputationThreatsTotal: number;
  threatInterceptionPct: number | null;
  riskTiers: {
    critical: number;
    commercial: number;
    quality: number;
  };
  reasonCounts: Record<string, number>;
  brandProtection: EntityProtectionRow[];
  clubProtection: EntityProtectionRow[];
  competitorIntercepts: {
    photos: number;
    brands: Array<{ name: string; count: number }>;
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function normalizeVettingStatus(raw: unknown): VettingStatus {
  if (typeof raw === 'string' && raw.trim().toLowerCase() === 'rejected') {
    return 'rejected';
  }
  return 'approved';
}

export function normalizeRejectReasons(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const key = item.trim().toLowerCase();
    if (!key || key.length > 64 || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function extractAiModerationFlags(photo: Record<string, unknown>): { flagged: boolean; flags: string[] } {
  const summary = asRecord(photo.summary);
  const moderation = asRecord(summary?.moderation);
  const rawFlags = Array.isArray(moderation?.flags) ? moderation.flags : [];
  const flags = rawFlags
    .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
    .map((f) => f.trim());
  const flagged = moderation?.flagged === true || flags.length > 0;
  return { flagged, flags };
}

function extractMentionNames(photo: Record<string, unknown>, field: 'brandMentions' | 'clubMentions'): string[] {
  const summary = asRecord(photo.summary);
  const raw = summary?.[field];
  if (!Array.isArray(raw)) return [];
  const names = new Set<string>();
  for (const item of raw) {
    const row = asRecord(item);
    const name = typeof row?.name === 'string' ? row.name.trim() : typeof row?.brand === 'string' ? row.brand.trim() : typeof row?.club === 'string' ? row.club.trim() : '';
    if (name) names.add(name);
  }
  return [...names];
}

export function classifyPhotoRiskTier(photo: Record<string, unknown>): RiskTier {
  const status = normalizeVettingStatus(photo.vettingStatus);
  const reasons = normalizeRejectReasons(photo.rejectReasons);
  const { flagged, flags } = extractAiModerationFlags(photo);

  if (reasons.some((r) => CRITICAL_REPUTATION_REASONS.has(r)) || flags.some((f) => CRITICAL_AI_FLAGS.has(f))) {
    return 'critical';
  }
  if (reasons.some((r) => COMMERCIAL_RISK_REASONS.has(r)) || flags.some((f) => COMMERCIAL_AI_FLAGS.has(f))) {
    return 'commercial';
  }
  if (flagged) {
    // AI flagged moderation without a specific category -> treat as critical safety signal
    return 'critical';
  }
  if (status === 'rejected') {
    return 'quality';
  }
  return 'clean';
}

function roundPct(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 1000) / 10;
}

/**
 * Compute Brand & Club Reputation Protection KPIs across all analysed photos
 * (both approved and rejectedWithConsent).
 */
export function computeBrandSafetySummary(photos: Array<Record<string, unknown>>): BrandSafetySummary {
  let approvedPhotos = 0;
  let rejectedPhotos = 0;
  let publishedSafePhotos = 0;
  let publishedFlaggedPhotos = 0;
  let reputationThreatsIntercepted = 0;
  let reputationThreatsTotal = 0;

  const riskTiers = { critical: 0, commercial: 0, quality: 0 };
  const reasonCounts: Record<string, number> = {};

  type EntityAcc = { name: string; approved: number; interceptedUnsafe: number; interceptedQuality: number };
  const brandMap = new Map<string, EntityAcc>();
  const clubMap = new Map<string, EntityAcc>();
  let competitorPhotos = 0;
  const competitorBrands = new Map<string, { name: string; count: number }>();

  const touchEntity = (map: Map<string, EntityAcc>, name: string): EntityAcc => {
    const key = name.toLowerCase();
    let acc = map.get(key);
    if (!acc) {
      acc = { name, approved: 0, interceptedUnsafe: 0, interceptedQuality: 0 };
      map.set(key, acc);
    }
    return acc;
  };

  for (const photo of photos) {
    const status = normalizeVettingStatus(photo.vettingStatus);
    const reasons = normalizeRejectReasons(photo.rejectReasons);
    const tier = classifyPhotoRiskTier(photo);
    const isReputationThreat = tier === 'critical' || tier === 'commercial';

    const brands = extractMentionNames(photo, 'brandMentions');
    const clubs = extractMentionNames(photo, 'clubMentions');

    if (status === 'approved') {
      approvedPhotos++;
      if (isReputationThreat) {
        publishedFlaggedPhotos++;
        reputationThreatsTotal++;
      } else {
        publishedSafePhotos++;
      }
      for (const b of brands) touchEntity(brandMap, b).approved++;
      for (const c of clubs) touchEntity(clubMap, c).approved++;
    } else {
      rejectedPhotos++;
      if (tier === 'critical') riskTiers.critical++;
      else if (tier === 'commercial') riskTiers.commercial++;
      else riskTiers.quality++;

      if (isReputationThreat) {
        reputationThreatsIntercepted++;
        reputationThreatsTotal++;
      }

      if (reasons.length > 0) {
        for (const r of reasons) {
          reasonCounts[r] = (reasonCounts[r] || 0) + 1;
        }
      } else if (tier === 'quality') {
        reasonCounts.unspecified = (reasonCounts.unspecified || 0) + 1;
      }

      if (reasons.includes('competitor_brand')) {
        competitorPhotos++;
        for (const b of brands) {
          const key = b.toLowerCase();
          const prev = competitorBrands.get(key);
          if (prev) prev.count++;
          else competitorBrands.set(key, { name: b, count: 1 });
        }
      }

      for (const b of brands) {
        const acc = touchEntity(brandMap, b);
        if (isReputationThreat) acc.interceptedUnsafe++;
        else acc.interceptedQuality++;
      }
      for (const c of clubs) {
        const acc = touchEntity(clubMap, c);
        if (isReputationThreat) acc.interceptedUnsafe++;
        else acc.interceptedQuality++;
      }
    }
  }

  const finalizeEntities = (map: Map<string, EntityAcc>): EntityProtectionRow[] =>
    [...map.values()]
      .filter((e) => e.interceptedUnsafe > 0 || e.interceptedQuality > 0 || e.approved > 0)
      .map((e) => ({
        name: e.name,
        approved: e.approved,
        interceptedUnsafe: e.interceptedUnsafe,
        interceptedQuality: e.interceptedQuality,
        protectedPct: roundPct(e.interceptedUnsafe, e.approved + e.interceptedUnsafe),
      }))
      .sort(
        (a, b) =>
          b.interceptedUnsafe - a.interceptedUnsafe ||
          b.approved - a.approved ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 50);

  return {
    totalAnalysed: approvedPhotos + rejectedPhotos,
    approvedPhotos,
    rejectedPhotos,
    publishedSafePhotos,
    publishedFlaggedPhotos,
    publishedSafetyPct: approvedPhotos > 0 ? roundPct(publishedSafePhotos, approvedPhotos) : 100,
    reputationThreatsIntercepted,
    reputationThreatsTotal,
    threatInterceptionPct:
      reputationThreatsTotal > 0 ? roundPct(reputationThreatsIntercepted, reputationThreatsTotal) : null,
    riskTiers,
    reasonCounts,
    brandProtection: finalizeEntities(brandMap),
    clubProtection: finalizeEntities(clubMap),
    competitorIntercepts: {
      photos: competitorPhotos,
      brands: [...competitorBrands.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 25),
    },
  };
}

/**
 * Derive additive flat report stats for Brand Safety and Rejected/All cohorts
 * (stored on `project.stats` alongside existing `fanmass*` variables).
 */
export function deriveBrandSafetyReportStats(
  brandSafety: BrandSafetySummary,
  cohorts?: {
    rejected?: Record<string, unknown>;
    all?: Record<string, unknown>;
  },
): Record<string, number> {
  const result: Record<string, number> = {
    fanmassBrandSafetyPublishedPct: brandSafety.publishedSafetyPct,
    fanmassBrandSafetyInterceptedCount: brandSafety.reputationThreatsIntercepted,
    fanmassBrandSafetyCriticalCount: brandSafety.riskTiers.critical,
    fanmassBrandSafetyCommercialCount: brandSafety.riskTiers.commercial,
    fanmassBrandSafetyQualityRejectedCount: brandSafety.riskTiers.quality,
    fanmassBrandSafetyBrandIncidentsProtected: brandSafety.brandProtection.reduce((sum, b) => sum + b.interceptedUnsafe, 0),
    fanmassBrandSafetyClubIncidentsProtected: brandSafety.clubProtection.reduce((sum, c) => sum + c.interceptedUnsafe, 0),
    fanmassBrandSafetyCompetitorBlockedCount: brandSafety.competitorIntercepts.photos,
    fanmassRejectedPhotosCount: brandSafety.rejectedPhotos,
    fanmassAllPhotosCount: brandSafety.totalAnalysed,
  };
  if (brandSafety.threatInterceptionPct !== null) {
    result.fanmassBrandSafetyThreatInterceptionPct = brandSafety.threatInterceptionPct;
  }

  const rejPeople = Number((asRecord(cohorts?.rejected?.peopleCounts)?.measured) ?? 0);
  const allPeople = Number((asRecord(cohorts?.all?.peopleCounts)?.measured) ?? 0);
  if (Number.isFinite(rejPeople) && rejPeople >= 0) result.fanmassRejectedPeopleDetections = Math.round(rejPeople);
  if (Number.isFinite(allPeople) && allPeople >= 0) result.fanmassAllPeopleDetections = Math.round(allPeople);

  return result;
}
