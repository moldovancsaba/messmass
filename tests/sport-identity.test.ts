// WHAT: Which sport a name means, and that the table matches the design system's (same keys, own glyph and colour pair per sport).
import { SPORT_IDENTITIES, findSportIdentity, resolveSportIdentity } from '@/lib/sportIdentity';
import { resolveSportIcon } from '@/lib/sportIcons';

describe('sport identity', () => {
  it('reads English, Hungarian and stored keys', () => {
    expect(findSportIdentity('Football')?.key).toBe('Soccer');
    expect(findSportIdentity('labdarúgás')?.key).toBe('Soccer');
    expect(findSportIdentity('ice_hockey')?.key).toBe('Ice Hockey');
    expect(findSportIdentity('Kézilabda')?.key).toBe('Handball');
    expect(findSportIdentity("Women's EHF Euro handball")?.key).toBe('Handball');
    expect(findSportIdentity('NB I. kosárlabda')?.key).toBe('Basketball');
    expect(findSportIdentity('3x3 Eurobasket')?.key).toBe('Basketball');
    expect(findSportIdentity('aquatics')?.key).toBe('Swimming');
  });

  it('keeps the specific sport ahead of the general one', () => {
    expect(findSportIdentity('Water Polo')?.key).toBe('Water Polo');
    expect(findSportIdentity('Artistic Swimming')?.key).toBe('Artistic Swimming');
    expect(findSportIdentity('Swimming')?.key).toBe('Swimming');
    expect(findSportIdentity('MotoGP')?.key).toBe('Motorcycle Racing');
    expect(findSportIdentity('Motorsport')?.key).toBe('Motorsport');
    expect(findSportIdentity('F1')?.key).toBe('Motorsport');
    expect(findSportIdentity('Karate')?.key).toBe('Karate');
    expect(findSportIdentity('Judo')?.key).toBe('Martial Arts');
    expect(findSportIdentity('cf1 club')).toBeNull();
  });

  it('never leaves a slot empty: unknown sports get the generic mark, "all" gets the trophy', () => {
    expect(findSportIdentity('')).toBeNull();
    expect(findSportIdentity('american football')).toBeNull();
    expect(resolveSportIdentity('Curling').key).toBe('Sport');
    expect(resolveSportIdentity('all').emoji).toBe('🏆');
    expect(resolveSportIcon('Curling', '🎯')).toBe('🎯');
    expect(resolveSportIcon('basketball')).toBe('🏀');
  });

  it('gives every sport its own glyph, and no two sports (but the generic pair) share an accent and shade', () => {
    const rows = Object.values(SPORT_IDENTITIES);
    expect(Object.keys(SPORT_IDENTITIES).every((k) => SPORT_IDENTITIES[k].key === k)).toBe(true);
    expect(new Set(rows.map((r) => r.icon)).size).toBe(rows.length);
    const pairs = rows.filter((r) => r.key !== 'Sport' && r.key !== 'Multi-Sport').map((r) => `${r.accent}/${r.shade}`);
    expect(new Set(pairs).size).toBe(pairs.length);
  });
});
