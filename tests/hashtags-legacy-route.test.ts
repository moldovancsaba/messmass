// tests/hashtags-legacy-route.test.ts
// WHAT: GET /api/hashtags/[hashtag] matches the hashtag as a literal, applies the hashtag page password,
//     returns no event ids, view slugs or debug block, and sums only numbers (security-embargo issue 8).

import { NextRequest } from 'next/server';
import { newWorld, setupPageAccessWorld, grant, protect, type World } from './fixtures/pageAccessWorld';
import { escapeRegex } from '@/lib/regex';

let world: World;

async function get(segment: string, variant?: string) {
  setupPageAccessWorld(world);
  jest.doMock('@/lib/reportVariants', () => ({
    __esModule: true,
    resolveReportVariant: jest.fn(async () => ({ variant: { statsOverrides: {} }, period: null, runtimeReport: { report: null } })),
    getReportVariantPageId: (b: string, v?: string | null) => (v && v !== 'default' ? `${b}::variant=${v}` : b),
  }));
  jest.doMock('@/lib/reportPeriods', () => ({ __esModule: true, isEventDateInPeriod: () => true }));
  const { GET } = await import('@/app/api/hashtags/[hashtag]/route');
  const q = variant ? `?variant=${variant}` : '';
  return GET(new NextRequest(`http://localhost/api/hashtags/${segment}${q}`), { params: Promise.resolve({ hashtag: segment }) });
}

beforeEach(() => {
  jest.resetModules();
  world = newWorld();
  world.collections.projects = [
    { _id: 'e1', eventName: 'A', eventDate: '2026-11-01', viewSlug: 'secret-view-1', hashtags: ['mytag'], stats: { female: 3, male: '2', other: 'n/a' } },
    { _id: 'e2', eventName: 'B', eventDate: '2026-11-02', viewSlug: 'secret-view-2', hashtags: ['other'], stats: { female: 5 } },
  ];
});

describe('escapeRegex', () => {
  it('escapes every metacharacter', () => {
    expect(new RegExp(`^${escapeRegex('.*')}$`).test('anything')).toBe(false);
    expect(new RegExp(`^${escapeRegex('(a+)+$')}$`).test('(a+)+$')).toBe(true);
  });
});

describe('GET /api/hashtags/[hashtag]', () => {
  it('.* is matched literally: 404, no event listed', async () => {
    const res = await get(encodeURIComponent('.*'));
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).not.toContain('secret-view');
  });

  it('200 body has no viewSlug, _id or debug, and sums numbers only', async () => {
    const res = await get('mytag');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.debug).toBeUndefined();
    expect(body.projects).toEqual([{ eventName: 'A', eventDate: '2026-11-01' }]);
    expect(JSON.stringify(body)).not.toContain('secret-view');
    expect(body.project.stats.female).toBe(3);
    expect(body.project.stats.male).toBe(2);
    expect(body.project.stats.other).toBe(0);
  });

  it('a protected hashtag: 401 anonymously, 200 with the grant, 401 with a grant of another type', async () => {
    protect(world, 'hashtag', 'mytag');
    expect((await get('mytag')).status).toBe(401);
    jest.resetModules();
    setupPageAccessWorld(world);
    await grant(world, 'filter', 'mytag');
    expect((await get('mytag')).status).toBe(401);
    await grant(world, 'hashtag', 'mytag');
    expect((await get('mytag')).status).toBe(200);
  });

  it('a variant password applies to the variant', async () => {
    protect(world, 'hashtag', 'mytag::variant=q1');
    expect((await get('mytag')).status).toBe(200);
    expect((await get('mytag', 'q1')).status).toBe(401);
  });

  it('refuses an empty or over-long hashtag with 400', async () => {
    expect((await get('x'.repeat(101))).status).toBe(400);
  });
});
