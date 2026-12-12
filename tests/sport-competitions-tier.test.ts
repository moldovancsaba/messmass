// WHAT: The Hungarian league tier names are the default only for Hungarian events.
// WHY: EuroLeague Women, FIBA 3x3 and EHF events were labelled "NB I. A" / "NB I" and counted in the Hungarian league reports.
import { resolveCompetitionFromProject } from '@/lib/sportCompetitions';

const tier = (p: Record<string, unknown>) => resolveCompetitionFromProject(p).tierLabel;

describe('default tier label', () => {
  it('keeps the Hungarian names where there is a Hungarian signal', () => {
    expect(tier({ eventName: 'DEAC x NKA Universitas Pécs', hashtags: ['men', 'tippmix', 'basketball'] })).toBe('NB I. A');
    expect(tier({ eventName: 'Debreceni VSC x Diósgyőri VTK', hashtags: ['men', 'hungary', 'football', 'nbi'] })).toBe('NB I');
  });

  it('gives no Hungarian name to other competitions', () => {
    expect(tier({ eventName: 'Casademont Zaragoza - Basket Landes', hashtags: ['fiba', 'euroleague', 'women', 'basketball'] })).toBeNull();
    expect(tier({ eventName: 'FIBA 3X3 World Tour 2026', hashtags: [] })).toBeNull();
    expect(tier({ eventName: 'Orlen Wisla Plock x Füchse Berlin', hashtags: ['ehf', 'handball'] })).toBeNull();
  });
});
