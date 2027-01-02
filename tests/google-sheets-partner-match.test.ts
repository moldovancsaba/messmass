// tests/google-sheets-partner-match.test.ts
// WHAT: The sheet pull touches only events of the partner whose sheet is pulled,
//     writes field-level updates by _id, and writes nothing on a dry run (messmass#581).
// WHY: The pull matched events by googleSheetUuid alone, so a UUID pasted into
//     another partner's sheet overwrote that partner's event.

import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { partnerMatch, createSheetSyncDbAccess } from '@/lib/googleSheets/sheetEventUpdate';

const PID = new ObjectId('65a000000000000000000011');

describe('partnerMatch', () => {
  it('covers partnerId, partner1Id and partner1 in ObjectId and string form', () => {
    const m = partnerMatch(PID);
    const hex = PID.toHexString();
    expect(m.$or).toEqual(expect.arrayContaining([
      { partnerId: PID }, { partnerId: hex }, { partner1Id: PID }, { partner1Id: hex }, { partner1: PID },
    ]));
  });
});

function fakeProjects(existing: any[], foreign: any[]) {
  const calls: Array<{ op: string; filter: any; update?: any; options?: any }> = [];
  return {
    calls,
    col: {
      find: jest.fn((filter: any, options?: any) => {
        calls.push({ op: 'find', filter, options });
        return { toArray: async () => (filter.$nor ? foreign : existing) };
      }),
      updateOne: jest.fn(async (filter: any, update: any) => {
        calls.push({ op: 'updateOne', filter, update });
        return { matchedCount: 1, modifiedCount: 1 };
      }),
      insertMany: jest.fn(async () => ({ insertedIds: {} })),
    } as any,
  };
}

describe('createSheetSyncDbAccess', () => {
  const update = { $set: { 'stats.remoteImages': 3, googleSheetModifiedAt: 'x', googleSheetSource: 'sheet', googleSheetSyncedAt: 'x', updatedAt: 'x' } } as any;

  it('looks events up with the partner condition and foreign UUIDs with $nor', async () => {
    const p = fakeProjects([], [{ googleSheetUuid: 'u2', partnerId: new ObjectId('65a0000000000000000000ff') }]);
    const db = createSheetSyncDbAccess({ projects: p.col, partners: {} as any, partnerId: PID, dryRun: false });
    await db.getEventsByUuids(['u1']);
    expect(p.calls[0].filter).toEqual({ googleSheetUuid: { $in: ['u1'] }, ...partnerMatch(PID) });
    const foreign = await db.getForeignUuids(['u2']);
    expect(p.calls[1].filter).toEqual({ googleSheetUuid: { $in: ['u2'] }, $nor: [partnerMatch(PID)] });
    expect(foreign).toEqual([{ uuid: 'u2', ownerPartnerId: '65a0000000000000000000ff' }]);
  });

  it('updates by _id and partner with the field-level update', async () => {
    const p = fakeProjects([], []);
    const db = createSheetSyncDbAccess({ projects: p.col, partners: {} as any, partnerId: PID, dryRun: false });
    await db.updateEvents([{ id: '65b000000000000000000001', uuid: 'u1', update, statsIsObject: true }]);
    expect(p.calls).toHaveLength(1);
    expect(p.calls[0].filter).toEqual({ _id: new ObjectId('65b000000000000000000001'), ...partnerMatch(PID) });
    expect(p.calls[0].update).toBe(update);
  });

  it('first turns a null stats parent into {} (only when it is not an object)', async () => {
    const p = fakeProjects([], []);
    const db = createSheetSyncDbAccess({ projects: p.col, partners: {} as any, partnerId: PID, dryRun: false });
    await db.updateEvents([{ id: '65b000000000000000000001', uuid: 'u1', update, statsIsObject: false }]);
    expect(p.calls[0].filter).toEqual({ _id: new ObjectId('65b000000000000000000001'), stats: { $not: { $type: 'object' } } });
    expect(p.calls[0].update).toEqual({ $set: { stats: {} } });
    expect(p.calls[1].update).toBe(update);
  });

  it('writes nothing on a dry run', async () => {
    const p = fakeProjects([], []);
    const partners = { updateOne: jest.fn() } as any;
    const db = createSheetSyncDbAccess({ projects: p.col, partners, partnerId: PID, dryRun: true });
    await db.updateEvents([{ id: '65b000000000000000000001', uuid: 'u1', update, statsIsObject: false }]);
    await db.createEvents([{ eventName: 'x' }]);
    await db.updatePartnerSyncStats({});
    await db.updatePartnerError('e');
    expect(p.col.updateOne).not.toHaveBeenCalled();
    expect(p.col.insertMany).not.toHaveBeenCalled();
    expect(partners.updateOne).not.toHaveBeenCalled();
  });
});

describe('POST /api/partners/[id]/google-sheet/pull', () => {
  afterEach(() => jest.resetModules());

  function setup(pullSummary: any) {
    const projects = fakeProjects([], []);
    const pull = jest.fn(async (_s: string, _n: string, db: any) => {
      await db.updateEvents([{ id: '65b000000000000000000001', uuid: 'u1', update: { $set: { 'stats.remoteImages': 1 } }, statsIsObject: true }]);
      return pullSummary;
    });
    jest.doMock('@/lib/apiGuards', () => ({ __esModule: true, requireAdminOrEventAccount: jest.fn(async () => null) }));
    jest.doMock('@/lib/googleSheets/pullEvents', () => ({ __esModule: true, pullEventsFromSheet: pull }));
    jest.doMock('@/lib/db', () => ({
      __esModule: true,
      getDb: jest.fn(async () => ({
        collection: (name: string) => name === 'partners'
          ? { findOne: jest.fn(async () => ({ _id: PID, googleSheetConfig: { enabled: true, sheetId: 's', sheetName: 'Events' } })), updateOne: jest.fn() }
          : projects.col,
      })),
    }));
    return { projects, pull };
  }

  const req = (body: any) => new NextRequest('http://localhost/api/partners/x/google-sheet/pull', { method: 'POST', body: JSON.stringify(body) });
  const ctx = { params: Promise.resolve({ id: PID.toHexString() }) };

  it('passes the partner-scoped update filter and returns skippedForeignUuid', async () => {
    const { projects } = setup({ success: true, totalRows: 2, eventsCreated: 0, eventsUpdated: 1, errors: [], skippedForeignUuid: [{ row: 3, uuid: 'u2' }] });
    const { POST } = await import('@/app/api/partners/[id]/google-sheet/pull/route');
    const res = await POST(req({ dryRun: false }), ctx);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.summary.skippedForeignUuid).toEqual([{ row: 3, uuid: 'u2' }]);
    const upd = projects.calls.find((c) => c.op === 'updateOne')!;
    expect(upd.filter).toEqual({ _id: new ObjectId('65b000000000000000000001'), ...partnerMatch(PID) });
    expect(upd.update).toEqual({ $set: { 'stats.remoteImages': 1 } });
  });

  it('writes nothing with dryRun: true', async () => {
    const { projects } = setup({ success: true, totalRows: 1, eventsCreated: 0, eventsUpdated: 1, errors: [] });
    const { POST } = await import('@/app/api/partners/[id]/google-sheet/pull/route');
    const res = await POST(req({ dryRun: true }), ctx);
    expect(res.status).toBe(200);
    expect(projects.calls.filter((c) => c.op === 'updateOne')).toHaveLength(0);
  });
});
