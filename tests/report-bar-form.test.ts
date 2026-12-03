import { barFormFor, rowHeightNeeded } from '@/lib/reportChartRules';

describe('category bars follow their cell (report layout audit, owner idea)', () => {
  it('draws 3 to 8 categories as columns in a wide and short cell', () => {
    expect(barFormFor(1300, 300, 5)).toBe('columns'); // full-width row, 4.3 : 1
    expect(barFormFor(760, 300, 3)).toBe('columns'); // exactly 2.5 : 1
  });

  it('keeps horizontal bars in balanced, narrow and tall cells', () => {
    expect(barFormFor(640, 300, 5)).toBe('bars'); // 2.1 : 1
    expect(barFormFor(343, 300, 4)).toBe('bars'); // phone
    expect(barFormFor(400, 600, 6)).toBe('bars'); // tall
  });

  it('keeps bars when a column would be too thin or the cell too low', () => {
    expect(barFormFor(700, 260, 8)).toBe('bars'); // 87px per column
    expect(barFormFor(1300, 200, 4)).toBe('bars'); // under 220px
  });

  it('keeps bars for 2 or more than 8 categories and for unmeasured cells', () => {
    expect(barFormFor(1300, 300, 2)).toBe('bars');
    expect(barFormFor(1300, 300, 9)).toBe('bars');
    expect(barFormFor(0, 300, 5)).toBe('bars');
  });
});

describe('KPI comparison line needs room (report layout audit phase 4)', () => {
  it('raises a KPI row by the comparison line, and not without it', () => {
    expect(rowHeightNeeded([{ type: 'kpi', title: 'Fans', cellWidth: 300 }])).toBe(0);
    expect(rowHeightNeeded([{ type: 'kpi', title: 'Fans', comparison: '+12% vs partner avg', cellWidth: 300 }])).toBe(170);
    // a 140px tile wraps the line onto two lines
    expect(rowHeightNeeded([{ type: 'kpi', title: 'Fans', comparison: '+12% vs partner avg', cellWidth: 140 }])).toBe(190);
  });
});
