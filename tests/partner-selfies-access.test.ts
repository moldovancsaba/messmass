// tests/partner-selfies-access.test.ts
// WHAT: /api/interactive-report/partner-selfies returns a partner record only to a caller who may open
//     that partner's report; denied and missing answer the same (security-embargo issue 49).

import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { newWorld, setupPageAccessWorld, grant, protect, type World } from './fixtures/pageAccessWorld';

const PARTNER = new ObjectId('65a0000000000000000000b1');
let world: World;

async function get(query: string) {
  setupPageAccessWorld(world);
  const { GET } = await import('@/app/api/interactive-report/partner-selfies/route');
  const res = await GET(new NextRequest(`http://localhost/api/interactive-report/partner-selfies?${query}`));
  return { res, body: await res.json() };
}

beforeEach(() => {
  jest.resetModules();
  world = newWorld();
  world.collections.partners = [{ _id: PARTNER, name: 'Arsenal', viewSlug: 'ars-view', legacyViewSlugs: ['ars-old'] }];
});

describe.each([
  ['partnerId', `partnerId=${PARTNER.toHexString()}`],
  ['partnerSlug', 'partnerSlug=ars-view'],
  ['exact club name', 'club=arsenal'],
])('a protected partner requested by %s', (_label, query) => {
  beforeEach(() => protect(world, 'partner-report', PARTNER.toHexString()));

  it('anonymous: 200 with partner null, no-store', async () => {
    const { res, body } = await get(query);
    expect(res.status).toBe(200);
    expect(body.partner).toBeNull();
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it.each(['ars-view', 'ars-old', PARTNER.toHexString()])('with a grant on alias %s: the partner', async (alias) => {
    setupPageAccessWorld(world);
    await grant(world, 'partner-report', alias);
    const { body } = await get(query);
    expect(body.partner).toMatchObject({ id: PARTNER.toHexString(), viewSlug: 'ars-view' });
  });

  it('a grant for another report type (wrong scope): partner null', async () => {
    setupPageAccessWorld(world);
    await grant(world, 'event-report', PARTNER.toHexString());
    expect((await get(query)).body.partner).toBeNull();
  });
});

describe('partner-selfies lookups', () => {
  it('an unprotected partner is returned', async () => {
    expect((await get('partnerSlug=ars-view')).body.partner).toMatchObject({ name: 'Arsenal' });
  });

  it('a name fragment no longer matches (club=a does not find Arsenal)', async () => {
    expect((await get('club=a')).body.partner).toBeNull();
  });

  it('denied and not found answer identically', async () => {
    protect(world, 'partner-report', 'ars-view');
    const denied = await get('club=Arsenal');
    jest.resetModules();
    const missing = await get('club=Nobody%20FC');
    expect({ ...denied.body, club: '' }).toEqual({ ...missing.body, club: '' });
    expect(denied.body.club).toBe('Arsenal');
  });
});
