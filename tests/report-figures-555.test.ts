// tests/report-figures-555.test.ts
// WHAT: Two report figure rules: drive photos are counted once (their local-library Camera copies are left out), and an
//     unknown figure stays null (n/a) instead of reading as 0.
// WHY: Answer 555: the local-library Camera rows inflated analysed photos, people, demographics and names; a missing
//     attendance or result showed as 0% occupancy, 0% win rate or a 0 : 0 score.

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(), nowIso: () => '2026-12-01T00:00:00.000Z' }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));

import { computeMatchdayAnalytics, storedMatchOutcome, storedMatchScore } from '@/lib/interactiveReportAggregator';
import { loadMeasuredLayerForProjects, withoutDriveDuplicates, type ReportDb } from '@/lib/hashtagReport/measured';
import { visionFromReport } from '@/lib/hashtagReport/dashboard';
import { calculate } from '@/lib/hashtagReport/calculated';
import type { MatchItem } from '@/components/theme/interactive-report/types';
import { driveAggregate } from './helpers/driveFacet';

const cameraRow = (id: string, source: string | undefined, people: number, male: number) => ({
  _id: id, eventId: 'e1', status: 'completed', ...(source ? { source } : {}),
  summary: { peopleCounts: { measured: people }, genderProjection: { male } }, optIn: { received: true },
});

describe('drive photos counted once', () => {
  const camera = [cameraRow('real', undefined, 2, 2), cameraRow('copy', 'local_storage', 5, 5)];
  // The stored rollup was built with the local-library copy in it
  const storedRollup = { photoResultsReceived: 2, peopleCounts: { measured: 7 }, genderProjection: { male: 7 } };
  const matches = (filter: Record<string, any>, row: Record<string, any>) =>
    filter.source?.$ne !== undefined ? row.source !== filter.source.$ne : filter.source === undefined || row.source === filter.source;
  const proofMatches: Array<Record<string, any>> = [];
  const db = {
    collection: (name: string) => ({
      countDocuments: async () => 0,
      aggregate: (pipeline: Array<Record<string, any>>) => {
        if (name !== 'fanmass_camera_photo_analyses') return driveAggregate(() => [])(pipeline);
        const match = pipeline[0].$match;
        const rows = camera.filter((row) => matches(match, row));
        return { toArray: async () => {
          if (pipeline[1]?.$group?._id === '$eventId') return [...new Set(rows.map((row) => row.eventId))].map((_id) => ({ _id }));
          if (pipeline[1]?.$group) return [{ analysed: rows.length, withOptIn: rows.length, withMarketingOptIn: 0, withCtaClicks: 0 }];
          proofMatches.push(match);
          return [];
        } };
      },
      find: (filter: Record<string, any>) => ({
        toArray: async () => name === 'ai_analysis_summaries'
          ? [{ eventId: 'e1', summary: storedRollup }]
          : camera.filter((row) => matches(filter, row)),
      }),
    }),
  } as unknown as ReportDb;

  it('leaves the local-library rows out of every Camera filter', () => {
    expect(withoutDriveDuplicates({ eventId: 'e1' })).toEqual({ eventId: 'e1', source: { $ne: 'local_storage' } });
  });

  it('counts only the real Camera result in photos, people, genders, proof and the event row', async () => {
    const measured = await loadMeasuredLayerForProjects(db, [{ _id: 'e1', eventName: 'Derby', eventDate: '2026-02-01' }]);
    expect(measured.photos.analysed).toBe(1);
    expect(measured.photos.people.measured).toBe(2);
    expect(measured.photos.genders.male).toBe(2);
    expect(measured.photos.withOptIn).toBe(1);
    expect(measured.events[0].cameraPhotos).toBe(1);
    expect(proofMatches.every((match) => match.source?.$ne === 'local_storage')).toBe(true);
  });
});

describe('unknown figures stay null', () => {
  const match = (extra: Partial<MatchItem>): MatchItem => ({
    id: 'm', matchName: 'A#B', cleanName: 'A x B', date: '2026-01-01', partnerName: '', venue: 'V', sport: 'Football',
    submitted: 0, approved: 0, rejected: 0, hostess: 0, selfies: 0, approvalRate: 0, ...extra,
  });

  it('counts seats only where attendance is recorded, so occupancy is not understated', () => {
    const a = computeMatchdayAnalytics([match({ venueCapacity: 10000, attendance: 5000 }), match({ venueCapacity: 20000 })]);
    expect(a.totalVenueCapacity).toBe(10000);
    expect(a.avgCapacityUtilization).toBe(50);
  });

  it('returns null rates when nothing was recorded, and an honest 0 when it was', () => {
    const none = computeMatchdayAnalytics([match({ venueCapacity: 20000, outcome: 'scheduled' })]);
    expect(none.avgCapacityUtilization).toBeNull();
    expect(none.avgVisualCaptureRate).toBeNull();
    expect([none.homeWinRate, none.drawRate, none.awayWinRate]).toEqual([null, null, null]);
    const decided = computeMatchdayAnalytics([match({ outcome: 'away_win', visualCaptureRate: 0 })]);
    expect([decided.homeWinRate, decided.drawRate, decided.awayWinRate]).toEqual([0, 0, 100]);
    expect(decided.avgVisualCaptureRate).toBe(0);
  });

  it('reads the blank 0 : 0 of a new event as no score, a recorded result as a score', () => {
    expect(storedMatchScore({ eventResultHome: 0, eventResultVisitor: 0 })).toEqual({ home: null, visitor: null });
    // the import script turned blank 0 : 0 scores into draws (and copied them into match): no result, no draw
    expect(storedMatchScore({ eventResultHome: 0, eventResultVisitor: 0 }, { homeScore: 0, visitorScore: 0 })).toEqual({ home: null, visitor: null });
    expect(storedMatchOutcome({ eventResultHome: 0, eventResultVisitor: 0, matchOutcome: 'draw' }, { homeScore: 0, visitorScore: 0, outcome: 'draw' })).toBeUndefined();
    expect(storedMatchOutcome({ eventResultHome: 2, eventResultVisitor: 0, matchOutcome: 'home_win' })).toBe('home_win');
    expect(storedMatchScore({ eventResultHome: 2, eventResultVisitor: 0 })).toEqual({ home: 2, visitor: 0 });
    expect(storedMatchScore({ eventResultHome: 0, eventResultVisitor: 0 }, { homeScore: 1, visitorScore: 3 })).toEqual({ home: 1, visitor: 3 });
  });

  it('never reports the photo opt-in as a marketing opt-in', async () => {
    const empty = await loadMeasuredLayerForProjects({ collection: () => ({}) } as unknown as ReportDb, []);
    const report = {
      success: true as const, scope: { type: 'hashtag' as const, id: 'x', tags: ['x'] }, generatedAt: '2026-12-01T00:00:00.000Z',
      measured: { ...empty, drive: { ...empty.drive, photos: 4, analysed: 4, withOptIn: 4 } },
      calculated: calculate(empty),
      coverage: { events: 0, eventsWithCounters: 0, eventsWithPhotoResults: 0, eventsWithDrivePhotos: 0 },
    };
    report.measured.photos = { ...report.measured.photos, withMarketingOptIn: 0 };
    const vision = visionFromReport(report);
    expect(vision?.optInImages).toBe(4);
    expect(vision?.marketingOptInImages).toBe(0);
  });
});
