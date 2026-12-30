import {
  calculateStadiumOccupancy,
  calculateOptInRate,
  calculateApprovalRate,
  calculateGenderShare,
  mediaValueEur,
  MEDIA_VALUE_NOTE,
  aggregateEventStats,
} from '@/lib/unifiedCalculations';

describe('Step 5: Unified calculation functions', () => {
  it('computes honest stadium occupancy and returns null when inputs are missing', () => {
    expect(calculateStadiumOccupancy(12000, 20000)).toBe(60);
    expect(calculateStadiumOccupancy(0, 20000)).toBeNull();
    expect(calculateStadiumOccupancy(12000, 0)).toBeNull();
  });

  it('computes honest opt-in and approval rates and rejects impossible >100% ratios', () => {
    expect(calculateOptInRate(40, 100)).toBe(40);
    expect(calculateOptInRate(120, 100)).toBeNull();
    expect(calculateOptInRate(10, 0)).toBeNull();

    expect(calculateApprovalRate(80, { allImages: 0, approvedImages: 80, rejectedImages: 20 })).toBe(80);
    expect(calculateApprovalRate(150, 100)).toBeNull();
  });

  it('computes gender shares that sum to 100%', () => {
    expect(calculateGenderShare(30, 70)).toEqual({ femalePct: 30, malePct: 70, total: 100 });
    expect(calculateGenderShare(0, 0)).toBeNull();
  });

  it('computes estimated media value with disclosure note', () => {
    // the client report's own rule (chart marketing-value-kpi): men x 6 + women x 5
    expect(mediaValueEur({ male: 958, female: 711 })).toBe(9303);
    expect(mediaValueEur({ male: undefined, female: 'n/a' })).toBe(0);
    expect(MEDIA_VALUE_NOTE).toContain('Media value is an estimate');
  });

  it('aggregates additive stats across events via readEventFigures and countedOnce', () => {
    const totals = aggregateEventStats([
      { eventName: 'Match A', stats: { female: 10, male: 20, allImages: 0, remoteImages: 50, capacityUtilizationRate: 75 } },
      { eventName: 'Match B', stats: { female: 5, male: 15, registered: 100, capacityUtilizationRate: 80 } },
    ]);
    expect(totals.female).toBe(15);
    expect(totals.male).toBe(35);
    expect(totals.totalFans).toBe(50);
    expect(totals.allImages).toBe(50);
    expect(totals.szerencsejatekAllRegistered).toBe(100);
    // Rates are never summed across events
    expect(totals).not.toHaveProperty('capacityUtilizationRate');
  });
});
