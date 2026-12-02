// tests/interactive-catchall-page.test.ts
// WHAT: The catch-all /interactive-report/[slug] never renders an SZRT scope itself: it redirects to the
//     gated hashtag page, the classic view included (security-embargo issue 10).

import fs from 'fs';
import path from 'path';

const redirect = jest.fn((url: string) => { throw Object.assign(new Error('NEXT_REDIRECT'), { url }); });
const getData = jest.fn();
jest.mock('next/navigation', () => ({ redirect: (u: string) => redirect(u), notFound: () => { throw new Error('NEXT_NOT_FOUND'); } }));
jest.mock('@/lib/interactiveReportAggregator', () => ({
  ...jest.requireActual('@/lib/interactiveReportAggregator'),
  getInteractiveReportData: (...a: unknown[]) => getData(...a),
}));
jest.mock('@/components/theme/interactive-report/InteractiveReportDashboard', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/interactive-report.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import Page from '@/app/interactive-report/[partnerSlug]/page';

const open = (partnerSlug: string, report?: string) =>
  Page({ params: Promise.resolve({ partnerSlug }), searchParams: Promise.resolve({ report }) });

beforeEach(() => jest.clearAllMocks());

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
