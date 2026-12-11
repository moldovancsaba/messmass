// tests/camera-link-stats.test.ts
// WHAT: parseLinkStatTotals accepts exactly four whole, non-negative totals; applyLinkStats adds to each stat only what is new since Camera's
//     previous report, in one pipeline update (the database does the arithmetic, so the shape of the update is what is checked here; the arithmetic
//     itself was run on a scratch collection, see docs/architecture.md "Camera integration").

import { ObjectId } from 'mongodb';
import { applyLinkStats, LINK_STAT_KEYS, parseLinkStatTotals } from '@/lib/cameraLinkStats';

const good = { visitQrCode: 12, visitShortUrl: 3, qrscanAndroid: 7, qrscanIphone: 5 };

test('four whole non-negative totals are accepted', () => {
  expect(parseLinkStatTotals({ totals: good })).toEqual({ ok: true, totals: good });
  expect(parseLinkStatTotals({ totals: { ...good, visitQrCode: 0 } }).ok).toBe(true);
});

test('anything else is refused with the name of the first bad total', () => {
  for (const body of [null, 'x', {}, { totals: null }, { totals: [] }, { totals: 5 }]) expect(parseLinkStatTotals(body).ok).toBe(false);
  for (const key of LINK_STAT_KEYS) {
    const missing: Record<string, number> = { ...good };
    delete missing[key];
    expect(parseLinkStatTotals({ totals: missing })).toEqual({ ok: false, error: expect.stringContaining(key) });
    for (const bad of [-1, 1.5, '3', NaN, Infinity, null, 1_000_000_001]) {
      expect(parseLinkStatTotals({ totals: { ...good, [key]: bad } }).ok).toBe(false);
    }
  }
});

test('one update adds what is new since the previous report to the stat as it is now', async () => {
  const calls: Array<{ filter: Record<string, unknown>; update: Array<{ $set: Record<string, unknown> }> }> = [];
  const projects = {
    updateOne: async (filter: Record<string, unknown>, update: Array<{ $set: Record<string, unknown> }>) => {
      calls.push({ filter, update });
      return { matchedCount: 1 };
    },
  };
  const id = new ObjectId();
  expect(await applyLinkStats(projects as never, id, good, '2026-10-07T12:00:00.000Z')).toBe(true);
  expect(calls).toHaveLength(1);
  expect(calls[0].filter).toEqual({ _id: id });
  const set = calls[0].update[0].$set;
  expect(set['cameraLinkStats.totals']).toEqual(good);
  expect(set['cameraLinkStats.updatedAt']).toBe('2026-10-07T12:00:00.000Z');
  for (const key of LINK_STAT_KEYS) {
    expect(set[`stats.${key}`]).toEqual({
      $max: [0, { $add: [{ $ifNull: [`$stats.${key}`, 0] }, { $subtract: [good[key], { $ifNull: [`$cameraLinkStats.totals.${key}`, 0] }] }] }],
    });
  }
});

test('an event that does not exist is reported as not found', async () => {
  const projects = { updateOne: async () => ({ matchedCount: 0 }) };
  expect(await applyLinkStats(projects as never, new ObjectId(), good, 'now')).toBe(false);
});
