import { listEditions, parseEditions, seasonByDates } from '@/lib/competitionEditions';

const edition = (season: string, extra = {}) => ({
  season, name: null, startDate: null, endDate: null, coOrganizerIds: [], ...extra,
});

describe('competition editions (register 862)', () => {
  it('accepts calendar-year and cross-year seasons, newest first', () => {
    const parsed = parseEditions([{ season: '2025/2026', name: ' MOL Magyar Kupa ' }, { season: '2026' }]);
    expect(parsed).toEqual({ editions: [edition('2026'), edition('2025/2026', { name: 'MOL Magyar Kupa' })] });
  });

  it.each([
    [[{ season: '2025/2027' }]],
    [[{ season: '' }]],
    [[{ season: '2026' }, { season: '2026' }]],
    [[{ season: '2026', startDate: '2026-02-31' }]],
    [[{ season: '2026', startDate: '2026-05-02', endDate: '2026-05-01' }]],
    ['2026'],
  ])('refuses %j', (input) => {
    expect(parseEditions(input)).toHaveProperty('error');
  });

  it('lists stored records and the seasons events carry, so no event disappears', () => {
    const rows = listEditions([edition('2026/2027', { name: 'Named' })], ['2025/2026', '2025/2026', '2026/2027', null]);
    expect(rows.map((r) => [r.season, r.name, r.eventCount])).toEqual([
      ['2026/2027', 'Named', 1],
      ['2025/2026', null, 2],
    ]);
  });

  it('finds the edition by its dates only when both are set', () => {
    const stored = [edition('2026', { startDate: '2026-01-01', endDate: '2026-12-31' }), edition('2027')];
    expect(seasonByDates(stored, '2026-08-15')).toBe('2026');
    expect(seasonByDates(stored, '2027-01-01')).toBeNull();
    expect(seasonByDates(undefined, '2026-08-15')).toBeNull();
  });
});
