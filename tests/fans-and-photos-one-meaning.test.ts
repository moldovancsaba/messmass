// tests/fans-and-photos-one-meaning.test.ts
// WHAT: "Fans" and "total images" mean one thing in the formula engine, the analytics calculator, the stats helper and the validator.
// WHY: Audit MS-027. [totalFans] was remote + stadium, the stored total was read first elsewhere, and the analytics calculator used female + male,
//     so one event had three fan counts; allImages had three rules. Numbers are worked out by hand from the one event below.

import { evaluateFormula } from '@/lib/formulaEngine';
import { calculateFanMetrics } from '@/lib/analyticsCalculator';
import { addDerivedMetrics } from '@/lib/projectStatsUtils';
import { detectConsistencyWarnings } from '@/lib/dataValidator';
import { fansCounted, getStoredOrDerivedTotalFans } from '@/lib/totalFans';
import { submittedPhotos } from '@/lib/eventTotals';

// 20 women + 30 men were counted = 50 fans. 100 + 200 were located, and an old import stored 300 as totalFans.
// Photos: 40 + 10 + 5 = 55 by source, 60 + 20 = 80 moderated, allImages stored as 70: the largest is 80.
const event = {
  female: 20, male: 30, remoteFans: 100, stadium: 200, totalFans: 300,
  remoteImages: 40, hostessImages: 10, selfies: 5, approvedImages: 60, rejectedImages: 20, allImages: 70,
  eventAttendees: 1000, merched: 10,
};

describe('fans are the people counted, female + male', () => {
  it('the helper ignores a stored remote + stadium total', () => {
    expect(fansCounted(event)).toBe(50);
    expect(getStoredOrDerivedTotalFans(event)).toBe(50);
  });

  it('counts only whole positive numbers and 0 for a missing record', () => {
    expect(fansCounted({ female: '12', male: -5 })).toBe(12);
    expect(fansCounted({ female: undefined, male: NaN })).toBe(0);
    expect(fansCounted(null)).toBe(0);
  });

  it('the formula engine gives the same number in every form of [totalFans]', () => {
    expect(evaluateFormula('[totalFans]', event as any)).toBe(50);
    expect(evaluateFormula('[totalFans] + 0', event as any)).toBe(50);
    expect(evaluateFormula('[totalFans] / [eventAttendees] * 100', event as any)).toBe(5);
  });

  it('the analytics calculator and the derived stats agree with it', () => {
    expect(calculateFanMetrics(event as any).totalFans).toBe(50);
    expect(addDerivedMetrics(event as any).totalFans).toBe(50);
  });

  it('where only the place was recorded the fan count is 0, not remote + stadium', () => {
    const placeOnly = { remoteFans: 100, stadium: 200, eventAttendees: 1000 };
    expect(fansCounted(placeOnly)).toBe(0);
    expect(evaluateFormula('[remoteFans] + [stadium]', placeOnly as any)).toBe(300); // where they were is still available
  });
});

describe('total images are the photos submitted', () => {
  it('is the largest of all images, approved + rejected, and remote + hostess + selfies', () => {
    expect(submittedPhotos(event)).toBe(80);
  });

  it('the formula engine, the analytics calculator and the derived stats give the same number', () => {
    expect(evaluateFormula('[allImages]', event as any)).toBe(80);
    expect(evaluateFormula('[totalImages]', event as any)).toBe(80);
    expect(evaluateFormula('[allImages] - [selfies]', event as any)).toBe(75);
    expect(addDerivedMetrics(event as any).allImages).toBe(80);
  });
});

describe('the validator uses the same two rules', () => {
  it('says the stored 300 does not match the 50 people counted, and names the 50', () => {
    const warning = detectConsistencyWarnings(event as any).find((w) => w.field === 'totalFans');
    expect(warning?.message).toContain('(300)');
    expect(warning?.message).toContain('(50)');
  });

  it('does not flag the images when the stored total equals the photos submitted', () => {
    const consistent = { ...event, allImages: 80 };
    expect(detectConsistencyWarnings(consistent as any).some((w) => w.field === 'allImages')).toBe(false);
  });
});
