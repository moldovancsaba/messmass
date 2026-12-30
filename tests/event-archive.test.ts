// tests/event-archive.test.ts
// WHAT: Deleting an event or partner can be undone (messmass#583, register 877): the routes, the archive and the steps that follow, end to end.
// HOW: The real code against a small in-memory database. To run the same cases on a real MongoDB with transactions and unique indexes, start a
//      local replica set and run: ARCHIVE_TEST_MONGO='mongodb://127.0.0.1:27099/?directConnection=true' npx jest tests/event-archive.test.ts
//      --env ./tests/helpers/realMongoEnvironment.js. Any other host is refused.
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

type Doc = Record<string, any>;

// ---- in-memory database: only the operations this feature uses ----
const get = (doc: Doc, path: string) => path.split('.').reduce<any>((value, key) => value?.[key], doc);
const same = (a: any, b: any) => String(a) === String(b);
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, want]) => {
    if (key === '$or') return want.some((one: Doc) => matches(doc, one));
    const value = get(doc, key);
    const isOperator = want && typeof want === 'object' && !(want instanceof ObjectId) && Object.keys(want)[0]?.startsWith('$');
    if (!isOperator) return Array.isArray(value) ? value.some((v) => same(v, want)) : value !== undefined && same(value, want);
    return Object.entries(want as Doc).every(([op, arg]) => {
      if (op === '$exists') return (value !== undefined) === arg;
      if (op === '$ne') return !same(value, arg);
      if (op === '$in') return (arg as any[]).some((one) => same(one, value));
      if (op === '$gte') return value >= (arg as any);
      if (op === '$regex') return [value].flat().some((v) => v !== undefined && new RegExp(arg as string, 'i').test(v));
      if (op === '$options') return true;
      throw new Error(`operator ${op}`);
    });
  });
}
function change(doc: Doc, update: Doc, inserting = false) {
  const put = (path: string, make: (old: any) => any) => {
    const keys = path.split('.');
    const last = keys.pop()!;
    const parent = keys.reduce<any>((value, key) => (value[key] ??= {}), doc);
    parent[last] = make(parent[last]);
    if (parent[last] === undefined) delete parent[last];
  };
  for (const [path, value] of Object.entries(update.$set ?? {})) put(path, () => value);
  for (const [path, by] of Object.entries(update.$inc ?? {})) put(path, (old) => (old ?? 0) + (by as number));
  for (const path of Object.keys(update.$unset ?? {})) put(path, () => undefined);
  if (inserting) for (const [path, value] of Object.entries(update.$setOnInsert ?? {})) put(path, () => value);
}
function memoryClient() {
  let data: Record<string, Doc[]> = {};
  const copy = (value: any): any =>
    value instanceof ObjectId || value instanceof Date || value === null || typeof value !== 'object' ? value
      : Array.isArray(value) ? value.map(copy) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)]));
  const collection = (name: string): any => {
    const rows = () => (data[name] ??= []);
    const insert = (given: Doc) => {
      const doc: Doc = { _id: new ObjectId(), ...given };
      for (const field of ['_id', ...(name === 'projects' || name === 'partners' ? ['viewSlug'] : [])]) {
        if (doc[field] !== undefined && rows().some((row) => same(row[field], doc[field]))) {
          throw Object.assign(new Error('E11000'), { code: 11000, keyPattern: { [field]: 1 } });
        }
      }
      rows().push(copy(doc));
    };
    const update = async (filter: Doc, change_: Doc, many: boolean, upsert?: boolean) => {
      const hit = rows().filter((row) => matches(row, filter)).slice(0, many ? undefined : 1);
      hit.forEach((row) => change(row, change_));
      if (hit.length === 0 && upsert) {
        const doc = { _id: new ObjectId(), ...filter };
        change(doc, change_, true);
        insert(doc);
      }
      return { matchedCount: hit.length, modifiedCount: hit.length };
    };
    const remove = async (filter: Doc, many: boolean) => {
      const hit = rows().filter((row) => matches(row, filter)).slice(0, many ? undefined : 1);
      data[name] = rows().filter((row) => !hit.includes(row));
      return { deletedCount: hit.length };
    };
    const replace = async (filter: Doc, doc: Doc) => { await remove(filter, false); insert(doc); };
    return {
      findOne: async (filter: Doc) => copy(rows().find((row) => matches(row, filter)) ?? null),
      find: (filter: Doc) => {
        let found = rows().filter((row) => matches(row, filter));
        const cursor = {
          sort: (by: Doc) => { const [path, way] = Object.entries(by)[0]; found = [...found].sort((a, b) => (get(a, path) > get(b, path) ? 1 : -1) * way); return cursor; },
          limit: (n: number) => { found = found.slice(0, n); return cursor; },
          toArray: async () => copy(found),
        };
        return cursor;
      },
      countDocuments: async (filter: Doc) => rows().filter((row) => matches(row, filter)).length,
      insertOne: async (doc: Doc) => insert(doc),
      insertMany: async (docs: Doc[]) => docs.forEach(insert),
      replaceOne: replace,
      updateOne: (filter: Doc, u: Doc, o?: Doc) => update(filter, u, false, o?.upsert),
      updateMany: (filter: Doc, u: Doc) => update(filter, u, true),
      deleteOne: (filter: Doc) => remove(filter, false),
      deleteMany: (filter: Doc) => remove(filter, true),
      bulkWrite: async (ops: Doc[]) => {
        for (const { replaceOne, updateOne } of ops) {
          if (replaceOne) await replace(replaceOne.filter, replaceOne.replacement);
          else await update(updateOne.filter, updateOne.update, false);
        }
      },
    };
  };
  const db: any = { collection, admin: () => ({ ping: async () => ({}) }), dropDatabase: async () => { data = {}; } };
  return {
    db: () => db,
    close: async () => undefined,
    withSession: (run: any) => run({
      withTransaction: async (work: any) => {
        const before = copy(data);
        try { return await work(); } catch (error) { data = before; throw error; }
      },
    }),
  } as any;
}

const address = process.env.ARCHIVE_TEST_MONGO;
if (address && !address.startsWith('mongodb://127.0.0.1:')) throw new Error('ARCHIVE_TEST_MONGO must be a local database');

let client: any;
let db: any;
const rebuild = jest.fn(async () => undefined);
const recalculated = jest.fn();
let mockRole = 'admin';
const requireAdmin = jest.fn(async (): Promise<any> => null);

jest.mock('@/lib/apiGuards', () => ({ ...jest.requireActual('@/lib/apiGuards'), requireAdmin: () => requireAdmin() }));
jest.mock('@/lib/auth', () => ({ getAdminUser: async () => ({ id: 'user-1', role: mockRole }) }));
jest.mock('@/lib/config', () => ({ __esModule: true, default: { dbName: 'archive_test' } }));
jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: { then: (ok: any) => ok(client) } }));
jest.mock('@/lib/db', () => ({ getClient: async () => client, getDb: async () => db }));
jest.mock('@/lib/fanmassPhotoAnalyses', () => ({ rebuildFanmassPhotoEventSummary: (...args: any[]) => rebuild(...(args as [])) }));
jest.mock('@/lib/bitly-aggregator', () => ({
  aggregateMetricsByDateRange: jest.fn(),
  batchAggregateMetrics: async (list: unknown[]) => { recalculated(list.length); return list.map(() => ({ clicks: 1 })); },
}));
jest.mock('@/lib/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));

import { DELETE as deleteByQuery } from '@/app/api/projects/route';
import { DELETE as deleteById } from '@/app/api/projects/[id]/route';
import { POST as restore } from '@/app/api/projects/restore/route';
import { POST as retry } from '@/app/api/projects/archive-cascade/route';
import { GET as archived } from '@/app/api/projects/archived/route';
import { DELETE as deletePartner } from '@/app/api/partners/route';
import { POST as restorePartner } from '@/app/api/partners/restore/route';
import { GET as archivedPartners } from '@/app/api/partners/archived/route';
import { DELETE as deleteOrganization } from '@/app/api/admin/organizations/[id]/route';
import { POST as restoreOrganization } from '@/app/api/admin/organizations/restore/route';
import { GET as archivedOrganizations } from '@/app/api/admin/organizations/archived/route';

const EVENT = new ObjectId();
const OTHER = new ObjectId();
const LINK = new ObjectId();
const PARTNER = new ObjectId();
const eventId = String(EVENT);
const post = (route: any, archiveId: unknown) =>
  route(new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify({ archiveId }) }));
const remove = (id = eventId) => deleteByQuery(new NextRequest(`http://localhost/api/projects?projectId=${id}`, { method: 'DELETE' }));
const event = {
  _id: EVENT, eventName: 'Derby', eventDate: '2026-12-01', createdAt: '2026-11-01T00:00:00.000Z', viewSlug: 'view-1',
  hashtags: ['derby', 'solo'], categorizedHashtags: {}, stats: { remoteImages: 12, nested: { kept: true } },
};
const all = (name: string) => db.collection(name).find({}).toArray();
const liveLinks = async () => (await all('bitly_project_links')).map((row: Doc) => String(row.projectId)).sort();
const photo = async (id: string) => db.collection('fanmass_camera_photo_analyses').findOne({ _id: id });

beforeAll(async () => {
  client = address ? await new (globalThis as any).RealMongoClient(address, { serverSelectionTimeoutMS: 3000 }).connect() : memoryClient();
  db = client.db('archive_test');
});
afterAll(() => client.close());
beforeEach(async () => {
  jest.clearAllMocks();
  jest.spyOn(console, 'log').mockImplementation(() => undefined); // the date calculator narrates every range
  mockRole = 'admin';
  requireAdmin.mockResolvedValue(null);
  await db.dropDatabase();
  if (address) {
    await db.collection('projects').createIndex({ viewSlug: 1 }, { unique: true, sparse: true });
    await db.collection('hashtags').createIndex({ hashtag: 1 }, { unique: true });
  }
  await db.collection('projects').insertMany([event, { _id: OTHER, eventName: 'Other', eventDate: '2026-12-05', createdAt: '2026-11-01T00:00:00.000Z', viewSlug: 'view-2', hashtags: ['derby'] }]);
  await db.collection('hashtags').insertMany([{ hashtag: 'derby', count: 2 }, { hashtag: 'solo', count: 1 }]);
  await db.collection('bitly_project_links').insertMany([
    { bitlyLinkId: LINK, projectId: EVENT, autoCalculated: true, cachedMetrics: { clicks: 5 } },
    { bitlyLinkId: LINK, projectId: OTHER, autoCalculated: true, cachedMetrics: { clicks: 7 } },
  ]);
  await db.collection('fanmass_camera_photo_analyses').insertMany([
    { _id: 'a', eventId, status: 'completed', tombstone: false, summary: { people: 2 } },
    { _id: 'b', eventId, status: 'completed', summary: { people: 1 } },
    { _id: 'erased-before', eventId, status: 'deleted', tombstone: true, receivedAt: '2026-01-01T00:00:00.000Z' },
    { _id: 'other', eventId: String(OTHER), status: 'completed', tombstone: false },
  ]);
  await db.collection('ai_analysis_summaries').insertMany([{ eventId, summary: { people: 3 } }, { eventId: String(OTHER), summary: { people: 9 } }]);
  await db.collection('partners').insertMany([{ _id: PARTNER, name: 'Club', viewSlug: 'club', stats: { a: 1 } }]);
});

describe('deleting an event', () => {
  it('moves the event whole and takes its rows out of every live collection', async () => {
    const response = await remove();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ success: true, archived: true, archiveId: eventId });
    expect(body.cascade.map((step: Doc) => [step.step, step.ok, step.affected])).toEqual([['links', true, 1], ['hashtags', true, 2], ['photos', true, 2], ['summary', true, 1]]);

    expect((await all('projects')).map((row: Doc) => row.eventName)).toEqual(['Other']);
    const { archive, ...stored } = await db.collection('projects_deleted').findOne({ _id: EVENT });
    expect(stored).toEqual(event);
    expect(archive).toMatchObject({ archivedBy: 'user-1', route: 'DELETE /api/projects' });
    expect(await liveLinks()).toEqual([String(OTHER)]);
    expect(recalculated).toHaveBeenCalledWith(1);
    expect((await all('hashtags')).map((row: Doc) => [row.hashtag, row.count])).toEqual([['derby', 1]]);
    expect(await photo('a')).toMatchObject({ tombstone: true, tombstoneReason: 'event_deleted', summary: { people: 2 } });
    expect((await photo('erased-before')).tombstoneReason).toBeUndefined();
    expect((await photo('other')).tombstone).toBe(false);
    expect((await all('ai_analysis_summaries')).map((row: Doc) => row.eventId)).toEqual([String(OTHER)]);
  });

  it('uses the same path from DELETE /api/projects/[id], and answers a second delete with 404', async () => {
    const byId = () => deleteById(new NextRequest('http://localhost/x', { method: 'DELETE' }), { params: Promise.resolve({ id: eventId }) });
    expect((await byId()).status).toBe(200);
    const again = await byId();
    expect([again.status, (await again.json()).code]).toEqual([404, 'already_archived']);
    expect(await all('projects_deleted')).toHaveLength(1);
  });

  it('refuses a bad id, an unknown event and anyone who is not an admin, and changes nothing', async () => {
    expect((await remove('nope')).status).toBe(400);
    const unknown = await remove(String(new ObjectId()));
    expect([unknown.status, (await unknown.json()).code]).toEqual([404, 'project_not_found']);
    requireAdmin.mockImplementation(async () => new Response(null, { status: 401 }));
    for (const answer of [await remove(), await post(restore, eventId), await post(retry, eventId), await archived(), await post(restorePartner, String(PARTNER)), await archivedPartners()]) {
      expect(answer.status).toBe(401);
    }
    expect(await all('projects')).toHaveLength(2);
    expect(await all('projects_deleted')).toHaveLength(0);
  });

  it('reports a failed step with 207 and finishes only that step on retry', async () => {
    recalculated.mockImplementationOnce(() => { throw new Error('down'); });
    const response = await remove();
    expect(response.status).toBe(207);
    expect((await response.json()).cascade[0]).toEqual({ step: 'links', ok: false, affected: 0, error: 'step_failed' });

    const again = await post(retry, eventId);
    expect(again.status).toBe(200);
    expect(recalculated).toHaveBeenCalledTimes(2);
    expect((await all('hashtags')).map((row: Doc) => row.count)).toEqual([1]); // counted down once, not twice
  });
});

describe('restoring an event', () => {
  it('brings back the event, its links, counts, photo results and summary', async () => {
    await remove();
    expect((await (await archived()).json()).items).toMatchObject([{ archiveId: eventId, name: 'Derby', eventDate: '2026-12-01' }]);
    const response = await post(restore, eventId);
    expect(response.status).toBe(200);

    expect(await db.collection('projects').findOne({ _id: EVENT })).toEqual(event);
    expect(await liveLinks()).toEqual([eventId, String(OTHER)].sort());
    expect(Object.fromEntries((await all('hashtags')).map((row: Doc) => [row.hashtag, row.count]))).toEqual({ derby: 2, solo: 1 });
    expect(await photo('a')).toEqual({ _id: 'a', eventId, status: 'completed', tombstone: false, summary: { people: 2 } });
    expect((await photo('erased-before')).tombstone).toBe(true);
    expect((await all('ai_analysis_summaries')).find((row: Doc) => row.eventId === eventId).summary).toEqual({ people: 3 });
    expect(rebuild).not.toHaveBeenCalled();
    expect((await (await archived()).json()).items).toEqual([]);
    expect((await post(restore, eventId)).status).toBe(404);
  });

  it('never brings back a photo that was erased for privacy meanwhile, and counts the summary again', async () => {
    await remove();
    await db.collection('fanmass_camera_photo_analyses').updateOne({ _id: 'a' }, { $set: { status: 'deleted', receivedAt: new Date(Date.now() + 1000).toISOString() }, $unset: { summary: '' } });
    await db.collection('ai_analysis_summaries').insertMany([{ eventId, summary: { people: 0 } }]);
    await post(restore, eventId);
    expect((await photo('a')).tombstone).toBe(true);
    expect((await photo('b')).tombstone).toBe(false);
    expect((await all('ai_analysis_summaries')).filter((row: Doc) => row.eventId === eventId)).toHaveLength(1);
    expect(rebuild).toHaveBeenCalledWith(eventId);
  });

  it('refuses when another event took the address, and leaves both as they are', async () => {
    await remove();
    await db.collection('projects').insertOne({ _id: new ObjectId(), eventName: 'New', viewSlug: 'view-1' });
    const response = await post(restore, eventId);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'slug_conflict', field: 'viewSlug' });
    expect(await db.collection('projects').findOne({ _id: EVENT })).toBeNull();
    expect((await (await archived()).json()).items).toHaveLength(1);
  });

  it('keeps an exact copy and the history when an event is deleted a second time', async () => {
    await remove();
    await post(restore, eventId);
    await db.collection('projects').updateOne({ _id: EVENT }, { $set: { eventName: 'Derby 2' }, $unset: { stats: '' } });
    await remove();
    const { archive, ...stored } = await db.collection('projects_deleted').findOne({ _id: EVENT });
    expect(stored.eventName).toBe('Derby 2');
    expect(stored.stats).toBeUndefined();
    expect(archive.history).toHaveLength(1);
    expect((await post(restore, eventId)).status).toBe(200);
    expect(await liveLinks()).toHaveLength(2);
    expect(Object.fromEntries((await all('hashtags')).map((row: Doc) => [row.hashtag, row.count]))).toEqual({ derby: 2, solo: 1 });
  });
});

describe('deleting a partner', () => {
  it('moves it to the archive and back unchanged', async () => {
    const before = await db.collection('partners').findOne({ _id: PARTNER });
    const response = await deletePartner(new NextRequest(`http://localhost/api/partners?partnerId=${PARTNER}`, { method: 'DELETE' }));
    expect(response.status).toBe(200);
    expect(await all('partners')).toEqual([]);
    expect((await (await archivedPartners()).json()).items).toMatchObject([{ archiveId: String(PARTNER), name: 'Club' }]);
    expect((await post(restorePartner, String(PARTNER))).status).toBe(200);
    expect(await db.collection('partners').findOne({ _id: PARTNER })).toEqual(before);
    expect((await post(restorePartner, String(PARTNER))).status).toBe(404);
  });
});

describe('deleting an organization', () => {
  const ORG = new ObjectId();
  const organization = { _id: ORG, name: 'Federation', slug: 'federation', logoUrl: 'x', metadata: { orgType: 'federation', nested: { kept: 1 } } };
  const removeOrganization = () => deleteOrganization(new NextRequest('http://localhost/x', { method: 'DELETE' }), { params: Promise.resolve({ id: String(ORG) }) });
  beforeEach(async () => {
    await db.collection('organizations').insertMany([organization]);
  });

  it('moves it to the archive and back unchanged', async () => {
    expect((await removeOrganization()).status).toBe(200);
    expect(await all('organizations')).toEqual([]);
    expect((await (await archivedOrganizations()).json()).items).toMatchObject([{ archiveId: String(ORG), name: 'Federation' }]);
    expect((await removeOrganization()).status).toBe(404);
    expect((await post(restoreOrganization, String(ORG))).status).toBe(200);
    expect(await all('organizations')).toEqual([organization]);
    expect((await post(restoreOrganization, String(ORG))).status).toBe(404);
    expect((await post(restoreOrganization, 'nope')).status).toBe(400);
  });

  it('is refused for an organization with members and for a user who is not an admin', async () => {
    await db.collection('partners').updateOne({ _id: PARTNER }, { $set: { organizationId: ORG } });
    expect((await removeOrganization()).status).toBe(400);
    mockRole = 'user';
    requireAdmin.mockResolvedValue(new Response(null, { status: 403 }));
    expect((await removeOrganization()).status).toBe(403);
    expect((await post(restoreOrganization, String(ORG))).status).toBe(403);
    expect((await archivedOrganizations()).status).toBe(403);
    expect(await all('organizations')).toEqual([organization]);
    expect(await all('organizations_deleted')).toEqual([]);
  });

  it('is not restored over another organization with the same address', async () => {
    await removeOrganization();
    await db.collection('organizations').insertMany([{ name: 'New one', slug: 'federation' }]);
    const response = await post(restoreOrganization, String(ORG));
    expect(response.status).toBe(409);
    expect((await all('organizations')).map((row: Doc) => row.name)).toEqual(['New one']);
    expect((await (await archivedOrganizations()).json()).items).toHaveLength(1);
  });

  it('comes back before a deleted partner that belongs to it', async () => {
    await db.collection('partners').updateOne({ _id: PARTNER }, { $set: { organizationId: ORG } });
    await deletePartner(new NextRequest(`http://localhost/api/partners?partnerId=${PARTNER}`, { method: 'DELETE' }));
    await removeOrganization();
    const refused = await post(restorePartner, String(PARTNER));
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe('organization_deleted');
    expect(await all('partners')).toEqual([]);
    expect((await post(restoreOrganization, String(ORG))).status).toBe(200);
    expect((await post(restorePartner, String(PARTNER))).status).toBe(200);
  });
});

describe('no route deletes an event, partner or organization for good', () => {
  it('has no permanent delete on projects, partners or organizations left in app/ and lib/', () => {
    const { execSync } = jest.requireActual('child_process');
    const files = execSync("git ls-files 'app/**/*.ts' 'lib/**/*.ts'", { encoding: 'utf8' }).trim().split('\n');
    const { readFileSync, existsSync } = jest.requireActual('fs');
    const bad = files.filter((file: string) => existsSync(file) && /collection(<\w+>)?\((['"])(projects|partners|organizations)\2\)\s*\.(deleteOne|deleteMany|findOneAndDelete)\(|V3Organization\.\w*Delete/.test(readFileSync(file, 'utf8')));
    expect(bad).toEqual([]);
  });
});
