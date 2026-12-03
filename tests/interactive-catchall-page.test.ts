// tests/interactive-catchall-page.test.ts
// WHAT: The catch-all /interactive-report/[slug] never renders an SZRT scope itself: it redirects to the
//     gated hashtag page, the classic view included (security-embargo issue 10). Since messmass issue 582 every
//     scope redirects to its typed, gated route.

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

// messmass issue 582: the catch-all pages redirect (307) to the typed, gated routes and read no data.
describe('catch-all interactive pages redirect to the typed routes', () => {
  const mapOpen = (Comp: typeof MapPage, partnerSlug: string, variant?: string) =>
    Comp({ params: Promise.resolve({ partnerSlug }), searchParams: Promise.resolve({ variant }) });

  it.each([
    ['event-65a0000000000000000000e1', '/report/event/65a0000000000000000000e1?report=classic'],
    ['organization-chl', '/report/organization/chl?report=classic'],
    ['filter-abc123', '/report/filter/abc123?report=classic'],
    ['view-p1', '/report/partner/view-p1?report=classic'],
    ['hashtag-mtkfans', '/report/hashtag/mtkfans'],
  ])('root %s -> %s, nothing loaded, no gate rendered here', async (slug, target) => {
    await expect(open(slug)).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith(target);
    expect(getData).not.toHaveBeenCalled();
    expect(scopeGate).not.toHaveBeenCalled();
  });

  it.each([['map', MapPage], ['territory', TerritoryPage]])('%s page redirects to the typed report without loading data', async (_n, Comp) => {
    await expect(mapOpen(Comp as typeof MapPage, 'event-view-e1', 'v2')).rejects.toThrow('NEXT_REDIRECT');
    expect(redirect).toHaveBeenCalledWith('/report/event/view-e1?variant=v2');
    expect(getData).not.toHaveBeenCalled();
  });

  it('an empty slug is not found', async () => {
    await expect(open('')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('map metadata names no scope and reads no data', async () => {
    expect(mapMetadata()).toEqual({ title: 'Territory & Venues Map • {messmass}', description: 'Interactive venue and territory map.' });
    expect(getData).not.toHaveBeenCalled();
  });

  it('no file under app/interactive-report/[partnerSlug] imports getInteractiveReportData', () => {
    const dir = path.join(process.cwd(), 'app/interactive-report/[partnerSlug]');
    const files: string[] = [];
    const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))));
    walk(dir);
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const f of files) expect(fs.readFileSync(f, 'utf8')).not.toContain('getInteractiveReportData');
  });
});
