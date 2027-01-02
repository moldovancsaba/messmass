// tests/brand-assets-single-db.test.ts
// WHAT: The brand-asset routes read and write only the configured database, once per operation,
//     and answer a generic 500 (messmass issue 621).
// WHY: Each save and delete ran twice, the second time on a hardcoded 'messmass' database.

import { NextRequest } from 'next/server';

type Call = { db: string; coll: string; op: string; filter?: unknown };

function setup(dbName: string, opts: { failWrite?: boolean } = {}) {
  const calls: Call[] = [];
  const cursor = { sort: () => cursor, toArray: async () => [] };
  const dbFor = (name: string) => ({
    collection: (coll: string) => ({
      find: jest.fn(() => { calls.push({ db: name, coll, op: 'find' }); return cursor; }),
      findOne: jest.fn(async (filter: unknown) => { calls.push({ db: name, coll, op: 'findOne', filter }); return null; }),
      insertOne: jest.fn(async () => { calls.push({ db: name, coll, op: 'insertOne' }); return {}; }),
      updateOne: jest.fn(async (filter: unknown) => {
        calls.push({ db: name, coll, op: 'updateOne', filter });
        if (opts.failWrite) throw new Error('secret internal detail');
        return { upsertedId: null, matchedCount: 1 };
      }),
      deleteOne: jest.fn(async (filter: unknown) => { calls.push({ db: name, coll, op: 'deleteOne', filter }); return { deletedCount: 1 }; }),
    }),
  });
  jest.doMock('@/lib/apiGuards', () => ({ __esModule: true, requireSession: jest.fn(async () => null), requireAdmin: jest.fn(async () => null) }));
  // A client that would hand out ANY database by name: the routes must ask only through getDb.
  jest.doMock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: (n: string) => dbFor(n || 'default-from-uri') }) }));
  jest.doMock('@/lib/db', () => ({ __esModule: true, getDb: jest.fn(async () => dbFor(dbName)) }));
  return calls;
}

describe('brand-asset routes use one configured database', () => {
  afterEach(() => jest.resetModules());

  it('POST writes brand_assets exactly once, in the configured database', async () => {
    const calls = setup('messmass_dev');
    const { POST } = await import('@/app/api/brand-assets/route');
    const res = await POST(new NextRequest('http://localhost/api/brand-assets', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Nike', logoUrl: 'https://example.com/nike.png' }),
    }));
    expect(res.status).toBe(200);
    const writes = calls.filter((c) => c.op === 'updateOne' && c.coll === 'brand_assets');
    expect(writes).toHaveLength(1);
    expect(new Set(calls.map((c) => c.db))).toEqual(new Set(['messmass_dev']));
  });

  it('DELETE deletes exactly once, in the configured database', async () => {
    const calls = setup('messmass_dev');
    const { DELETE } = await import('@/app/api/brand-assets/[id]/route');
    const res = await DELETE(new NextRequest('http://localhost/api/brand-assets/nike', { method: 'DELETE' }), { params: Promise.resolve({ id: 'nike' }) });
    expect(res.status).toBe(200);
    expect(calls.filter((c) => c.op === 'deleteOne')).toHaveLength(1);
    expect(new Set(calls.map((c) => c.db))).toEqual(new Set(['messmass_dev']));
  });

  it('GET reads szrt_vision_progress only from the configured database', async () => {
    const calls = setup('messmass_dev');
    const { GET } = await import('@/app/api/brand-assets/route');
    const res = await GET();
    expect(res.status).toBe(200);
    expect(calls.filter((c) => c.coll === 'szrt_vision_progress')).toHaveLength(1);
    expect(new Set(calls.map((c) => c.db))).toEqual(new Set(['messmass_dev']));
  });

  it('a failed write answers a generic 500', async () => {
    setup('messmass_dev', { failWrite: true });
    const { POST } = await import('@/app/api/brand-assets/route');
    const res = await POST(new NextRequest('http://localhost/api/brand-assets', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Nike', logoUrl: 'https://example.com/nike.png' }),
    }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'Internal server error' });
  });
});
