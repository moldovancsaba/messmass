// tests/aggregation-watermark.test.ts
// WHAT: The daily aggregation moves its "changed since" marker only as far as the events it handled.
// WHY: Audit MS-033. A run takes at most 200 changed events, then the marker moved to "now", so every change above 200 was never aggregated.

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({}) }) }));

import { nextWatermark } from '@/lib/eventAggregation';

const at = (iso: string) => new Date(iso);
const events = (n: number, firstIso: string, lastIso: string) =>
  Array.from({ length: n }, (_, i) => ({ updatedAt: i === n - 1 ? lastIso : firstIso }));

describe('nextWatermark', () => {
  const since = at('2026-12-01T00:00:00.000Z');
  const runAt = at('2026-12-13T12:00:00.000Z');

  it('moves to now when the run took fewer than the cap: nothing is waiting', () => {
    expect(nextWatermark(events(199, '2026-12-05T00:00:00.000Z', '2026-12-06T00:00:00.000Z'), since, runAt)).toEqual(runAt);
    expect(nextWatermark([], since, runAt)).toEqual(runAt);
  });

  it('stops at the last change handled when the run took the cap: more may be waiting', () => {
    expect(nextWatermark(events(200, '2026-12-05T00:00:00.000Z', '2026-12-06T10:00:00.000Z'), since, runAt)).toEqual(at('2026-12-06T10:00:00.000Z'));
  });

  it('moves to now when a whole batch changed in one instant, so the job cannot stand still', () => {
    expect(nextWatermark(events(200, '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z'), since, runAt)).toEqual(runAt);
  });

  it('moves to now when the last change has no readable date', () => {
    expect(nextWatermark(events(200, '2026-12-05T00:00:00.000Z', 'not a date'), since, runAt)).toEqual(runAt);
  });

  it('reads a stored date as well as a text, to the millisecond (register 871)', () => {
    const last = at('2026-12-06T10:00:00.123Z');
    const mixed = [...events(199, '2026-12-05T00:00:00.000Z', '2026-12-05T00:00:00.000Z'), { updatedAt: last }];
    expect(nextWatermark(mixed, since, runAt)).toEqual(last);
  });
});
