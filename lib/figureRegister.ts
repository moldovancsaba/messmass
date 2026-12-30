// lib/figureRegister.ts
// WHAT: Canonical figure register and single read-time event figure resolver.
// WHY: Data refactor Step 3 (PLAN.md, owner answers 799, 809-819):
//     - Resolves legacy figure aliases at read time without destructive merges.
//     - Computes derived totals from their parts on read so stale stored 0s
//       (e.g. 201 events with allImages=0 despite photo parts) are never trusted.
//     - Tracks retired figures so new events stop creating/collecting them while
//       keeping all historical values intact.

import { fansCounted, toFiniteNumber } from './totalFans';
import { submittedPhotos } from './eventTotals';

export type FigureDisposition = 'keep' | 'calculate' | 'alias' | 'retire';

/**
 * Legacy stat key -> canonical stat key (from our_figure_audit.md).
 * Read-time resolution fills the canonical key ONLY when it is absent/undefined,
 * never overwriting an explicit stored canonical value.
 */
export const FIGURE_ALIASES: Record<string, string> = {
  registered: 'szerencsejatekAllRegistered',
  marketingOptInNumber: 'szerencsejatekMarketingOptInNumber',
  optIns: 'szerencsejatekMarketingOptInNumber',
  bitlyTopCountry: 'bitlyCountry1',
  fanmassFaceBoxes: 'fanmassPeopleDetections',
  fanmassPersonBoxes: 'fanmassPeopleDetections',
  fanmassModerationPhotosReviewed: 'fanmassPhotoResultsReceived',
  fanmassBrandRegionNamedAppearances: 'fanmassBrandRegionDetections',
  fanmassBrandRegionDetections: 'fanmassBrandAppearances',
  fanmassBrandRegionNamesDetected: 'fanmassBrandTypesDetected',
  fanmassProhibitedSexualContentCount: 'fanmassProhibitedNudityCount',
};

/**
 * Project-level fields that were historically duplicated inside `stats`.
 */
export const PROJECT_FIELD_ALIASES: Record<string, string> = {
  venueName: 'venue.name',
  venueCity: 'venue.city',
  venueIsIndoor: 'venue.isIndoor',
  stadiumCapacity: 'venue.capacity',
  weather: 'weather',
};

/**
 * Figures whose values must always be calculated from their parts rather than
 * trusting stale stored copies.
 */
export const CALCULATED_FIGURE_KEYS = new Set<string>([
  'totalFans',
  'allImages',
  'capacityUtilizationRate',
  'matchOutcome',
  'szerencsejatekAllPerson',
  'fanmassModerationNoneCount',
  'fanmassModerationFlaggedPct',
]);

/**
 * Retired figures (owner decisions 813 and 817, register 866): no import or
 * recalculation writes them any more; historical values are NEVER deleted.
 * The per-country click columns (`bitlyClicksByCountryHU` and so on) are matched
 * by pattern in isNoLongerCollected, because their names are built from the data.
 * NOT retired: bitlyCountry1-5, their clicks, bitlyTopCountry and
 * bitlyClicksByCountry (no country code) -- live charts read them.
 */
export const RETIRED_FIGURE_KEYS = new Set<string>([
  'eventTicketPurchases',
  'eventValuePropositionVisited',
  'eventValuePropositionPurchases',
  'userRegistration',
  'visitTiktok',
  'visitWeb',
  'visitYoutube',
  'ventAndroid',
  'ventIos',
  'ventGoogle',
  'indoor',
  'outdoor',
  'stadium',
  'visualCaptureRate',
  'optInRate',
  'marketingOptIn',
  'bitlyUniqueClicks',
  'bitlyCountryCount',
  // where link clicks came from (whole-link totals copied onto events)
  'bitlyClicksFromDirect',
  'bitlyClicksFromFacebook',
  'bitlyClicksFromFacebookMobile',
  'bitlyClicksFromGoogle',
  'bitlyClicksFromInstagram',
  'bitlyClicksFromInstagramApp',
  'bitlyClicksFromLinkedIn',
  'bitlyClicksFromTwitter',
  'topCountryone',
  'topCountrytwo',
  'topCountrythree',
  'topCountryfour',
  // Fanmass figures that were never filled or never checked
  'fanmassBrandRegionItemTypeOtherCount',
  'fanmassBrandRegionTypeFashionCount',
  'fanmassBrandRegionTypeSportsCount',
  'fanmassBrandRegionTypeUnknownCount',
  'fanmassHumanConfirmedPhotos',
  'fanmassHumanCorrectedPhotos',
  'fanmassModerationHighCount',
  'fanmassModerationLowCount',
  'fanmassModerationMediumCount',
  'fanmassProhibitedAlcoholCount',
  'fanmassProhibitedDrugsCount',
  'fanmassProhibitedHateSymbolsCount',
  'fanmassProhibitedHateWordsCount',
  'fanmassProhibitedMiddleFingerCount',
  'fanmassProhibitedOtherCount',
  'fanmassProhibitedViolenceCount',
  'fanmassProhibitedWeaponsCount',
  // monthly statistics columns and old social visit counts (817)
  'totalGames',
  'gamesWithAds',
  'gamesWithoutAds',
  'gamesWithSlideshow',
  'gamesWithoutSlideshow',
  'gamesWithSelfie',
  'gamesWithoutSelfie',
  'gamesWithoutTech',
  'visitCta1',
  'visitCta2',
  'visitCta3',
  'visitFacebook',
  'visitInstagram',
  'visitX',
  'visitTrustpilot',
]);

const RETIRED_COUNTRY_CLICKS = /^bitlyClicksByCountry([A-Z]{2}|null)$/;

/**
 * May an import or recalculation no longer write this figure? `stadium` stays
 * writable: the owner kept "At the stadium" (register 865) and the event editor
 * uses it for fan totals.
 */
export function isNoLongerCollected(key: string): boolean {
  return key !== 'stadium' && (RETIRED_FIGURE_KEYS.has(key) || RETIRED_COUNTRY_CLICKS.test(key));
}

/** The same figures without the ones no longer collected. */
export function onlyCollectedFigures<T>(stats: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(stats).filter(([key]) => !isNoLongerCollected(key)));
}

/**
 * Resolve any legacy alias to its canonical stat key (follows chains up to 4 hops).
 */
export function resolveCanonicalFigureKey(key: string): string {
  let current = key;
  for (let i = 0; i < 4; i++) {
    const next = FIGURE_ALIASES[current];
    if (!next || next === current) break;
    current = next;
  }
  return current;
}

/**
 * Classify a figure key according to the Step 3 register.
 */
export function getFigureDisposition(key: string): FigureDisposition {
  if (key in FIGURE_ALIASES || key in PROJECT_FIELD_ALIASES) return 'alias';
  if (CALCULATED_FIGURE_KEYS.has(key)) return 'calculate';
  if (RETIRED_FIGURE_KEYS.has(key) || isNoLongerCollected(key)) return 'retire';
  return 'keep';
}

export interface EventFigureContext {
  venue?: {
    name?: string;
    city?: string;
    isIndoor?: boolean;
    capacity?: number;
  } | null;
}

/**
 * Read an event's figures through the single canonical register:
 * 1. Copies all stored fields non-destructively (never mutates input).
 * 2. Fills missing canonical fields from legacy aliases.
 * 3. Recomputes calculated-from-parts figures when their inputs exist.
 */
export function readEventFigures(
  rawStats?: Record<string, unknown> | null,
  context?: EventFigureContext | null
): Record<string, unknown> {
  const result: Record<string, unknown> = rawStats ? { ...rawStats } : {};

  // 1. Resolve legacy aliases into canonical keys (only when canonical is absent)
  for (const [legacyKey, targetKey] of Object.entries(FIGURE_ALIASES)) {
    const canonicalKey = resolveCanonicalFigureKey(targetKey);
    if (result[canonicalKey] === undefined && result[legacyKey] !== undefined) {
      result[canonicalKey] = result[legacyKey];
    }
  }

  // 2. Calculated-from-parts figures (only when inputs exist; never invent zeros on empty stats)
  const hasGender = result.female !== undefined || result.male !== undefined;
  if (hasGender) {
    result.totalFans = fansCounted(result);
  }

  const hasPhotoParts =
    result.allImages !== undefined ||
    result.approvedImages !== undefined ||
    result.rejectedImages !== undefined ||
    result.remoteImages !== undefined ||
    result.hostessImages !== undefined ||
    result.selfies !== undefined;
  if (hasPhotoParts) {
    result.allImages = submittedPhotos(result);
  }

  // Capacity utilization rate (only when both attendance and capacity are positive)
  const attendance = toFiniteNumber(result.eventAttendees);
  const capacity =
    toFiniteNumber(context?.venue?.capacity) ?? toFiniteNumber(result.stadiumCapacity);
  if (attendance !== null && attendance > 0 && capacity !== null && capacity > 0) {
    result.capacityUtilizationRate = Math.round((attendance / capacity) * 10000) / 100;
  }

  // Fanmass moderation derived counts
  const reviewed = toFiniteNumber(result.fanmassPhotoResultsReceived);
  const flagged = toFiniteNumber(result.fanmassModerationFlaggedCount);
  if (reviewed !== null && reviewed > 0 && flagged !== null && flagged >= 0) {
    result.fanmassModerationNoneCount = Math.max(0, reviewed - flagged);
    result.fanmassModerationFlaggedPct = Math.round((flagged / reviewed) * 10000) / 100;
  }

  return result;
}

/**
 * Step 8 (PLAN.md): stop writing retired legacy figure fields when their value
 * is 0 or empty on newly created events, while keeping all historical values
 * untouched in MongoDB.
 */
export function stripRetiredZeroFields(
  stats: Record<string, unknown>
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(stats)) {
    if (
      RETIRED_FIGURE_KEYS.has(key) &&
      (value === 0 || value === '0' || value === '' || value === null || value === undefined)
    ) {
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
}
