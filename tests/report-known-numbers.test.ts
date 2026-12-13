// tests/report-known-numbers.test.ts
// WHAT: Known-correct report figures. Every expected number below was worked out by hand from the small inputs beside it, not copied from the
//     code's output, plus a check that no share or rate can be above 100 % or below 0.
// WHY: Audit 2026-12-11, wave 3 step 1. No figure had one definition and nothing held the right numbers, so a "participation" of 152 % and an approval
//     of 100 % with rejections on record reached clients unseen. Docs: docs/reporting/METRIC_DICTIONARY.md.

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(), nowIso: () => '2026-12-01T00:00:00.000Z' }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));

import { computeMatchdayAnalytics } from '@/lib/interactiveReportAggregator';
import { calculate, share } from '@/lib/hashtagReport/calculated';
import { loadMeasuredLayerForProjects, type ReportDb } from '@/lib/hashtagReport/measured';
import { consistentRate } from '@/lib/consistentRate';
import { per100Attendees } from '@/lib/attendanceRate';
import { countedOnce, isAdditiveStat, submittedPhotos } from '@/lib/eventTotals';
import type { MatchItem } from '@/components/theme/interactive-report/types';
import { impossibleRates } from './helpers/impossibleRates';

const match = (extra: Partial<MatchItem>): MatchItem => ({
  id: 'm', matchName: 'A#B', cleanName: 'A x B', date: '2026-01-01', partnerName: '', venue: 'V', sport: 'Football',
  submitted: 0, approved: 0, rejected: 0, hostess: 0, selfies: 0, approvalRate: 0, ...extra,
});

describe('a share is never invented, capped or above 100 %', () => {
  it('gives a share only when the part fits in a whole that exists', () => {
    expect(consistentRate(1, 3)).toBeCloseTo(33.333, 3);
    expect(consistentRate(5, 5)).toBe(100);
    expect(consistentRate(0, 5)).toBe(0);
    expect(consistentRate(7, 5)).toBeNull(); // 7 of 5 is not a share: never capped to 100
    expect(consistentRate(1, 0)).toBeNull();
    expect(consistentRate(-1, 5)).toBeNull();
    expect(consistentRate(Number.NaN, 5)).toBeNull();
  });

  it('keeps the counts next to a missing share, one decimal otherwise', () => {
    expect(share(1, 3, 'photos', 'approved').value).toBe(33.3);
    expect(share(7, 5, 'photos', 'approved')).toMatchObject({ value: null, numerator: 7, denominator: 5 });
    expect(share(null, 10, 'photos', 'approved')).toMatchObject({ value: null, numerator: null, denominator: 10 });
  });

  it('the checker finds a 152 % participation and a share above 100 in a nested report', () => {
    expect(impossibleRates({ a: { avgParticipationRate: 152.2, okRate: 99.9 }, b: [{ capacityPct: -1 }], sightingsPer100: { per100: 152 } }))
      .toEqual(['a.avgParticipationRate = 152.2', 'b.0.capacityPct = -1']);
    expect(impossibleRates({ x: { value: 101, numerator: 5, denominator: 4 } })).toEqual(['x.value = 101']);
    expect(impossibleRates({ avgRate: Number.NaN })).toEqual(['avgRate = NaN']);
  });
});

describe('the hashtag report calculations (hand-worked numbers)', () => {
  const build = async (override: { counters?: Record<string, number>; photos?: Record<string, unknown>; drive?: Record<string, unknown> }) => {
    const empty = await loadMeasuredLayerForProjects({ collection: () => ({}) } as unknown as ReportDb, []);
    return {
      ...empty,
      counters: { ...empty.counters, ...override.counters },
      photos: { ...empty.photos, ...override.photos },
      drive: { ...empty.drive, ...override.drive },
    } as typeof empty;
  };

  it('computes every share from the stated parts', async () => {
    const layer = await build({
      counters: { camera_images_taken: 200, camera_images_approved: 150, camera_images_rejected: 30, camera_consents_accepted: 100 },
      photos: { analysed: 120, withOptIn: 90, genders: { male: 300, female: 100 } },
      drive: { photos: 400, placed: 300, placedOverHalf: 150, analysed: 200, withOptIn: 100 },
    });
    const c = calculate(layer);
    expect(c.approvalRate.value).toBe(83.3); // 150 approved of 180 decided (150 + 30), not of the 200 taken
    expect(c.analysedShare.value).toBe(60); // 120 analysed of 200 taken
    expect(c.consentShare.value).toBe(50); // 100 of 200 taken
    expect(c.optInShare.value).toBe(75); // 90 of the 120 analysed
    expect(c.maleShare.value).toBe(75); // 300 of the 400 with a gender
    expect(c.drivePlacedShare.value).toBe(75); // 300 of 400
    expect(c.driveConfidentShare.value).toBe(50); // 150 of the 300 placed
    expect(c.driveAnalysedShare.value).toBe(50);
    expect(c.driveOptInShare.value).toBe(25);
    expect(c.photoOptInShare).toMatchObject({ numerator: 190, denominator: 520, value: 36.5 }); // (100 + 90) of (400 + 120)
    expect(impossibleRates(c)).toEqual([]);
  });

  it('says nothing when a part is missing or larger than its whole', async () => {
    const noRejections = calculate(await build({ counters: { camera_images_taken: 200, camera_images_approved: 150 } }));
    expect(noRejections.approvalRate.value).toBeNull(); // rejections not recorded: unknown, not "100 % approved"
    const conflict = calculate(await build({ photos: { analysed: 120, withOptIn: 150 } }));
    expect(conflict.optInShare.value).toBeNull(); // 150 opt-ins on 120 photos cannot be a share
    expect(conflict.optInShare).toMatchObject({ numerator: 150, denominator: 120 }); // the counts stay visible
    expect(impossibleRates(noRejections)).toEqual([]);
    expect(impossibleRates(conflict)).toEqual([]);
  });
});

describe('matchday figures (hand-worked numbers)', () => {
  // M1 10,000 seats, 8,000 came, home win, 400 people seen, 100 women + 120 men counted
  // M2 20,000 seats, 10,000 came, draw, 700 people seen
  // M3 no capacity, 5,000 came, away win, no people seen
  // M4 attendance and capacity unknown, not played yet
  const matches = [
    match({ venueCapacity: 10000, attendance: 8000, outcome: 'home_win', peopleDetected: 400, demographics: { female: 100, male: 120 } as MatchItem['demographics'] }),
    match({ venueCapacity: 20000, attendance: 10000, outcome: 'draw', peopleDetected: 700 }),
    match({ attendance: 5000, outcome: 'away_win' }),
    match({ outcome: 'scheduled' }),
  ];
  const a = computeMatchdayAnalytics(matches);

  it('prints occupancy from the matches that have both seats and a gate, and nothing else', () => {
    expect(a.totalVenueCapacity).toBe(30000); // M1 + M2; M3 has no seats, M4 nothing
    expect(a.attendanceWithCapacity).toBe(18000); // 8,000 + 10,000
    expect(a.avgCapacityUtilization).toBe(60); // 18,000 of 30,000
    expect(a.totalGateAttendance).toBe(23000); // every recorded gate: 8,000 + 10,000 + 5,000
  });

  it('counts per 100 attendees only over matches that have both numbers', () => {
    expect(a.sightingsPer100).toMatchObject({ people: 1100, attendance: 18000, events: 2, per100: 6.1 }); // 1,100 of 18,000
    expect(a.fansPer100).toMatchObject({ people: 220, attendance: 8000, events: 1, per100: 2.8 }); // 220 of 8,000 = 2.75
    expect(per100Attendees([match({ attendance: 100 })], () => 5)).toEqual({ per100: 5, people: 5, attendance: 100, events: 1 });
    expect(per100Attendees([match({ attendance: 100 })], () => 0)).toBeNull();
    expect(per100Attendees([match({ attendance: 100, peopleDetected: 250 })], (m) => m.peopleDetected ?? 0)?.per100).toBe(250); // a count per 100, may pass 100
  });

  it('counts results only from played matches', () => {
    expect([a.homeWins, a.draws, a.awayWins]).toEqual([1, 1, 1]);
    expect([a.homeWinRate, a.drawRate, a.awayWinRate]).toEqual([33.3, 33.3, 33.3]);
  });

  it('leaves out a gate over the capacity plus 10 % instead of setting it to the capacity (audit MS-034)', () => {
    // 11,000 at 10,000 seats is within the 10 % allowance and counts as it is; 20,000 at 10,000 seats cannot be right, so it is not counted at all
    const over = computeMatchdayAnalytics([
      match({ venueCapacity: 10000, attendance: 11000, outcome: 'home_win' }),
      match({ venueCapacity: 10000, attendance: 20000, outcome: 'draw' }),
    ]);
    expect(over.totalGateAttendance).toBe(11000);
    expect(over.attendanceWithCapacity).toBe(11000);
    expect(over.totalVenueCapacity).toBe(10000);
  });

  it('no share in the matchday figures is impossible', () => {
    expect(impossibleRates(a)).toEqual([]);
    expect(impossibleRates(computeMatchdayAnalytics([]))).toEqual([]);
    expect(computeMatchdayAnalytics([]).avgCapacityUtilization).toBeNull();
  });
});

describe('adding up several events', () => {
  it('adds counts, never a rate', () => {
    expect(isAdditiveStat('allImages')).toBe(true);
    expect(isAdditiveStat('female')).toBe(true);
    for (const key of ['capacityUtilizationRate', 'optInRate', 'fanmassSmilingPct', 'engagementPercent', 'conversionShareRatio']) {
      expect(isAdditiveStat(key)).toBe(false);
    }
  });

  it('leaves out the week rows of a month that has its own row', () => {
    const rows = [
      { eventName: 'JANUÁR Statisztika', people: 100 },
      { eventName: '2026. január 5-11. Statisztika', people: 60 },
      { eventName: '2026. január 12-18. Statisztika', people: 40 },
      { eventName: '2026. február 2-8. Statisztika', people: 30 }, // no FEBRUÁR row in the list: its week rows are the only record
      { eventName: 'Derby', people: 7 },
    ];
    const once = countedOnce(rows);
    expect(once.map((r) => r.eventName)).toEqual(['JANUÁR Statisztika', '2026. február 2-8. Statisztika', 'Derby']);
    expect(once.reduce((sum, r) => sum + r.people, 0)).toBe(137); // 100 + 30 + 7, not 237
  });
});

describe('photos submitted for an event', () => {
  it('is the largest of the three stored views, so approvals and refusals can never exceed it', () => {
    expect(submittedPhotos({ allImages: 0, approvedImages: 670, rejectedImages: 204 })).toBe(874); // was shown as 670 submitted and 100 % approved
    expect(submittedPhotos({ allImages: 900, approvedImages: 670, rejectedImages: 204 })).toBe(900);
    expect(submittedPhotos({ remoteImages: 10, hostessImages: 20, selfies: 537 })).toBe(567); // selfies count
    expect(submittedPhotos({})).toBe(0);
    expect(submittedPhotos({ allImages: 'x', approvedImages: -5, rejectedImages: null })).toBe(0); // not a count: 0, not NaN
  });

  it('puts approval at the share of checked photos', () => {
    const submitted = submittedPhotos({ allImages: 0, approvedImages: 670, rejectedImages: 204 });
    expect(consistentRate(670, 670 + 204)).toBeCloseTo(76.66, 2);
    expect(consistentRate(670, submitted)).toBeCloseTo(76.66, 2);
  });
});
