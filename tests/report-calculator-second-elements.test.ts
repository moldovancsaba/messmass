import { ReportCalculator } from '@/lib/report-calculator';

const stats = { marketingOptin: 250, uniqueUsers: 1000, reportImage2: 'https://img.example/a.jpg', reportImage3: 'https://img.example/b.jpg' } as never;

describe('second elements on KPI and image charts (SEYU template, 2026-11-30)', () => {
  it('a KPI with two elements returns its second value with that element formatting', () => {
    const calc = new ReportCalculator([{
      chartId: 'optin', isActive: true, type: 'kpi', title: 'Marketing opt-in', formula: '',
      elements: [
        { id: 'pct', label: '%', formula: '[marketingOptin] / [uniqueUsers] * 100', color: '', formatting: { suffix: '%' } },
        { id: 'count', label: 'opt-ins', formula: '[marketingOptin]', color: '', formatting: { suffix: ' opt-ins' } },
      ],
    }] as never, stats);
    const result = calc.calculateChart('optin')!;
    expect(result.kpiValue).toBe(25);
    expect(result.elements).toEqual([{ label: 'opt-ins', value: 250, formatting: { suffix: ' opt-ins' } }]);
  });

  it('a KPI whose second value is missing, zero or negative shows no second value (owner answer 674)', () => {
    for (const formula of ['[merched]', '[uniqueUsers] - [uniqueUsers]', '[marketingOptin] - [uniqueUsers]']) {
      const calc = new ReportCalculator([{
        chartId: 'k2', isActive: true, type: 'kpi', title: 'K', formula: '',
        elements: [{ id: 'a', label: 'a', formula: '[uniqueUsers]', color: '' }, { id: 'b', label: 'b', formula, color: '' }],
      }] as never, stats);
      expect(calc.calculateChart('k2')!.elements).toBeUndefined();
    }
  });

  it('a KPI with one element has no second value', () => {
    const calc = new ReportCalculator([{ chartId: 'k', isActive: true, type: 'kpi', title: 'K', formula: '', elements: [{ id: 'a', label: 'a', formula: '[uniqueUsers]', color: '' }] }] as never, stats);
    expect(calc.calculateChart('k')!.elements).toBeUndefined();
  });

  it('an image chart with two elements returns both pictures, the first as its value', () => {
    const calc = new ReportCalculator([{
      chartId: 'selfies', isActive: true, type: 'image', title: 'Selfies', formula: '',
      elements: [{ id: 'a', label: 'Selfie 1', formula: '[reportImage2]', color: '' }, { id: 'b', label: 'Selfie 2', formula: '[reportImage3]', color: '' }],
    }] as never, stats);
    const result = calc.calculateChart('selfies')!;
    expect(result.kpiValue).toBe('https://img.example/a.jpg');
    expect(result.elements?.map((e) => e.value)).toEqual(['https://img.example/a.jpg', 'https://img.example/b.jpg']);
  });

  it('a stacked image chart with only the second picture still has a value', () => {
    const calc = new ReportCalculator([{
      chartId: 's', isActive: true, type: 'image', title: 'S', formula: '',
      elements: [{ id: 'a', label: '1', formula: '[reportImage9]', color: '' }, { id: 'b', label: '2', formula: '[reportImage3]', color: '' }],
    }] as never, stats);
    expect(calc.calculateChart('s')!.kpiValue).toBe('https://img.example/b.jpg');
  });
});
