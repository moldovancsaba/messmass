// tests/write-access-and-input.test.ts
// WHAT: Who may upload, write a shared V3 record or write a report variant, and what the chart-block and metric-record routes accept.
import { NextRequest } from 'next/server';

type Doc = Record<string, any>;
let user: Doc | null = null;
let grants: Doc[] = [];
let scope: Doc = { kind: 'unresolved' };
let charts: Doc[] = [];
let blocks: Doc[] = [];
let ownedEntities = 0;
const insertMany = jest.fn(async (docs: Doc[], _options?: Doc) => docs);

jest.mock('@/lib/auth', () => ({ getAdminUser: async () => user }));
jest.mock('@/lib/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
jest.mock('@/lib/pageAccess', () => ({ hasPageAccess: async () => false, currentPageGrants: async () => grants, hasAnyEditGrant: async () => grants.length > 0 }));
jest.mock('@/lib/pageOwnerScope', () => ({ resolveOwnerScope: async () => scope }));
jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({}) }) }));
jest.mock('@/lib/mongoose-v3', () => ({ __esModule: true, default: async () => undefined }));
jest.mock('@/lib/models/v3/Entity', () => ({ __esModule: true, default: { countDocuments: async () => ownedEntities } }));
jest.mock('@/lib/models/v3/MetricValue', () => ({ __esModule: true, default: { insertMany: (...args: [Doc[], Doc]) => insertMany(...args) } }));
jest.mock('@/lib/middleware/rateLimit', () => ({ RATE_LIMIT_POLICIES: {}, withRateLimit: (_r: unknown, _p: unknown, run: () => unknown) => run() }));
jest.mock('@/lib/db', () => ({
  getDb: async () => ({
    collection: (name: string) =>
      name === 'chart_configurations'
        ? {
            updateOne: async (filter: Doc, update: Doc) => {
              if (charts.some((chart) => chart.chartId === filter.chartId)) return { upsertedId: null };
              charts.push(update.$setOnInsert);
              return { upsertedId: 'new' };
            },
          }
        : { findOne: async (filter: Doc) => blocks.find((block) => block.charts[0].chartId === filter['charts.chartId']) ?? null, insertOne: async (block: Doc) => blocks.push(block) },
  }),
}));

import { requireReportOwnerAccess, requireUploadAccess } from '@/lib/apiGuards';
import { withOrgContext } from '@/lib/middleware/v3/orgContext';
import { POST as chartBlock } from '@/app/api/auto-generate-chart-block/route';
import { POST as record } from '@/app/api/v3/metrics/record/route';
import { wholeStatsAsFieldChanges } from '@/lib/statsFieldChanges';

const post = (body: unknown) => new NextRequest('http://localhost/x', { method: 'POST', body: JSON.stringify(body) });
const account = (role: string, organizationIds: string[] = []) => ({ id: 'u', role, organizationIds });

beforeEach(() => {
  user = null; grants = []; scope = { kind: 'unresolved' }; charts = []; blocks = []; ownedEntities = 1;
  insertMany.mockClear();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

it('an upload needs an administrator, an account with an organization, or an edit grant', async () => {
  const status = async () => (await requireUploadAccess())?.status ?? 200;
  expect(await status()).toBe(401);
  user = account('user');
  expect(await status()).toBe(401);
  user = account('user', ['org-1']);
  expect(await status()).toBe(200);
  user = account('admin');
  expect(await status()).toBe(200);
  user = null;
  grants = [{ pageType: 'edit', pageId: 'slug' }];
  expect(await status()).toBe(200);
});

it('a report variant is written by an administrator or the organization that owns the report', async () => {
  const status = async (type: string) => (await requireReportOwnerAccess(type, 'id'))?.status ?? 200;
  scope = { kind: 'organization', organizationId: 'org-1' };
  user = account('user', ['org-2']);
  expect(await status('partner')).toBe(403);
  user = account('user', ['org-1']);
  expect(await status('partner')).toBe(200);
  expect(await status('hashtag')).toBe(403);
  user = account('admin');
  expect(await status('hashtag')).toBe(200);
});

it('minRole refuses an account below admin before the handler runs; without it every session passes', async () => {
  const handler = jest.fn(async () => new Response('ok') as any);
  user = account('user');
  expect((await withOrgContext(post({}), handler, { minRole: 'admin' })).status).toBe(403);
  expect(handler).not.toHaveBeenCalled();
  expect((await withOrgContext(post({}), handler)).status).toBe(200);
  user = account('admin');
  expect((await withOrgContext(post({}), handler, { minRole: 'admin' })).status).toBe(200);
});

describe('POST /api/auto-generate-chart-block', () => {
  beforeEach(() => { grants = [{ pageType: 'edit', pageId: 'slug' }]; });

  it('creates the chart and block once and never changes an existing chart', async () => {
    expect(await (await chartBlock(post({ type: 'image', index: 3, value: 'x' }))).json()).toMatchObject({ action: 'created', chartId: 'report-image-3' });
    charts[0].title = 'Renamed in the chart admin';
    expect(await (await chartBlock(post({ type: 'image', index: 3 }))).json()).toMatchObject({ action: 'exists' });
    expect(charts).toEqual([expect.objectContaining({ title: 'Renamed in the chart admin' })]);
    expect(blocks).toHaveLength(1);
  });

  it.each([{ type: 'video', index: 1 }, { type: 'text', index: 0 }, { type: 'text', index: 501 }, { type: 'text', index: 1.5 }, { type: 'text', index: '1' }, null])('refuses %j with 400', async (body) => {
    expect((await chartBlock(post(body))).status).toBe(400);
    expect(charts).toEqual([]);
  });
});

describe('POST /api/v3/metrics/record', () => {
  const point = { metricKey: 'fans', entityId: 'a'.repeat(24), value: 3 };
  beforeEach(() => { user = account('admin', ['org-1']); });

  it('stores good points for the caller\'s organization', async () => {
    expect((await record(post({ dataPoints: [{ ...point, timestamp: '2026-12-01', metadata: { source: 'sheet' } }] }))).status).toBe(201);
    expect(insertMany.mock.calls[0][0]).toEqual([expect.objectContaining({ value: 3, organizationId: 'org-1', timestamp: new Date('2026-12-01') })]);
  });

  it.each([
    ['an unknown field', { ...point, organizationId: 'org-2' }, 'organizationId'],
    ['a value that is not a number', { ...point, value: '3' }, 'value'],
    ['an invalid id', { ...point, entityId: { $ne: null } }, 'entityId'],
    ['a date far ahead', { ...point, timestamp: '2999-01-01' }, 'timestamp'],
    ['nested metadata', { ...point, metadata: { a: {} } }, 'metadata'],
  ])('refuses the whole batch for %s', async (_label, bad, field) => {
    const res = await record(post({ dataPoints: [point, bad] }));
    expect(res.status).toBe(400);
    expect((await res.json()).details).toEqual([{ index: 1, field, reason: expect.any(String) }]);
    expect(insertMany).not.toHaveBeenCalled();
  });

  it('refuses too many points, an entity of another organization, and an account below admin', async () => {
    expect((await record(post({ dataPoints: Array(1001).fill(point) }))).status).toBe(413);
    ownedEntities = 0;
    expect((await record(post({ dataPoints: [point] }))).status).toBe(403);
    user = account('user', ['org-1']);
    ownedEntities = 1;
    expect((await record(post({ dataPoints: [point] }))).status).toBe(403);
    expect(insertMany).not.toHaveBeenCalled();
  });
});

it('a whole stats object becomes one change per value and removes nothing', () => {
  expect(wholeStatsAsFieldChanges({ female: 2, reportText1: 'x' })).toMatchObject({ ok: true, value: { changes: { female: 2, reportText1: 'x' }, removed: [] } });
  for (const bad of [null, [1], 'x', { 'a.b': 1 }]) expect(wholeStatsAsFieldChanges(bad).ok).toBe(false);
});
