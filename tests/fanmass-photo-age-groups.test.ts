// tests/fanmass-photo-age-groups.test.ts
// WHAT: A Camera photo's face-crop age groups count in the event's age split; its years count only without them.
// WHY: Fanmass's local model gives years for ~2% of people, so Camera events showed no age split (2026-12-05).

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(), nowIso: () => '2026-12-05T00:00:00.000Z' }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));

import { aggregatePhotos } from '@/lib/fanmassPhotoAnalyses';
import { deriveCompleteFanmassReportStats } from '@/lib/aiDemographicStats';

describe('Camera photo age groups', () => {
  it('counts the groups, falls back to years per photo, never both', () => {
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
});
