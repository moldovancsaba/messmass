// The one rule per figure that reports and lists share (registers 846-850).
import { submittedPhotos } from '@/lib/eventTotals';
import { sharePct } from '@/lib/reportChartRules';
import { seatFillPct } from '@/lib/attendanceRate';
import { optInCoverage, optInRateOf, withOptInParts } from '@/lib/organizationReportMetrics';
import { ReportCalculator } from '@/lib/report-calculator';

test('a list counts photos as the event report does: the largest of the three views', () => {
  expect(submittedPhotos({ allImages: 10, remoteImages: 2, hostessImages: 3 })).toBe(10);
  expect(submittedPhotos({ remoteImages: 2, hostessImages: '3', selfies: 4 })).toBe(9);
  expect(submittedPhotos(undefined)).toBe(0);
});

test('a share has one decimal and is 0 without a whole', () => {
  expect(sharePct(1, 16)).toBe(6.3);
  expect(sharePct(1, 0)).toBe(0);
});

test('seat occupancy counts a match only when it has attendance and capacity', () => {
  const matches = [{ attendance: 900, venueCapacity: 1000 }, { attendance: 500 }, { venueCapacity: 800 }];
  expect(seatFillPct(matches)).toBe(90);
  expect(seatFillPct([{ attendance: 500 }])).toBe(0);
});

test('the opt-in rate divides by unique users, and by registrations where there are none', () => {
  const users = { marketingOptin: 20, uniqueUsers: 80, userRegistration: 999 };
  const registrations = { marketingOptin: 10, userRegistration: 40 };
  const silent = { uniqueUsers: 50 }; // no opt-in figure: unknown, not zero
  // a campaign's own field is not the figure the report prints beside the rate
  expect(optInRateOf({ szerencsejatekMarketingOptInNumber: 40, szerencsejatekAllRegistered: 40 })).toBeNull();
  const conflict = { marketingOptin: 9, uniqueUsers: 3 };
  expect(optInRateOf(users)).toBe(25);
  expect(optInRateOf(registrations)).toBe(25);
  expect(optInRateOf(silent)).toBeNull();
  expect(optInRateOf(conflict)).toBeNull();
  expect(optInCoverage([users, registrations, silent, conflict])).toEqual({ optIns: 30, users: 120, covered: 2, total: 4 });
});

test('a total keeps opt-ins and their base together, and the chart uses them', () => {
  const events = [{ marketingOptin: 10, uniqueUsers: 100 }, { marketingOptin: 50 }].map(withOptInParts);
  const total = events.reduce<Record<string, number>>((sum, stats) => {
    for (const [key, value] of Object.entries(stats)) sum[key] = (sum[key] ?? 0) + (value as number);
    return sum;
  }, {});
  // the second event has nothing to divide by, so its 50 opt-ins stay out of the rate (the old rule printed 60%)
  const chart = { chartId: 'opt', type: 'kpi', title: 'Opt-in', order: 1, isActive: true, formula: '([marketingOptin] / [uniqueUsers]) * 100' };
  expect(ReportCalculator.calculateSingleChart(chart as never, total).kpiValue).toBe(10);
});
