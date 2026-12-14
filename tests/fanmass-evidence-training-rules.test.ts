import {
  listTrainingRules,
  isGenericTrainingToken,
  type ReviewDb,
} from '@/lib/fanmassEvidenceReview';

function mockDb(rows: any[]): ReviewDb {
  return {
    collection: () =>
      ({
        find: () => ({
          sort: () => ({
            skip: () => ({ limit: () => ({ toArray: async () => rows }) }),
            limit: () => ({ toArray: async () => rows }),
          }),
        }),
      }) as any,
  };
}

describe('Fanmass Proof Review Training Rules (Phase 1 & 2)', () => {
  it('blocks generic sports stopwords and multi-target OCR collisions while emitting visual prototypes', async () => {
    expect(isGenericTrainingToken('sport')).toBe(true);
    expect(isGenericTrainingToken('2026')).toBe(true);
    expect(isGenericTrainingToken('tippmix')).toBe(false);

    const db = mockDb([
      {
        _id: 'e1',
        entityKind: 'brand',
        name: 'Sport Szelet',
        readText: 'SPORT',
        cropUrl: 'https://r2.example/c1.jpg',
        review: { status: 'corrected', at: '2026-12-14T01:00:00Z', original: { name: 'Wrong', nameKey: 'wrong', entityKind: 'brand' } },
      },
      {
        _id: 'e2',
        entityKind: 'club',
        name: 'Tipsport Liga',
        readText: 'sport',
        cropUrl: 'https://r2.example/c2.jpg',
        review: { status: 'corrected', at: '2026-12-14T02:00:00Z' },
      },
      {
        _id: 'e3',
        entityKind: 'brand',
        name: 'Brand Alpha',
        readText: 'AMBIGTOKEN',
        cropUrl: 'https://r2.example/c3.jpg',
        review: { status: 'confirmed', at: '2026-12-14T03:00:00Z' },
      },
      {
        _id: 'e4',
        entityKind: 'brand',
        name: 'Brand Beta',
        readText: 'ambigtoken',
        cropUrl: 'https://r2.example/c4.jpg',
        review: { status: 'confirmed', at: '2026-12-14T04:00:00Z' },
      },
      {
        _id: 'e5',
        entityKind: 'brand',
        name: 'Tippmix',
        readText: 'TIPPMIXPRO',
        cropUrl: 'https://r2.example/c5.jpg',
        review: { status: 'confirmed', at: '2026-12-14T05:00:00Z' },
      },
      {
        _id: 'e6',
        entityKind: 'brand',
        name: 'False Brand',
        readText: 'NOISEWORD',
        cropUrl: 'https://r2.example/c6.jpg',
        review: { status: 'rejected', at: '2026-12-14T06:00:00Z' },
      },
    ]);

    const rules = await listTrainingRules(db);

    // Only unambiguous non-stopword alias survives
    expect(rules.alias.map((a) => a.text)).toEqual(['tippmixpro']);
    // Both 'sport' (generic) and 'ambigtoken' (multi-target) are blocked
    const blockedReasons = Object.fromEntries(rules.blockedAmbiguous.map((b) => [b.text, b.reason]));
    expect(blockedReasons.sport).toBe('generic_token');
    expect(blockedReasons.ambigtoken).toBe('multi_target_conflict');
    // Deny rules preserve rejected + original corrected names
    expect(rules.deny.some((d) => d.text === 'noiseword' && d.name === 'False Brand')).toBe(true);
    expect(rules.deny.some((d) => d.text === 'sport' && d.name === 'Wrong')).toBe(true);
    // Visual prototypes include all 5 confirmed/corrected crops and 1 negative crop
    expect(rules.visualPrototypes).toHaveLength(5);
    expect(rules.negativePrototypes).toHaveLength(1);
  });
});
