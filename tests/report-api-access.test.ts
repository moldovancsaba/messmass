// tests/report-api-access.test.ts
// WHAT: The partner and organization report APIs apply their page's password over every alias and the
//     variant before any event is read (security-embargo issue 7).

import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { newWorld, setupPageAccessWorld, grant, protect, type World } from './fixtures/pageAccessWorld';

const PARTNER = new ObjectId('65a0000000000000000000b1');
const ORG = new ObjectId('65a0000000000000000000a1');
let world: World;
const resolveVariant = jest.fn();

function mocks() {
  setupPageAccessWorld(world);
  // Past the gate, the report work starts with resolveReportVariant: called = the gate let the caller in.
  jest.doMock('@/lib/reportVariants', () => ({
    __esModule: true,
    resolveReportVariant: (...a: unknown[]) => resolveVariant(...a),
    filterEventsByReportVariant: jest.fn(),
    resolveOrganizationReportScope: jest.fn(),
    getReportVariantPageId: (b: string, v?: string | null) => (v && v !== 'default' ? `${b}::variant=${v}` : b),
  }));
  jest.doMock('@/lib/clubLogoResolver', () => ({ __esModule: true, loadCentralizedClubRegistry: jest.fn(async () => ({})) }));
  jest.doMock('@/lib/mongoose-v3', () => ({ __esModule: true, default: jest.fn() }));
}

async function partnerApi(slug: string, variant?: string) {
  mocks();
  const { GET } = await import('@/app/api/partners/report/[slug]/route');
  const q = variant ? `?variant=${variant}` : '';
  return GET(new NextRequest(`http://localhost/api/partners/report/${slug}${q}`), { params: Promise.resolve({ slug }) });
}

async function orgApi(id: string, sub: '' | '/activities' = '', variant?: string) {
  mocks();
  const mod = sub ? await import('@/app/api/organizations/report/[id]/activities/route') : await import('@/app/api/organizations/report/[id]/route');
  const q = variant ? `?variant=${variant}` : '';
  return mod.GET(new Request(`http://localhost/api/organizations/report/${id}${sub}${q}`), { params: Promise.resolve({ id }) });
}

beforeEach(() => {
  jest.resetModules();
  resolveVariant.mockReset().mockRejectedValue(Object.assign(new Error('past the gate'), { status: 500 }));
  world = newWorld();
  world.collections.partners = [{ _id: PARTNER, viewSlug: 'p-view', legacyViewSlugs: ['p-old'] }];
  world.collections.organizations = [{ _id: ORG, slug: 'mlsz' }];
});

describe('GET /api/partners/report/[slug]', () => {
  it('anonymous on a protected partner: 401, no-store, nothing read', async () => {
    protect(world, 'partner-report', 'p-view');
    const res = await partnerApi(PARTNER.toHexString());
    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(resolveVariant).not.toHaveBeenCalled();
  });

  it.each(['p-view', 'p-old', PARTNER.toHexString()])('a grant on alias %s passes', async (alias) => {
    protect(world, 'partner-report', 'p-view');
    mocks();
    await grant(world, 'partner-report', alias);
    await partnerApi('p-old');
    expect(resolveVariant).toHaveBeenCalled();
  });

  it('a variant password needs the variant grant; the base grant is not enough', async () => {
    protect(world, 'partner-report', 'p-view::variant=vip');
    mocks();
    await grant(world, 'partner-report', 'p-view');
    expect((await partnerApi('p-view', 'vip')).status).toBe(401);
    await grant(world, 'partner-report', 'p-view::variant=vip');
    await partnerApi('p-view', 'vip');
    expect(resolveVariant).toHaveBeenCalled();
  });

  it('a grant for the organization report (wrong scope) does not pass', async () => {
    protect(world, 'partner-report', 'p-view');
    mocks();
    await grant(world, 'organization-report', 'p-view');
    expect((await partnerApi('p-view')).status).toBe(401);
  });

  it('an admin session and an unprotected partner pass', async () => {
    await partnerApi('p-view');
    expect(resolveVariant).toHaveBeenCalledTimes(1);
    protect(world, 'partner-report', 'p-view');
    world.user = { id: 'a', role: 'admin' };
    await partnerApi('p-view');
    expect(resolveVariant).toHaveBeenCalledTimes(2);
  });

  it('a failure answers without the internal message', async () => {
    const res = await partnerApi('p-view');
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain('past the gate');
  });
});

describe.each(['', '/activities'] as const)('GET /api/organizations/report/[id]%s', (sub) => {
  it('opened by slug while the password is on the _id: 401, nothing read', async () => {
    protect(world, 'organization-report', ORG.toHexString());
    const res = await orgApi('mlsz', sub);
    expect(res.status).toBe(401);
    expect(resolveVariant).not.toHaveBeenCalled();
  });

  it('a grant on the _id opens the slug URL', async () => {
    protect(world, 'organization-report', ORG.toHexString());
    mocks();
    await grant(world, 'organization-report', ORG.toHexString());
    await orgApi('mlsz', sub);
    expect(resolveVariant).toHaveBeenCalled();
  });

  it('a variant password is enforced', async () => {
    protect(world, 'organization-report', `${ORG.toHexString()}::variant=q1`);
    expect((await orgApi('mlsz', sub, 'q1')).status).toBe(401);
  });
});

describe('/organization-report/[id] page', () => {
  it('shows the gate for a slug URL when the password is on the _id', async () => {
    protect(world, 'organization-report', ORG.toHexString());
    mocks();
    jest.doMock('@/components/ServerPageGate', () => ({ __esModule: true, default: function Gate() { return null; } }));
    jest.doMock('@/app/organization-report/OrganizationReportView', () => ({ __esModule: true, default: function View() { return null; } }));
    jest.doMock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); } }));
    const Page = (await import('@/app/organization-report/[id]/page')).default;
    const Gate = (await import('@/components/ServerPageGate')).default;
    const el: any = await Page({ params: Promise.resolve({ id: 'mlsz' }) });
    expect(el.type).toBe(Gate);
    expect(el.props).toMatchObject({ pageId: ORG.toHexString(), pageType: 'organization-report' });
  });
});
