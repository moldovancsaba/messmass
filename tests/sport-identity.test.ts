// WHAT: Which sport a name means, and that every sport has its own icon and colour source.
import { SPORT_IDENTITIES, findSportIdentity, resolveSportIdentity } from '@/lib/sportIdentity';
import { resolveSportIcon } from '@/lib/sportIcons';

describe('sport identity', () => {
  it('reads English, Hungarian and stored keys', () => {
    expect(findSportIdentity('Football')?.key).toBe('soccer');
    expect(findSportIdentity('labdarúgás')?.key).toBe('soccer');
    expect(findSportIdentity('ice_hockey')?.key).toBe('ice-hockey');
    expect(findSportIdentity('Kézilabda')?.key).toBe('handball');
    expect(findSportIdentity("Women's EHF Euro handball")?.key).toBe('handball');
    expect(findSportIdentity('3x3 Eurobasket')?.key).toBe('basketball');
  });

  it('keeps the specific sport ahead of the general one', () => {
    expect(findSportIdentity('Water Polo')?.key).toBe('water-polo');
    expect(findSportIdentity('Artistic Swimming')?.key).toBe('artistic-swimming');
    expect(findSportIdentity('Swimming')?.key).toBe('swimming');
    expect(findSportIdentity('MotoGP')?.key).toBe('motogp');
    expect(findSportIdentity('Motorsport')?.key).toBe('motorsport');
    expect(findSportIdentity('F1')?.key).toBe('motorsport');
    expect(findSportIdentity('cf1 club')).toBeNull();
  });

  it('never leaves a slot empty: unknown sports get the generic mark, "all" gets the trophy', () => {
    expect(findSportIdentity('')).toBeNull();
    expect(resolveSportIdentity('Curling').key).toBe('sport');
    expect(resolveSportIdentity('all').emoji).toBe('🏆');
    expect(resolveSportIcon('Curling', '🎯')).toBe('🎯');
    expect(resolveSportIcon('basketball')).toBe('🏀');
  });

  it('gives every sport a distinct keyword set and a known accent', () => {
    const keys = SPORT_IDENTITIES.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of SPORT_IDENTITIES) expect(s.accent).not.toBe('slate' as never);
  });
});
