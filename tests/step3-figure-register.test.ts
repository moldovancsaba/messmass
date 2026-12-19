import {
  readEventFigures,
  resolveCanonicalFigureKey,
  getFigureDisposition,
} from '@/lib/figureRegister';

describe('Step 3: Figure register and read-time resolution', () => {
  it('resolves legacy aliases (including chained aliases) to canonical names without mutating input', () => {
    expect(resolveCanonicalFigureKey('registered')).toBe('szerencsejatekAllRegistered');
    expect(resolveCanonicalFigureKey('optIns')).toBe('szerencsejatekMarketingOptInNumber');
    expect(resolveCanonicalFigureKey('fanmassBrandRegionNamedAppearances')).toBe('fanmassBrandAppearances');

    const raw = { registered: 120, optIns: 85, fanmassFaceBoxes: 44 };
    const out = readEventFigures(raw);

    expect(out.szerencsejatekAllRegistered).toBe(120);
    expect(out.szerencsejatekMarketingOptInNumber).toBe(85);
    expect(out.fanmassPeopleDetections).toBe(44);
    expect(raw).not.toHaveProperty('szerencsejatekAllRegistered');
  });

  it('never overwrites an explicit canonical value with a legacy alias', () => {
    const out = readEventFigures({
      registered: 10,
      szerencsejatekAllRegistered: 250,
    });
    expect(out.szerencsejatekAllRegistered).toBe(250);
  });

  it('recomputes stale allImages and totalFans from their parts on read', () => {
    const out = readEventFigures({
      allImages: 0,
      remoteImages: 100,
      hostessImages: 50,
      selfies: 25,
      female: 40,
      male: 60,
      totalFans: 0,
    });
    expect(out.allImages).toBe(175);
    expect(out.totalFans).toBe(100);
    // a campaign's figure is not added to an event that never had it (register 852)
    expect(out.szerencsejatekAllPerson).toBeUndefined();
  });

  it('keeps an empty event empty without inventing zeros', () => {
    const out = readEventFigures({});
    expect(out).toEqual({});
  });

  it('classifies figure dispositions accurately', () => {
    expect(getFigureDisposition('female')).toBe('keep');
    expect(getFigureDisposition('allImages')).toBe('calculate');
    expect(getFigureDisposition('registered')).toBe('alias');
    expect(getFigureDisposition('eventTicketPurchases')).toBe('retire');
  });
});
