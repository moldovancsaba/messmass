// tests/analytics-calculator-fans.test.ts
// WHAT: Fans are the people counted, and a missing number never turns into a huge rate.

import { aggregateEventMetrics, calculateFanMetrics, calculateMerchMetrics, isProjectAggregatable } from '@/lib/analyticsCalculator';
import { benchmarkMetric } from '@/lib/benchmarkEngine';
import { isEuroChart, oneSideMissing } from '@/lib/reportChartRules';

const stats = { remoteImages: 10, hostessImages: 0, selfies: 5, stadium: 7, female: 30, male: 20, merched: 12 } as never;

test('fans are female plus male, and the rate is already per 100', () => {
  const fans = calculateFanMetrics({ ...(stats as object), eventAttendees: 1000 } as never);
  expect(fans.totalFans).toBe(50);
  expect(fans.engagementRate).toBe(5);
});

test('unknown attendance or no counted fans gives 0, not thousands of percent', () => {
  expect(calculateFanMetrics(stats).engagementRate).toBe(0);
  const nobody = { ...(stats as object), female: 0, male: 0 } as never;
  expect(calculateMerchMetrics(nobody, calculateFanMetrics(nobody)).penetrationRate).toBe(0);
});

test('a two-part chart is not drawn as 100% when one part was never recorded', () => {
  const pair = ['[approvedImages]', '[rejectedImages]'];
  expect(oneSideMissing(pair, { approvedImages: 40 })).toBe(true);
  expect(oneSideMissing(pair, { approvedImages: 40, rejectedImages: 0 })).toBe(false);
  expect(oneSideMissing(['[fanmassGenderMaleCount]', '[fanmassGenderFemaleCount]'], { fanmassGenderMaleCount: 4 })).toBe(false);
});

test('pound figures are estimates too', () => {
  expect(isEuroChart({ formatting: { prefix: '£' } })).toBe(true);
  expect(isEuroChart({ formatting: { suffix: '%' } })).toBe(false);
});

test('an event ranks among the others and itself, never past the end', () => {
  const result = benchmarkMetric(1, [5], 'fans');
  expect(result.rank).toBe(2);
  expect(result.totalInCategory).toBe(2);
});

describe('an event that started with no counts (register 854)', () => {
  const project = { _id: '000000000000000000000001', eventName: 'x', eventDate: '2026-12-19', stats: { selfies: 4, eventAttendees: 100 } };

  it('is aggregated once one photo count is recorded, with the others read as zero', () => {
    expect(isProjectAggregatable(project as never)).toBe(true);
    const aggregate = aggregateEventMetrics(project as never);
    expect(aggregate.demographicMetrics.ageGroups.genYZ).toBe(0);
    expect(aggregate.merchMetrics.totalMerched).toBe(0);
    expect(aggregate.rawStats).toMatchObject({ remoteImages: 0, hostessImages: 0, selfies: 4 });
  });

  it('is left out while nothing is counted', () => {
    expect(isProjectAggregatable({ ...project, stats: { eventAttendees: 100 } } as never)).toBe(false);
  });
});
