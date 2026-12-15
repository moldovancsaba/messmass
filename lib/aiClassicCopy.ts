// lib/aiClassicCopy.ts
// WHAT: Data-driven mapping, dry-run preview, validation, and undo planning for
//     copying combined AI photo report results into classic event `stats.*`.
// WHY: Editors need a reliable, mechanical way to fill classic clicker/report
//     variables from AI analysis results without manually re-entering them,
//     while ALWAYS asking on non-zero conflicts and NEVER touching unrelated
//     data sources (QR scans, Bitly, social visits, attendance, prices,
//     report texts/images, or raw fanmass*/camera_* namespaces).
// HOW: Pure domain logic with a hard server-side denylist + allowlist of
//     explicit mapping rules (defaulting to the 12 canonical Demographics &
//     Merchandise fields, optionally overridden via `ai_classic_mapping_config`).

import type { Db } from 'mongodb';
import { countableNumber, isWritableEventStatKey } from './eventSaveRules';

export type AiMappingCategory = 'gender' | 'age' | 'merchandise' | 'location';

export interface AiToClassicMappingRule {
  id: string;
  targetVar: string;
  category: AiMappingCategory;
  label: string;
  sourcePaths: string[];
  enabled: boolean;
  description: string;
}

export interface AiCopyFieldDiff {
  id: string;
  targetVar: string;
  category: AiMappingCategory;
  label: string;
  description: string;
  currentValue: number;
  aiValue: number;
  breakdown: Record<string, number>;
  status: 'conflict' | 'ready' | 'unchanged';
}

export interface AiCopyPreviewResult {
  conflicts: AiCopyFieldDiff[];
  readyToFill: AiCopyFieldDiff[];
  unchanged: AiCopyFieldDiff[];
}

export interface AiCopySelectionInput {
  targetVar: string;
  value: number;
  expectedCurrent: number;
}

export interface LastAiCopyRecord {
  copiedAt: string;
  aiSnapshotAt: string | null;
  actorType: 'admin' | 'edit_grant';
  photoCount: number;
  changes: Record<string, { previous: number; applied: number }>;
}

/**
 * Exact variable names and prefixes that may NEVER be targeted by AI-to-Classic copy.
 * Enforced server-side regardless of any DB mapping config.
 */
const PROTECTED_EXACT_VARS = new Set<string>([
  // QR & short-link tracking (lib/cameraLinkStats.ts)
  'visitQrCode',
  'visitShortUrl',
  'qrscanAndroid',
  'qrscanIphone',
  // Social & web visits
  'visitWeb',
  'visitFacebook',
  'visitInstagram',
  'visitYoutube',
  'visitTiktok',
  'visitX',
  'visitTrustpilot',
  'socialVisit',
  // Unobserved photo source splits (Zero Synthetic Data Rule)
  'remoteImages',
  'hostessImages',
  'selfies',
  'approvedImages',
  'rejectedImages',
  'allImages',
  'remoteFans',
  'totalFans',
  // Event metadata & attendance
  'eventAttendees',
  'eventTicketPurchases',
  'eventResultHome',
  'eventResultVisitor',
  'eventValuePropositionVisited',
  'eventValuePropositionPurchases',
  'stadiumCapacity',
  // Pricing
  'jerseyPrice',
  'scarfPrice',
  'flagsPrice',
  'capPrice',
  'otherPrice',
]);

const PROTECTED_PREFIXES = [
  'fanmass',
  'camera_',
  'bitly',
  'vent',
  'visit',
  'qrscan',
  'reportText',
  'reportImage',
] as const;

export function isProtectedNonAiTarget(key: string): boolean {
  if (!isWritableEventStatKey(key)) return true;
  if (PROTECTED_EXACT_VARS.has(key)) return true;
  if (key.endsWith('Price')) return true;
  return PROTECTED_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * Canonical v1 mapping rules (Demographics & Merchandise only).
 * Approved decisions:
 * - genBeta folds into genAlpha; silent folds into boomer
 * - kit folds into jersey; banner folds into flags; logo folds into other
 * - baseballCap reads merchandiseCounts.cap (branded merch caps), not generic accessoryProjection.withCap
 * - merched reads fansWithMerch (distinct people wearing merch)
 */
export const DEFAULT_AI_TO_CLASSIC_MAPPINGS: readonly AiToClassicMappingRule[] = [
  // Demographics — Gender
  {
    id: 'gender_female',
    targetVar: 'female',
    category: 'gender',
    label: 'Female',
    sourcePaths: ['genderProjection.female'],
    enabled: true,
    description: 'AI-detected female people across analysed photos.',
  },
  {
    id: 'gender_male',
    targetVar: 'male',
    category: 'gender',
    label: 'Male',
    sourcePaths: ['genderProjection.male'],
    enabled: true,
    description: 'AI-detected male people across analysed photos.',
  },
  // Demographics — Age
  {
    id: 'age_gen_alpha',
    targetVar: 'genAlpha',
    category: 'age',
    label: 'Gen Alpha',
    sourcePaths: ['ageProjection.genAlpha', 'ageProjection.genBeta'],
    enabled: true,
    description: 'Gen Alpha + Gen Beta (2013+).',
  },
  {
    id: 'age_gen_yz',
    targetVar: 'genYZ',
    category: 'age',
    label: 'Gen Y / Z',
    sourcePaths: ['ageProjection.millennial', 'ageProjection.genZ'],
    enabled: true,
    description: 'Millennials (Gen Y) + Gen Z (1981–2012).',
  },
  {
    id: 'age_gen_x',
    targetVar: 'genX',
    category: 'age',
    label: 'Gen X',
    sourcePaths: ['ageProjection.genX'],
    enabled: true,
    description: 'Generation X (1965–1980).',
  },
  {
    id: 'age_boomer',
    targetVar: 'boomer',
    category: 'age',
    label: 'Boomer',
    sourcePaths: ['ageProjection.boomer', 'ageProjection.silent'],
    enabled: true,
    description: 'Baby Boomers + Silent Generation (pre-1965).',
  },
  // Merchandise
  {
    id: 'merch_merched',
    targetVar: 'merched',
    category: 'merchandise',
    label: 'Merched Fans',
    sourcePaths: ['fansWithMerch'],
    enabled: true,
    description: 'People wearing at least one merchandise item.',
  },
  {
    id: 'merch_jersey',
    targetVar: 'jersey',
    category: 'merchandise',
    label: 'Jersey',
    sourcePaths: ['merchandiseCounts.jersey', 'merchandiseCounts.kit'],
    enabled: true,
    description: 'Jerseys + full kits detected.',
  },
  {
    id: 'merch_scarf',
    targetVar: 'scarf',
    category: 'merchandise',
    label: 'Scarf',
    sourcePaths: ['merchandiseCounts.scarf'],
    enabled: true,
    description: 'Scarves detected.',
  },
  {
    id: 'merch_flags',
    targetVar: 'flags',
    category: 'merchandise',
    label: 'Flags',
    sourcePaths: ['merchandiseCounts.flag', 'merchandiseCounts.banner'],
    enabled: true,
    description: 'Flags + banners detected.',
  },
  {
    id: 'merch_baseball_cap',
    targetVar: 'baseballCap',
    category: 'merchandise',
    label: 'Baseball Cap',
    sourcePaths: ['merchandiseCounts.cap'],
    enabled: true,
    description: 'Club/merchandise caps detected.',
  },
  {
    id: 'merch_other',
    targetVar: 'other',
    category: 'merchandise',
    label: 'Other Merch',
    sourcePaths: ['merchandiseCounts.other', 'merchandiseCounts.logo'],
    enabled: true,
    description: 'Other merchandise items + standalone logos.',
  },
  // Visual Location Context (populated ONLY when Fanmass scene_context has observed counts > 0)
  {
    id: 'loc_stadium',
    targetVar: 'stadium',
    category: 'location',
    label: 'Stadium (Visual Scene)',
    sourcePaths: ['sceneContext.stadium'],
    enabled: true,
    description: 'Photos visually classified inside stadium stands/bowl.',
  },
  {
    id: 'loc_outdoor',
    targetVar: 'outdoor',
    category: 'location',
    label: 'Outdoor (Visual Scene)',
    sourcePaths: ['sceneContext.outdoor'],
    enabled: true,
    description: 'Photos visually classified in outdoor fanzones or streets.',
  },
  {
    id: 'loc_indoor',
    targetVar: 'indoor',
    category: 'location',
    label: 'Indoor (Visual Scene)',
    sourcePaths: ['sceneContext.indoor'],
    enabled: true,
    description: 'Photos visually classified in indoor arenas, halls, or concourses.',
  },
];

export const AI_CLASSIC_MAPPING_COLLECTION = 'ai_classic_mapping_config';

function isValidRule(raw: unknown): raw is AiToClassicMappingRule {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' && r.id.trim().length > 0 &&
    typeof r.targetVar === 'string' && !isProtectedNonAiTarget(r.targetVar) &&
    (r.category === 'gender' || r.category === 'age' || r.category === 'merchandise' || r.category === 'location') &&
    typeof r.label === 'string' && r.label.trim().length > 0 &&
    Array.isArray(r.sourcePaths) && r.sourcePaths.length > 0 &&
    r.sourcePaths.every((p) => typeof p === 'string' && p.trim().length > 0) &&
    typeof r.enabled === 'boolean' &&
    typeof r.description === 'string'
  );
}

/**
 * Load mapping rules from `ai_classic_mapping_config` (`_id: 'default'`), falling back
 * to `DEFAULT_AI_TO_CLASSIC_MAPPINGS`. Always filters through `isProtectedNonAiTarget`.
 */
export async function loadAiToClassicMappings(db: Db): Promise<AiToClassicMappingRule[]> {
  try {
    const doc = await db.collection(AI_CLASSIC_MAPPING_COLLECTION).findOne({ _id: 'default' as never });
    const rules = (doc as { rules?: unknown } | null)?.rules;
    if (Array.isArray(rules)) {
      const valid = rules.filter(isValidRule);
      if (valid.length > 0) return valid;
    }
  } catch {
    // Fall back safely to built-in defaults
  }
  return DEFAULT_AI_TO_CLASSIC_MAPPINGS.map((rule) => ({ ...rule, sourcePaths: [...rule.sourcePaths] }));
}

function readDottedNumber(root: Record<string, unknown>, path: string): number {
  let cursor: unknown = root;
  for (const part of path.split('.')) {
    if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) return 0;
    cursor = (cursor as Record<string, unknown>)[part];
  }
  if (typeof cursor === 'number' && Number.isFinite(cursor) && cursor > 0) {
    return Math.round(cursor);
  }
  return 0;
}

export function resolveAiSummaryValue(
  summary: Record<string, unknown>,
  sourcePaths: readonly string[],
): { value: number; breakdown: Record<string, number> } {
  let total = 0;
  const breakdown: Record<string, number> = {};
  for (const path of sourcePaths) {
    const n = readDottedNumber(summary, path);
    const shortKey = path.includes('.') ? path.split('.').slice(1).join('.') : path;
    breakdown[shortKey] = n;
    total += n;
  }
  return { value: total, breakdown };
}

/**
 * Pure dry-run diff between current classic `project.stats` and the combined AI summary.
 */
export function computeAiCopyPreview(
  currentStats: Record<string, unknown>,
  summary: Record<string, unknown>,
  rules: readonly AiToClassicMappingRule[] = DEFAULT_AI_TO_CLASSIC_MAPPINGS,
): AiCopyPreviewResult {
  const conflicts: AiCopyFieldDiff[] = [];
  const readyToFill: AiCopyFieldDiff[] = [];
  const unchanged: AiCopyFieldDiff[] = [];

  for (const rule of rules) {
    if (!rule.enabled || isProtectedNonAiTarget(rule.targetVar)) continue;
    const currentValue = Math.max(0, Math.round(countableNumber(currentStats[rule.targetVar])));
    const { value: aiValue, breakdown } = resolveAiSummaryValue(summary, rule.sourcePaths);

    let status: AiCopyFieldDiff['status'];
    if (currentValue === aiValue) {
      status = 'unchanged';
    } else if (currentValue > 0) {
      status = 'conflict';
    } else {
      status = 'ready';
    }

    const diff: AiCopyFieldDiff = {
      id: rule.id,
      targetVar: rule.targetVar,
      category: rule.category,
      label: rule.label,
      description: rule.description,
      currentValue,
      aiValue,
      breakdown,
      status,
    };

    if (status === 'conflict') conflicts.push(diff);
    else if (status === 'ready') readyToFill.push(diff);
    else unchanged.push(diff);
  }

  return { conflicts, readyToFill, unchanged };
}

export type ValidatedApplyResult =
  | {
      ok: true;
      changes: Record<string, { previous: number; applied: number }>;
    }
  | {
      ok: false;
      status: 400 | 409;
      code: 'INVALID_SELECTION' | 'PROTECTED_FIELD' | 'STALE_DATA';
      error: string;
      staleFields?: Array<{ targetVar: string; expectedCurrent: number; actualCurrent: number; actualAiValue: number }>;
    };

/**
 * Validate a client's apply selections against the live DB stats, live AI summary,
 * allowlist, and protected-field denylist. Detects concurrent edits (`409 STALE_DATA`).
 */
export function validateAiCopySelections(
  selections: unknown,
  currentStats: Record<string, unknown>,
  summary: Record<string, unknown>,
  rules: readonly AiToClassicMappingRule[],
): ValidatedApplyResult {
  if (!Array.isArray(selections) || selections.length === 0) {
    return { ok: false, status: 400, code: 'INVALID_SELECTION', error: 'Select at least one field to copy.' };
  }
  if (selections.length > rules.length) {
    return { ok: false, status: 400, code: 'INVALID_SELECTION', error: 'Too many fields in selection.' };
  }

  const ruleByTarget = new Map<string, AiToClassicMappingRule>();
  for (const rule of rules) {
    if (rule.enabled && !isProtectedNonAiTarget(rule.targetVar)) {
      ruleByTarget.set(rule.targetVar, rule);
    }
  }

  const seen = new Set<string>();
  const staleFields: Array<{ targetVar: string; expectedCurrent: number; actualCurrent: number; actualAiValue: number }> = [];
  const changes: Record<string, { previous: number; applied: number }> = {};

  for (const raw of selections) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, status: 400, code: 'INVALID_SELECTION', error: 'Each selection must be an object.' };
    }
    const item = raw as Record<string, unknown>;
    const targetVar = typeof item.targetVar === 'string' ? item.targetVar : '';
    if (!targetVar || isProtectedNonAiTarget(targetVar)) {
      return {
        ok: false,
        status: 400,
        code: 'PROTECTED_FIELD',
        error: `Field "${targetVar || '(empty)'}" cannot be modified by AI copy.`,
      };
    }
    const rule = ruleByTarget.get(targetVar);
    if (!rule) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SELECTION',
        error: `Field "${targetVar}" is not an enabled AI copy target.`,
      };
    }
    if (seen.has(targetVar)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SELECTION',
        error: `Duplicate target field "${targetVar}".`,
      };
    }
    seen.add(targetVar);

    const value = item.value;
    const expectedCurrent = item.expectedCurrent;
    if (
      typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000_000 ||
      typeof expectedCurrent !== 'number' || !Number.isInteger(expectedCurrent) || expectedCurrent < 0 || expectedCurrent > 1_000_000_000
    ) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_SELECTION',
        error: `Values for "${targetVar}" must be non-negative whole numbers.`,
      };
    }

    const actualCurrent = Math.max(0, Math.round(countableNumber(currentStats[targetVar])));
    const { value: actualAiValue } = resolveAiSummaryValue(summary, rule.sourcePaths);

    if (actualCurrent !== expectedCurrent || actualAiValue !== value) {
      staleFields.push({ targetVar, expectedCurrent, actualCurrent, actualAiValue });
      continue;
    }

    if (actualCurrent !== actualAiValue) {
      changes[targetVar] = { previous: actualCurrent, applied: actualAiValue };
    }
  }

  if (staleFields.length > 0) {
    return {
      ok: false,
      status: 409,
      code: 'STALE_DATA',
      error: 'Some values changed while this dialog was open. Review the updated numbers and apply again.',
      staleFields,
    };
  }

  return { ok: true, changes };
}

export interface UndoPlan {
  toRestore: Record<string, number>;
  skipped: Array<{ targetVar: string; current: number; applied: number }>;
}

/**
 * Plan a safe rollback of `lastAiCopy`: restores only fields that still hold
 * the exact value written by `lastAiCopy`, never clobbering subsequent manual edits.
 */
export function buildAiCopyUndoPlan(
  currentStats: Record<string, unknown>,
  lastAiCopy: LastAiCopyRecord | null | undefined,
): UndoPlan {
  const toRestore: Record<string, number> = {};
  const skipped: Array<{ targetVar: string; current: number; applied: number }> = [];
  if (!lastAiCopy?.changes || typeof lastAiCopy.changes !== 'object') {
    return { toRestore, skipped };
  }

  for (const [targetVar, entry] of Object.entries(lastAiCopy.changes)) {
    if (isProtectedNonAiTarget(targetVar)) continue;
    if (!entry || typeof entry.previous !== 'number' || typeof entry.applied !== 'number') continue;
    const current = Math.max(0, Math.round(countableNumber(currentStats[targetVar])));
    if (current === entry.applied) {
      toRestore[targetVar] = Math.max(0, Math.round(entry.previous));
    } else {
      skipped.push({ targetVar, current, applied: entry.applied });
    }
  }

  return { toRestore, skipped };
}
