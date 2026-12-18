// tests/variables-groups-delete.test.ts
// WHAT: DELETE /api/variables-groups needs a valid, existing clicker set, never builds an empty or
//     null-set filter, and only marks groups as deleted (security-embargo issue 14).
// WHY: Without a clickerSetId the route ran deleteMany({}) on every clicker layout of every event,
//     and a non-hex id matched every legacy group with no set.

import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

const SET = '65a000000000000000000011';
type Call = { coll: string; op: string; filter: any; update?: any };

function setup(opts: { setExists?: boolean } = {}) {
  const calls: Call[] = [];
  const record = (coll: string, op: string) => jest.fn(async (filter: any, update?: any) => {
    calls.push({ coll, op, filter, update });
    if (op === 'findOne') return opts.setExists === false ? null : { _id: new ObjectId(SET) };
    return { modifiedCount: 2, matchedCount: 2, deletedCount: 2 };
  });
  const cursor = { sort: () => cursor, toArray: async () => [] };
  jest.doMock('@/lib/apiGuards', () => ({ __esModule: true, requireAdmin: jest.fn(async () => null) }));
  jest.doMock('@/lib/auth', () => ({ __esModule: true, getAdminUser: jest.fn(async () => ({ id: 'admin-1', role: 'admin' })) }));
  jest.doMock('@/lib/db', () => ({
    __esModule: true,
    getDb: jest.fn(async () => ({
      collection: (coll: string) => ({
        findOne: record(coll, 'findOne'),
        updateOne: record(coll, 'updateOne'),
        updateMany: record(coll, 'updateMany'),
        deleteOne: record(coll, 'deleteOne'),
        deleteMany: record(coll, 'deleteMany'),
        countDocuments: jest.fn(async () => 0),
        insertOne: jest.fn(async () => ({ insertedId: new ObjectId(SET) })),
        find: jest.fn((filter: any) => { calls.push({ coll, op: 'find', filter }); return cursor; }),
      }),
    })),
  }));
  return calls;
}

const del = (qs: string) => new NextRequest(`http://localhost/api/variables-groups${qs}`, { method: 'DELETE' });
const writes = (calls: Call[]) => calls.filter((c) => c.coll === 'variablesGroups' && c.op !== 'find' && c.op !== 'findOne');

describe('DELETE /api/variables-groups', () => {
  afterEach(() => jest.resetModules());

  it.each([
    ['no clickerSetId', '', 400],
    ['a non-hex clickerSetId', '?clickerSetId=abc', 400],
    ['a bad groupOrder', `?clickerSetId=${SET}&groupOrder=x`, 400],
  ])('refuses %s and writes nothing', async (_label, qs, status) => {
    const calls = setup();
    const { DELETE } = await import('@/app/api/variables-groups/route');
    const res = await DELETE(del(qs));
    expect(res.status).toBe(status);
    expect(writes(calls)).toEqual([]);
  });

  it('answers 404 for an unknown set and writes nothing', async () => {
    const calls = setup({ setExists: false });
    const { DELETE } = await import('@/app/api/variables-groups/route');
    const res = await DELETE(del(`?clickerSetId=${SET}`));
    expect(res.status).toBe(404);
    expect(writes(calls)).toEqual([]);
  });

  it('soft-deletes every group of one set, never with a null or empty filter', async () => {
    const calls = setup();
    const { DELETE } = await import('@/app/api/variables-groups/route');
    const res = await DELETE(del(`?clickerSetId=${SET}`));
    expect(res.status).toBe(200);
    expect((await res.json()).deletedCount).toBe(2);
    const w = writes(calls);
    expect(w).toHaveLength(1);
    expect(w[0].op).toBe('updateMany');
    expect(w[0].filter).toEqual({ $or: [{ clickerSetId: SET }, { clickerSetId: new ObjectId(SET) }], deletedAt: { $exists: false } });
    expect(JSON.stringify(w[0].filter)).not.toContain('null');
    expect(w[0].update.$set.deletedBy).toBe('admin-1');
    expect(typeof w[0].update.$set.deletedAt).toBe('string');
  });

  it('soft-deletes one group by groupOrder within the set', async () => {
    const calls = setup();
    const { DELETE } = await import('@/app/api/variables-groups/route');
    await DELETE(del(`?clickerSetId=${SET}&groupOrder=3`));
    const w = writes(calls);
    expect(w).toHaveLength(1);
    expect(w[0].op).toBe('updateOne');
    expect(w[0].filter.groupOrder).toBe(3);
    expect(w[0].filter.deletedAt).toEqual({ $exists: false });
  });

  it('GET leaves soft-deleted groups out', async () => {
    const calls = setup();
    const { GET } = await import('@/app/api/variables-groups/route');
    await GET(new NextRequest(`http://localhost/api/variables-groups?clickerSetId=${SET}`));
    const read = calls.find((c) => c.coll === 'variablesGroups' && c.op === 'find');
    expect(read?.filter.deletedAt).toEqual({ $exists: false });
  });

  it('POST of the same groupOrder restores a soft-deleted group', async () => {
    const calls = setup();
    const { POST } = await import('@/app/api/variables-groups/route');
    await POST(new NextRequest('http://localhost/api/variables-groups', {
      method: 'POST', body: JSON.stringify({ clickerSetId: SET, group: { groupOrder: 3, variables: ['female'] } }),
    }));
    const up = calls.find((c) => c.coll === 'variablesGroups' && c.op === 'updateOne');
    expect(up?.update.$unset).toEqual({ deletedAt: '', deletedBy: '' });
  });
});

describe('sources', () => {
  const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');

  it('the route has no hard delete left', () => {
    expect(read('app/api/variables-groups/route.ts')).not.toMatch(/\.(deleteMany|deleteOne)\(/);
  });

  it('the clone of a set skips soft-deleted groups', () => {
    expect(read('app/api/clicker-sets/route.ts')).toMatch(/deletedAt: \{ \$exists: false \}/);
  });

  it('Delete All is disabled without a selected set and says why', () => {
    const page = read('app/admin/clicker-manager/page.tsx');
    expect(page).toContain("disabled: saving || !selectedSetId, title: selectedSetId ? undefined : 'Select a recorder layout first.'");
    expect(page).not.toContain('apiDelete(url)'); // the old Delete All that fell back to the unscoped URL
  });
});
