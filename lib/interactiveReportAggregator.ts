import clientPromise from '@/lib/mongodb';
import { leagueEventsFilter } from './partnerEvents';
import { per100Attendees } from '@/lib/attendanceRate';
import { optInCoverage, optInPair } from '@/lib/organizationReportMetrics';
import { submittedPhotos } from '@/lib/eventTotals';
import { sharePct } from '@/lib/reportChartRules';
import { escapeRegex } from './regex';
import { ObjectId } from 'mongodb';
import config from '@/lib/config';
import { findPartnerByIdentifier } from '@/lib/partnerIdentifier';
import { resolveOrganizationReportScope } from '@/lib/reportVariants';
import { inferEventKind } from '@/lib/sportStructure';
import { consistentRate } from '@/lib/consistentRate';
import { loadUploadVetting, type UploadVetting } from '@/lib/photoUploads';
import {
  InteractiveReportData,
  MatchItem,
  TimelinePeriod,
  ScopeHeader,
  VisionProgressData,
  DemographicsData,
} from '@/components/theme/interactive-report/types';
import {
  isSportFranchise,
  isVenue,
  getBrandCluster,
  canonicalizeClub,
  isGenericVisionDescription,
  isGenericBrandNoise,
} from '@/lib/brandEntityClustering';
import { INTERACTIVE_REPORT_THEME } from '@/lib/theme/interactiveReportPalette';
import { calculate as calculateHashtagReport } from '@/lib/hashtagReport/calculated';
import { loadMeasuredLayerForProjects, placeScopeFor, type ReportDb } from '@/lib/hashtagReport/measured';
import type { HashtagReport } from '@/lib/hashtagReport/types';
import { enrichInteractiveReportLogos } from '@/lib/brandLogoResolver';
import { loadCentralizedClubRegistry } from '@/lib/clubLogoResolver';


export const SZRT_CAMPAIGN_NAMES = [
  "NOVEMBER Statisztika",
  "DECEMBER Statisztika",
  "JANUÁR Statisztika",
  "FEBRUÁR Statisztika",
  "2026. január 2 - 6. Statisztika",
  "2026. január 7 - 12. Statisztika",
  "2026. január 13 - 20. Statisztika",
  "2026. január 21 - 26. Statisztika",
  "2026. január 27 - február 2. Statisztika",
  "2026. február 3. - február 10. Statisztika",
  "2026. február 10 - február 17. Statisztika",
  "2026. február 18 - február 28. Statisztika",
  "ICE Hockey AI Analytics",
  "Handball AI Analytics",
  "Football AI Analytics",
  "Basketball AI Analytics",
];
const campaignNames = SZRT_CAMPAIGN_NAMES;

/** Tenant that owns the SZRT / Tippmix campaign data and its vision analysis. */
export const SZRT_ORGANIZATION_ID = 'org_szrt';


/**
 * Every identifier the SZRT / Tippmix campaign answers to. The one alias list for the pages, the catch-all
 * and the feed gate (security-embargo issue 10): a password on any of them protects all of them.
 */
export const SZRT_HASHTAG_ALIASES = [
  'tippmixreport2026',
  'szrt',
  'szerencsejatek',
  'ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd',
  '694a96990ad78323bea10660',
] as const;

/** True when the identifier names the SZRT / Tippmix campaign scope. */
export function isSzrtScopeIdentifier(identifier: string): boolean {
  const id = (identifier || '').trim().replace(/^#/, '');
  const low = id.toLowerCase();
  return (SZRT_HASHTAG_ALIASES as readonly string[]).some((alias) => alias === id || alias === low);
}

/**
 * The page ids a hashtag report's password may be stored under: every SZRT alias for the campaign, otherwise
 * the hashtag as written and in lower case (the workspace stores it as it received it).
 */
export function hashtagGateIds(hashtag: string): string[] {
  const tag = (hashtag || '').trim().replace(/^#/, '');
  if (!tag) return [];
  if (isSzrtScopeIdentifier(tag)) return Array.from(new Set([tag, ...SZRT_HASHTAG_ALIASES]));
  return Array.from(new Set([tag, tag.toLowerCase()]));
}

export type ScopeType = 'hashtag' | 'partner' | 'event' | 'global' | 'filter' | 'organization';

/**
 * The vision analysis document (szrt_vision_progress) belongs to the SZRT campaign only.
 * It may be attached to a report only when the resolved scope is that campaign and the
 * caller is not scoped to another tenant.
 */
function isSzrtVisionScope(
  scopeType: ScopeType,
  scopeIdentifier: string,
  organizationId?: string,
  resolvedHashtags?: string[]
): boolean {
  if (organizationId && organizationId !== SZRT_ORGANIZATION_ID) return false;
  // The global report holds everything, so the SZRT vision analysis is part of it (still only once a person approved it)
  if (scopeType === 'global') return true;
  if (scopeType === 'filter') {
    if (isSzrtScopeIdentifier(scopeIdentifier)) return true;
    if (resolvedHashtags?.some((h) => isSzrtScopeIdentifier(h))) return true;
  }
  if (scopeType !== 'hashtag' && scopeType !== 'partner') return false;
  return isSzrtScopeIdentifier(scopeIdentifier);
}

/**
 * The vision analysis is shown only after a person has checked its content and set
 * `publishApproved: true` on the szrt_progress document. Until then no AI-derived brand,
 * club, people or audience figure is shown to a viewer.
 */
export function isVisionPublishable(doc: any): boolean {
  return Boolean(doc) && doc.publishApproved === true;
}

/** Reads a stored count; anything that is not a finite number counts as 0. */
function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** The score of a match, each side null when unknown: the fixture feed's score first, then the typed result. A 0 : 0
 * is the blank every event is created with (app/admin/events/page.tsx); scripts/enrich-matchday-analytics.ts copied
 * those blanks into `match` and called them draws (29 events, owner answer 556), so 0 : 0 counts as no result. */
export function storedMatchScore(
  stats: { eventResultHome?: unknown; eventResultVisitor?: unknown },
  match?: { homeScore?: unknown; visitorScore?: unknown } | null,
): { home: number | null; visitor: number | null } {
  const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const home = num(match?.homeScore) ?? num(stats.eventResultHome);
  const visitor = num(match?.visitorScore) ?? num(stats.eventResultVisitor);
  if ((home ?? 0) === 0 && (visitor ?? 0) === 0) return { home: null, visitor: null };
  return { home, visitor };
}

/** The recorded outcome, dropped when it rests on a blank 0 : 0 score (see storedMatchScore). */
export function storedMatchOutcome(
  stats: { eventResultHome?: unknown; eventResultVisitor?: unknown; matchOutcome?: unknown },
  match?: { homeScore?: unknown; visitorScore?: unknown; outcome?: unknown } | null,
): string | undefined {
  const outcome = (stats.matchOutcome || match?.outcome || undefined) as string | undefined;
  if (outcome === 'unrecorded') return undefined;
  const score = storedMatchScore(stats, match);
  return score.home === null && score.visitor === null ? undefined : outcome;
}

/** Parses a count out of a markdown table cell; null when the cell holds no digits. */
function parseCellCount(cell: string | undefined): number | null {
  if (!cell) return null;
  const digits = cell.replace(/\D/g, '');
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : null;
}

/** Sport label from generic sport/league/emoji text. Partner & fixture metadata are resolved via partnerSportMap / footballDataFixture. */
export function detectSport(text: string): MatchItem['sport'] {
  const combined = text.toLowerCase();
  if (combined.includes('⚽')) return 'Football';
  if (combined.includes('🏒')) return 'Ice Hockey';
  if (combined.includes('🏀')) return 'Basketball';
  if (combined.includes('🤾')) return 'Handball';
  if (
    combined.includes('jégkorong') ||
    combined.includes('jegkorong') ||
    combined.includes('hoki') ||
    combined.includes('hockey') ||
    combined.includes('erste liga')
  ) {
    return 'Ice Hockey';
  }
  if (
    combined.includes('kézilabda') ||
    combined.includes('kezilabda') ||
    combined.includes('nb1 kézi') ||
    combined.includes('handball') ||
    combined.includes('ehf')
  ) {
    return 'Handball';
  }
  if (
    combined.includes('kosárlabda') ||
    combined.includes('kosarlabda') ||
    combined.includes('fiba') ||
    combined.includes('basketball')
  ) {
    return 'Basketball';
  }
  if (
    combined.includes('labdarúgó') ||
    combined.includes('labdarugo') ||
    combined.includes('futball') ||
    combined.includes('football') ||
    combined.includes('soccer') ||
    combined.includes('fizz liga') ||
    combined.includes('otp bank liga') ||
    combined.includes('nb i') ||
    combined.includes('nb1') ||
    combined.includes('magyar kupa')
  ) {
    return 'Football';
  }
  return 'Other';
}

/**
 * Demographics from the vision model's measured gender and age counts.
 * Returns null when no people were measured.
 */
export function buildDemographicsFromVision(vision: VisionProgressData | null): DemographicsData | null {
  if (!vision) return null;
  const { genders, ageGroups, totalPeople } = vision.aggregates;

  const male = toCount(genders?.male);
  const female = toCount(genders?.female);
  const genderTotal = male + female;

  const ageCounts = {
    children: toCount(ageGroups?.children),
    teens: toCount(ageGroups?.teens),
    adults: toCount(ageGroups?.adults),
    seniors: toCount(ageGroups?.seniors),
  };
  const ageTotal = ageCounts.children + ageCounts.teens + ageCounts.adults + ageCounts.seniors;

  if (genderTotal === 0 && ageTotal === 0) return null;

  const pct = (count: number, total: number) =>
    total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0;

  const generations =
    ageTotal > 0
      ? [
          { label: 'Children', count: ageCounts.children },
          { label: 'Teens', count: ageCounts.teens },
          { label: 'Adults', count: ageCounts.adults },
          { label: 'Seniors', count: ageCounts.seniors },
        ].map((g) => ({ label: g.label, count: g.count, percent: pct(g.count, ageTotal) }))
      : [];

  const maleRatio = pct(male, genderTotal);

  return {
    male,
    female,
    totalAudience: toCount(totalPeople) || Math.max(genderTotal, ageTotal),
    maleRatio,
    femaleRatio: genderTotal > 0 ? Number((100 - maleRatio).toFixed(1)) : 0,
    generations,
  };
}

export type MatchdayAnalytics = NonNullable<InteractiveReportData['matchdayAnalytics']>;

/** Venue, attendance, outcome and weather figures over the matches. A rate is null when its inputs are unknown (n/a,
 * never 0): occupancy without a match that has both capacity and attendance, photo participation without a stored
 * rate, win rates without a decided match. Seats count only for matches with a recorded attendance, so an unrecorded
 * gate never reads as empty seats. */
export function computeMatchdayAnalytics(matches: MatchItem[]): MatchdayAnalytics {
  let totalVenueCapacity = 0;
  let totalGateAttendance = 0;
  let attendanceWithCapacity = 0;
  let visualCaptureSum = 0;
  let visualCaptureCount = 0;
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let tempSum = 0;
  let tempCount = 0;
  let outdoorMatchesCount = 0;
  let indoorMatchesCount = 0;

  for (const m of matches) {
    const cap = m.venueCapacity && m.venueCapacity > 0 ? m.venueCapacity : 0;
    let att = m.attendance && m.attendance > 0 ? m.attendance : 0;
    // Attendance over the capacity plus a 10% standing allowance cannot be right. It is left out, as in the match list below; setting it to
    // the capacity would invent a full house (audit MS-034).
    if (cap > 0 && att > cap * 1.1) {
      att = 0;
    }
    if (att > 0) totalGateAttendance += att;
    if (cap > 0 && att > 0) {
      totalVenueCapacity += cap;
      attendanceWithCapacity += att;
    }
    if (m.visualCaptureRate !== undefined && m.visualCaptureRate !== null) {
      visualCaptureSum += m.visualCaptureRate;
      visualCaptureCount++;
    }
    if (m.outcome === 'home_win') homeWins++;
    else if (m.outcome === 'draw') draws++;
    else if (m.outcome === 'away_win') awayWins++;
    if (m.weather) {
      tempSum += m.weather.tempC;
      tempCount++;
      if (m.weather.isIndoor) indoorMatchesCount++;
      else outdoorMatchesCount++;
    }
  }

  const completedMatches = homeWins + draws + awayWins;
  const rate = (part: number) => (completedMatches > 0 ? Math.round((part / completedMatches) * 1000) / 10 : null);
  return {
    totalVenueCapacity,
    totalGateAttendance,
    attendanceWithCapacity,
    fansPer100: per100Attendees(matches, (m) => (m.demographics?.female ?? 0) + (m.demographics?.male ?? 0)),
    sightingsPer100: per100Attendees(matches, (m) => m.peopleDetected ?? 0),
    avgCapacityUtilization: totalVenueCapacity > 0 ? Math.round((attendanceWithCapacity / totalVenueCapacity) * 1000) / 10 : null,
    avgVisualCaptureRate: visualCaptureCount > 0 ? Math.round((visualCaptureSum / visualCaptureCount) * 10) / 10 : null,
    homeWins,
    draws,
    awayWins,
    homeWinRate: rate(homeWins),
    drawRate: rate(draws),
    awayWinRate: rate(awayWins),
    avgTemperatureC: tempCount > 0 ? Math.round((tempSum / tempCount) * 10) / 10 : null,
    outdoorMatchesCount,
    indoorMatchesCount,
  };
}

export interface ReportScopeQuery {
  type: ScopeType;
  identifier: string;
  organizationId?: string;
  sportFilter?: string;
}

export async function getScopedInteractiveReportData(
  query: ReportScopeQuery
): Promise<InteractiveReportData | null> {
  const client = await clientPromise;
  const db = client.db(config.dbName);

  const scopeType = query.type;
  const rawId = query.identifier.trim();
  const scopeIdentifier = rawId.replace(/^#/, '');
  const sportFilter = query.sportFilter || 'all';

  // Always compute real-time aggregates directly from MongoDB (never serve stale snapshots).
  // 1. Resolve Scope & Target Projects via modular Scope Resolver (INV-001)
  const resolvedScope = await resolveScopeProjectIds(scopeType, rawId, query.organizationId, db);
  if (resolvedScope.resolvedEventIds.length === 0) {
    if (scopeType === "partner" && !resolvedScope.partner) return null;
    if (scopeType === "event") return null;
  }

  const { partner, campaignProjects, scopeHeader } = resolvedScope;

  // 2. Resolve partner / event style (event styleId -> resolved partner styleId -> home partner1 styleId)
  let style = null;
  let resolvedStyleId = campaignProjects.length === 1 && campaignProjects[0]?.styleId
    ? campaignProjects[0].styleId
    : partner?.styleId;
  if (!resolvedStyleId && campaignProjects.length === 1) {
    const p1Id = campaignProjects[0]?.partner1Id || campaignProjects[0]?.partner1;
    if (p1Id && ObjectId.isValid(String(p1Id))) {
      const homePartner = await db.collection('partners').findOne(
        { _id: new ObjectId(String(p1Id)) },
        { projection: { styleId: 1 } },
      );
      if (homePartner?.styleId) resolvedStyleId = homePartner.styleId;
    }
  }
  if (resolvedStyleId && ObjectId.isValid(String(resolvedStyleId))) {
    style =
      (await db.collection('report_styles').findOne({ _id: new ObjectId(String(resolvedStyleId)) })) ||
      (await db.collection('reportStyles').findOne({ _id: new ObjectId(String(resolvedStyleId)) }));
  }

  // 3. Find partner name & contracted sport lookup
  // Only the partner fields the report shows: name, badge, venue and sport come from a handful of them
  const allPartners = await db.collection('partners').find({}, { projection: PARTNER_LOOKUP_FIELDS }).toArray().catch(() => []);
  const partnerNameMap = new Map<string, string>();
  const partnerSportMap = new Map<string, MatchItem['sport']>();
  for (const tp of allPartners) {
    const idStr = String(tp._id);
    partnerNameMap.set(idStr, tp.name);
    const sportHint =
      (typeof tp.sportsDb?.strSport === 'string' && tp.sportsDb.strSport) ||
      (typeof tp.sport === 'string' && tp.sport) ||
      (Array.isArray(tp.sports) && typeof tp.sports[0] === 'string' && tp.sports[0]) ||
      (Array.isArray(tp.categorizedHashtags?.sport) && typeof tp.categorizedHashtags.sport[0] === 'string' && tp.categorizedHashtags.sport[0]) ||
      '';
    const resolvedPartnerSport = detectSport(`${sportHint} ${tp.name || ''}`);
    if (resolvedPartnerSport !== 'Other') {
      partnerSportMap.set(idStr, resolvedPartnerSport);
    }
  }

  // 4. Parse matches from markdown tables and individual projects
  const matchesMap = new Map<string, MatchItem>();
  // Matches whose approved count was actually recorded (needed for an honest approval rate)
  const vettedMatchKeys = new Set<string>();

  for (const p of campaignProjects) {
    const rawTable = p.stats?.szerencsejatekTop10;
    if (typeof rawTable !== 'string' || !rawTable.includes('|')) continue;
    const lines = rawTable.trim().split('\n');
    if (lines.length < 3) continue;

    const headers = lines[0].split('|').map((h: string) => h.trim().toLowerCase()).filter(Boolean);
    const colIdx = {
      name: headers.findIndex((h: string) => h.includes('esemény') || h.includes('meccs')),
      date: headers.findIndex((h: string) => h.includes('dátum')),
      partner: headers.findIndex((h: string) => h.includes('partner')),
      venue: headers.findIndex((h: string) => h.includes('helyszín')),
      submitted: headers.findIndex((h: string) => h.includes('beérkezett')),
      approved: headers.findIndex((h: string) => h.includes('elfogadott')),
      rejected: headers.findIndex((h: string) => h.includes('elutasított')),
      hostess: headers.findIndex((h: string) => h.includes('hostess')),
    };

    for (let i = 2; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line.includes('|') || line.includes('---')) continue;
      const cols = line
        .split('|')
        .map((c: string) => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
      if (cols.length < 3) continue;

      const rawMatchName = colIdx.name !== -1 && cols[colIdx.name] ? cols[colIdx.name] : cols[0];
      if (!rawMatchName || rawMatchName === '0') continue;

      const date = colIdx.date !== -1 && cols[colIdx.date] ? cols[colIdx.date] : '';
      const partnerName = colIdx.partner !== -1 && cols[colIdx.partner] ? cols[colIdx.partner] : '';
      const venue = colIdx.venue !== -1 && cols[colIdx.venue] ? cols[colIdx.venue] : '';
      const submitted = (colIdx.submitted !== -1 ? parseCellCount(cols[colIdx.submitted]) : null) ?? 0;
      const storedApproved = colIdx.approved !== -1 ? parseCellCount(cols[colIdx.approved]) : null;
      // An approved count above the submitted count cannot be a real approval: it is dropped (0, no vetting data)
      const approvedCell = storedApproved !== null && storedApproved <= submitted ? storedApproved : null;
      const approved = approvedCell ?? 0;
      const rejectedCell = colIdx.rejected !== -1 ? parseCellCount(cols[colIdx.rejected]) : null;
      const rejected = rejectedCell ?? 0;
      const hostess = (colIdx.hostess !== -1 ? parseCellCount(cols[colIdx.hostess]) : null) ?? 0;
      const selfies = Math.max(0, submitted - hostess);
      const hasVettingData = approvedCell !== null && rejectedCell !== null && approved + rejected > 0;
      const approvalRate = hasVettingData ? Math.round((approved / (approved + rejected)) * 100) : 0;

      let sport = detectSport(`${rawMatchName} ${partnerName} ${venue}`);
      if (sport === 'Other') {
        sport =
          partnerSportMap.get(String(p.partner1Id)) ||
          partnerSportMap.get(String(p.partner2Id)) ||
          'Other';
      }

      const cleanName = rawMatchName

        .replace(/^[⚽ððð¤¾ð¸\s]+/, '')
        .replace(/#/g, ' vs ')
        .trim();

      const key = `${rawMatchName.toLowerCase().replace(/[^a-z0-9]/g, '')}__${date}`;
      const cpStats = p.stats || {};
      // A later row with the same key replaces the earlier one, so its vetting status replaces too
      if (hasVettingData) vettedMatchKeys.add(key);
      else vettedMatchKeys.delete(key);

      // Note: szerencsejatekTop10 table contains photo vetting breakdown per match.
      // It does NOT contain matchday turnstiles or stadium capacity; do not inherit
      // period rollup aggregates (which reflect the cumulative week) onto individual matches.
      matchesMap.set(key, {
        id: key,
        matchName: rawMatchName,
        cleanName,
        date,
        partnerName,
        venue: venue || '',
        venueCapacity: undefined,
        attendance: undefined,
        homeScore: null,
        visitorScore: null,
        outcome: undefined,
        weather: undefined,
        capacityUtilizationRate: undefined,
        visualCaptureRate: undefined,
        sport,
        submitted,
        approved,
        rejected,
        hostess,
        selfies,
        approvalRate,
        demographics: {
          male: 0,
          female: 0,
          genAlpha: 0,
          genYZ: 0,
          genX: 0,
          boomer: 0,
        },
      });
    }
  }

  // Ingest individual match activations
  for (const p of campaignProjects) {
    if (campaignNames.includes(p.eventName)) continue;
    const s = p.stats || {};
    const submitted = submittedPhotos(s);
    const isDirectScope = scopeType === 'partner' || scopeType === 'event' || scopeType === 'organization';
    if ((!submitted || submitted <= 0) && !isDirectScope) continue;

    const date = (p.eventDate || '').replace(/\./g, '-').replace(/-$/, '').trim();
    const cleanName = p.eventName.replace(/^[⚽ððð¤¾ð¸\s]+/, '').replace(/#/g, ' vs ').trim();
    const key = `${p.eventName.toLowerCase().replace(/[^a-z0-9]/g, '')}__${date}`;

    const isGenericVenue =
      p.venue?.id === 'generic-venue' ||
      (p.venue?.name === 'Városi Stadion' && p.venue?.capacity === 5000) ||
      (s.venueName === 'Városi Stadion' && s.stadiumCapacity === 5000);
    const venueName = isGenericVenue ? '' : (p.venue?.name || s.venueName || '');
    const venueCap = isGenericVenue
      ? undefined
      : (p.venue?.capacity || (s.stadiumCapacity && s.stadiumCapacity !== 5000 ? s.stadiumCapacity : undefined));
    const rawAtt = p.match?.attendance || s.eventAttendees;
    // Physical Invariant: attendance cannot exceed venue capacity (+10% standing allowance)
    const matchAtt = (rawAtt && venueCap && rawAtt <= venueCap * 1.1)
      ? rawAtt
      : (rawAtt && !venueCap && rawAtt < 50000 ? rawAtt : undefined);

    if (matchesMap.has(key)) {
      const existing = matchesMap.get(key)!;
      if (p.venue?.name) existing.venue = p.venue.name;
      if (venueCap) existing.venueCapacity = venueCap;
      if (matchAtt) existing.attendance = matchAtt;
      if (toCount(s.fanmassPeopleDetections)) existing.peopleDetected = toCount(s.fanmassPeopleDetections);
      const score = storedMatchScore(s, p.match);
      if (score.home !== null) existing.homeScore = score.home;
      if (score.visitor !== null) existing.visitorScore = score.visitor;
      const outcome = storedMatchOutcome(s, p.match);
      if (outcome) existing.outcome = outcome as typeof existing.outcome;
      if (p.weather || s.weather) existing.weather = p.weather || s.weather;
      if (venueCap && matchAtt) {
        existing.capacityUtilizationRate = Math.round((matchAtt / venueCap) * 1000) / 10;
      }
      if (s.visualCaptureRate) existing.visualCaptureRate = s.visualCaptureRate;
    } else {
      const partnerName =
        partnerNameMap.get(String(p.partner1Id)) ||
        partnerNameMap.get(String(p.partner2Id)) ||
        '';
      const hostess = toCount(s.hostessImages) || toCount(s.szerencsejatekHostessAllphotos);
      // approved is only known when the event stored a count; it never defaults to the submitted count
      // An approved count above the submitted count cannot be a real approval: it is dropped (0, no vetting data)
      const storedApproved = toCount(s.approvedImages);
      const approved = storedApproved <= submitted ? storedApproved : 0;
      // Checked = approved + refused, as recorded. A photo with neither verdict is unchecked, never "refused".
      const rejected = toCount(s.rejectedImages);
      const hasVettingData = approved > 0 && typeof s.rejectedImages === 'number';

      let sport = detectSport(
        `${p.eventName} ${partnerName} ${p.competition || ''} ${Array.isArray(p.hashtags) ? p.hashtags.join(' ') : ''}`
      );
      if (sport === 'Other' && p.footballDataFixture) {
        sport = 'Football';
      }
      if (sport === 'Other') {
        sport =
          partnerSportMap.get(String(p.partner1Id)) ||
          partnerSportMap.get(String(p.partner2Id)) ||
          'Other';
      }
      if (sport === 'Other' && scopeType === 'partner' && partner) {
        const partnerSportHint =
          (typeof partner.sportsDb?.strSport === 'string' && partner.sportsDb.strSport) ||
          (typeof partner.sport === 'string' && partner.sport) ||
          (Array.isArray(partner.sports) && typeof partner.sports[0] === 'string' && partner.sports[0]) ||
          (Array.isArray(partner.categorizedHashtags?.sport) && partner.categorizedHashtags.sport[0]) ||
          partner.name ||
          '';
        const inferred = detectSport(partnerSportHint);
        if (inferred !== 'Other') sport = inferred;
      }

      const partnerRole: 'home' | 'away' | undefined =
        scopeType === 'partner' && partner?._id
          ? (String(p.partner1Id || p.partner1 || '') === String(partner._id)
              ? 'home'
              : String(p.partner2Id || p.partner2 || '') === String(partner._id)
                ? 'away'
                : undefined)
          : undefined;
      if (hasVettingData) vettedMatchKeys.add(key);

      const rawKickoff =
        (typeof p.match?.kickoffTime === 'string' && p.match.kickoffTime.trim()) ||
        (typeof p.footballDataFixture?.utcDate === 'string' && p.footballDataFixture.utcDate.includes('T')
          ? p.footballDataFixture.utcDate.split('T')[1]?.slice(0, 5)
          : '') ||
        (typeof p.eventDate === 'string' && p.eventDate.includes('T')
          ? p.eventDate.split('T')[1]?.slice(0, 5)
          : '');
      const kickoffTime = /^\d{1,2}:\d{2}$/.test(rawKickoff) ? rawKickoff : undefined;

      matchesMap.set(key, {
        id: key,
        matchName: p.eventName,
        cleanName,
        date,
        ...(kickoffTime ? { kickoffTime } : {}),
        partnerName,
        ...(partnerRole ? { partnerRole } : {}),
        venue: venueName,
        venueCapacity: venueCap,
        attendance: matchAtt,
        peopleDetected: toCount(s.fanmassPeopleDetections),
        homeScore: storedMatchScore(s, p.match).home,
        visitorScore: storedMatchScore(s, p.match).visitor,
        outcome: storedMatchOutcome(s, p.match) as MatchItem['outcome'],
        weather: p.weather || s.weather || undefined,
        capacityUtilizationRate: venueCap && matchAtt ? Math.round((matchAtt / venueCap) * 1000) / 10 : (s.capacityUtilizationRate || undefined),
        visualCaptureRate: s.visualCaptureRate || undefined,
        sport,
        submitted,
        approved,
        rejected,
        hostess,
        selfies: Math.max(0, submitted - hostess),
        approvalRate: hasVettingData ? Math.round((approved / (approved + rejected)) * 100) : 0,
        demographics: {
          male: s.male || 0,
          female: s.female || 0,
          genAlpha: s.genAlpha || 0,
          genYZ: s.genYZ || 0,
          genX: s.genX || 0,
          boomer: s.boomer || 0,
        },
      });
    }
  }

  const matchesList = Array.from(matchesMap.values()).sort((a, b) => b.submitted - a.submitted);

  // Contracted partners operate per sport: turn any 'Other' matches into the partner's primary sport
  if (scopeType === 'partner' && matchesList.length > 0) {
    const sportCounts = new Map<MatchItem['sport'], number>();
    for (const m of matchesList) {
      if (m.sport !== 'Other') {
        sportCounts.set(m.sport, (sportCounts.get(m.sport) || 0) + 1);
      }
    }
    const dominantSport = Array.from(sportCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (dominantSport) {
      for (const m of matchesList) {
        if (m.sport === 'Other') m.sport = dominantSport;
      }
    }
  }

  // 5. Build timeline periods (the SZRT campaign's cycles; the global report draws its own months below)
  const campaignTimeline: TimelinePeriod[] = campaignProjects
    .filter((p) => campaignNames.includes(p.eventName))
    .map((p) => {
      const s = p.stats || {};
      const isMonthly = [
        'NOVEMBER Statisztika',
        'DECEMBER Statisztika',
        'JANUÁR Statisztika',
        'FEBRUÁR Statisztika',
      ].includes(p.eventName);
      const isSport = p.eventName.includes('AI Analytics');
      const type: TimelinePeriod['type'] = isMonthly ? 'monthly' : isSport ? 'sport' : 'weekly';

      let shortName = p.eventName
        .replace(' Statisztika', '')
        .replace(' AI Analytics', '')
        .replace('2026. ', '');

      if (isMonthly) {
        if (p.eventName.includes('NOVEMBER')) shortName = "Nov '25";
        else if (p.eventName.includes('DECEMBER')) shortName = "Dec '25";
        else if (p.eventName.includes('JANUÁR')) shortName = "Jan '26";
        else if (p.eventName.includes('FEBRUÁR')) shortName = "Feb '26";
      } else if (type === 'weekly') {
        shortName = shortName
          .replace('január', 'Jan')
          .replace('február', 'Feb')
          .replace(/\.$/, '')
          .trim();
      }

      const allPhotos = s.szerencsejatekAllusersAllphotos || s.allImages || 0;
      const hostessPhotos = s.szerencsejatekHostessAllphotos || 0;
      const selfies = Math.max(0, allPhotos - hostessPhotos);
      const registered = s.szerencsejatekAllRegistered || 0;
      const optIns = s.szerencsejatekMarketingOptInNumber || 0;
      // Derived from the same counts that are shown next to it; the stored percentage field is
      // not trusted because it can disagree with the stored counts. null = counts conflict.
      const optInShare = consistentRate(optIns, registered);
      const optInRate = optInShare !== null ? Math.round(optInShare) : null;
      const cta1 = s.szerencsejatekMarketingCTA01 || 0;
      const cta2 = s.szerencsejatekMarketingCTA02 || 0;

      return {
        id: String(p._id),
        name: p.eventName,
        shortName,
        type,
        date: p.eventDate || '',
        slug: p.viewSlug || '',
        allPhotos,
        hostessPhotos,
        selfies,
        registered,
        optIns,
        optInRate,
        qr: s.szerencsejatekFunnelQR || 0,
        url: s.szerencsejatekFunnelURL || 0,
        social: s.szerencsejatekFunnelSocial || 0,
        cta1,
        cta2,
        ctaTotal: cta1 + cta2,
      };
    });

  // 6. Aggregate global totals across the 4 primary monthly cycles
  // The monthly cycles hold the SZRT campaign's own totals (registrations, opt-ins, CTA clicks, touchpoints: stored
  // for that campaign only). The all-data scope shows none of them (owner answer 502, 2026-11-15): its photos come from
  // every event, its registrations and opt-ins are the ones the events outside the campaign stored themselves, and the
  // CTA clicks and touchpoints, which only the campaign stores, stay n/a.
  const cyclePeriods = scopeType === 'global' ? [] : campaignTimeline.filter((t) => t.type === 'monthly');
  const monthlyPeriods = cyclePeriods;
  // Registrations and opt-ins of the all-data scope or any direct scope outside the SZRT monthly campaign cycles:
  // every event outside the SZRT campaign adds the two counts it stored itself (userRegistration, marketingOptin).
  const otherEvents =
    scopeType === 'global'
      ? campaignProjects.filter(
          (p) =>
            !campaignNames.includes(p.eventName) &&
            !(Array.isArray(p.hashtags) && p.hashtags.includes('tippmixreport2026')) &&
            !/tippmix/i.test(String(p.eventName ?? '')),
        )
      : cyclePeriods.length === 0
        ? campaignProjects.filter((p) => !campaignNames.includes(p.eventName))
        : [];
  const sumStat = (key: string) => otherEvents.reduce((acc, p) => acc + toCount(p.stats?.[key]), 0);
  // The marketing opt-ins an operator or sheet stored (marketingOptin). A photo's opt-in is not a marketing opt-in: the
  // photos with a stored opt-in record are the headline of the Fanmass report (owner answer 512), never mixed in here.
  const otherEventOptIns = sumStat('marketingOptin');
  const computedTotalPhotos = monthlyPeriods.reduce((acc, cur) => acc + cur.allPhotos, 0);
  const computedHostessPhotos = monthlyPeriods.reduce((acc, cur) => acc + cur.hostessPhotos, 0);
  const computedSelfies = Math.max(0, computedTotalPhotos - computedHostessPhotos);
  const computedTotalRegistered = cyclePeriods.reduce((acc, cur) => acc + cur.registered, 0) + sumStat('userRegistration');
  const computedTotalOptIns = cyclePeriods.reduce((acc, cur) => acc + cur.optIns, 0) + otherEventOptIns;
  const computedTotalCta1 = monthlyPeriods.reduce((acc, cur) => acc + cur.cta1, 0);
  const computedTotalCta2 = monthlyPeriods.reduce((acc, cur) => acc + cur.cta2, 0);

  const qrTotal = monthlyPeriods.reduce((acc, cur) => acc + cur.qr, 0);
  const urlTotal = monthlyPeriods.reduce((acc, cur) => acc + cur.url, 0);
  const socialTotal = monthlyPeriods.reduce((acc, cur) => acc + cur.social, 0);

  // Owner answers 680 and 682 (2026-12-03): an event with uploaded photo zips takes its photo numbers from them: the
  // match's submitted photos are the uploaded photos, and, when the zips were marked approved / declined, its approved,
  // declined and approval rate too. Its hand-entered photo counts stay stored but are not shown for these numbers.
  let uploadVetting = new Map<string, UploadVetting>();
  try {
    uploadVetting = await loadUploadVetting(db as any, campaignProjects.map((p: any) => String(p._id)));
  } catch {
    // a mocked database in unit tests has no photo_uploads
  }
  // The vetting rate's base for an uploaded event: its photos marked approved or declined (an unmarked zip has none).
  const vettedApprovalBase = new Map<string, number>();
  for (const p of campaignProjects as any[]) {
    const v = uploadVetting.get(String(p._id));
    if (!v || v.photos <= 0) continue;
    const date = (p.eventDate || '').replace(/\./g, '-').replace(/-$/, '').trim();
    const key = `${String(p.eventName || '').toLowerCase().replace(/[^a-z0-9]/g, '')}__${date}`;
    const m = matchesList.find((item) => item.id === key);
    if (!m) continue;
    m.submitted = v.photos;
    m.selfies = Math.max(0, v.photos - (m.hostess || 0));
    if (v.approved + v.declined > 0) {
      m.approved = v.approved;
      m.rejected = v.declined;
      m.approvalRate = Math.round((v.approved / (v.approved + v.declined)) * 100);
      vettedMatchKeys.add(key);
      vettedApprovalBase.set(key, v.approved + v.declined);
    }
  }

  // Fallback for non-monthly campaign scopes
  const matchSubmitted = matchesList.reduce((acc, cur) => acc + cur.submitted, 0);
  const matchHostess = matchesList.reduce((acc, cur) => acc + cur.hostess, 0);

  // Photo vetting: only matches that recorded an approved count take part in the rate
  const vettedMatches = matchesList.filter((m) => vettedMatchKeys.has(m.id));
  const vettedSubmitted = vettedMatches.reduce((acc, cur) => acc + (vettedApprovalBase.get(cur.id) ?? cur.approved + cur.rejected), 0);
  const vettedApproved = vettedMatches.reduce((acc, cur) => acc + cur.approved, 0);

  const totalPhotos = computedTotalPhotos > 0 ? computedTotalPhotos : matchSubmitted;
  const hostessPhotos = computedHostessPhotos > 0 ? computedHostessPhotos : matchHostess;
  const selfies = computedSelfies > 0 ? computedSelfies : Math.max(0, totalPhotos - hostessPhotos);
  const totalRegistered = computedTotalRegistered;
  const totalOptIns = computedTotalOptIns;
  const totalCtaClicks = computedTotalCta1 + computedTotalCta2;

  // Approved / checked (approved + refused) in photo vetting; null when no match recorded both counts
  const vettingApprovalRate = consistentRate(vettedApproved, vettedSubmitted);

  // Opted in / unique users, else registrations: the classic reports' rule too (register 850). A campaign month stores registrations only.
  const optInPairs = optInCoverage([
    ...otherEvents.map((p) => p.stats || {}),
    ...cyclePeriods.map((c) => ({ userRegistration: c.registered, marketingOptin: c.optIns })),
  ]);
  const weightedOptInRate = consistentRate(optInPairs.optIns, optInPairs.users);
  const avgPhotosPerUser =
    totalPhotos > 0 && totalRegistered > 0
      ? Number((totalPhotos / totalRegistered).toFixed(2))
      : null;

  // The timeline: the campaign's cycles for a campaign scope; for the all-data scope every month that has events, from
  // the events themselves (owner answer 501: the timeline covers the Camera months too, not only the SZRT cycles)
  const timelinePeriods: TimelinePeriod[] = scopeType === 'global' ? eventMonths(matchesList, otherEvents) : campaignTimeline;

  // 7. Sports Breakdown
  // Only sports that occur in the scope are listed
  const sportsMap: Record<
    string,
    { count: number; photos: number; approved: number; hostess: number }
  > = {};

  for (const m of matchesList) {
    if (!sportsMap[m.sport]) {
      sportsMap[m.sport] = { count: 0, photos: 0, approved: 0, hostess: 0 };
    }
    sportsMap[m.sport].count += 1;
    sportsMap[m.sport].photos += m.submitted;
    sportsMap[m.sport].approved += m.approved;
    sportsMap[m.sport].hostess += m.hostess;
  }

  const matchdayAnalytics = computeMatchdayAnalytics(matchesList);

  const sportsBreakdown = Object.entries(sportsMap).map(([sport, d]) => ({
    sport,
    matchesCount: d.count,
    photos: d.photos,
    approved: d.approved,
    hostess: d.hostess,
    hostessRatio: d.photos > 0 ? Math.round((d.hostess / d.photos) * 100) : 0,
  }));

  // 8. Funnel steps (every value and detail comes from stored counts)
  const funnelSteps = [
    {
      step: 'Discovery & Engagement',
      value: qrTotal + urlTotal + socialTotal,
      detail: `QR (${qrTotal.toLocaleString()}), Web URL (${urlTotal.toLocaleString()}), Social (${socialTotal.toLocaleString()})`,
    },
    {
      step: 'Photo Submissions',
      value: totalPhotos,
      detail: `${hostessPhotos.toLocaleString()} Hostess Assisted + ${selfies.toLocaleString()} Other Photos${avgPhotosPerUser !== null ? ` • ${avgPhotosPerUser} photos/fan avg` : ''}`,
    },
    {
      step: 'Approved in Photo Vetting',
      value: vettedApproved,
      detail:
        vettingApprovalRate !== null
          ? `${vettedApproved.toLocaleString()} of ${vettedSubmitted.toLocaleString()} checked photos approved (${vettingApprovalRate.toFixed(1)}%)${totalPhotos > vettedSubmitted ? `; ${(totalPhotos - vettedSubmitted).toLocaleString()} submitted photos have no vetting record` : ''}`
          : 'n/a (no photo vetting data)',
    },
    {
      step: 'Account Registrations',
      value: totalRegistered,
      detail: `${totalRegistered.toLocaleString()} Accounts Registered${avgPhotosPerUser !== null ? ` (${avgPhotosPerUser} photos/fan avg)` : ''}`,
    },
    {
      step: 'Marketing Opt-In',
      value: totalOptIns,
      detail:
        weightedOptInRate !== null
          ? `${weightedOptInRate.toFixed(1)}% Opt-In to Marketing Campaigns`
          : `${totalOptIns.toLocaleString()} opt-ins recorded`,
    },
    {
      step: 'CTA Click Conversions',
      value: totalCtaClicks,
      detail: `${computedTotalCta1.toLocaleString()} Primary CTA + ${computedTotalCta2.toLocaleString()} Secondary CTA`,
    },
  ];

  // 9. Fanmass Vision Analysis.
  // - For the SZRT campaign scope (or global), load szrt_vision_progress once publishApproved is true.
  // - For any other scope (partner like MTK, event, organization, non-SZRT hashtag/filter), build vision from the
  //   measured Fanmass Camera & Drive analyses of the scope's events.
  let vision: VisionProgressData | null = null;
  try {
    let rawVisionDoc: any = null;
    if (isSzrtVisionScope(scopeType, scopeIdentifier, query.organizationId, resolvedScope.scopeHeader.hashtags)) {
      const szrtDoc = await db.collection('szrt_vision_progress').findOne({ _id: 'szrt_progress' as any });
      if (szrtDoc && isVisionPublishable(szrtDoc)) {
        rawVisionDoc = szrtDoc;
      }
    } else if ((campaignProjects.length > 0 || scopeType === 'partner' || scopeType === 'organization') && typeof (db as any).collection === 'function') {
      try {
        const placeScope = placeScopeFor(scopeType, { partnerId: partner?._id, organizationId: query.organizationId || scopeHeader.id }, sportFilter);
        const measured = await loadMeasuredLayerForProjects(db as unknown as ReportDb, campaignProjects, placeScope);
        const projectsReport: HashtagReport = {
          success: true,
          scope: { type: 'filter', id: `${scopeType}-${scopeIdentifier}`, tags: [] },
          generatedAt: new Date().toISOString(),
          measured,
          calculated: calculateHashtagReport(measured),
          coverage: {
            events: measured.events.length,
            eventsWithCounters: measured.events.filter((e) => e.hasCounters).length,
            eventsWithPhotoResults: measured.events.filter((e) => e.hasPhotoResults).length,
            eventsWithDrivePhotos: measured.events.filter((e) => e.drivePhotos > 0).length,
          },
        };
        const { drive, photos } = projectsReport.measured;
        const analysed = drive.analysed + photos.analysed;
        if (analysed > 0) {
          // The measured layer's names already merge the Camera proof with the event rollups, drive duplicates left out
          const effectivePhotoBrands = photos.brands;
          const effectivePhotoClubs = photos.clubs;

          const addMap = (a: Record<string, number>, b: Record<string, number>) => {
            const out: Record<string, number> = { ...a };
            for (const [k, v] of Object.entries(b ?? {})) out[k] = (out[k] ?? 0) + (Number(v) || 0);
            return out;
          };
          const genders = addMap(drive.genders, photos.genders);
          const rawAges = addMap(drive.ageGroups, photos.ageGroups);
          const emotions = addMap(drive.emotions, photos.emotions);
          const male = genders.male ?? 0;
          const female = genders.female ?? 0;
          const pct = (n: number) => sharePct(n, male + female);
          // Owner answer 681: every uploaded photo counts in the total, also before Fanmass has sent its result.
          let uploadedNotYetSent = 0;
          for (const v of uploadVetting.values()) uploadedNotYetSent += Math.max(0, v.photos - v.delivered);
          const totalImages = drive.photos + photos.analysed + uploadedNotYetSent;
          const mergeLists = <K extends string>(
            dList: Array<{ name: string; count: number }>,
            pList: Array<{ name: string; count: number }>,
            keyName: K
          ) => {
            const map = new Map<string, { name: string; count: number }>();
            for (const row of [...dList, ...pList]) {
              const k = row.name.toLowerCase().trim();
              const prev = map.get(k);
              if (prev) prev.count += row.count;
              else map.set(k, { name: row.name, count: row.count });
            }
            return [...map.values()]
              .sort((a, b) => b.count - a.count)
              .map((row) => ({ [keyName]: row.name, count: row.count }) as any);
          };
          // Marketing opt-in only where a photo recorded one; the photo (image-rights) opt-in is a different consent
          const mktOptIn = photos.withMarketingOptIn ?? null;
          const ctaClicksCount = photos.withCtaClicks ?? 0;
          rawVisionDoc = {
            totalImages,
            processedCount: analysed,
            percent: totalImages > 0 ? Math.round((analysed / totalImages) * 100) : 0,
            status: 'idle',
            currentSport: '',
            currentFile: '',
            lastUpdated: projectsReport.generatedAt,
            optInImages: drive.withOptIn + (photos.withOptIn ?? 0),
            ...(mktOptIn !== null ? { marketingOptInImages: mktOptIn, marketingOptInBase: photos.withOptIn ?? 0 } : {}),
            ...(ctaClicksCount > 0 ? { ctaClickImages: ctaClicksCount } : {}),
            aggregates: {
              totalPeople: drive.people + photos.people.measured,
              genders: { male, female, malePct: pct(male), femalePct: pct(female) },
              referenceMarks: drive.referenceMarks,
              countryMarks: drive.countryMarks,
              detectedMerchandise: addMap(drive.merchandiseCounts ?? {}, photos.merchandise),
              fansWithMerch: (drive.fansWithMerch ?? 0) + (photos.fansWithMerch ?? 0),
              ageGroups: {
                children: (rawAges.children ?? 0) + (rawAges.genAlpha ?? 0) + (rawAges.genBeta ?? 0),
                teens: (rawAges.teens ?? 0) + (rawAges.genZ ?? 0),
                adults: (rawAges.adults ?? 0) + (rawAges.millennial ?? 0) + (rawAges.genX ?? 0),
                seniors: (rawAges.seniors ?? 0) + (rawAges.boomer ?? 0) + (rawAges.silent ?? 0),
              },
              topBrands: mergeLists(drive.brands, effectivePhotoBrands, 'brand'),
              topClubs: mergeLists(drive.clubs, effectivePhotoClubs, 'club'),
              topEmotions: Object.entries(emotions)
                .filter(([em, count]) => count > 0 && em.toLowerCase() !== 'unknown')
                .sort((a, b) => b[1] - a[1])
                .map(([emotion, count]) => ({ emotion, count })),
              sportsBreakdown: {},
            },
            recentImages: [],
            cameraProof: projectsReport.measured.cameraProof,
          };
        }
        // Populate match photo counts for events where only Fanmass Camera/Drive photos exist
        for (const ev of projectsReport.measured.events) {
          const measuredPhotos = ev.drivePhotos + ev.cameraPhotos;
          if (measuredPhotos <= 0) continue;
          const evDate = (ev.date || '').replace(/\./g, '-').replace(/-$/, '').trim();
          const key = `${ev.name.toLowerCase().replace(/[^a-z0-9]/g, '')}__${evDate}`;
          const m = matchesMap.get(key) || matchesList.find((item) => item.matchName === ev.name);
          if (m && m.submitted === 0) {
            m.submitted = measuredPhotos;
            m.selfies = measuredPhotos;
          }
        }
        matchesList.sort((a, b) => (b.submitted ?? 0) - (a.submitted ?? 0) || (b.attendance ?? 0) - (a.attendance ?? 0));
      } catch {
        // Fallback cleanly when mocked DB in unit tests does not implement aggregate/countDocuments
      }
    }

    if (rawVisionDoc) {
      const visionDoc = rawVisionDoc;
      // Fetch official brand & club assets for unified logo resolution
      const [brandAssets, clubRegistry] = await Promise.all([
        db.collection('brand_assets').find({}).toArray().catch(() => []),
        loadCentralizedClubRegistry(db),
      ]);
      const brandMap = new Map<string, any>();
      for (const asset of brandAssets) {
        if (asset.canonicalSlug) brandMap.set(asset.canonicalSlug, asset);
        if (asset.name) brandMap.set(asset.name.toLowerCase().trim(), asset);
        if (asset.aliases && Array.isArray(asset.aliases)) {
          for (const a of asset.aliases) {
            brandMap.set(String(a).toLowerCase().trim(), asset);
          }
        }
      }

      const enrichedBrands = (visionDoc.aggregates?.topBrands || [])
        .filter((b: any) => {
          return !isSportFranchise(b.brand) && !isVenue(b.brand) && !isGenericBrandNoise(b.brand);
        })
        .map((b: any) => {
          const norm = (b.brand || '').toLowerCase().trim();
          const normSlug = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
          const match = brandMap.get(norm) || brandMap.get(normSlug);
          const cluster = getBrandCluster(b.brand);

          return {
            brand: b.brand,
            count: b.count,
            logoUrl: match?.logoUrl || undefined,
            darkLogoUrl: match?.darkLogoUrl || undefined,
            category: match?.category || cluster.label,
            accentColor: match?.accentColor || undefined,
          };
        });

      const cleanClubs = (visionDoc.aggregates?.topClubs || []).filter((c: any) => {
        const norm = (c.club || '').toLowerCase().trim();
        if (
          norm.includes('szerencsej') ||
          norm === 'tippmix' ||
          norm === 'mol' ||
          norm === 'nike' ||
          norm === 'adidas' ||
          norm === 'puma'
        ) {
          return false;
        }
        return true;
      });

      const matchClubToPartner = (club: string, partners: any[]) => {
        const low = club.toLowerCase().trim();
        if (!low || low === 'n/a' || low === 'none') return null;

        if (low.includes('mtk')) {
          return partners.find((p) => p.name && p.name.toLowerCase().includes('mtk'));
        }
        if (low.includes('debrecen') || low.includes('dvsc')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('debrecen') || p.name.toLowerCase().includes('dvsc'))
          );
        }
        if (low.includes('nyíregyház') || low.includes('nyiregyhaz') || low.includes('szpari')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('nyíregyház') ||
                p.name.toLowerCase().includes('nyiregyhaz'))
          );
        }
        if (low.includes('dvtk')) {
          return (
            partners.find(
              (p) => p.name && p.name.toLowerCase().includes('dvtk') && (p.logoUrl || p.logo)
            ) || partners.find((p) => p.name && p.name.toLowerCase().includes('dvtk'))
          );
        }
        if (low.includes('veszprém') || low.includes('veszprem')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('veszprém') || p.name.toLowerCase().includes('veszprem'))
          );
        }
        if (
          low.includes('fehérvár fc') ||
          low.includes('fehervar fc') ||
          low === 'fehérvár' ||
          low.includes('videoton')
        ) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('videoton') ||
                p.name.toLowerCase().includes('fehérvár fc'))
          );
        }
        if (
          low.includes('hydro fehérvár') ||
          low.includes('fehérvár av19') ||
          low.includes('av19')
        ) {
          return (
            partners.find((p) => p.name && p.name.toLowerCase().includes('av19')) ||
            partners.find((p) => p.name && p.name.toLowerCase().includes('alba fehérvár'))
          );
        }
        if (low.includes('sopron')) {
          return (
            partners.find((p) => p.name && p.name.toLowerCase().includes('soproni kc')) ||
            partners.find((p) => p.name && p.name.toLowerCase().includes('sopron'))
          );
        }
        if (low.includes('falco')) {
          return partners.find((p) => p.name && p.name.toLowerCase().includes('falco'));
        }
        if (low.includes('körmend') || low.includes('kormend')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('körmend') || p.name.toLowerCase().includes('kormend'))
          );
        }
        if (low.includes('szolnok')) {
          return partners.find((p) => p.name && p.name.toLowerCase().includes('szolnok'));
        }
        if (low.includes('kaposvár') || low.includes('kaposvar')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('kaposvár') ||
                p.name.toLowerCase().includes('kaposvari'))
          );
        }
        if (low.includes('ose') || low.includes('oroszlány')) {
          return partners.find((p) => p.name && p.name.toLowerCase().includes('ose lions'));
        }
        if (low.includes('szeged') || low.includes('pick')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('pick szeged') ||
                p.name.toLowerCase().includes('szeged'))
          );
        }
        if (low.includes('ferencváros') || low.includes('fradi') || low.includes('ftc')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('ferencváros') || p.name.toLowerCase().includes('ftc'))
          );
        }
        if (low.includes('újpest') || low.includes('ujpest') || low.includes('ute')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('újpest') || p.name.toLowerCase().includes('ujpest'))
          );
        }
        if (low.includes('haladás') || low.includes('haladas')) {
          return partners.find(
            (p) =>
              p.name &&
              (p.name.toLowerCase().includes('haladás') || p.name.toLowerCase().includes('haladas'))
          );
        }
        if (low.includes('honvéd') || low.includes('honved') || low.includes('kispest')) {
          return (
            partners.find((p) => p.name && p.name.toLowerCase().includes('budapest honvéd')) ||
            partners.find((p) => p.name && p.name.toLowerCase().includes('honvéd'))
          );
        }
        if (low.includes('eto') || low.includes('győr') || low.includes('gyor')) {
          if (low.includes('audi') || low.includes('kc') || low.includes('kézi') || low.includes('kezi') || low.includes('handball')) {
            return (
              partners.find((p) => p.name && p.name.toLowerCase().includes('audi eto')) ||
              partners.find((p) => p.name && p.name.toLowerCase().includes('eto') && p.emoji === 'ð¤¾')
            );
          }
          if (low.includes('uni') || low.includes('kosár')) {
            return partners.find((p) => p.name && p.name.toLowerCase().includes('uni győr'));
          }
          if (low.includes('fc') || low.includes('labdarúg') || low.includes('foci')) {
            return (
              partners.find((p) => p.name && (p.name.toLowerCase().includes('eto fc') || p.name.toLowerCase().includes('győr')) && p.emoji === '⚽') ||
              partners.find((p) => p.name && p.name.toLowerCase().includes('eto fc'))
            );
          }
          return (
            partners.find((p) => p.name && p.name.toLowerCase().includes('audi eto')) ||
            partners.find((p) => p.name && p.name.toLowerCase().includes('eto fc')) ||
            partners.find((p) => p.name && (p.name.toLowerCase().includes('eto') || p.name.toLowerCase().includes('győr')))
          );
        }
        return null;
      }

      // Group and sum by canonical club name to eliminate duplicates (INV-003, INV-001)
      const canonicalClubMap = new Map<
        string,
        {
          club: string;
          count: number;
          aliases: string[];
          sport?: string;
        }
      >();

      for (const c of cleanClubs) {
        if (!c.club) continue;
        const canonical = canonicalizeClub(c.club);
        if (!canonical) continue; // Skip generic vision descriptions, artifacts, non-entities

        const canonicalName = canonical.canonicalName;
        const existing = canonicalClubMap.get(canonicalName);
        if (existing) {
          existing.count += c.count;
          if (!existing.aliases.includes(c.club)) {
            existing.aliases.push(c.club);
          }
        } else {
          canonicalClubMap.set(canonicalName, {
            club: canonicalName,
            count: c.count,
            aliases: [c.club],
            sport: canonical.franchise?.sport,
          });
        }
      }

      const rawEnrichedClubs = Array.from(canonicalClubMap.values())
        .map((c) => {
          const matched = matchClubToPartner(c.club, allPartners);
          const clubAsset = clubRegistry.resolveAssetByName(c.club);
          const sport =
            c.sport ||
            clubAsset?.sport ||
            matched?.sportsDb?.strSport ||
            (matched?.categorizedHashtags?.sport?.[0]
              ? matched.categorizedHashtags.sport[0].charAt(0).toUpperCase() +
                matched.categorizedHashtags.sport[0].slice(1)
              : undefined);

          return {
            club: c.club,
            count: c.count,
            logoUrl:
              clubRegistry.resolveLogo({
                partnerId: matched?._id,
                name: matched?.name || c.club,
                fallbackUrl:
                  matched?.logoUrl ||
                  matched?.logo ||
                  matched?.sportsDb?.strTeamBadge ||
                  matched?.sportsDb?.badge ||
                  null,
              }) || undefined,
            partnerId: (matched?._id ? String(matched._id) : clubAsset?.partnerId ? String(clubAsset.partnerId) : undefined),
            partnerSlug: matched?.viewSlug || undefined,
            partnerName: matched?.name || clubAsset?.name || undefined,
            sport,
            homeVenue: matched?.sportsDb?.strStadium || undefined,
            venueCapacity:
              matched?.sportsDb?.intStadiumCapacity || matched?.sportsDb?.venueCapacity || undefined,
            website: matched?.sportsDb?.strWebsite || matched?.sportsDb?.website || undefined,
          };
        });

      // Deduplicate and merge by partner or canonical display identity (INV-003, INV-001)
      const uniqueClubEntityMap = new Map<string, (typeof rawEnrichedClubs)[0]>();
      const partnerIdToKey = new Map<string, string>();
      for (const item of rawEnrichedClubs) {
        // Canonical entity key ensures items with and without partnerId merge cleanly
        const canonicalKey = (item.partnerName || item.club).toLowerCase().trim();
        let targetKey = canonicalKey;
        if (item.partnerId && partnerIdToKey.has(item.partnerId)) {
          targetKey = partnerIdToKey.get(item.partnerId)!;
        }

        const existing = uniqueClubEntityMap.get(targetKey);
        if (existing) {
          existing.count += item.count;
          if (!existing.logoUrl && item.logoUrl) existing.logoUrl = item.logoUrl;
          if (!existing.partnerName && item.partnerName) existing.partnerName = item.partnerName;
          if (!existing.partnerId && item.partnerId) existing.partnerId = item.partnerId;
          if (!existing.partnerSlug && item.partnerSlug) existing.partnerSlug = item.partnerSlug;
          if (!existing.homeVenue && item.homeVenue) existing.homeVenue = item.homeVenue;
          if (!existing.website && item.website) existing.website = item.website;
        } else {
          uniqueClubEntityMap.set(targetKey, { ...item });
          if (item.partnerId) {
            partnerIdToKey.set(item.partnerId, targetKey);
          }
        }
      }

      const enrichedClubs = Array.from(uniqueClubEntityMap.values()).sort((a, b) => b.count - a.count);

      // Enrich sport-specific brand assets and metrics in sportsBreakdown
      const rawSportsBreakdown = visionDoc.aggregates?.sportsBreakdown || {};
      const enrichedSportsBreakdown: Record<string, any> = {};
      for (const [sKey, sVal] of Object.entries(rawSportsBreakdown)) {
        const valObj = sVal as any;
        const sTopBrands = (valObj.topBrands || []).map((b: any) => {
          const match = brandMap.get(b.brand) || brandMap.get(b.brand.toLowerCase());
          return {
            brand: b.brand,
            count: b.count,
            logoUrl: match?.logoUrl || undefined,
          };
        });
        enrichedSportsBreakdown[sKey] = {
          ...valObj,
          topBrands: sTopBrands,
        };
      }

      vision = {
        totalImages: toCount(visionDoc.totalImages),
        processedCount: toCount(visionDoc.processedCount),
        percent: toCount(visionDoc.percent),
        status: visionDoc.status || 'idle',
        currentSport: visionDoc.currentSport || '',
        currentFile: visionDoc.currentFile || '',
        lastUpdated: visionDoc.lastUpdated || '',
        ...(visionDoc.optIn ? { optInImages: toCount(visionDoc.optIn.images) } : visionDoc.optInImages !== undefined ? { optInImages: toCount(visionDoc.optInImages) } : {}),
        ...(visionDoc.marketingOptInImages !== undefined ? { marketingOptInImages: toCount(visionDoc.marketingOptInImages) } : {}),
        // without its own base the share was divided by every opted-in photo, library photos included
        ...(visionDoc.marketingOptInBase !== undefined ? { marketingOptInBase: toCount(visionDoc.marketingOptInBase) } : {}),
        ...(visionDoc.ctaClickImages !== undefined && toCount(visionDoc.ctaClickImages) > 0 ? { ctaClickImages: toCount(visionDoc.ctaClickImages) } : {}),
        ...(Array.isArray(visionDoc.cameraProof) && visionDoc.cameraProof.length > 0 ? { cameraProof: visionDoc.cameraProof } : {}),
        aggregates: {
          totalPeople: toCount(visionDoc.aggregates?.totalPeople),
          genders: visionDoc.aggregates?.genders || {
            male: 0,
            female: 0,
            malePct: 0,
            femalePct: 0,
          },
          ageGroups: visionDoc.aggregates?.ageGroups || {
            children: 0,
            teens: 0,
            adults: 0,
            seniors: 0,
          },
          topBrands: enrichedBrands,
          topClubs: enrichedClubs,
          topVenues: visionDoc.aggregates?.topVenues || [],
          topEmotions: visionDoc.aggregates?.topEmotions || [],
          referenceMarks: visionDoc.aggregates?.referenceMarks,
          countryMarks: visionDoc.aggregates?.countryMarks,
          detectedMerchandise: visionDoc.aggregates?.detectedMerchandise,
          fansWithMerch: visionDoc.aggregates?.fansWithMerch,
          merchandise: visionDoc.aggregates?.merchandise || undefined,
          sportsBreakdown: enrichedSportsBreakdown,
        },
        recentImages: (Array.isArray(visionDoc.recentImages) ? visionDoc.recentImages : []).map(
          (img: any) => ({
            fileName: img.fileName,
            sport: img.sport,
            peopleCount: toCount(img.peopleCount),
            emotions: img.emotions || [],
            brands: img.brands || [],
            clubs: img.clubs || [],
            scene: img.scene || '',
          })
        ),
      };
    }
  } catch (err) {
    console.error('Failed to load vision progress:', err);
  }

  // 10. Demographics come from what the vision model measured; no measurement, no demographics
  const demographics = buildDemographicsFromVision(vision);

  const finalResult: InteractiveReportData = {
    success: true,
    scope: scopeHeader,
    partner: {
      id: String(partner?._id || scopeHeader.id),
      name: scopeHeader.name,
      viewSlug: partner?.viewSlug || scopeHeader.viewSlug || scopeHeader.id,
      logoUrl: partner?.logoUrl || partner?.logo || partner?.sportsDb?.strTeamBadge || undefined,
      emoji: scopeHeader.emoji || 'ð',
    },
    style: {
      name: style?.name || 'Default',
      heroBackground: style?.heroBackground || '',
      pieColor1: style?.pieColor1 || '',
      pieColor2: style?.pieColor2 || '',
      textColor: style?.textColor || undefined,
      kpiIconColor: style?.kpiIconColor || undefined,
      barColor1: style?.barColor1 || undefined,
      barColor2: style?.barColor2 || undefined,
      headingColor: style?.headingColor || undefined,
    },
    summary: {
      totalPhotos,
      hostessPhotos,
      selfies,
      hostessShare: totalPhotos > 0 ? Math.round((hostessPhotos / totalPhotos) * 100) : 0,
      selfieShare: totalPhotos > 0 ? Math.round((selfies / totalPhotos) * 100) : 0,
      totalRegistered,
      totalOptIns,
      avgPhotosPerUser,
      optInRate: weightedOptInRate !== null ? Number(weightedOptInRate.toFixed(1)) : null,
      optInMatched: optInPairs.optIns,
      optInBase: optInPairs.users,
      vettingApprovalRate:
        vettingApprovalRate !== null ? Number(vettingApprovalRate.toFixed(1)) : null,
      totalCtaClicks,
      totalMatches: matchesList.length,
      touchpoints: {
        qr: qrTotal,
        url: urlTotal,
        social: socialTotal,
      },
    },
    timeline: timelinePeriods,
    matches: matchesList,
    sports: sportsBreakdown,
    funnel: funnelSteps,
    demographics,
    vision,
    matchdayAnalytics,
  };

  return enrichInteractiveReportLogos(db, finalResult);
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `YYYY-MM` of a stored date (2026-02-08, 2026.02.08, 2026/2/8), or null. */
export function monthKey(date: unknown): string | null {
  const found = /^(\d{4})[-./](\d{1,2})/.exec(String(date ?? '').trim());
  if (!found || Number(found[2]) < 1 || Number(found[2]) > 12) return null;
  return `${found[1]}-${found[2].padStart(2, '0')}`;
}

/**
 * The all-data timeline: one period per calendar month, its photos summed from the events of that month and its
 * registrations and opt-ins from the events outside the SZRT campaign that stored them. No campaign cycle, CTA or
 * touchpoint figure (owner answer 502). Months without a dated event are not drawn.
 */
export function eventMonths(matches: MatchItem[], otherEvents: Array<{ eventDate?: unknown; stats?: Record<string, unknown> }>): TimelinePeriod[] {
  const months = new Map<string, TimelinePeriod>();
  const period = (key: string): TimelinePeriod => {
    const existing = months.get(key);
    if (existing) return existing;
    const [year, month] = key.split('-');
    const name = `${MONTH_NAMES[Number(month) - 1]} ${year}`;
    const created: TimelinePeriod = {
      id: `month-${key}`, name, shortName: `${name.slice(0, 3)} '${year.slice(2)}`, type: 'monthly', date: `${key}-01`, slug: '',
      allPhotos: 0, hostessPhotos: 0, selfies: 0, registered: 0, optIns: 0, optInRate: null,
      qr: 0, url: 0, social: 0, cta1: 0, cta2: 0, ctaTotal: 0,
    };
    months.set(key, created);
    return created;
  };
  for (const match of matches) {
    const key = monthKey(match.date);
    if (!key) continue;
    const row = period(key);
    row.allPhotos += match.submitted;
    row.hostessPhotos += match.hostess;
    row.selfies += match.selfies;
  }
  for (const event of otherEvents) {
    const key = monthKey(event.eventDate);
    const registered = toCount(event.stats?.userRegistration);
    const optIns = toCount(event.stats?.marketingOptin);
    if (!key || (registered === 0 && optIns === 0)) continue;
    const row = period(key);
    row.registered += registered;
    row.optIns += optIns;
  }
  // the month's rate divides by the same base as the headline rate
  const pairs = new Map<string, { optIns: number; base: number }>();
  for (const event of otherEvents) {
    const key = monthKey(event.eventDate);
    const pair = optInPair(event.stats || {});
    if (!key || !pair) continue;
    const sum = pairs.get(key) ?? { optIns: 0, base: 0 };
    pairs.set(key, { optIns: sum.optIns + pair.optIns, base: sum.base + pair.base });
  }
  for (const [key, row] of months) {
    const rate = consistentRate(pairs.get(key)?.optIns ?? 0, pairs.get(key)?.base ?? 0);
    row.optInRate = rate !== null ? Math.round(rate) : null;
  }
  return [...months.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function getInteractiveReportData(
  partnerSlug: string
): Promise<InteractiveReportData | null> {
  const lower = (partnerSlug || '').toLowerCase().trim();

  // 1. Hashtag scope detection
  if (
    lower === 'szrt' ||
    lower === 'szerencsejatek' ||
    lower === 'ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd' ||
    lower === '694a96990ad78323bea10660' ||
    lower === 'tippmixreport2026' ||
    lower === '#tippmixreport2026' ||
    lower.startsWith('hashtag-') ||
    lower.startsWith('#')
  ) {
    const hashtag = lower.replace(/^#|^hashtag-/, '');
    return getScopedInteractiveReportData({
      type: 'hashtag',
      identifier: hashtag === 'szrt' || hashtag === 'szerencsejatek' ? 'tippmixreport2026' : hashtag,
    });
  }

  // 1b. Filter scope detection
  if (lower.startsWith('filter-')) {
    return getScopedInteractiveReportData({
      type: 'filter',
      identifier: lower.replace(/^filter-/, ''),
    });
  }

  // 1c. Organization scope detection
  if (lower.startsWith('organization-')) {
    return getScopedInteractiveReportData({
      type: 'organization',
      identifier: lower.replace(/^organization-/, ''),
    });
  }

  // 2. Event scope detection
  if (lower.startsWith('event-')) {
    return getScopedInteractiveReportData({
      type: 'event',
      identifier: lower.replace(/^event-/, ''),
    });
  }

  // 3. Partner scope detection
  const cleanPartnerSlug = lower.replace(/^partner-/, '');
  return getScopedInteractiveReportData({
    type: 'partner',
    identifier: cleanPartnerSlug,
  });
}

export interface ScopeResolutionResult {
  scopeType: ScopeType;
  identifier: string;
  organizationId?: string;
  resolvedEventIds: string[];
  scopeMetadata: {
    title: string;
    description?: string;
    partnerId?: string;
    hashtag?: string;
    totalEvents: number;
  };
  partner?: any;
  campaignProjects: any[];
  scopeHeader: ScopeHeader;
}

export interface UniversalAggregateMetrics {
  scope: ScopeResolutionResult;
  totalPhotos: number;
  totalAttendeesDetected: number;
  genderRatio: { male: number; female: number };
  ageDistribution: Record<string, number>;
  emotionBreakdown: Record<string, number>;
  topClubs: Array<{ clubId: string; name: string; count: number; emvEur: number }>;
  topSponsors: Array<{ brandId: string; name: string; count: number; emvEur: number }>;
  generatedAt: string;
}

/** The partner fields the report reads when it matches a club to a partner (name, emoji, badge, venue, sport, link). */
const PARTNER_LOOKUP_FIELDS = Object.fromEntries([
  'name', 'emoji', 'logoUrl', 'logo', 'viewSlug',
  'sportsDb.strSport', 'sportsDb.strTeamBadge', 'sportsDb.badge', 'sportsDb.strStadium', 'sportsDb.intStadiumCapacity',
  'sportsDb.venueCapacity', 'sportsDb.strWebsite', 'sportsDb.website', 'categorizedHashtags.sport', 'sport', 'sports',
].map((field) => [field, 1]));

/** The project fields getScopedInteractiveReportData reads. Every scope fetches nothing else: a full stats document of every project of a scope times the page out. */
const REPORT_PROJECT_FIELDS = Object.fromEntries(
  [
    'eventName', 'eventDate', 'viewSlug', 'slug', 'partner1Id', 'partner2Id', 'organizationId', 'organizationIds', 'competition', 'categorizedHashtags', 'hashtags',
    'venue', 'match', 'weather', 'footballDataFixture.utcDate',
    // what tells a merged duplicate and a period report apart, so the totals leave them out
    'status', 'eventKind', 'isSyntheticRollup', 'competitionType',
    ...[
      'userRegistration', 'marketingOptin', 'camera_consents_accepted', 'uniqueUsers',
      'allImages', 'approvedImages', 'rejectedImages', 'remoteImages', 'hostessImages', 'totalFans',
      'male', 'female', 'genAlpha', 'genYZ', 'genX', 'boomer',
      'szerencsejatekTop10', 'szerencsejatekHostessAllphotos', 'szerencsejatekAllusersAllphotos',
      'szerencsejatekAllRegistered', 'szerencsejatekMarketingOptInNumber',
      'szerencsejatekMarketingCTA01', 'szerencsejatekMarketingCTA02',
      'szerencsejatekFunnelQR', 'szerencsejatekFunnelURL', 'szerencsejatekFunnelSocial',
      'stadiumCapacity', 'eventAttendees', 'eventResultHome', 'eventResultVisitor',
      'matchOutcome', 'venueName', 'venueCity', 'venueIsIndoor', 'weather',
      'capacityUtilizationRate', 'visualCaptureRate',
    ].map((key) => `stats.${key}`),
  ].map((field) => [field, 1]),
);

export async function resolveScopeProjectIds(
  scopeType: ScopeType,
  identifier: string,
  organizationId?: string,
  dbInstance?: any
): Promise<ScopeResolutionResult> {
  const client = await clientPromise;
  const db = dbInstance || client.db(config.dbName);

  const rawId = (identifier || "").trim();
  const scopeIdentifier = rawId.replace(/^#/, "");

  const isSzrtIdentifier = isSzrtScopeIdentifier(scopeIdentifier);

  let partner: any = null;
  let campaignProjects: any[] = [];
  let scopeHeader: ScopeHeader;

  const campaignNames = [
    "NOVEMBER Statisztika",
    "DECEMBER Statisztika",
    "JANUÁR Statisztika",
    "FEBRUÁR Statisztika",
    "2026. január 2 - 6. Statisztika",
    "2026. január 7 - 12. Statisztika",
    "2026. január 13 - 20. Statisztika",
    "2026. január 21 - 26. Statisztika",
    "2026. január 27 - február 2. Statisztika",
    "2026. február 3. - február 10. Statisztika",
    "2026. február 10 - február 17. Statisztika",
    "2026. február 18 - február 28. Statisztika",
    "ICE Hockey AI Analytics",
    "Handball AI Analytics",
    "Football AI Analytics",
    "Basketball AI Analytics",
  ];

  if ((scopeType === "hashtag" && isSzrtIdentifier) || (scopeType === "partner" && isSzrtIdentifier)) {
    if (organizationId && organizationId !== SZRT_ORGANIZATION_ID) {
      return {
        scopeType,
        identifier: scopeIdentifier,
        organizationId,
        resolvedEventIds: [],
        scopeMetadata: {
          title: `#${scopeIdentifier}`,
          description: "No events accessible in this tenant partition.",
          totalEvents: 0,
        },
        partner: null,
        campaignProjects: [],
        scopeHeader: {
          type: scopeType === "hashtag" ? "hashtag" : "partner",
          id: scopeIdentifier,
          name: `#${scopeIdentifier}`,
          viewSlug: scopeIdentifier,
          emoji: "🔒",
          subtitle: "Zero events accessible in this tenant partition.",
          organizationId,
        },
      };
    }

    partner = await db.collection("partners").findOne({
      $or: [
        { viewSlug: "ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd" },
        { name: /szerencsejáték/i },
        ...(ObjectId.isValid("694a96990ad78323bea10660") ? [{ _id: new ObjectId("694a96990ad78323bea10660") }] : []),
      ],
    });

    const tippmixPartners = await db
      .collection("partners")
      .find({ name: /tippmix/i })
      .toArray();
    const tippmixPartnerIds = tippmixPartners.map((p: any) => p._id);
    const tippmixPartnerIdStrings = tippmixPartnerIds.map((id: any) => String(id));

    campaignProjects = await db
      .collection("projects")
      .find({
        $or: [
          { hashtags: "tippmixreport2026" },
          { eventName: { $in: campaignNames } },
          { eventName: /tippmix/i },
          { partner1Id: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
          { partner2Id: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
          { partner1: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
          { partner2: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
        ],
      }, { projection: REPORT_PROJECT_FIELDS })
      .sort({ eventDate: 1 })
      .toArray();

    scopeHeader = {
      type: scopeType === "hashtag" ? "hashtag" : "partner",
      id: scopeType === "hashtag" ? "tippmixreport2026" : (partner?.viewSlug || "szrt"),
      name: partner?.name || "Szerencsejáték Zrt.",
      viewSlug: "szrt",
      emoji: partner?.emoji || "🎯",
      subtitle:
        "Consolidated fan engagement, photo activation volume, and marketing opt-in conversion metrics across national sports events (#tippmixreport2026).",
      organizationId: partner?.organizationId ? String(partner.organizationId) : (organizationId || SZRT_ORGANIZATION_ID),
    };
  } else if (scopeType === "hashtag") {
    const hashtagFilter: any = {
      $or: [
        { hashtags: scopeIdentifier },
        { hashtags: `#${scopeIdentifier}` },
        { hashtags: { $regex: new RegExp(`^#?${escapeRegex(scopeIdentifier)}$`, "i") } },
      ],
    };
    if (organizationId) {
      hashtagFilter.organizationId = organizationId;
    }

    campaignProjects = await db
      .collection("projects")
      .find(hashtagFilter, { projection: REPORT_PROJECT_FIELDS })
      .sort({ eventDate: 1 })
      .toArray();

    scopeHeader = {
      type: "hashtag",
      id: scopeIdentifier,
      name: `#${scopeIdentifier}`,
      viewSlug: scopeIdentifier,
      emoji: "🏷️",
      subtitle: `Consolidated interactive analytics and audience telemetry across #${scopeIdentifier} events.`,
      organizationId,
    };
  } else if (scopeType === "global") {
    // Everything Messmass holds, every project of every organization, in the same report as the others. The report
    // is behind a page password or an admin session (app/global-report): it spans clients, so it is never public.
    // Only the fields the report reads are fetched (a project's full stats document is large, and every project
    // is loaded here), and the sort happens here too, so the database never has to sort whole documents.
    campaignProjects = await db
      .collection("projects")
      .find(organizationId ? { organizationId } : {}, { projection: REPORT_PROJECT_FIELDS })
      .toArray();
    campaignProjects.sort((a: any, b: any) => String(a.eventDate ?? "").localeCompare(String(b.eventDate ?? "")));

    scopeHeader = {
      type: "global",
      id: "all",
      name: "All data",
      viewSlug: "all",
      emoji: "🌍",
      subtitle:
        "Everything Messmass collects: fan engagement, photo activation volume, opt-in conversion and Fanmass visual intelligence across all events, partners and organizations.",
      organizationId,
    };
  } else if (scopeType === "filter") {
    // 1. Find filter definition by slug or _id in filter_slugs
    let filterDoc: any = await db.collection("filter_slugs").findOne({ slug: scopeIdentifier });
    if (!filterDoc && ObjectId.isValid(scopeIdentifier)) {
      filterDoc = await db.collection("filter_slugs").findOne({ _id: new ObjectId(scopeIdentifier) });
    }

    let hashtags: string[] = filterDoc?.hashtags || [];
    // If not found in filter_slugs, treat scopeIdentifier as comma-separated or single hashtag
    if (hashtags.length === 0) {
      hashtags = scopeIdentifier.split(',').map((h: string) => h.trim().replace(/^#/, '')).filter(Boolean);
    }

    const cleanTags = hashtags.map((h: string) => h.replace(/^#/, '').trim());

    // Check if this filter includes the SZRT / Tippmix campaign
    const isTippmixFilter = cleanTags.some(t => isSzrtScopeIdentifier(t)) || isSzrtScopeIdentifier(scopeIdentifier);

    if (isTippmixFilter) {
      partner = await db.collection("partners").findOne({
        $or: [
          { viewSlug: "ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd" },
          { name: /szerencsejáték/i },
          ...(ObjectId.isValid("694a96990ad78323bea10660") ? [{ _id: new ObjectId("694a96990ad78323bea10660") }] : []),
        ],
      });

      const tippmixPartners = await db
        .collection("partners")
        .find({ name: /tippmix/i })
        .toArray();
      const tippmixPartnerIds = tippmixPartners.map((p: any) => p._id);
      const tippmixPartnerIdStrings = tippmixPartnerIds.map((id: any) => String(id));

      const filterQuery: any = {
        $or: [
          { hashtags: { $in: cleanTags } },
          { hashtags: { $in: cleanTags.map(t => `#${t}`) } },
          ...cleanTags.map(t => ({ hashtags: { $regex: new RegExp(`^#?${escapeRegex(t)}$`, "i") } })),
          { eventName: { $in: campaignNames } },
          { eventName: /tippmix/i },
          { partner1Id: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
          { partner2Id: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
          { partner1: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
          { partner2: { $in: [...tippmixPartnerIds, ...tippmixPartnerIdStrings] as any } },
        ],
      };
      if (organizationId) filterQuery.organizationId = organizationId;

      campaignProjects = await db
        .collection("projects")
        .find(filterQuery, { projection: REPORT_PROJECT_FIELDS })
        .sort({ eventDate: 1 })
        .toArray();

      const displayTitle = filterDoc?.name || (cleanTags.length > 0 ? cleanTags.map(t => `#${t}`).join(' ') : (partner?.name || "Szerencsejáték Zrt."));

      scopeHeader = {
        type: "filter",
        id: scopeIdentifier,
        name: displayTitle,
        viewSlug: scopeIdentifier,
        emoji: "🎯",
        subtitle: `Consolidated fan engagement, photo activation volume, and marketing opt-in metrics across ${displayTitle}.`,
        organizationId: partner?.organizationId ? String(partner.organizationId) : organizationId,
        hashtags: cleanTags,
      };
    } else {
      const tagConditions = cleanTags.map(tag => ({
        $or: [
          { hashtags: tag },
          { hashtags: `#${tag}` },
          { hashtags: { $regex: new RegExp(`^#?${escapeRegex(tag)}$`, "i") } },
          { [`categorizedHashtags.${tag}`]: { $exists: true } },
        ]
      }));

      const filterQuery: any = tagConditions.length > 0 ? { $or: tagConditions } : {};
      if (organizationId) filterQuery.organizationId = organizationId;

      campaignProjects = await db
        .collection("projects")
        .find(filterQuery, { projection: REPORT_PROJECT_FIELDS })
        .sort({ eventDate: 1 })
        .toArray();

      const displayTitle = filterDoc?.name || (cleanTags.length > 0 ? cleanTags.map(t => `#${t}`).join(' ') : `Filter: ${scopeIdentifier}`);

      scopeHeader = {
        type: "filter",
        id: scopeIdentifier,
        name: displayTitle,
        viewSlug: scopeIdentifier,
        emoji: "🔍",
        subtitle: `Consolidated interactive analytics and audience telemetry across ${displayTitle}.`,
        organizationId,
        hashtags: cleanTags,
      };
    }
  } else if (scopeType === "organization") {
    const orgSlugRegex = new RegExp(`^${escapeRegex(scopeIdentifier)}$`, "i");
    const orgNormalizedRegex = new RegExp(`^${escapeRegex(scopeIdentifier.replace(/-/g, " "))}$`, "i");
    const orgQuery: any = {
      $or: [
        { slug: orgSlugRegex },
        { viewSlug: orgSlugRegex },
        { name: orgSlugRegex },
        { name: orgNormalizedRegex },
        ...(ObjectId.isValid(scopeIdentifier) ? [{ _id: new ObjectId(scopeIdentifier) }] : []),
      ],
    };
    const orgDoc = await db.collection("organizations").findOne(orgQuery);
    if (!orgDoc) {
      return {
        scopeType,
        identifier: scopeIdentifier,
        organizationId,
        resolvedEventIds: [],
        scopeMetadata: {
          title: `Organization: ${scopeIdentifier}`,
          description: "Organization not found.",
          totalEvents: 0,
        },
        partner: null,
        campaignProjects: [],
        scopeHeader: {
          type: "organization",
          id: scopeIdentifier,
          name: scopeIdentifier,
          viewSlug: scopeIdentifier,
          emoji: "🏛️",
          subtitle: "Organization not found.",
          organizationId,
        },
      };
    }

    const orgId = orgDoc._id;
    const orgIdStr = String(orgId);
    // Single source of truth: delegate organization event selection to the exact same
    // resolver used by Classic Organization Reports so Classic and AI Reports always agree.
    const { projects: scopedOrgProjects } = await resolveOrganizationReportScope(db, orgDoc, {
      eventFilter: null,
    });
    const scopedIds = scopedOrgProjects.map((p: any) => p._id);
    campaignProjects =
      scopedIds.length > 0
        ? await db
            .collection("projects")
            .find({ _id: { $in: scopedIds }, status: { $ne: "merged" } }, { projection: REPORT_PROJECT_FIELDS })
            .sort({ eventDate: 1 })
            .toArray()
        : [];

    scopeHeader = {
      type: "organization",
      id: orgIdStr,
      name: String(orgDoc.name || scopeIdentifier),
      viewSlug: String(orgDoc.slug || orgDoc.viewSlug || scopeIdentifier),
      emoji: String(orgDoc.emoji || "🏛️"),
      subtitle: `Consolidated interactive analytics across all partners and events belonging to ${orgDoc.name || scopeIdentifier}.`,
      organizationId: orgIdStr,
    };
  } else if (scopeType === "partner") {
    if (organizationId) {
      partner = await db.collection("partners").findOne({
        organizationId,
        $or: [
          { viewSlug: scopeIdentifier },
          { slug: scopeIdentifier },
          { name: new RegExp(`^${escapeRegex(scopeIdentifier)}$`, "i") },
          ...(ObjectId.isValid(scopeIdentifier) ? [{ _id: new ObjectId(scopeIdentifier) }] : []),
        ],
      });
    } else {
      partner = await findPartnerByIdentifier(db as any, scopeIdentifier);
    }

    if (!partner) {
      return {
        scopeType,
        identifier: scopeIdentifier,
        organizationId,
        resolvedEventIds: [],
        scopeMetadata: {
          title: `Partner: ${scopeIdentifier}`,
          description: "Partner not found.",
          totalEvents: 0,
        },
        partner: null,
        campaignProjects: [],
        scopeHeader: {
          type: "partner",
          id: scopeIdentifier,
          name: scopeIdentifier,
          viewSlug: scopeIdentifier,
          emoji: "🛡️",
          subtitle: `Partner not found.`,
          organizationId,
        },
      };
    }

    const partnerId = partner._id;
    const partnerIdStr = String(partner._id);
    const showOnlyTeam1Events = partner.showOnlyTeam1Events === true;

    const partnerProjectFilter: any = {
      $or: showOnlyTeam1Events
        ? [
            { partner1Id: partnerId },
            { partner1Id: partnerIdStr },
            { partner1: partnerId },
            { partner1: partnerIdStr },
          ]
        : [
            { partner1Id: partnerId },
            { partner2Id: partnerId },
            { partner1Id: partnerIdStr },
            { partner2Id: partnerIdStr },
            { partner1: partnerId },
            { partner2: partnerId },
            { partner1: partnerIdStr },
            { partner2: partnerIdStr },
          ],
    };
    const leagueEvents = await leagueEventsFilter(db, partner);
    if (leagueEvents) partnerProjectFilter.$or.push(leagueEvents);
    if (organizationId) {
      partnerProjectFilter.organizationId = organizationId;
    }

    campaignProjects = await db
      .collection("projects")
      .find(partnerProjectFilter, { projection: REPORT_PROJECT_FIELDS })
      .sort({ eventDate: 1 })
      .toArray();

    scopeHeader = {
      type: "partner",
      id: String(partner._id),
      name: partner.name,
      viewSlug: partner.viewSlug || scopeIdentifier,
      emoji: partner.emoji || "🛡️",
      subtitle: `Official Partner Engagement & Activation Report for ${partner.name}.`,
      organizationId: partner.organizationId ? String(partner.organizationId) : organizationId,
    };
  } else {
    // Event scope
    let project = null;
    const eventFilter: any = {};
    if (ObjectId.isValid(scopeIdentifier)) {
      eventFilter._id = new ObjectId(scopeIdentifier);
    } else {
      eventFilter.slug = scopeIdentifier;
    }
    if (organizationId) {
      eventFilter.organizationId = organizationId;
    }

    project = await db.collection("projects").findOne(eventFilter);
    if (!project) {
      const fallbackFilter: any = {
        $or: [{ viewSlug: scopeIdentifier }, { _id: scopeIdentifier as any }],
      };
      if (organizationId) {
        fallbackFilter.organizationId = organizationId;
      }
      project = await db.collection("projects").findOne(fallbackFilter);
    }

    if (!project) {
      return {
        scopeType,
        identifier: scopeIdentifier,
        organizationId,
        resolvedEventIds: [],
        scopeMetadata: {
          title: `Event: ${scopeIdentifier}`,
          description: "Event not found.",
          totalEvents: 0,
        },
        partner: null,
        campaignProjects: [],
        scopeHeader: {
          type: "event",
          id: scopeIdentifier,
          name: scopeIdentifier,
          viewSlug: scopeIdentifier,
          emoji: "🏟️",
          subtitle: `Event not found.`,
          organizationId,
        },
      };
    }

    campaignProjects = [project];
    const homePartnerRef = project.partner1Id || project.partner2Id || project.partner1 || project.partner2;
    if (homePartnerRef) {
      const pidStr = String(homePartnerRef);
      partner = await db.collection("partners").findOne(
        ObjectId.isValid(pidStr) ? { $or: [{ _id: new ObjectId(pidStr) }, { _id: pidStr as any }] } : { _id: pidStr as any }
      );
    }
    scopeHeader = {
      type: "event",
      id: String(project._id),
      name: project.eventName || "Event Analytics Report",
      viewSlug: project.slug || scopeIdentifier,
      emoji: partner?.emoji || "🏟️",
      subtitle: `Match telemetry, photo activation, and attendee demographics for ${project.eventName}.`,
      organizationId: project.organizationId ? String(project.organizationId) : organizationId,
    };
  }

  // Match Classic Reports: exclude merged duplicates across all multi-event scopes,
  // and exclude period_report rollup rows from organization, partner, and global scopes
  // (preserving SZRT hashtag/filter campaign cycle rows where timeline cycles rely on them).
  if (scopeType !== "event") {
    const excludePeriodReports =
      scopeType === "organization" || scopeType === "partner" || scopeType === "global";
    campaignProjects = campaignProjects.filter(
      (p: any) =>
        p?.status !== "merged" &&
        (!excludePeriodReports || inferEventKind(p) !== "period_report")
    );
  }

  return {
    scopeType,
    identifier: scopeIdentifier,
    organizationId,
    resolvedEventIds: campaignProjects.map((p: any) => String(p._id)),
    scopeMetadata: {
      title: scopeHeader.name,
      description: scopeHeader.subtitle,
      partnerId: partner ? String(partner._id) : undefined,
      hashtag: scopeType === "hashtag" ? scopeIdentifier : undefined,
      totalEvents: campaignProjects.length,
    },
    partner,
    campaignProjects,
    scopeHeader,
  };
}
