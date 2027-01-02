// tests/brand-merge.test.ts
// WHAT: A brand merge keeps what the kept brand had, copies every merged brand first, and is stored completely or not at all; a merge can
//     be undone; only administrators may do it.
// HOW: The real code against a small in-memory database. The photo analyses and the undo use database expressions, so those cases run on a
//      real local MongoDB replica set only: ARCHIVE_TEST_MONGO='mongodb://127.0.0.1:27103/?directConnection=true' npx jest
//      tests/brand-merge.test.ts --env ./tests/helpers/realMongoEnvironment.js. Any other host is refused.
import { NextRequest, NextResponse } from 'next/server';

type Doc = Record<string, any>;

const address = process.env.ARCHIVE_TEST_MONGO;
if (address && !address.startsWith('mongodb://127.0.0.1:')) throw new Error('ARCHIVE_TEST_MONGO must be a local database');
const onRealMongo = address ? it : it.skip;

function memoryClient() {
  let data: Record<string, Doc[]> = {};
  let nextId = 0;
  const matches = (doc: Doc, filter: Doc) =>
    Object.entries(filter).every(([key, want]) =>
      want?.$in ? [doc[key]].flat().some((v) => want.$in.includes(v)) : [doc[key]].flat().some((v) => String(v) === String(want))
    );
  const collection = (name: string): any => {
    const rows = () => (data[name] ??= []);
    return {
      find: (filter: Doc) => ({ toArray: async () => structuredClone(rows().filter((row) => matches(row, filter))) }),
      findOne: async (filter: Doc) => structuredClone(rows().find((row) => matches(row, filter)) ?? null),
      countDocuments: async () => rows().length,
      insertOne: async (doc: Doc) => {
        const _id = String(doc._id ?? `id-${(nextId += 1)}`);
        rows().push({ ...structuredClone({ ...doc, _id }) });
        return { insertedId: _id };
      },
      updateOne: async (filter: Doc, update: Doc, options?: Doc) => {
        let row = rows().find((one) => matches(one, filter));
        if (!row && options?.upsert) rows().push((row = { _id: `id-${(nextId += 1)}`, ...filter, ...update.$setOnInsert }));
        if (row) Object.assign(row, update.$set);
        return { modifiedCount: row ? 1 : 0 };
      },
      // The expressions themselves are checked on a real database.
      updateMany: async (filter: Doc) => ({ modifiedCount: rows().filter((row) => matches(row, filter)).length }),
      deleteOne: async (filter: Doc) => {
        data[name] = rows().filter((row) => !matches(row, filter));
        return { deletedCount: 1 };
      },
    };
  };
  const db: any = { collection, dropDatabase: async () => { data = {}; } };
  return {
    db: () => db,
    close: async () => undefined,
    withSession: (run: any) => run({
      withTransaction: async (work: any) => {
        const before = structuredClone(data);
        try { return await work(); } catch (error) { data = before; throw error; }
      },
    }),
  } as any;
}

let client: any;
let db: any;
let failOn: string | null = null;
const requireAdmin = jest.fn(async (): Promise<any> => null);

jest.mock('@/lib/apiGuards', () => ({ requireAdmin: () => requireAdmin() }));
jest.mock('@/lib/auth', () => ({ getAdminUser: async () => ({ id: 'user-1', role: 'admin' }) }));
jest.mock('@/lib/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
// The database the routes see; `failOn` makes the first write to one collection fail.
jest.mock('@/lib/db', () => ({
  getClient: async () => client,
  getDb: async () => ({
    collection: (name: string) => {
      const real = db.collection(name);
      return name === failOn
        ? new Proxy(real, { get: (target, key) => (['insertOne', 'updateOne', 'updateMany'].includes(String(key)) ? async () => { throw new Error('write failed'); } : target[key].bind(target)) })
        : real;
    },
  }),
}));

import { POST } from '@/app/api/brand-assets/route';
import { DELETE } from '@/app/api/brand-assets/[id]/route';
import { undoBrandMerge } from '@/lib/brands/mergeBrands';

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/brand-assets', { method: 'POST', body: JSON.stringify(body) }));
const merge = (targetBrand: unknown, sourceBrands: unknown) => post({ action: 'merge', targetBrand, sourceBrands });
const all = async (name: string): Promise<Doc[]> => (await db.collection(name).find({}).toArray()).map(({ _id, ...doc }: Doc) => doc);
const brand = (slug: string) => db.collection('brand_assets').findOne({ canonicalSlug: slug });
const snapshot = async () =>
  Object.fromEntries(await Promise.all(['brand_assets', 'brand_canonical_mappings', 'brand_assets_backup', 'brand_merges', 'szrt_vision_analysis', 'reclassified_clubs'].map(async (name) => [name, await all(name)])));

beforeAll(async () => {
  client = address ? await new (globalThis as any).RealMongoClient(address, { serverSelectionTimeoutMS: 3000 }).connect() : memoryClient();
  db = client.db('brand_merge_test');
});
afterAll(async () => { await db.dropDatabase(); await client.close(); });
beforeEach(async () => {
  failOn = null;
  requireAdmin.mockResolvedValue(null);
  await db.dropDatabase();
  for (const asset of [
    { canonicalSlug: 'acme', name: 'Acme', aliases: ['acme', 'acme ltd'], logoUrl: '', darkLogoUrl: 'dark-acme', category: 'bank', accentColor: 'own' },
    { canonicalSlug: 'acme-inc', name: 'Acme Inc', aliases: ['acme inc', 'acme i'], logoUrl: 'logo-inc', darkLogoUrl: 'dark-inc' },
    { canonicalSlug: 'akme', name: 'Akme', aliases: ['akme'], logoUrl: '', darkLogoUrl: '' },
  ]) await db.collection('brand_assets').insertOne(asset);
  await db.collection('brand_canonical_mappings').insertOne({ alias: 'akme', canonical: 'Somebody else' });
  await db.collection('szrt_vision_analysis').insertOne({ photo: 1, brands: ['Akme', 'Other', 'Acme Inc'] });
  await db.collection('szrt_vision_analysis').insertOne({ photo: 2, brands: ['Other'] });
});

describe('merging brands', () => {
  it('moves names and a missing logo to the kept brand, keeps what it had, and copies every merged brand', async () => {
    const res = await merge('Acme', ['Acme Inc', 'Akme', 'Acme']);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({ success: true, sourcesRemoved: 2, logosInherited: 1, analysesUpdated: 1 });
    expect(await brand('acme')).toMatchObject({
      aliases: ['acme', 'acme ltd', 'acme inc', 'akme', 'acme i'], logoUrl: 'logo-inc', darkLogoUrl: 'dark-acme', category: 'bank', accentColor: 'own',
    });
    expect(await brand('acme-inc')).toBeNull();
    const backups = await all('brand_assets_backup');
    expect(backups.map((one) => [one.canonicalSlug, one.mergeId, one.reason])).toEqual([['acme-inc', json.mergeId, 'merge'], ['akme', json.mergeId, 'merge']]);
    expect((await all('brand_canonical_mappings')).every((one) => one.canonical === 'Acme')).toBe(true);
  });

  it.each(['brand_assets_backup', 'brand_canonical_mappings', 'szrt_vision_analysis', 'brand_merges'])('a failed write to %s leaves everything as it was', async (name) => {
    const before = await snapshot();
    failOn = name;

    const res = await merge('Acme', ['Acme Inc', 'Akme']);

    expect(res.status).toBe(500);
    if (name === 'brand_assets_backup') expect((await res.json()).code).toBe('backup_failed');
    expect(await snapshot()).toEqual(before);
  });

  it('refuses unusable names with 400, and anyone but an administrator', async () => {
    const before = await snapshot();
    for (const [target, sources] of [['', ['Akme']], ['Acme', []], ['Acme', ['Acme']], ['Acme', 'Akme'], ['Acme', [1]], [{ $ne: 1 }, ['Akme']], ['x'.repeat(121), ['Akme']], ['Acme', Array.from({ length: 51 }, (_, i) => `b${i}`)]]) {
      const res = await merge(target, sources);
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('invalid_merge_input');
    }
    requireAdmin.mockResolvedValue(NextResponse.json({}, { status: 403 }));
    expect((await merge('Acme', ['Akme'])).status).toBe(403);
    expect(await snapshot()).toEqual(before);
  });

  onRealMongo('rewrites the photo analyses once each, and the undo gives every value back', async () => {
    const before = await snapshot();
    const { mergeId } = await (await merge('Acme', ['Acme Inc', 'Akme'])).json();
    const analyses = await all('szrt_vision_analysis');
    expect([...analyses[0].brands].sort()).toEqual(['Acme', 'Other']);
    expect(analyses[0].brandMergeHistory).toEqual([{ mergeId, brands: ['Akme', 'Other', 'Acme Inc'] }]);
    expect(analyses[1]).toEqual({ photo: 2, brands: ['Other'] });

    const merged = await snapshot();
    const plan = await undoBrandMerge(client, db, mergeId, { apply: false });
    expect(plan).toMatchObject({ restored: ['Acme Inc', 'Akme'], skipped: [], analysesRestored: 1, analysesSkipped: 0 });
    expect(await snapshot()).toEqual(merged);

    await undoBrandMerge(client, db, mergeId, { apply: true });
    const after = await snapshot();
    const plain = (docs: Doc[]) => docs.map(({ updatedAt: _u, brandMergeHistory: _h, ...doc }) => JSON.stringify(doc, Object.keys(doc).sort())).sort();
    for (const name of ['brand_assets', 'brand_canonical_mappings', 'szrt_vision_analysis']) expect(plain(after[name])).toEqual(plain(before[name]));
    await expect(undoBrandMerge(client, db, mergeId, { apply: true })).rejects.toThrow('already undone');
  });
});

describe('removing a brand another way', () => {
  it('a delete and a move to clubs keep a copy, and do nothing without one', async () => {
    const remove = () => DELETE(new NextRequest('http://localhost/x', { method: 'DELETE' }), { params: Promise.resolve({ id: 'akme' }) });
    const move = () => post({ action: 'move-to-club', brandName: 'Acme Inc', clubName: 'Acme FC' });
    const before = await snapshot();
    failOn = 'brand_assets_backup';
    for (const attempt of [remove, move]) {
      const res = await attempt();
      expect(res.status).toBe(500);
      expect((await res.json()).code).toBe('backup_failed');
    }
    expect(await snapshot()).toEqual(before);

    failOn = null;
    expect((await remove()).status).toBe(200);
    expect((await move()).status).toBe(200);
    expect((await all('brand_assets_backup')).map((one) => one.reason)).toEqual(['pre-delete', 'move-to-club']);
    expect((await all('brand_assets')).map((one) => one.canonicalSlug)).toEqual(['acme']);
    expect(await all('reclassified_clubs')).toMatchObject([{ name: 'acme inc', clubName: 'Acme FC' }]);
  });
});
