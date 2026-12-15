// tests/fanmass-photo-age-groups.test.ts
// WHAT: A Camera photo's face-crop age groups count in the event's age split; its years count only without them.
// WHY: Fanmass's local model gives years for ~2% of people, so Camera events showed no age split (2026-12-05).

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(), nowIso: () => '2026-12-05T00:00:00.000Z' }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));

import { aggregatePhotos, generationsFromAges } from '@/lib/fanmassPhotoAnalyses';
import { deriveCompleteFanmassReportStats } from '@/lib/aiDemographicStats';
import { computeAiCopyPreview } from '@/lib/aiClassicCopy';
import { readDriveSummary } from '@/lib/hashtagReport/measured';

describe('Camera & Upload photo age grouping to generations', () => {
  it('counts legacy ageGroups, falls back to years per photo, never both', () => {
    const withGroups = { summary: { ageGroups: { children: 2, teens: 1, adults: 3, seniors: 0 }, ageHistogram: { '30': 1 } }, boxes: {} };
    const yearsOnly = { summary: { ageHistogram: { '30': 1 } }, boxes: {} };
    const summary = aggregatePhotos('65a000000000000000000011', [withGroups, yearsOnly]) as { ageProjection: Record<string, number> };
    expect(summary.ageProjection.children).toBe(2);
    expect(summary.ageProjection.teens).toBe(1);
    expect(summary.ageProjection.adults).toBe(3);
    expect(summary.ageProjection.seniors).toBeUndefined();
    const generationCounts = Object.entries(summary.ageProjection)
      .filter(([key]) => !['children', 'teens', 'adults', 'seniors'].includes(key))
      .reduce((sum, [, count]) => sum + count, 0);
    expect(generationCounts).toBe(1);
    const stats = deriveCompleteFanmassReportStats(summary as unknown as Record<string, unknown>);
    expect(stats.fanmassAgeChildrenCount).toBe(2);
    expect(stats.fanmassAgeAdultsCount).toBe(3);
  });

  it('converts exact v2 summary.ages into birth-year generations and feeds Pull from AI', () => {
    const v2Photo = {
      summary: {
        peopleCount: 5,
        ages: { '10': 1, '20': 1, '35': 1, '50': 1, '70': 1 },
        ageGroups: { children: 1, teens: 0, adults: 3, seniors: 1 },
      },
      boxes: {},
    };
    const summary = aggregatePhotos('65a000000000000000000012', [v2Photo]) as {
      ageProjection: Record<string, number>;
      ageHistogram: Record<string, number>;
    };
    expect(summary.ageHistogram).toEqual({ '10': 1, '20': 1, '35': 1, '50': 1, '70': 1 });
    expect(summary.ageProjection.children).toBeUndefined();
    const gens = generationsFromAges({ '10': 1, '20': 1, '35': 1, '50': 1, '70': 1 }, new Date('2026-12-15T00:00:00Z'));
    expect(gens).toEqual({ genAlpha: 1, genZ: 1, millennial: 1, genX: 1, boomer: 1 });

    const preview = computeAiCopyPreview({}, { ageProjection: gens });
    const byTarget = Object.fromEntries(preview.readyToFill.map((d) => [d.targetVar, d.aiValue]));
    expect(byTarget.genAlpha).toBe(1);
    expect(byTarget.genYZ).toBe(2);
    expect(byTarget.genX).toBe(1);
    expect(byTarget.boomer).toBe(1);
  });

  it('preserves exact drive ages and legacyAgeGroups in readDriveSummary', () => {
    const { drive } = readDriveSummary({
      totals: [{ photos: 2, placed: 2, placedOverHalf: 2, analysed: 2, withOptIn: 2, people: 3, fansWithMerch: 0 }],
      genders: [{ _id: 'female', count: 3 }],
      ageGroups: [{ _id: 'adults', count: 3 }],
      ages: [{ _id: '22', count: 2 }],
      legacyAgeGroups: [{ _id: 'adults', count: 1 }],
    });
    expect(drive.ages).toEqual({ '22': 2 });
    expect(drive.legacyAgeGroups).toEqual({ adults: 1 });
  });
});
