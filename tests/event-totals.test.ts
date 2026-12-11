// tests/event-totals.test.ts
// WHAT: Totals over several events add counts only, and count a campaign month once.

import { countedOnce, isAdditiveStat } from '@/lib/eventTotals';

test('shares and rates are not added, counts are', () => {
  for (const key of ['capacityUtilizationRate', 'optInRate', 'fanmassSmilingPct', 'szerencsejatekMarketingOptInPercentage', 'szerencsejatekMarketingCTA01Conversion']) {
    expect(isAdditiveStat(key)).toBe(false);
  }
  for (const key of ['female', 'male', 'eventAttendees', 'generatedImages', 'fanmassModerationNoneCount', 'visitQrCode']) {
    expect(isAdditiveStat(key)).toBe(true);
  }
});

const names = (list: Array<{ eventName: string }>) => list.map((e) => e.eventName);
const rows = [
  'JANUÁR Statisztika',
  '2026. január 2 - 6. Statisztika',
  '2026. január 27 - február 2. Statisztika',
  '2026. február 3. - február 10. Statisztika',
  'Home x Away',
].map((eventName) => ({ eventName }));

test('weeks are left out only where their month row is counted', () => {
  expect(names(countedOnce(rows))).toEqual(['JANUÁR Statisztika', '2026. február 3. - február 10. Statisztika', 'Home x Away']);
  expect(countedOnce(rows.slice(1))).toEqual(rows.slice(1));
});
