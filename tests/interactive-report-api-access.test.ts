// tests/interactive-report-api-access.test.ts
// WHAT: GET /api/interactive-report/[slug] applies the report's page gate before any data is read
//     (security-embargo issue 6), for every scope prefix and alias, and keeps serving visitors who
//     passed the page (their grant), admins, and unprotected reports.

import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { newWorld, setupPageAccessWorld, grant, protect, type World } from './fixtures/pageAccessWorld';

const EVENT = new ObjectId('65a0000000000000000000e1');
const ORG = new ObjectId('65a0000000000000000000a1');
const PARTNER = new ObjectId('65a0000000000000000000b1');
let world: World;
const aggregate = jest.fn();

async function get(slug: string) {
  setupPageAccessWorld(world);
  jest.doMock('@/lib/interactiveReportAggregator', () => ({
    __esModule: true,
    ...jest.requireActual('@/lib/interactiveReportAggregator'),
    getInteractiveReportData: (...a: unknown[]) => aggregate(...a),
  }));
  const { GET } = await import('@/app/api/interactive-report/[partnerSlug]/route');
  return GET(new NextRequest(`http://localhost/api/interactive-report/${encodeURIComponent(slug)}`), {
    params: Promise.resolve({ partnerSlug: slug }),
  });
}

beforeEach(() => {
  jest.resetModules();
  aggregate.mockReset();
  aggregate.mockResolvedValue({ scope: { type: 'x' }, vision: null });
  world = newWorld();
  world.collections.projects = [{ _id: EVENT, viewSlug: 'view-e1' }];
  world.collections.organizations = [{ _id: ORG, slug: 'mlsz' }];
  world.collections.partners = [{ _id: PARTNER, viewSlug: 'p-view', legacyViewSlugs: ['p-old'] }];
  world.collections.filter_slugs = [{ _id: new ObjectId('65a0000000000000000000f1'), slug: 'saved-f' }];
});

describe.each([
  ['event by _id, password on viewSlug', `event-${EVENT.toHexString()}`, 'event-report', 'view-e1'],
  ['event by viewSlug, password on _id', 'event-view-e1', 'event-report', EVENT.toHexString()],
  ['organization by slug, password on _id', 'organization-mlsz', 'organization-report', ORG.toHexString()],
  ['partner by viewSlug, password on _id', 'p-view', 'partner-report', PARTNER.toHexString()],
  ['partner- prefix by legacy slug', 'partner-p-old', 'partner-report', 'p-view'],
  ['hashtag', 'hashtag-mytag', 'hashtag', 'mytag'],
  ['SZRT feed, password on szrt', 'hashtag-tippmixreport2026', 'hashtag', 'szrt'],
  ['saved filter', 'filter-saved-f', 'filter', 'saved-f'],
])('%s', (_label, slug, pageType, protectedId) => {
  it('anonymous: 401 PAGE_PASSWORD_REQUIRED, no-store, nothing aggregated', async () => {
    protect(world, pageType, protectedId);
    const res = await get(slug);
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('PAGE_PASSWORD_REQUIRED');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(aggregate).not.toHaveBeenCalled();
  });

  it('with the password (a grant on the protected alias): 200', async () => {
    protect(world, pageType, protectedId);
    setupPageAccessWorld(world);
    await grant(world, pageType, protectedId);
    const res = await get(slug);
    expect(res.status).toBe(200);
    expect(aggregate).toHaveBeenCalledTimes(1);
  });

  it('a grant for another report type (wrong scope): 401', async () => {
    protect(world, pageType, protectedId);
    setupPageAccessWorld(world);
    await grant(world, pageType === 'hashtag' ? 'filter' : 'hashtag', protectedId);
    expect((await get(slug)).status).toBe(401);
  });

  it('an admin session: 200', async () => {
    protect(world, pageType, protectedId);
    world.user = { id: 'a', role: 'admin' };
    expect((await get(slug)).status).toBe(200);
  });
});

describe('raw filter lists and limits', () => {
  it('a list with one protected hashtag is 401 until that hashtag is unlocked', async () => {
    protect(world, 'hashtag', 'b');
    expect((await get('filter-a,b,c')).status).toBe(401);
    jest.resetModules();
    setupPageAccessWorld(world);
    await grant(world, 'hashtag', 'b');
    expect((await get('filter-a,b,c')).status).toBe(200);
  });

  it('more than 20 hashtags: 400', async () => {
    expect((await get(`filter-${Array.from({ length: 21 }, (_, i) => `t${i}`).join(',')}`)).status).toBe(400);
  });

  it('an unprotected report still loads and an unknown one is 404 after the gate', async () => {
    expect((await get('event-view-e1')).status).toBe(200);
    aggregate.mockResolvedValue(null);
    expect((await get('nobody')).status).toBe(404);
  });

  it('a failure answers a generic 500', async () => {
    aggregate.mockRejectedValue(new Error('secret detail'));
    const res = await get('event-view-e1');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'Internal server error' });
  });
});

describe('dashboards that poll the feed', () => {
  it.each([
    'components/theme/interactive-report/InteractiveReportDashboard.tsx',
    'components/theme/interactive-report/FanmassVisionSection.tsx',
  ])('%s stops polling on 401 and keeps its data', (file) => {
    const src = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
    expect(src).toMatch(/if \(res\.status === 401\) \{\s*clearInterval\(interval\);\s*return;\s*\}/);
  });
});
