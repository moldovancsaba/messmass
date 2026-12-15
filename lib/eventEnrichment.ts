// lib/eventEnrichment.ts
// WHAT: Authoritative, non-synthetic enrichment of missing event details
//     (official match attendance, stadium capacity, final score, venue name/city/country)
//     from linked SportsDB / Football-Data fixtures and verified partner venue records.
// WHY: Operators should not have to re-type published match scores, venue capacity,
//     or official attendance, while NEVER fabricating numbers (Zero Synthetic Data Rule)
//     and NEVER touching unrelated stats (QR scans, Bitly, demographics, merch).

import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { countableNumber } from './eventSaveRules';

export type EnrichmentTargetKey =
  | 'eventAttendees'
  | 'stadiumCapacity'
  | 'eventResultHome'
  | 'eventResultVisitor';

export interface EnrichmentCandidate {
  targetVar: EnrichmentTargetKey;
  label: string;
  currentValue: number;
  proposedValue: number;
  source: string;
  evidence: string;
  status: 'conflict' | 'ready' | 'unchanged';
}

export interface VenueContextSuggestion {
  venueName: string | null;
  city: string | null;
  country: string | null;
  source: string;
}

export interface EventEnrichmentPreview {
  candidates: EnrichmentCandidate[];
  venueContext: VenueContextSuggestion | null;
  sourcesChecked: string[];
}

const ALLOWED_ENRICHMENT_TARGETS = new Set<EnrichmentTargetKey>([
  'eventAttendees',
  'stadiumCapacity',
  'eventResultHome',
  'eventResultVisitor',
]);

export function isAllowedEnrichmentTarget(key: string): key is EnrichmentTargetKey {
  return ALLOWED_ENRICHMENT_TARGETS.has(key as EnrichmentTargetKey);
}

function positiveInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.replace(/,/g, '').trim());
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  return null;
}

function nonNegativeInt(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return Math.round(raw);
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw.trim());
    if (Number.isFinite(n) && n >= 0) return Math.round(n);
  }
  return null;
}

function cleanText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim();
  return t.length > 0 ? t : null;
}

function classify(
  targetVar: EnrichmentTargetKey,
  label: string,
  currentStats: Record<string, unknown>,
  proposedValue: number,
  source: string,
  evidence: string,
): EnrichmentCandidate {
  const currentValue = Math.max(0, Math.round(countableNumber(currentStats[targetVar])));
  const status: EnrichmentCandidate['status'] =
    currentValue === proposedValue ? 'unchanged' : currentValue > 0 ? 'conflict' : 'ready';
  return { targetVar, label, currentValue, proposedValue, source, evidence, status };
}

/**
 * Pure helper to build enrichment candidates from a project document, optional
 * linked fixture, and optional home partner document.
 */
export function buildEventEnrichmentPreview(params: {
  project: Record<string, unknown>;
  fixture?: Record<string, unknown> | null;
  fixtureSource?: string;
  homePartner?: Record<string, unknown> | null;
}): EventEnrichmentPreview {
  const currentStats = (params.project.stats && typeof params.project.stats === 'object'
    ? params.project.stats
    : {}) as Record<string, unknown>;
  const candidates: EnrichmentCandidate[] = [];
  const sourcesChecked: string[] = [];
  let venueContext: VenueContextSuggestion | null = null;

  const fixture = params.fixture;
  if (fixture) {
    const src = params.fixtureSource || 'Official Fixture Database';
    sourcesChecked.push(src);

    const attendance = positiveInt(
      fixture.attendance ?? fixture.intSpectators ?? (fixture.score as Record<string, unknown> | undefined)?.attendance,
    );
    if (attendance !== null) {
      candidates.push(
        classify('eventAttendees', 'Official Attendance', currentStats, attendance, src, `Published match attendance (${attendance.toLocaleString()})`),
      );
    }

    const scoreObj = fixture.score && typeof fixture.score === 'object' ? (fixture.score as Record<string, unknown>) : null;
    const fullTime = scoreObj?.fullTime && typeof scoreObj.fullTime === 'object' ? (scoreObj.fullTime as Record<string, unknown>) : null;
    const homeScore = nonNegativeInt(fixture.homeScore ?? fixture.intHomeScore ?? fullTime?.home);
    const awayScore = nonNegativeInt(fixture.awayScore ?? fixture.intAwayScore ?? fullTime?.away);
    if (homeScore !== null && awayScore !== null) {
      candidates.push(
        classify('eventResultHome', 'Home Team Score', currentStats, homeScore, src, `Official final score (${homeScore}–${awayScore})`),
      );
      candidates.push(
        classify('eventResultVisitor', 'Visitor Team Score', currentStats, awayScore, src, `Official final score (${homeScore}–${awayScore})`),
      );
    }

    const venueName = cleanText(fixture.venue ?? fixture.strVenue);
    const city = cleanText(fixture.city ?? fixture.strCity);
    const country = cleanText(fixture.country ?? fixture.strCountry);
    if (venueName || city || country) {
      venueContext = { venueName, city, country, source: src };
    }
  }

  const partner = params.homePartner;
  if (partner) {
    sourcesChecked.push('Home Partner Venue Record');
    const sportsDb = partner.sportsDb && typeof partner.sportsDb === 'object'
      ? (partner.sportsDb as Record<string, unknown>)
      : null;
    const capacity = positiveInt(
      partner.stadiumCapacity ?? sportsDb?.venueCapacity ?? sportsDb?.intStadiumCapacity ?? sportsDb?.capacity,
    );
    if (capacity !== null) {
      candidates.push(
        classify(
          'stadiumCapacity',
          'Stadium Capacity',
          currentStats,
          capacity,
          'Home Partner Venue Record',
          `Verified venue capacity for ${cleanText(partner.name) || 'home club'} (${capacity.toLocaleString()})`,
        ),
      );
    }

    if (!venueContext) {
      const venueName = cleanText(sportsDb?.venueName ?? sportsDb?.strStadium ?? partner.venueName);
      const city = cleanText(sportsDb?.city ?? partner.city);
      const country = cleanText(sportsDb?.country ?? partner.country);
      if (venueName || city || country) {
        venueContext = { venueName, city, country, source: 'Home Partner Venue Record' };
      }
    }
  }

  return { candidates, venueContext, sourcesChecked };
}

/**
 * Load authoritative fixture + home partner records for a Messmass event.
 */
export async function loadEventEnrichmentPreview(db: Db, projectId: string): Promise<EventEnrichmentPreview | null> {
  if (!ObjectId.isValid(projectId)) return null;
  const oid = new ObjectId(projectId);
  const project = await db.collection('projects').findOne(
    { _id: oid },
    { projection: { eventName: 1, eventDate: 1, stats: 1, partner1Id: 1, partner1: 1, partnerId: 1 } },
  );
  if (!project) return null;

  const eventDatePrefix = typeof project.eventDate === 'string' ? project.eventDate.slice(0, 10) : '';
  const partnerIdRaw = project.partner1Id ?? (project.partner1 as Record<string, unknown> | undefined)?._id ?? project.partnerId;
  const partnerOid = partnerIdRaw && ObjectId.isValid(String(partnerIdRaw)) ? new ObjectId(String(partnerIdRaw)) : null;

  let homePartner: Record<string, unknown> | null = null;
  if (partnerOid) {
    homePartner = await db.collection('partners').findOne(
      { _id: partnerOid },
      { projection: { name: 1, stadiumCapacity: 1, venueName: 1, city: 1, country: 1, sportsDb: 1 } },
    ) as Record<string, unknown> | null;
  }

  // Look for a linked fixture in sportsdb_fixtures or football_data_fixtures
  let fixture: Record<string, unknown> | null = null;
  let fixtureSource = 'TheSportsDB Fixtures';
  try {
    fixture = await db.collection('sportsdb_fixtures').findOne({
      $or: [
        { projectId: oid },
        { projectId },
        ...(partnerOid && eventDatePrefix ? [{ homePartnerId: partnerOid, date: { $regex: `^${eventDatePrefix}` } }] : []),
      ],
    }) as Record<string, unknown> | null;
  } catch {
    fixture = null;
  }

  if (!fixture) {
    try {
      fixture = await db.collection('football_data_fixtures').findOne({
        $or: [
          { projectId: oid },
          { projectId },
          ...(partnerOid && eventDatePrefix ? [{ homePartnerId: partnerOid, utcDate: { $regex: `^${eventDatePrefix}` } }] : []),
        ],
      }) as Record<string, unknown> | null;
      if (fixture) fixtureSource = 'Football-Data Fixtures';
    } catch {
      fixture = null;
    }
  }

  return buildEventEnrichmentPreview({
    project: project as Record<string, unknown>,
    fixture,
    fixtureSource,
    homePartner,
  });
}
