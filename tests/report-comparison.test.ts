import {
  averageReferences,
  headlineSummary,
  isComparableKpi,
  kpiComparison,
  kpiInputsStored,
  MIN_REFERENCE_EVENTS,
} from '@/lib/reportComparison';

const fans = { type: 'kpi', formula: '[female] + [male]' };
const rate = { type: 'kpi', formula: '[marketingOptin] / [uniqueUsers] * 100', formatting: { suffix: '%' } };
const euro = { type: 'kpi', formula: '[marketingOptin] * 15', formatting: { prefix: '€' } };

describe('KPI reference values only from real stored figures (register 664)', () => {
  it('compares only KPIs with a formula that are not euro estimates', () => {
    expect(isComparableKpi(fans)).toBe(true);
    expect(isComparableKpi(euro)).toBe(false);
    expect(isComparableKpi({ type: 'pie', formula: '[female]' })).toBe(false);
    expect(isComparableKpi({ type: 'kpi', formula: '' })).toBe(false);
  });

  it('needs every input of the formula stored as a number', () => {
    expect(kpiInputsStored(fans, { female: 10, male: 12 })).toBe(true);
    expect(kpiInputsStored(fans, { female: 10 })).toBe(false); // male missing: no 0 filled in
    expect(kpiInputsStored(fans, { female: 10, male: 'NA' })).toBe(false);
    expect(kpiInputsStored({ type: 'kpi', formula: '[PARAM:rate] * 2' }, { rate: 2 })).toBe(false);
    expect(kpiInputsStored({ type: 'kpi', formula: '42' }, {})).toBe(false);
    expect(kpiInputsStored(fans, null)).toBe(false);
    // a figure marked unverified on the event (hand-typed attendance) is never compared
    expect(kpiInputsStored({ type: 'kpi', formula: '[female] / [eventAttendees] * 100' }, { female: 5, eventAttendees: 900 }, ['eventAttendees'])).toBe(false);
  });

  it('averages only charts that enough earlier events have, ignoring zeros', () => {
    const refs = averageReferences([
      { fans: 100, rate: 10 },
      { fans: 200, rate: 0 },
      { fans: 300 },
      { other: 5 },
    ]);
    expect(refs.fans).toEqual({ average: 200, events: 3 });
    expect(refs.rate).toBeUndefined(); // one real value only
    expect(refs.other).toBeUndefined();
    expect(MIN_REFERENCE_EVENTS).toBe(3);
  });

  it('writes the relative change for counts and points for percentages', () => {
    expect(kpiComparison(fans, 224, { average: 200, events: 4 }, 'Alba')).toEqual({
      text: '+12% vs partner avg',
      direction: 'up',
      detail: "Average of Alba's 4 earlier events: 200",
    });
    // below the average: nothing (owner answer 674)
    expect(kpiComparison(fans, 190, { average: 200, events: 4 }, '')).toBeNull();
    expect(kpiComparison(rate, 8, { average: 10, events: 3 }, 'Alba')).toBeNull();
    expect(kpiComparison(rate, 13.2, { average: 10, events: 3 }, 'Alba')?.text).toBe('+3.2 pts vs partner avg');
    expect(kpiComparison(fans, 200.4, { average: 200, events: 3 }, 'Alba')?.direction).toBe('same');
  });

  it('shows nothing without a real value on both sides', () => {
    expect(kpiComparison(fans, 0, { average: 200, events: 4 }, 'Alba')).toBeNull();
    expect(kpiComparison(fans, 'NA', { average: 200, events: 4 }, 'Alba')).toBeNull();
    expect(kpiComparison(fans, 120, undefined, 'Alba')).toBeNull();
    expect(kpiComparison(fans, 120, { average: 200, events: 2 }, 'Alba')).toBeNull();
    expect(kpiComparison(fans, 120, { average: 0, events: 5 }, 'Alba')).toBeNull();
  });

  it('shows the headline only when at least one KPI is above the average', () => {
    const up = { text: '+1%', direction: 'up' as const, detail: '' };
    const same = { text: 'Same as partner avg', direction: 'same' as const, detail: '' };
    expect(headlineSummary([], { partnerName: 'Alba', events: 4 })).toBeNull();
    expect(headlineSummary([same], { partnerName: 'Alba', events: 4 })).toBeNull();
    expect(headlineSummary([up], { partnerName: 'Alba', events: 4 })).toBeNull();
    expect(headlineSummary([up, same], { partnerName: 'Alba', events: 4 })).toBe("1 of 2 compared key figures above Alba's average of earlier events");
    expect(headlineSummary([up, same, up], { partnerName: 'Alba', events: 4 })).toBe("2 of 3 compared key figures above Alba's average of earlier events");
  });
});
