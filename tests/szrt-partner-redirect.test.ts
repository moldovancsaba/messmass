// tests/szrt-partner-redirect.test.ts
// WHAT: /interactive-report/szrt (and the other SZRT partner links) open the automatic campaign report.
// WHY: The previous SZRT partner report is partly typed in by hand (owner 2026-11-14); it stays at ?report=classic,
//     served only by the gated hashtag page (security-embargo issue 10).

const redirect = jest.fn((url: string) => { throw new Error(`REDIRECT ${url}`); });
const getData = jest.fn();

jest.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND'); }, redirect: (url: string) => redirect(url) }));
jest.mock('@/lib/interactiveReportAggregator', () => ({
  ...jest.requireActual('@/lib/interactiveReportAggregator'),
  getInteractiveReportData: (...a: unknown[]) => getData(...a),
}));
jest.mock('@/lib/db', () => ({ __esModule: true, getDb: jest.fn(async () => ({})) }));
jest.mock('@/lib/interactiveReportAccess', () => ({ __esModule: true, interactiveScopeGate: jest.fn(async () => ({ allowed: true, scopeType: 'partner' })) }));
jest.mock('@/components/theme/interactive-report/InteractiveReportDashboard', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/interactive-report.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import Page from '@/app/interactive-report/[partnerSlug]/page';

const open = (partnerSlug: string, report?: string): Promise<any> =>
  Page({ params: Promise.resolve({ partnerSlug }), searchParams: Promise.resolve({ report }) });

beforeEach(() => { jest.clearAllMocks(); getData.mockResolvedValue({ success: true }); });

it('sends every SZRT partner link to the automatic campaign report', async () => {
  for (const slug of ['szrt', 'SZRT', 'szerencsejatek', 'ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd']) {
    await expect(open(slug)).rejects.toThrow('REDIRECT /report/hashtag/tippmixreport2026');
  }
  expect(getData).not.toHaveBeenCalled();
});

it('sends ?report=classic to the gated hashtag page, and other partners to their typed report (messmass issue 582)', async () => {
  await expect(open('szrt', 'classic')).rejects.toThrow('REDIRECT /report/hashtag/tippmixreport2026?report=classic');
  await expect(open('other-partner')).rejects.toThrow('REDIRECT /report/partner/other-partner?report=classic');
  expect(getData).not.toHaveBeenCalled();
});
