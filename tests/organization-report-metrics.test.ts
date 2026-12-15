import { optInCoverage, reportPhotoStats, withOptInCoverage } from '@/lib/organizationReportMetrics';

const chart = { type: 'kpi' as const, chartId: 'marketing-opt-in', title: 'Marketing Opt-in %', kpiValue: 134 };
const formula = '([marketingOptin] / [uniqueUsers]) * 100';

it('uses classified uploads without modifying operator stats or accepting partial delivery', () => {
  const stats = { approvedImages: 134, rejectedImages: 25, selfies: 159 };
  const upload = { approved: 25, declined: 134, photos: 159, delivered: 159 };
  expect(reportPhotoStats(stats, upload)).toEqual({ approvedImages: 25, rejectedImages: 134, selfies: 159, allImages: 159 });
  expect(stats.approvedImages).toBe(134);
  expect(reportPhotoStats(stats, { ...upload, delivered: 158 })).toBe(stats);
  expect(reportPhotoStats(stats, { ...upload, declined: 0 })).toBe(stats);
  expect(reportPhotoStats(stats)).toBe(stats);
});

it('uses only paired counts for a rate and preserves raw opt-ins for other charts', () => {
  const coverage = optInCoverage([{ marketingOptin: 43, uniqueUsers: 84 },
    { marketingOptin: 110, newUsersAdded: 175 }, { marketingOptin: 29, uniqueUsers: 52 }]);
  expect(coverage).toEqual({ optIns: 72, users: 136, covered: 2, total: 3 });
  const result = withOptInCoverage(chart, formula, coverage);
  expect(result.kpiValue).toBeCloseTo(52.94);
  expect(result.title).toContain('2 of 3 events');
  expect(withOptInCoverage(chart, '170 * [marketingOptin]', coverage)).toBe(chart);
});

it('distinguishes measured zero from unavailable rates', () => {
  expect(optInCoverage([{ marketingOptin: 0, uniqueUsers: 10 }]).covered).toBe(1);
  const none = optInCoverage([{ marketingOptin: 10, uniqueUsers: 0 }, { uniqueUsers: 7 }]);
  expect(withOptInCoverage(chart, formula, none).kpiValue).toBe('NA');
});
