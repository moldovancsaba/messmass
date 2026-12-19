// lib/unifiedCalculations.ts
// WHAT: Single shared calculation module for all core report figures.
// WHY: Data refactor Step 5 (PLAN.md Section C) — submitted photos, fans,
//     stadium occupancy, opt-in rate, approval rate, euro media value, and
//     gender share were previously computed differently across classic reports,
//     Fanmass reports, Sponsorship Hub, and admin analytics. One function per
//     figure guarantees every report speaks the same truth.

import { AD_MODEL_CONSTANTS, MEDIA_VALUE_NOTE } from './adModel';
import { countedOnce, isAdditiveStat, submittedPhotos } from './eventTotals';
import { withOptInParts } from './organizationReportMetrics';
import { fansCounted, toFiniteNumber } from './totalFans';
import { per100Attendees } from './attendanceRate';
import { readEventFigures } from './figureRegister';

export {
  submittedPhotos,
  fansCounted,
  per100Attendees,
  countedOnce,
  isAdditiveStat,
  MEDIA_VALUE_NOTE,
};

function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Stadium occupancy % = (attendance / capacity) * 100.
 * Returns null when either input is missing or non-positive (never invents full house).
 */
export function calculateStadiumOccupancy(
  attendance: unknown,
  capacity: unknown
): number | null {
  const att = toFiniteNumber(attendance);
  const cap = toFiniteNumber(capacity);
  if (att === null || att <= 0 || cap === null || cap <= 0) return null;
  return roundPct((att / cap) * 100);
}

/**
 * Honest opt-in rate % = (optIns / registered) * 100.
 * Returns null when registered <= 0 or when stored counts disagree (optIns > registered).
 */
export function calculateOptInRate(
  optIns: unknown,
  registered: unknown
): number | null {
  const opt = toFiniteNumber(optIns);
  const reg = toFiniteNumber(registered);
  if (opt === null || opt < 0 || reg === null || reg <= 0) return null;
  if (opt > reg) return null;
  return roundPct((opt / reg) * 100);
}

/**
 * Honest photo approval rate % = (approved / submitted) * 100.
 * Uses `submittedPhotos(stats)` when a stats object is passed, or an explicit denominator.
 * Returns null when submitted <= 0 or when approved > submitted.
 */
export function calculateApprovalRate(
  approved: unknown,
  submittedOrStats: unknown
): number | null {
  const app = toFiniteNumber(approved);
  const total =
    submittedOrStats && typeof submittedOrStats === 'object'
      ? submittedPhotos(submittedOrStats as Record<string, unknown>)
      : toFiniteNumber(submittedOrStats);
  if (app === null || app < 0 || total === null || total <= 0) return null;
  if (app > total) return null;
  return roundPct((app / total) * 100);
}

/**
 * Gender share % over counted fans (female + male).
 * Returns null when no gender count was recorded.
 */
export function calculateGenderShare(
  female: unknown,
  male: unknown
): { femalePct: number; malePct: number; total: number } | null {
  const f = Math.max(0, toFiniteNumber(female) ?? 0);
  const m = Math.max(0, toFiniteNumber(male) ?? 0);
  const total = f + m;
  if (total <= 0) return null;
  const femalePct = roundPct((f / total) * 100);
  const malePct = roundPct(100 - femalePct);
  return { femalePct, malePct, total };
}

/**
 * Estimated media value in EUR using the single AD_MODEL_CONSTANTS formula.
 * Always carries MEDIA_VALUE_NOTE to keep estimates clearly marked as estimates.
 */
export function calculateEstimatedMediaValue(
  images: unknown,
  offerVisits: unknown = 0
): { totalEur: number; socialEur: number; emailEur: number; note: string } {
  const img = Math.max(0, toFiniteNumber(images) ?? 0);
  const visits = Math.max(0, toFiniteNumber(offerVisits) ?? 0);

  const socialImpressions =
    img * AD_MODEL_CONSTANTS.SOCIAL_SHARES_PER_IMAGE * AD_MODEL_CONSTANTS.AVG_VIEWS_PER_SHARE;
  const socialEur = Math.round(((socialImpressions / 1000) * AD_MODEL_CONSTANTS.SOCIAL_ORGANIC_CPM) * 100) / 100;
  const emailEur =
    Math.round(visits * AD_MODEL_CONSTANTS.EMAIL_OPEN_RATE * AD_MODEL_CONSTANTS.EMAIL_ADDON_CPM * 100) / 100;

  return {
    totalEur: Math.round((socialEur + emailEur) * 100) / 100,
    socialEur,
    emailEur,
    note: MEDIA_VALUE_NOTE,
  };
}

/**
 * Aggregate additive numeric figures across a list of events using `countedOnce`,
 * `readEventFigures`, and `isAdditiveStat`.
 */
export function aggregateEventStats(
  events: Array<{ eventName?: string; stats?: Record<string, unknown> | null }>
): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const ev of countedOnce(events)) {
    const figures = withOptInParts(readEventFigures(ev.stats) as Record<string, unknown>);
    for (const [key, value] of Object.entries(figures)) {
      if (typeof value !== 'number' || !Number.isFinite(value) || !isAdditiveStat(key)) continue;
      totals[key] = (totals[key] ?? 0) + value;
    }
  }
  return totals;
}
