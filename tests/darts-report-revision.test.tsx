import { NextResponse } from 'next/server';
import { renderToStaticMarkup } from 'react-dom/server';
import ReportLayout from '@/app/report/[slug]/layout';
import { dartsReportData } from '@/app/report/[slug]/dartsRevision';
import getDb from '@/lib/db';
import { gateScope } from '@/lib/pageAccess';
import { eventReportAccessIds } from '@/lib/reportAccessIds';

jest.mock('@/lib/db', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/pageAccess', () => ({ gateScope: jest.fn() }));
jest.mock('@/lib/reportAccessIds', () => ({ eventReportAccessIds: jest.fn() }));
jest.mock('next/headers', () => ({ headers: jest.fn() }));
jest.mock('@/components/ServerPageGate', () => function TestGate() { return <div>Password required</div>; });

const eventId = '6af4222bf67f343074248810';
const record = {
  eventName: 'Grand Slam of Darts',
  eventDate: '2026-11-15',
  reportTemplateId: '6b099aeb12f88f6889315ece',
  stats: { approvedImages: 321, rejectedImages: 117, screenTime: 1080, ventQr: 1094, countriesReached: 16 },
};

const findOne = jest.fn();
const legacy = <div>Vegas legacy page</div>;
const originalSetting = process.env.DARTS_REPORT_REVISION;

function render(slug = 'darts-alias') {
  return ReportLayout({ children: legacy, params: Promise.resolve({ slug }) }).then(renderToStaticMarkup);
}

beforeEach(() => {
  jest.clearAllMocks();
  delete process.env.DARTS_REPORT_REVISION;
  jest.mocked(getDb).mockResolvedValue({ collection: jest.fn(() => ({ findOne })) } as unknown as Awaited<ReturnType<typeof getDb>>);
  jest.mocked(eventReportAccessIds).mockResolvedValue({ project: { _id: eventId }, ids: [eventId, 'darts-alias'] });
  jest.mocked(gateScope).mockResolvedValue({ allowed: true, via: 'unprotected' });
  findOne.mockResolvedValue(record);
});

afterAll(() => {
  if (originalSetting === undefined) delete process.env.DARTS_REPORT_REVISION;
  else process.env.DARTS_REPORT_REVISION = originalSetting;
});

test('the existing access gate runs before fetching revision data', async () => {
  jest.mocked(gateScope).mockResolvedValue({
    allowed: false, prompt: { pageId: eventId, pageType: 'event-report' }, response: NextResponse.json({}, { status: 401 }),
  });
  expect(await render()).toContain('Password required');
  expect(gateScope).toHaveBeenCalledWith({ targets: [{ pageType: 'event-report', baseIds: [eventId, 'darts-alias'] }] });
  expect(findOne).not.toHaveBeenCalled();
});

test('the approved revision renders the event counts, both shares and supported metrics', async () => {
  const page = await render();
  for (const phrase of ['darts-approved-v1', '321 approved', '117 refused', '73.3%', '26.7%', '18m 00s', '1,094', '15 November 2026']) {
    expect(page.replace(/<!-- -->/g, '')).toContain(phrase);
  }
  expect(page).not.toContain('Vegas legacy page');
});

test('rollback restores the original route without reading the revision inputs', async () => {
  expect(await render()).toContain('darts-approved-v1');
  findOne.mockClear();
  process.env.DARTS_REPORT_REVISION = 'legacy';
  expect(await render(eventId)).toBe(renderToStaticMarkup(legacy));
  expect(findOne).not.toHaveBeenCalled();
});

test('other events and a deliberately reassigned template use the existing renderer', async () => {
  jest.mocked(eventReportAccessIds).mockResolvedValueOnce({ project: { _id: 'different-event' }, ids: ['different-event'] });
  expect(await render('different-event')).toBe(renderToStaticMarkup(legacy));
  expect(findOne).not.toHaveBeenCalled();
  findOne.mockResolvedValueOnce({ ...record, reportTemplateId: 'replacement-template' });
  expect(await render()).toBe(renderToStaticMarkup(legacy));
});

test('incomplete or unverified inputs omit the chart and empty sections', async () => {
  findOne.mockResolvedValueOnce({ ...record, stats: { approvedImages: 8, ventQr: 0 } });
  const page = await render();
  expect(page).not.toMatch(/Promotion performance|Promotion data|Brand protection/);
  expect(dartsReportData({ ...record, unverifiedStats: { rejectedImages: {} } })?.decisions).toBeNull();
  expect(dartsReportData({ ...record, stats: { approvedImages: 1, rejectedImages: 31 } })?.decisions)
    .toMatchObject({ approvedShare: 3.1, refusedShare: 96.9 });
  expect(dartsReportData({ ...record, stats: { approvedImages: 1, rejectedImages: 31 } })?.decisions?.total).toBe(32);
  expect(dartsReportData({ ...record, stats: { approvedImages: 2, rejectedImages: 0 } })?.decisions)
    .toMatchObject({ approvedShare: 100, refusedShare: 0 });
});
