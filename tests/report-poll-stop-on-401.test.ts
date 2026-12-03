// tests/report-poll-stop-on-401.test.ts
// WHAT: The interactive dashboards stop polling the feed on a 401 and keep the data on screen; the partner report
//     hook shows the password message on a 401 instead of trying the V3 fallback (security-embargo issues 6 and 7).
// HOW: The components and the hook run with React's hooks replaced by plain recorders (no DOM in this test
//     environment), so the real effect and fetch code runs, the rendered markup does not.

const effects: Array<() => void | (() => void)> = [];
const setters: jest.Mock[] = [];
jest.mock('react', () => {
  const actual = jest.requireActual('react');
  const useState = (init: unknown) => {
    const set = jest.fn();
    setters.push(set);
    return [typeof init === 'function' ? (init as () => unknown)() : init, set];
  };
  const useEffect = (fn: () => void | (() => void)) => { effects.push(fn); };
  const passthrough = (fn: unknown) => (typeof fn === 'function' ? fn : fn);
  const hooks = { useState, useEffect, useMemo: (fn: () => unknown) => fn(), useCallback: passthrough, useRef: (v: unknown) => ({ current: v }) };
  return { __esModule: true, ...actual, ...hooks, default: { ...actual, ...hooks } };
});
jest.mock('d3', () => ({}));
jest.mock('@/components/hashtagReport/HashtagReportView', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/theme/interactive-report/interactive-report.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import FanmassVisionSection from '@/components/theme/interactive-report/FanmassVisionSection';
import { usePartnerReportData } from '@/hooks/useReportData';

const runningVision = () => ({ status: 'running', processedCount: 10, totalImages: 20, lastUpdated: new Date().toISOString(), aggregates: { topBrands: [], topEmotions: [], topClubs: [], sportsBreakdown: {} } });
const response = (status: number, body: unknown = {}) => ({ status, ok: status < 400, json: async () => body });

beforeEach(() => {
  effects.length = 0;
  setters.length = 0;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

const runEffects = () => effects.map((fn) => fn()).filter((c): c is () => void => typeof c === 'function');

describe('dashboards stop polling on 401 and keep their data', () => {
  it.each([
    ['InteractiveReportDashboard', () => InteractiveReportDashboard({ initialData: { scope: { type: 'event', id: 'e1', viewSlug: 'v1', name: 'Cup' }, partner: { name: 'P' }, summary: {}, matches: [], vision: runningVision() } as never })],
    ['FanmassVisionSection', () => FanmassVisionSection({ vision: runningVision() as never, partnerSlug: 'event-v1' } as never)],
  ])('%s', async (_name, render) => {
    const fetchMock = jest.fn(async () => response(401));
    global.fetch = fetchMock as never;
    render();
    const cleanups = runEffects();
    await jest.advanceTimersByTimeAsync(3000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(9000);
    expect(fetchMock).toHaveBeenCalledTimes(1); // stopped
    // no state written: the data on screen stays, no focus or announcement change
    for (const set of setters) expect(set.mock.calls.filter((c) => typeof c[0] === 'function')).toHaveLength(0);
    cleanups.forEach((c) => c());
  });

  it('keeps polling on 200 and merges the live vision', async () => {
    const fetchMock = jest.fn(async () => response(200, { vision: { status: 'running', aggregates: { photos: 3 } } }));
    global.fetch = fetchMock as never;
    InteractiveReportDashboard({ initialData: { scope: { type: 'event', id: 'e1', viewSlug: 'v1', name: 'Cup' }, partner: { name: 'P' }, summary: {}, matches: [], vision: runningVision() } as never });
    const cleanups = runEffects();
    await jest.advanceTimersByTimeAsync(6000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(setters[0]).toHaveBeenCalled();
    cleanups.forEach((c) => c());
  });
});

describe('usePartnerReportData on 401', () => {
  it('shows the password message and never calls the V3 fallback', async () => {
    const fetchMock = jest.fn(async (_url: string) => response(401, { success: false, error: 'PAGE_PASSWORD_REQUIRED' }));
    global.fetch = fetchMock as never;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    usePartnerReportData('view-p1');
    effects.forEach((fn) => fn());
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/partners/report/view-p1');
    const [, , setError] = setters; // data, loading, error
    expect(setError).toHaveBeenCalledWith('This report is password protected. Reload the page to enter the password.');
  });
});
