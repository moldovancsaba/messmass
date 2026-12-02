// tests/hashtag-report-page.test.tsx
// WHAT: /report/hashtag/[hashtag] shows the unified report for every hashtag, behind the shared page gate.
// WHY: The SZRT campaign gets the unified report too (owner 2026-11-14); its previous report stays at `?report=classic`.

const getAdminUser = jest.fn();
const isPageProtected = jest.fn();
const hasPageAccess = jest.fn();
const buildHashtagReport = jest.fn();
const getScoped = jest.fn();
const notFound = jest.fn(() => { throw new Error('NEXT_NOT_FOUND'); });

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({}) }) }));
jest.mock('@/lib/config', () => ({ __esModule: true, default: { dbName: 'test' } }));
jest.mock('next/navigation', () => ({ notFound: () => notFound() }));
jest.mock('@/lib/auth', () => ({ getAdminUser: () => getAdminUser() }));
// gateScope modelled on the two primitives this test drives (the real rule is tested in tests/gate-scope.test.ts)
const gateScope = async ({ targets }: { targets: Array<{ pageType: string; baseIds: string[] }> }) => {
  for (const t of targets) {
    for (const id of t.baseIds) {
      if (!(await isPageProtected(t.pageType, id))) continue;
      if (await hasPageAccess(t.pageType, id)) return { allowed: true, via: 'grant' };
      const user = await getAdminUser();
      if (user && (user.role === 'admin' || user.role === 'superadmin')) return { allowed: true, via: 'admin' };
      return { allowed: false, prompt: { pageType: t.pageType, pageId: id } };
    }
  }
  return { allowed: true, via: 'unprotected' };
};
jest.mock('@/lib/pageAccess', () => ({
  isPageProtected: (...a: unknown[]) => isPageProtected(...a),
  hasPageAccess: (...a: unknown[]) => hasPageAccess(...a),
  gateScope: (input: any) => gateScope(input),
}));
jest.mock('@/lib/hashtagReport', () => ({ buildHashtagReport: (...a: unknown[]) => buildHashtagReport(...a) }));
jest.mock('@/lib/interactiveReportAggregator', () => ({
  ...jest.requireActual('@/lib/interactiveReportAggregator'),
  getScopedInteractiveReportData: (...a: unknown[]) => getScoped(...a),
}));
jest.mock('@/components/ServerPageGate', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/hashtagReport/FanmassDashboardPage', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/InteractiveReportDashboard', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/interactive-report.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import ServerPageGate from '@/components/ServerPageGate';
import HashtagReportView from '@/components/hashtagReport/FanmassDashboardPage';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import Page from '@/app/interactive-report/hashtag/[hashtag]/page';

const open = (hashtag: string, report?: string): Promise<any> => Page({ params: Promise.resolve({ hashtag }), searchParams: Promise.resolve({ report }) });

beforeEach(() => {
  jest.clearAllMocks();
  getAdminUser.mockResolvedValue(null);
  isPageProtected.mockResolvedValue(false);
  hasPageAccess.mockResolvedValue(false);
  buildHashtagReport.mockResolvedValue({ success: true });
  getScoped.mockResolvedValue({ success: true });
});

describe('the hashtag report page', () => {
  it('shows the unified report for any hashtag, without its #', async () => {
    const page = await open('%23Derby2027');
    expect(page.type).toBe(HashtagReportView);
    expect(buildHashtagReport).toHaveBeenCalledWith(expect.anything(), 'Derby2027');
    expect(getScoped).toHaveBeenCalledWith({ type: 'hashtag', identifier: 'Derby2027' });
  });

  it('asks for the page password when the hashtag has one, and builds nothing before it is entered', async () => {
    isPageProtected.mockResolvedValue(true);
    const page = await open('derby');
    expect(page.type).toBe(ServerPageGate);
    expect(page.props).toMatchObject({ pageId: 'derby', pageType: 'hashtag' });
    expect(buildHashtagReport).not.toHaveBeenCalled();
  });

  it('lets an admin session and a visitor with the password in', async () => {
    isPageProtected.mockResolvedValue(true);
    getAdminUser.mockResolvedValue({ role: 'admin' });
    expect((await open('derby')).type).toBe(HashtagReportView);
    getAdminUser.mockResolvedValue(null);
    hasPageAccess.mockResolvedValue(true);
    expect((await open('derby')).type).toBe(HashtagReportView);
  });

  it('shows the SZRT campaign the unified report, and its previous report only at ?report=classic', async () => {
    expect((await open('tippmixreport2026')).type).toBe(HashtagReportView);
    expect(getScoped).toHaveBeenCalledWith({ type: 'hashtag', identifier: 'tippmixreport2026' });
    const previous: any = await open('tippmixreport2026', 'classic');
    expect(previous.type).toBe('main');
    expect(previous.props.children.type).toBe(InteractiveReportDashboard);
  });

  // security-embargo issue 10: the SZRT classic view is behind the campaign hashtag's password.
  it.each(['tippmixreport2026', 'szrt', 'szerencsejatek'])(
    'with a password on any SZRT alias, /hashtag/%s?report=classic shows the gate and loads no data',
    async (alias) => {
      isPageProtected.mockImplementation(async (_type: string, id: string) => id === 'szrt');
      const page: any = await open(alias, 'classic');
      expect(page.type).toBe(ServerPageGate);
      expect(page.props).toMatchObject({ pageId: 'szrt', pageType: 'hashtag' });
      expect(getScoped).not.toHaveBeenCalled();
    }
  );

  it('with the hashtag password, the classic view renders unchanged', async () => {
    isPageProtected.mockImplementation(async (_type: string, id: string) => id === 'szrt');
    hasPageAccess.mockImplementation(async (_type: string, id: string) => id === 'szrt');
    const page: any = await open('tippmixreport2026', 'classic');
    expect(page.type).toBe('main');
    expect(page.props.children.type).toBe(InteractiveReportDashboard);
  });
});
