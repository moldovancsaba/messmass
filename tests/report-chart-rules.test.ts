import { estimateLine, isEuroChart, formatShare, orderBars, pieCenter, pieShares, rowHeightNeeded, singleSlice } from '@/lib/reportChartRules';

describe('report chart rules (report layout audit, phase 1)', () => {
  it('writes shares one way: whole percent from 10 up, one decimal below', () => {
    expect(formatShare(40.26)).toBe('40%');
    expect(formatShare(99.05)).toBe('99%');
    expect(formatShare(3.34)).toBe('3.3%');
    expect(formatShare(0.94)).toBe('0.9%');
    expect(formatShare(0.95)).toBe('1%');
    expect(formatShare(NaN)).toBe('0%');
  });

  it('puts the first element in the donut centre, not the biggest slice', () => {
    // "Merch Penetration Ratio": 40% with merch must not show the 60% without merch
    expect(pieCenter([{ label: 'Fans with Merch', value: 277 }, { label: 'Fans without merch', value: 411 }]))
      .toEqual({ share: '40%', label: 'Fans with Merch' });
    expect(pieCenter([{ label: 'A', value: 0 }, { label: 'B', value: 0 }])).toBeNull();
  });

  it('turns a donut with one non-zero slice into one number', () => {
    expect(singleSlice([{ label: 'Remote', value: 0 }, { label: 'Event', value: 688 }])).toEqual({ share: '100%', label: 'Event' });
    expect(singleSlice([{ label: 'Female', value: 1 }, { label: 'Male', value: 3 }])).toBeNull();
  });

  it('sorts category bars largest first with Other last', () => {
    const merch = [
      { label: 'Jersey', value: 101 }, { label: 'Other', value: 12 }, { label: 'Flag', value: 9 },
      { label: 'Baseball Cap', value: 23 }, { label: 'Scarf', value: 141 },
    ];
    expect(orderBars(merch).map((b) => b.label)).toEqual(['Scarf', 'Jersey', 'Baseball Cap', 'Flag', 'Other']);
    // price tags in labels do not count as an order
    expect(orderBars([{ label: 'FMCG (CPL: €45)', value: 1 }, { label: 'Insurance (CPL: €205)', value: 9 }])[0].label)
      .toBe('Insurance (CPL: €205)');
  });

  it('keeps bars whose order means something', () => {
    const ages = [{ label: 'GEN Alpha', value: 1 }, { label: 'GEN Y + GEN Z', value: 9 }, { label: 'Boomer', value: 5 }];
    expect(orderBars(ages)).toBe(ages);
    const totals = [{ label: 'Total Games', value: 9 }, { label: 'Games With Ads', value: 3 }, { label: 'Games No Ads', value: 6 }];
    expect(orderBars(totals)).toBe(totals);
    const bands = [{ label: '18-24', value: 1 }, { label: '25-34', value: 9 }];
    expect(orderBars(bands)).toBe(bands);
  });

  it('makes a row tall enough for five bars under a two-line title', () => {
    const fiveBars = Array.from({ length: 5 }, (_, i) => ({ label: `Industry ${i}`, value: i + 1 }));
    // owner screenshot: "Database Value for Sponsors (by Industry)" got ~250px and the fifth bar fell out
    expect(rowHeightNeeded([{ type: 'bar', title: 'Database Value for Sponsors (by Industry)', elements: fiveBars }])).toBeGreaterThan(300);
  });

  it('gives a donut room for its legend and sets no minimum for KPIs or single slices', () => {
    const donut = [{ label: 'Approved Images', value: 97 }, { label: 'Refused Images (unwanted content detected)', value: 3 }];
    expect(rowHeightNeeded([{ type: 'pie', title: 'Brand Protection', elements: donut }])).toBeGreaterThanOrEqual(280);
    expect(rowHeightNeeded([{ type: 'kpi', title: 'Total', elements: [] }])).toBe(0);
    expect(rowHeightNeeded([{ type: 'pie', title: 'Fans Location', elements: [{ label: 'Event', value: 5 }, { label: 'Remote', value: 0 }] }])).toBe(0);
  });
});

describe('row height counts title lines from the cell width', () => {
  it('gives a long bar title in a quarter-width cell room for three lines', () => {
    const bars = Array.from({ length: 5 }, (_, i) => ({ label: `Industry ${i}`, value: i + 1 }));
    const title = 'Database Value for Sponsors (by Industry)';
    const narrow = rowHeightNeeded([{ type: 'bar', title, elements: bars, cellWidth: 264 }]);
    const wide = rowHeightNeeded([{ type: 'bar', title, elements: bars, cellWidth: 700 }]);
    expect(narrow - wide).toBeGreaterThanOrEqual(26);
  });
});

describe('donut or split bar from the cell shape (phase 3)', () => {
  it('keeps a donut in a roughly square cell and uses a split bar in wide or small cells', () => {
    const { pieFormFor } = jest.requireActual('@/lib/reportChartRules');
    expect(pieFormFor(544, 280)).toBe('donut');
    expect(pieFormFor(335, 284)).toBe('donut');
    expect(pieFormFor(1104, 276)).toBe('split'); // full-width strip
    expect(pieFormFor(135, 292)).toBe('split'); // narrow cell
  });
});

describe('euro figures are labelled estimates (owner answer 555-1)', () => {
  it('detects euro formatting on the chart or any element', () => {
    expect(isEuroChart({ formatting: { prefix: '€' } })).toBe(true);
    expect(isEuroChart({ elements: [{ formatting: { prefix: '' } }, { formatting: { suffix: ' EUR' } }] })).toBe(true);
    expect(isEuroChart({ formatting: { suffix: '%' }, elements: [{ formatting: { prefix: '' } }] })).toBe(false);
  });

  it('writes the estimate line with its method', () => {
    expect(estimateLine('Marketing opt-ins × €15')).toBe('Estimate · Marketing opt-ins × €15');
    expect(estimateLine('  ')).toBe('Estimate');
  });

  it('gives a KPI with an estimate line room for it', () => {
    expect(rowHeightNeeded([{ type: 'kpi', title: 'Potential Merch Database Value', subtitle: 'Estimate · Marketing opt-ins × €15', cellWidth: 250 }])).toBeGreaterThan(150);
    expect(rowHeightNeeded([{ type: 'kpi', title: 'Fans', cellWidth: 250 }])).toBe(0);
  });
});

describe('pie share rounding', () => {
  const slices = (...counts: number[]) => counts.map(value => ({ value, label: String(value) }));

  it('keeps the FTC brand protection legend and centre consistent', () => {
    const ftc = slices(927, 98);
    expect(pieShares(ftc)).toEqual(['90.4%', '9.6%']);
    expect(pieCenter(ftc)?.share).toBe('90.4%');
    expect(pieShares(slices(98, 927))).toEqual(['9.6%', '90.4%']);
  });

  it('allocates ties once and leaves empty charts empty', () => {
    expect(pieShares(slices(1, 1, 1))).toEqual(['34%', '33%', '33%']);
    expect(pieShares(slices(0, 0))).toEqual(['0%', '0%']);
    expect(pieShares(slices(100, 0))).toEqual(['100%', '0%']);
    expect(pieShares(slices(10, 90))).toEqual(['10%', '90%']);
  });
});
