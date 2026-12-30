import fs from 'fs';
import path from 'path';
import { pieFormFor } from '@/lib/reportChartRules';
import { typedReportPath } from '@/lib/reportPaths';
import { watchCellSize } from '@/lib/watchCellSize';

describe('the pie form follows the settled row height (register 693)', () => {
  it('re-decides when only the row style changes, and stops after clean-up', () => {
    let height = 360;
    let styleChanged = () => {};
    const disconnected: string[] = [];
    const observed: unknown[] = [];
    const g = globalThis as Record<string, unknown>;
    const saved = [g.ResizeObserver, g.MutationObserver, g.getComputedStyle];
    g.ResizeObserver = class { observe() {} disconnect() { disconnected.push('size'); } };
    g.MutationObserver = class {
      constructor(cb: () => void) { styleChanged = cb; }
      observe(node: unknown) { observed.push(node); }
      disconnect() { disconnected.push('style'); }
    };
    g.getComputedStyle = () => ({ getPropertyValue: () => `${height}px` });
    try {
      const row = {};
      const card = { clientWidth: 600, clientHeight: 360 };
      const anchor = { closest: (selector: string) => (selector === '.report-chart' ? card : row) } as unknown as HTMLElement;
      const forms: string[] = [];
      const stop = watchCellSize(anchor, (w, h) => forms.push(pieFormFor(w, h)));
      height = 200;
      styleChanged();
      height = 360;
      styleChanged();
      expect(forms).toEqual(['donut', 'split', 'donut']);
      expect(observed).toEqual([row]);
      stop();
      expect(disconnected).toEqual(['size', 'style']);
    } finally {
      [g.ResizeObserver, g.MutationObserver, g.getComputedStyle] = saved;
    }
  });
});

describe('report components link to the typed report (register 693)', () => {
  it('builds the address the retired map page redirects to', () => {
    expect(typedReportPath('event-abc', { classic: false })).toBe('/report/event/abc');
    expect(typedReportPath('event-abc', { classic: true })).toBe('/report/event/abc?report=classic');
  });

  it('no component builds a catch-all interactive report address', () => {
    const files = (fs.readdirSync('components', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
    const bad = files.filter((f) => /(?<!\/api)\/interactive-report\/\$\{/.test(fs.readFileSync(path.join('components', f), 'utf8')));
    expect(bad).toEqual([]);
  });
});
