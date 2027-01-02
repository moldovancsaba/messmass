// WHAT: A saved variant of a partner's interactive report shows the variant's events, and only those.
// WHY: The variant was opened by its own password but showed every event of the partner.
const variant = jest.fn();
const gate = jest.fn();
const buildReport = jest.fn(async (..._args: unknown[]) => ({ built: true }));
const placeScope = jest.fn((..._args: unknown[]) => 'the partner place');
const league = { _id: 'e1', eventName: 'League match', sportCompetitionSlug: 'league' };
const cup = { _id: 'e2', eventName: 'Cup match', sportCompetitionSlug: 'cup' };

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({ findOne: (q: unknown) => variant(q) }) }) }) }));
jest.mock('@/lib/config', () => ({ __esModule: true, default: { dbName: 'test' } }));
jest.mock('next/navigation', () => ({ notFound: () => { throw new Error('NEXT_NOT_FOUND'); } }));
jest.mock('@/lib/partnerIdentifier', () => ({ resolvePartnerIdentifier: async () => ({ canonicalSlug: 'fc', partner: { _id: 'p1' } }) }));
jest.mock('@/lib/reportAccessIds', () => ({ partnerAliasIds: () => ['p1', 'fc'] }));
jest.mock('@/lib/pageAccess', () => ({ gateScope: (...a: unknown[]) => gate(...a) }));
jest.mock('@/lib/reportMetadata', () => ({ reportMetadata: () => ({}) }));
jest.mock('@/lib/sportCompetitions', () => ({
  matchesVariantEventFilter: (p: { sportCompetitionSlug: string }, f: { only: string }) => p.sportCompetitionSlug === f.only,
}));
jest.mock('@/lib/interactiveReportAggregator', () => ({
  getScopedInteractiveReportData: async () => ({ partner: { name: 'FC' }, matches: [{ id: 'e1', matchName: 'League match' }, { id: 'e2', matchName: 'Cup match' }] }),
  resolveScopeProjectIds: async () => ({ partner: { _id: 'p1' }, campaignProjects: [league, cup] }),
}));
jest.mock('@/lib/hashtagReport', () => ({ buildProjectsReport: (...a: unknown[]) => buildReport(...a) }));
jest.mock('@/lib/hashtagReport/measured', () => ({ placeScopeFor: (...a: unknown[]) => placeScope(...a) }));
jest.mock('@/components/ServerPageGate', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/hashtagReport/FanmassDashboardPage', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/InteractiveReportDashboard', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/interactive-report.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import ServerPageGate from '@/components/ServerPageGate';
import Page from '@/app/interactive-report/partner/[slug]/page';

const open = (query: { variant?: string }): Promise<any> => Page({ params: Promise.resolve({ slug: 'fc' }), searchParams: Promise.resolve(query) });
const shown = (page: any) => page.props.base.matches.map((m: { id: string }) => m.id);

beforeEach(() => {
  jest.clearAllMocks();
  gate.mockResolvedValue({ allowed: true });
  variant.mockResolvedValue({ eventFilter: { only: 'cup' } });
});

it('a variant counts and lists only the events of its filter', async () => {
  const page = await open({ variant: 'cup' });
  expect(gate).toHaveBeenCalledWith(expect.objectContaining({ variant: 'cup' }));
  expect(variant).toHaveBeenCalledWith({ ownerType: 'partner', ownerId: 'p1', slug: 'cup' });
  expect(shown(page)).toEqual(['e2']);
  expect(buildReport.mock.calls[0].slice(1)).toEqual([[cup], 'FC', undefined]);
});

it('without a variant every event of the partner counts', async () => {
  expect(shown(await open({}))).toEqual(['e1', 'e2']);
  expect(buildReport.mock.calls[0].slice(1)).toEqual([[league, cup], 'FC', 'the partner place']);
});

it('a protected variant asks for its password and builds nothing', async () => {
  gate.mockResolvedValue({ allowed: false, prompt: { pageId: 'p1:cup' } });
  const page = await open({ variant: 'cup' });
  expect(page.type).toBe(ServerPageGate);
  expect(page.props.pageId).toBe('p1:cup');
  expect(buildReport).not.toHaveBeenCalled();
});
