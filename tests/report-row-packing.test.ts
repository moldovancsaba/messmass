import { packRow } from '@/lib/reportRowPacking';

const kpi = (id: string, title = 'Fans') => ({ chartId: id, width: 1, type: 'kpi', title });
const pie = (id: string) => ({ chartId: id, width: 1, type: 'pie' });
const ids = (rows: { chartId: string }[][]) => rows.map((r) => r.map((c) => c.chartId).join(','));

describe('report row packing (report layout audit, phase 2)', () => {
  const block = [kpi('a'), kpi('b'), kpi('c'), kpi('d'), pie('p1'), pie('p2')];

  it('wraps the six-chart block that squeezed into one row at 1024px', () => {
    expect(ids(packRow(block, 888))).toEqual(['a,b,c,d', 'p1,p2']);
    expect(ids(packRow(block, 1100))).toEqual(['a,b,c,d', 'p1,p2']);
  });

  it('uses two KPIs per row and one donut per row on a phone', () => {
    expect(ids(packRow(block, 343))).toEqual(['a,b', 'c,d', 'p1', 'p2']);
  });

  it('balances a lonely last KPI on a tablet', () => {
    expect(ids(packRow([kpi('a'), kpi('b'), kpi('c'), kpi('d'), kpi('e')], 720))).toEqual(['a,b,c', 'd,e']);
  });

  it('keeps a row that fits as one row', () => {
    const dashboard = [{ chartId: 'photo', width: 2, type: 'image' }, { chartId: 'stack', width: 1, type: 'image' }];
    expect(ids(packRow(dashboard, 1100))).toEqual(['photo,stack']);
    expect(ids(packRow(dashboard, 720))).toEqual(['photo', 'stack']);
  });

  it('does not pair a KPI whose long title would wrap into many lines', () => {
    const long = kpi('l', 'Konverziós ráta - total (regisztráció / letöltés)');
    expect(ids(packRow([long, kpi('s')], 343))).toEqual(['l', 's']);
  });
});
