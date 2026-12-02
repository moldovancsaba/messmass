// tests/interactive-catchall-page.test.ts
// WHAT: The catch-all /interactive-report/[slug] never renders an SZRT scope itself: it redirects to the
//     gated hashtag page, the classic view included (security-embargo issue 10).

import fs from 'fs';
import path from 'path';

const redirect = jest.fn((url: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { url }); });
const getData = jest.fn();
const scopeGate = jest.fn();
jest.mock('@/lib/db', () => ({ __esModule: true, getDb: jest.fn(async () => ({})) }));
// The real gate (aliases, grants, sessions) is tested through the feed in tests/interactive-report-api-access.test.ts.
jest.mock('@/lib/interactiveReportAccess', () => ({ __esModule: true, interactiveScopeGate: (...a: unknown[]) => scopeGate(...a) }));
jest.mock('@/components/ServerPageGate', () => ({ __esModule: true, default: function Gate() { return null; } }));
jest.mock('@/components/theme/interactive-report/TerritoryMapCanvas', () => ({ __esModule: true, default: function MapCanvas() { return null; } }));
jest.mock('next/navigation', () => ({ redirect: (u: string) => redirect(u), notFound: () => { throw new Error('NEXT_NOT_FOUND'); } }));
jest.mock('@/lib/interactiveReportAggregator', () => ({
  ...jest.requireActual('@/lib/interactiveReportAggregator'),
  getInteractiveReportData: (...a: unknown[]) => getData(...a),
}));
jest.mock('@/components/theme/interactive-report/InteractiveReportDashboard', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/interactive-report.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import Page from '@/app/interactive-report/[partnerSlug]/page';
import MapPage, { generateMetadata as mapMetadata } from '@/app/interactive-report/[partnerSlug]/map/page';
import TerritoryPage from '@/app/interactive-report/[partnerSlug]/territory/page';
import ServerPageGate from '@/components/ServerPageGate';

const open = (partnerSlug: string, report?: string) =>
  Page({ params: Promise.resolve({ partnerSlug }), searchParams: Promise.resolve({ report }) });

beforeEach(() => {
  jest.clearAllMocks();
  scopeGate.mockResolvedValue({ allowed: true, scopeType: 'event' });
  getData.mockResolvedValue({ matches: [], scope: { type: 'event', id: 'e1', name: 'Secret Cup' }, partner: { name: 'P' } });
});

describe('catch-all interactive page and the SZRT scope', () => {
  it.each([
    ['szrt', 'classic', '/report/hashtag/tippmixreport2026?report=classic'],
    ['szerencsejatek', 'classic', '/report/hashtag/tippmixreport2026?report=classic'],
    ['ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd', 'classic', '/report/hashtag/tippmixreport2026?report=classic'],
    ['tippmixreport2026', 'classic', '/report/hashtag/tippmixreport2026?report=classic'],
    ['szerencsejatek', undefined, '/report/hashtag/tippmixreport2026'],
  ])('%s (report=%s) redirects to %s without loading data', async (slug, report, target) => {
    await expect(open(slug, report)).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith(target);
    expect(getData).not.toHaveBeenCalled();
  });

  it('SZRT_HASHTAG_ALIASES is the only SZRT alias list in app/interactive-report', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'app/interactive-report/[partnerSlug]/page.tsx'), 'utf8');
    expect(src).not.toMatch(/SZRT_SLUGS\s*=/);
    expect(src).not.toContain("'szerencsejatek'");
  });
});

// messmass issue 582, gate half: the catch-all pages are gated for one release, then they redirect.
describe('catch-all interactive pages are gated before any data is read', () => {
  const denied = { allowed: false, prompt: { pageType: 'event-report', pageId: 'view-e1' }, scopeType: 'event' };
  const mapOpen = (Comp: typeof MapPage, partnerSlug: string) => Comp({ params: Promise.resolve({ partnerSlug }) });

  it('root page: a protected report shows the password gate and loads nothing', async () => {
    scopeGate.mockResolvedValue(denied);
    const page: any = await open('event-65a0000000000000000000e1');
    expect(page.type).toBe(ServerPageGate);
    expect(page.props).toMatchObject({ pageId: 'view-e1', pageType: 'event-report' });
    expect(getData).not.toHaveBeenCalled();
  });

  it('root page: a visitor who passed the gate gets the dashboard', async () => {
    const page: any = await open('event-view-e1');
    expect(page.type).toBe('main');
    expect(getData).toHaveBeenCalledWith('event-view-e1');
  });

  it.each([['map', MapPage], ['territory', TerritoryPage]])('%s page: gated, loads nothing when denied', async (_n, Comp) => {
    scopeGate.mockResolvedValue(denied);
    const page: any = await mapOpen(Comp as typeof MapPage, 'event-view-e1');
    expect(page.type).toBe(ServerPageGate);
    expect(getData).not.toHaveBeenCalled();
  });

  it('map metadata names no scope and reads no data', async () => {
    expect(mapMetadata()).toEqual({ title: 'Territory & Venues Map • {messmass}', description: 'Interactive venue and territory map.' });
    expect(getData).not.toHaveBeenCalled();
  });
});
