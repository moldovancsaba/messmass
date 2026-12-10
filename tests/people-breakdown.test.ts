// WHAT: Every people breakdown adds up to the people, for old, new and mixed photo rows (messmass#638).

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));
let driveRows: Record<string, unknown>[] = [];
let stored: Record<string, unknown> | null = null;
jest.mock('@/lib/fanmassIntegration', () => ({
  __esModule: true,
  nowIso: () => '2026-12-10T00:00:00.000Z',
  getDb: async () => ({ collection: (name: string) => ({
    findOne: async () => (name === 'ai_analysis_summaries' && stored ? { summary: stored } : null),
    ...(name === 'fanmass_event_drive_photos' && { aggregate: (p: Record<string, unknown>[]) => ({ toArray: async () => (p[1].$facet ? [driveFacet(driveRows)] : []) }) }),
  }) }),
}));

import { driveFacet } from './helpers/driveFacet';
import { getAnalysisSummary } from '@/lib/aiAnalysisSummary';
import { DRIVE_PHOTOS_CONTRACT, parseDrivePhotos } from '@/lib/fanmassDrivePhotos';
import { aggregatePhotos } from '@/lib/fanmassPhotoAnalyses';
import { ageGroupsFromAges } from '@/lib/peopleBreakdown';

const EVENT = '65a000000000000000000011';
const total = (counts: unknown, keys?: string[]) => Object.entries(counts as Record<string, number>)
  .filter(([key]) => !keys || keys.includes(key)).reduce((sum, [, n]) => sum + n, 0);
const parsed = (analysis: unknown) => parseDrivePhotos({ contractVersion: DRIVE_PHOTOS_CONTRACT, messmassEventId: EVENT, photos: [{
  photoId: 'Football/a.jpg', assignment: { confidence: 1, method: 'photo_order' }, optIn: { received: true, basis: 'local_drive_policy' }, analysis,
}] }, EVENT).photos[0].analysis;

const oldRow = { people: 5, genders: { male: 1, female: 2 }, ageGroups: { adults: 1 }, emotions: { happy: 2 } };
const newRow = { people: 4, genders: { male: 2, female: 1 }, unidentified: 1, ages: { '9': 1, '19': 1, '64': 1 }, ageUnknown: 1,
  emotions: { neutral: 3 }, smiling: { yes: 1, no: 2, unknown: 1 },
  accessories: { withCap: 1, withoutCap: 3, capUnknown: 0, withGlasses: 0, withoutGlasses: 2, glassesUnknown: 2 }, readerVersion: 1 };

describe('people breakdowns', () => {
  it('groups exact years at 13, 20 and 65', () => {
    expect(ageGroupsFromAges({ '12': 1, '13': 1, '19': 1, '20': 1, '64': 1, '65': 1 })).toEqual({ children: 1, teens: 2, adults: 2, seniors: 1 });
  });

  it('keeps the exact ages and rejects a broken one', () => {
    expect(parsed(newRow)).toMatchObject({ ages: newRow.ages, unidentified: 1, readerVersion: 1, ageGroups: { children: 1, teens: 1, adults: 1, seniors: 0 } });
    expect(parsed({ ...newRow, analysedAt: '2026-12-10T12:36:47.229187Z' })).toMatchObject({ analysedAt: '2026-12-10T12:36:47.229187Z' });
    for (const bad of [{ ages: { '121': 1 } }, { ages: { x: 1 } }, { ageUnknown: -1 }, { smiling: { maybe: 1 } }, { analysedAt: 'yesterday' }]) {
      expect(() => parsed({ ...newRow, ...bad })).toThrow();
    }
  });

  it.each([['old', [oldRow]], ['new', [newRow]], ['mixed', [oldRow, newRow]]])('drive %s rows add up', async (_, rows) => {
    stored = null;
    driveRows = rows.map((analysis) => ({ eventId: EVENT, analysis: parsed(analysis) }));
    const summary = (await getAnalysisSummary(EVENT))!.summary;
    const people = rows.reduce((sum, row) => sum + row.people, 0);
    for (const key of ['genderProjection', 'ageProjection', 'emotionProjection', 'smileProjection']) expect([key, total(summary[key])]).toEqual([key, people]);
    expect(total(summary.accessoryProjection, ['withCap', 'withoutCap', 'capUnknown'])).toBe(people);
    expect(total(summary.accessoryProjection, ['withGlasses', 'withoutGlasses', 'glassesUnknown'])).toBe(people);
  });

  it('Camera old and new rows add up with the drive rows', async () => {
    const camera = aggregatePhotos(EVENT, [
      { summary: { peopleCounts: { measured: 2 }, genderProjection: { male: 1 }, ageGroups: { adults: 1 }, smilingCount: 1, accessoryProjection: { withCap: 1 } }, boxes: {} },
      { summary: { peopleCounts: { measured: 3 }, genderProjection: { female: 3 }, ages: { '70': 2 }, ageGroups: { adults: 9 },
        smiling: { yes: 1, no: 2 }, accessories: { withoutCap: 3 }, accessoryProjection: { withoutCap: 9 } }, boxes: {} },
    ]);
    expect(camera).toMatchObject({ ageProjection: { adults: 1, seniors: 2 }, smileProjection: { yes: 2, no: 2 }, accessoryProjection: { withCap: 1, withoutCap: 3 } });
    stored = camera;
    driveRows = [{ eventId: EVENT, analysis: parsed(oldRow) }];
    const summary = (await getAnalysisSummary(EVENT))!.summary;
    for (const key of ['genderProjection', 'ageProjection', 'emotionProjection', 'smileProjection']) expect([key, total(summary[key])]).toEqual([key, 10]);
  });
});
