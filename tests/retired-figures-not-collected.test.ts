// tests/retired-figures-not-collected.test.ts
// WHAT: No import or recalculation writes a retired figure, and none removes a stored one.
// WHY: Owner decisions 813 and 817 (register 866): stop collecting them, keep every stored value.

import { ObjectId } from 'mongodb';
import { isNoLongerCollected, onlyCollectedFigures } from '@/lib/figureRegister';
import { getSheetHeaderRow } from '@/lib/googleSheets/columnMap';
import { rowsToEvents } from '@/lib/googleSheets/rowMapper';

afterEach(() => jest.resetModules());

it('knows the per-country columns, and keeps the figures live charts read', () => {
  for (const key of ['bitlyClicksByCountryHU', 'bitlyClicksByCountrynull', 'bitlyCountryCount', 'totalGames', 'visitCta1', 'fanmassProhibitedAlcoholCount']) {
    expect(isNoLongerCollected(key)).toBe(true);
  }
  for (const key of ['bitlyClicksByCountry', 'bitlyCountry1', 'bitlyCountry1Clicks', 'bitlyTopCountry', 'bitlyTotalClicks', 'bitlyClicksFromQRCode', 'stadium', 'fanmassProhibitedNudityCount']) {
    expect(isNoLongerCollected(key)).toBe(false);
  }
  expect(onlyCollectedFigures({ female: 0, indoor: 5 })).toEqual({ female: 0 });
});

it('a sheet pull skips retired columns, and a new sheet has none', () => {
  const map = {
    5: { field: 'eventDate', type: 'date', required: true },
    6: { field: 'stats.female', type: 'number' },
    7: { field: 'stats.outdoor', type: 'number' },
    8: { field: 'stats.stadium', type: 'number' },
  } as never;
  const { events } = rowsToEvents([['id', 'A', 'B', '', '', '2026-11-01', 3, 4, 5]], map);
  expect(events[0].stats).toEqual({ female: 3, stadium: 5 });
  expect(getSheetHeaderRow().filter(isNoLongerCollected)).toEqual([]);
});

it('a link recalculation writes the top countries but not the retired country count', async () => {
  const bulkWrite = jest.fn(async (_ops: any[]) => ({ modifiedCount: 1 }));
  jest.doMock('@/lib/db', () => ({ __esModule: true, getDb: async () => ({ collection: () => ({ bulkWrite }) }) }));
  jest.doMock('@/lib/bitlyChartAggregator', () => ({
    __esModule: true,
    aggregateBitlyCountries: async () => ({ top5: [{ countryName: 'Hungary', clicks: 9 }], topCountry: { countryName: 'Hungary', clicks: 9 }, totalCountries: 1 }),
  }));
  const { batchEnrichProjectsWithBitlyCountries } = await import('@/lib/bitlyStatsEnricher');
  await batchEnrichProjectsWithBitlyCountries([new ObjectId()]);
  const update = bulkWrite.mock.calls[0][0][0].updateOne.update;
  expect(update.$set).toMatchObject({ 'stats.bitlyCountry1': 'Hungary', 'stats.bitlyTopCountry': 'Hungary', 'stats.bitlyClicksByCountry': 9 });
  expect(Object.keys(update.$set).filter((path) => isNoLongerCollected(path.replace('stats.', '')))).toEqual([]);
  expect(update).not.toHaveProperty('$unset');
});

it('a Fanmass rebuild neither writes nor removes a retired figure', async () => {
  const eventId = new ObjectId().toHexString();
  const pushEventStats = jest.fn(async (..._args: any[]) => {});
  const stored = { fanmassProhibitedAlcoholCount: 0, fanmassBrandRegionTypeSportsCount: 2, fanmassHumanConfirmedPhotos: 0, fanmassOldName: 1 };
  const db = {
    collection: (name: string) => {
      if (name === 'projects') return { findOne: async () => ({ _id: new ObjectId(eventId), stats: stored }) };
      if (name === 'ai_analysis_summaries') return { updateOne: jest.fn(async () => ({})) };
      return { aggregate: () => ({ toArray: async () => [] }), find: () => ({ toArray: async () => [] }), bulkWrite: jest.fn(async () => ({})) };
    },
  };
  jest.doMock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: async () => db, nowIso: () => '2026-12-30T00:00:00.000Z' }));
  jest.doMock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats }));
  const { rebuildFanmassPhotoEventSummary } = await import('@/lib/fanmassPhotoAnalyses');
  await rebuildFanmassPhotoEventSummary(eventId);
  const [, stats, options] = pushEventStats.mock.calls[0];
  expect(Object.keys(stats).filter(isNoLongerCollected)).toEqual([]);
  expect(stats).toHaveProperty('fanmassProhibitedNudityCount');
  expect(options.unset).toEqual(['fanmassOldName']);
});
