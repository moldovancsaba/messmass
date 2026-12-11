// tests/google-sheets-field-level-pull.test.ts
// WHAT: A Google Sheets pull writes stats.<key> only for mapped, non-empty
//     columns and never replaces the stats object (messmass#581).
// WHY: The pull used to $set `stats` to the row's columns, which removed every
//     camera_* counter, Fanmass figure and report text the sheet has no column
//     for, every night on every sheet-linked event.

import fs from 'fs';
import path from 'path';

jest.mock('@/lib/googleSheets/client', () => ({
  __esModule: true,
  readSheetRows: jest.fn(),
  updateSheetRow: jest.fn(),
  findRowByUuid: jest.fn(),
}));

import { readSheetRows } from '@/lib/googleSheets/client';
import { getSheetHeaderRow } from '@/lib/googleSheets/columnMap';
import { generateDynamicColumnMap } from '@/lib/googleSheets/dynamicMapping';
import { eventToRow } from '@/lib/googleSheets/rowMapper';
import { pullEventsFromSheet } from '@/lib/googleSheets/pullEvents';
import { buildSheetEventUpdate } from '@/lib/googleSheets/sheetEventUpdate';
import type { SyncDbAccess } from '@/lib/googleSheets/types';

const NOW = '2026-12-02T10:00:00.000Z';
const PARTNER = '65a000000000000000000011';

describe('buildSheetEventUpdate', () => {
  it('never emits stats as a whole object', () => {
    const u = buildSheetEventUpdate({ eventName: 'A', eventDate: '2026-11-01', stats: { remoteImages: 5 } }, NOW);
    expect(u.$set).not.toHaveProperty('stats');
    expect(u.$set['stats.remoteImages']).toBe(5);
    expect(u.$set.eventName).toBe('A');
    expect(u.$set.googleSheetSource).toBe('sheet');
  });

  it('skips empty values and keys that are not plain stat names', () => {
    const u = buildSheetEventUpdate(
      { stats: { selfies: '', female: null, male: undefined, 'fanmass.x': 3, $where: 1, __proto__x: 2, ok: 0 } as any },
      NOW
    );
    const statKeys = Object.keys(u.$set).filter((k) => k.startsWith('stats.'));
    expect(statKeys.sort()).toEqual(['stats.__proto__x', 'stats.ok']);
    expect(u.$set['stats.ok']).toBe(0);
  });

  it('keeps the stored name and date when the row has none', () => {
    const u = buildSheetEventUpdate({ eventName: '', stats: {} }, NOW);
    expect(u.$set).not.toHaveProperty('eventName');
    expect(u.$set).not.toHaveProperty('eventDate');
    expect(u.$set.googleSheetModifiedAt).toBe(NOW);
  });

  it('writes a cell only when it changed since the last sync, so newer clicker counts survive', () => {
    const stored = { stats: { remoteImages: 120, selfies: 4 }, googleSheetValues: { remoteImages: 50, selfies: 4 } };
    const u = buildSheetEventUpdate({ stats: { remoteImages: 50, selfies: 9 } }, NOW, stored);
    expect(u.$set).not.toHaveProperty('stats.remoteImages');
    expect(u.$set['stats.selfies']).toBe(9);
  });

  it('fills a stat the event does not have yet, and leaves one it has when the row was never synced', () => {
    const u = buildSheetEventUpdate({ stats: { remoteImages: 50, selfies: 9, female: 3 } }, NOW, { stats: { remoteImages: 120, selfies: 0 } });
    expect(u.$set).not.toHaveProperty('stats.remoteImages');
    expect(u.$set['stats.selfies']).toBe(9);
    expect(u.$set['stats.female']).toBe(3);
  });

  it('is idempotent apart from its time stamps', () => {
    const row = { eventName: 'A', stats: { remoteImages: 5 } };
    expect(buildSheetEventUpdate(row, NOW)).toEqual(buildSheetEventUpdate(row, NOW));
  });
});

describe('pullEventsFromSheet (field-level, partner-scoped)', () => {
  const headers = getSheetHeaderRow();
  const map = generateDynamicColumnMap(headers);
  const mine = eventToRow({ googleSheetUuid: 'uuid-mine', eventName: 'Mine', eventDate: '2026-11-01', stats: { remoteImages: 7 } }, map);
  const foreign = eventToRow({ googleSheetUuid: 'uuid-foreign', eventName: 'Theirs', eventDate: '2026-11-02', stats: { remoteImages: 9 } }, map);

  function access(overrides: Partial<SyncDbAccess> = {}) {
    const updates: any[] = [];
    const created: any[] = [];
    const db: SyncDbAccess = {
      getEventsByUuids: jest.fn(async () => [
        { id: '65b000000000000000000001', uuid: 'uuid-mine', data: { stats: { camera_selfies_approved: 12, fanmassPeople: 40, remoteImages: 1 } } },
      ]),
      getForeignUuids: jest.fn(async () => [{ uuid: 'uuid-foreign', ownerPartnerId: '65a0000000000000000000ff' }]),
      createEvents: jest.fn(async (events: any[]) => { created.push(...events); return []; }),
      updateEvents: jest.fn(async (u: any[]) => { updates.push(...u); return []; }),
      updateSheetWithUuid: jest.fn(async () => ({ success: true })),
      updatePartnerSyncStats: jest.fn(async () => ({ success: true })),
      updatePartnerError: jest.fn(async () => ({ success: true })),
      ...overrides,
    };
    return { db, updates, created };
  }

  beforeEach(() => {
    (readSheetRows as jest.Mock).mockReset();
    (readSheetRows as jest.Mock).mockImplementation(async (_id: string, _name: string, startRow: number) =>
      startRow === 1 ? [headers] : [mine, foreign]
    );
  });

  it('updates the own event with stats.<key> only, so camera_* and fanmass keys stay', async () => {
    const { db, updates, created } = access();
    const summary = await pullEventsFromSheet('sheet', 'Events', db, { partnerId: PARTNER, config: { headerRow: 1, dataStartRow: 2 } as any });
    expect(summary.eventsUpdated).toBe(1);
    expect(updates).toHaveLength(1);
    const set = updates[0].update.$set;
    expect(updates[0].id).toBe('65b000000000000000000001');
    expect(set).not.toHaveProperty('stats');
    // the event already has a number and nothing says the cell is newer, so it stays; the row is remembered
    expect(set).not.toHaveProperty('stats.remoteImages');
    expect(set['googleSheetValues.remoteImages']).toBe(7);
    expect(summary.notes).toEqual([{ row: 2, note: expect.stringContaining('remoteImages') }]);
    expect(Object.keys(set).some((k) => k.startsWith('stats.camera_') || k.startsWith('stats.fanmass'))).toBe(false);
    expect(updates[0].update).not.toHaveProperty('$unset');
    expect(created).toHaveLength(0);
  });

  it('skips and reports a row whose UUID belongs to another partner', async () => {
    const { db, updates, created } = access();
    const summary = await pullEventsFromSheet('sheet', 'Events', db, { partnerId: PARTNER, config: { headerRow: 1, dataStartRow: 2 } as any });
    expect(summary.skippedForeignUuid).toEqual([{ row: 3, uuid: 'uuid-foreign' }]);
    expect(updates.map((u) => u.uuid)).toEqual(['uuid-mine']);
    expect(created).toHaveLength(0);
    expect(summary.eventsCreated).toBe(0);
  });

  it('marks a stored stats value that is not an object, so the adapter can repair the parent first', async () => {
    const { db, updates } = access({
      getEventsByUuids: jest.fn(async () => [{ id: '65b000000000000000000001', uuid: 'uuid-mine', data: { stats: null } }]),
    });
    await pullEventsFromSheet('sheet', 'Events', db, { partnerId: PARTNER, config: { headerRow: 1, dataStartRow: 2 } as any });
    expect(updates[0].statsIsObject).toBe(false);
  });
});

describe('no whole-stats write in the sheet pull paths (source)', () => {
  const files = [
    'lib/googleSheets/pullEvents.ts',
    'lib/googleSheets/sheetEventUpdate.ts',
    'app/api/cron/google-sheets-sync/route.ts',
    'app/api/partners/[id]/google-sheet/pull/route.ts',
  ];
  it.each(files)('%s has no $set of stats from a parsed row and no $unset', (file) => {
    const src = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
    expect(src).not.toMatch(/stats:\s*updated\.stats/);
    expect(src).not.toMatch(/\$set:\s*\{\s*\.\.\.update\.data/);
    expect(src).not.toMatch(/\$unset/);
  });

  it('the cron uses the configured database, never client.db() without a name', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'app/api/cron/google-sheets-sync/route.ts'), 'utf8');
    expect(src).not.toMatch(/client\.db\(\s*\)/);
    expect(src).toMatch(/getDb\(\)/);
  });
});
