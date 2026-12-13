// lib/sportStructure.ts
// WHAT: Additive domain models and helpers for bodies/companies, competitions,
//     yearly editions, multi-organiser roles, and event kinds.
// WHY: Data refactor Step 4 (PLAN.md, owner answers 801-804, 807):
//     - Keeps four layers separate: bodies & companies, competitions & editions,
//       organiser roles (multiple per event, e.g. FIBA + MKOSZ), and sponsorships.
//     - One event row stays one crowd; context is added around it additively.
//     - Statistics rows and campaign summaries ("MLSZ x SEYU 2023-2025",
//       "Zenga Kampány 2026 március") are classified as `period_report` (802, 807).

import { ObjectId } from 'mongodb';

export type OrganizationLevel = 'world' | 'continent' | 'country' | 'regional' | 'company';

export type OrganizationRoleType = 'owner' | 'organiser' | 'co_organiser' | 'host';

export const ORGANISER_WRITE_ROLES = new Set<OrganizationRoleType>([
  'owner',
  'organiser',
  'co_organiser',
  'host',
]);

export interface OrganizationRoleAssignment {
  organizationId: ObjectId | string;
  role: OrganizationRoleType;
  /** Official competition wording, e.g. "Host", "Local Organiser". */
  officialLabel?: string;
  source?: string;
  from?: string | null;
  to?: string | null;
}

export type EventKind =
  | 'match'
  | 'tournament_day'
  | 'race_day'
  | 'fan_zone'
  | 'brand_stand'
  | 'concert'
  | 'company_event'
  | 'period_report';

export type PartnerEntityKind =
  | 'club'
  | 'national_team'
  | 'brand'
  | 'performer'
  | 'host_city'
  | 'stand_in';

export interface CompetitionRecord {
  _id?: ObjectId;
  /** Lasting competition name WITHOUT title sponsor (e.g. "Magyar Kupa", "EHF Champions League"). */
  name: string;
  slug: string;
  sport: string;
  gender?: 'men' | 'women' | 'mixed' | 'open';
  ageGroup?: string;
  ownerOrganizationId?: ObjectId | string;
  roles?: OrganizationRoleAssignment[];
  createdAt?: string;
  updatedAt?: string;
}

export interface EditionRecord {
  _id?: ObjectId;
  competitionId: ObjectId | string;
  season: string;
  /** Official edition name WITH title sponsor when applicable (e.g. "MOL Magyar Kupa 2025/2026"). */
  officialName: string;
  startDate?: string | null;
  endDate?: string | null;
  hostCountries?: string[];
  hostCities?: string[];
  roles: OrganizationRoleAssignment[];
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Explicit named rows that owner decision 807 confirmed are reports, not events.
 */
const OWNER_CONFIRMED_PERIOD_REPORTS = [
  /mlsz\s*x\s*seyu\s*2023[\s–-]+2025/i,
  /zenga\s+kamp[aá]ny\s+2026\s+m[aá]rcius/i,
];

/**
 * Infer an event's kind without mutating stored data.
 * Honours explicit `eventKind` when already recorded on the event.
 */
export function inferEventKind(project: {
  eventKind?: EventKind | string | null;
  eventName?: string | null;
  isSyntheticRollup?: boolean;
  competitionType?: string | null;
}): EventKind {
  if (
    project.eventKind &&
    [
      'match',
      'tournament_day',
      'race_day',
      'fan_zone',
      'brand_stand',
      'concert',
      'company_event',
      'period_report',
    ].includes(project.eventKind)
  ) {
    return project.eventKind as EventKind;
  }

  const name = String(project.eventName || '').trim();
  if (
    project.isSyntheticRollup === true ||
    project.competitionType === 'synthetic_rollup' ||
    /statisztika|ai analytics/i.test(name) ||
    OWNER_CONFIRMED_PERIOD_REPORTS.some((re) => re.test(name))
  ) {
    return 'period_report';
  }

  if (/fiba\s*3x3|world\s*tour|women'?s\s*series|youth\s*nations\s*league|u20|euro\s*202\d|tournament|kupa\s*d[oö]nt[oő]/i.test(name)) {
    return 'tournament_day';
  }

  if (/motogp|grand\s*prix|futam|race/i.test(name)) {
    return 'race_day';
  }

  if (/fan\s*zone|fanzone/i.test(name)) {
    return 'fan_zone';
  }

  if (/pl[aá]zs|concert|koncert|halott\s*p[eé]nz|festival|fesztiv[aá]l/i.test(name)) {
    return 'concert';
  }

  return 'match';
}

/**
 * Extract organisation IDs holding an organiser role (`owner`, `organiser`,
 * `co_organiser`, `host`) from an event's explicit `roles` array.
 * Sponsors are intentionally excluded — sponsorship is a separate vertical layer.
 */
export function extractOrganiserIdsFromRoles(
  roles: unknown
): string[] {
  if (!Array.isArray(roles)) return [];
  const ids = new Set<string>();
  for (const entry of roles) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { organizationId?: unknown; role?: unknown };
    if (
      rec.organizationId &&
      typeof rec.role === 'string' &&
      ORGANISER_WRITE_ROLES.has(rec.role as OrganizationRoleType)
    ) {
      ids.add(String(rec.organizationId));
    }
  }
  return Array.from(ids);
}
