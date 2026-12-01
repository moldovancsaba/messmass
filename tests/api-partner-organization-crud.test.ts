/**
 * Issue #567: single-entity partner and organization endpoints.
 * tests/admin-workspaces-crud.test.ts covers signed-out 401, bad ids, 404 on GET and the hub payload; this file covers
 * who may read and write, that PUT only sets the fields it knows (never a whole-body write), slug normalising,
 * organization membership changes and PUT on a missing record.
 */
import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';

const partnerId = new ObjectId('65a000000000000000000011');
const orgId = new ObjectId('65a000000000000000000022');
const clubId = new ObjectId('65a000000000000000000044');

type Call = { coll: string; op: string; filter: any; update: any };

function setup(opts: { admin?: boolean; superadmin?: boolean } = {}) {
  const calls: Call[] = [];
  const denied = () => NextResponse.json({ success: false }, { status: 403 });
  jest.doMock('@/lib/apiGuards', () => ({
    __esModule: true,
    requireSession: jest.fn(async () => null),
    requireAdmin: jest.fn(async () => (opts.admin === false ? denied() : null)),
    requireSuperadmin: jest.fn(async () => (opts.superadmin === false ? denied() : null)),
  }));
  jest.doMock('@/lib/clubLogoResolver', () => ({
    __esModule: true,
    loadCentralizedClubRegistry: jest.fn(async () => ({ resolveLogo: () => null })),
    slugifyClub: (s: string) => s.toLowerCase(),
    syncClubAssetAcrossEntities: jest.fn(async () => ({ updatedPartnerIds: [], updatedOrgIds: [] })),
  }));
  jest.doMock('@/lib/logoStorage', () => ({ __esModule: true, rehostLogo: jest.fn(async (u: string) => u) }));
  jest.doMock('@/lib/v3/syncEngine', () => ({ __esModule: true, syncPartnerToV3Entity: jest.fn(async () => undefined) }));
  jest.doMock('@/lib/cameraThemeNotify', () => ({ __esModule: true, notifyCameraPartnerChanged: jest.fn(async () => undefined) }));
  const docs: Record<string, any> = {
    partners: { _id: partnerId, name: 'Ferencvárosi TC', emoji: '⚽', status: 'active', organizationId: orgId },
    organizations: { _id: orgId, name: 'MLSZ', slug: 'mlsz', status: 'active', metadata: { orgType: 'federation', keep: 1 } },
  };
  const cursor = { sort: () => cursor, limit: () => cursor, project: () => cursor, toArray: async () => [] };
  jest.doMock('@/lib/db', () => ({
    __esModule: true,
    getDb: jest.fn(async () => ({
      collection: (name: string) => ({
        findOne: jest.fn(async (q: any) => (docs[name] && String(q?._id) === String(docs[name]._id) ? docs[name] : null)),
        find: jest.fn(() => cursor),
        countDocuments: jest.fn(async () => 0),
        updateOne: jest.fn(async (filter: any, update: any) => {
          calls.push({ coll: name, op: 'updateOne', filter, update });
          return { matchedCount: 1, modifiedCount: 1 };
        }),
        updateMany: jest.fn(async (filter: any, update: any) => {
          calls.push({ coll: name, op: 'updateMany', filter, update });
          return { modifiedCount: 1 };
        }),
      }),
    })),
  }));
  return calls;
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const put = (path: string, body: unknown) =>
  new NextRequest(`http://localhost${path}`, { method: 'PUT', body: JSON.stringify(body) });

afterEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
});

describe('who may read and write', () => {
  it('refuses GET and PUT on a partner to a signed-in non-admin, and writes nothing', async () => {
    const calls = setup({ admin: false });
    const route = await import('@/app/api/partners/[id]/route');
    expect((await route.GET(new NextRequest('http://localhost/api/partners/x'), ctx(partnerId.toString()))).status).toBe(403);
    expect((await route.PUT(put('/api/partners/x', { name: 'X' }), ctx(partnerId.toString()))).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('lets only a superadmin change an organization; an admin may still read it', async () => {
    const calls = setup({ admin: true, superadmin: false });
    const route = await import('@/app/api/organizations/[id]/route');
    expect((await route.PUT(put('/api/organizations/x', { name: 'X' }), ctx(orgId.toString()))).status).toBe(403);
    expect(calls).toHaveLength(0);
    expect((await route.GET(new NextRequest('http://localhost/api/organizations/x'), ctx(orgId.toString()))).status).toBe(200);
  });
});

describe('PUT /api/partners/[id]', () => {
  it('sets only known fields with $set, never the id, stats or edit slug from the body', async () => {
    const calls = setup();
    const route = await import('@/app/api/partners/[id]/route');
    const res = await route.PUT(
      put('/api/partners/x', { name: '  FTC  ', _id: 'evil', stats: { totalFans: 1 }, editSlug: 'hijack', isAdmin: true }),
      ctx(partnerId.toString())
    );
    expect(res.status).toBe(200);
    const write = calls.find((c) => c.coll === 'partners' && c.op === 'updateOne' && String(c.filter._id) === partnerId.toString());
    expect(write).toBeDefined();
    expect(Object.keys(write!.update)).toEqual(expect.arrayContaining(['$set']));
    expect(write!.update.$set.name).toBe('FTC');
    expect(write!.update.$set).not.toHaveProperty('_id');
    expect(write!.update.$set).not.toHaveProperty('stats');
    expect(write!.update.$set).not.toHaveProperty('editSlug');
    expect(write!.update.$set).not.toHaveProperty('isAdmin');
  });

  it('answers 404 for a partner that does not exist and 400 for a body that is not an object', async () => {
    const calls = setup();
    const route = await import('@/app/api/partners/[id]/route');
    expect((await route.PUT(put('/api/partners/x', { name: 'X' }), ctx('65a000000000000000000099'))).status).toBe(404);
    expect((await route.PUT(put('/api/partners/x', 'text'), ctx(partnerId.toString()))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });
});

describe('PUT /api/organizations/[id]', () => {
  it('normalises the slug, keeps the stored metadata and writes with $set', async () => {
    const calls = setup();
    const route = await import('@/app/api/organizations/[id]/route');
    const res = await route.PUT(put('/api/organizations/x', { slug: '  Champions League 2026! ', status: 'inactive' }), ctx(orgId.toString()));
    expect(res.status).toBe(200);
    const write = calls.find((c) => c.coll === 'organizations' && c.op === 'updateOne');
    expect(write!.update.$set.slug).toBe('champions-league-2026');
    expect(write!.update.$set.status).toBe('inactive');
    expect(write!.update.$set.metadata).toMatchObject({ orgType: 'federation', keep: 1 });
  });

  it('never stores an empty slug when the given slug has no letters or digits', async () => {
    const calls = setup();
    const route = await import('@/app/api/organizations/[id]/route');
    await route.PUT(put('/api/organizations/x', { slug: ' !!! ' }), ctx(orgId.toString()));
    expect(calls.find((c) => c.coll === 'organizations')!.update.$set).not.toHaveProperty('slug');
  });

  it('ignores a status that is not active or inactive', async () => {
    const calls = setup();
    const route = await import('@/app/api/organizations/[id]/route');
    await route.PUT(put('/api/organizations/x', { status: 'deleted' }), ctx(orgId.toString()));
    expect(calls.find((c) => c.coll === 'organizations')!.update.$set).not.toHaveProperty('status');
  });

  it('moves membership: valid ids join, other members leave, invalid ids are dropped', async () => {
    const calls = setup();
    const route = await import('@/app/api/organizations/[id]/route');
    await route.PUT(put('/api/organizations/x', { memberPartnerIds: [clubId.toString(), 'not-an-id'] }), ctx(orgId.toString()));
    const leave = calls.find((c) => c.coll === 'partners' && c.op === 'updateMany' && c.update.$unset);
    const join = calls.find((c) => c.coll === 'partners' && c.op === 'updateMany' && c.update.$set?.organizationId);
    expect(leave!.filter._id.$nin.map(String)).toEqual([clubId.toString()]);
    expect(join!.filter._id.$in.map(String)).toEqual([clubId.toString()]);
  });

  it('answers 404 for an organization that does not exist', async () => {
    setup();
    const route = await import('@/app/api/organizations/[id]/route');
    expect((await route.PUT(put('/api/organizations/x', { name: 'X' }), ctx('65a000000000000000000098'))).status).toBe(404);
  });
});
