// WHAT: The standard failover logo: a solid shape (circle, shield, rounded square) with the first letter of the name.
import { fallbackLogoSrc, fallbackLogoSvg, logoInitial, logoOrFallback } from '@/lib/logoFallback';

describe('logo failover', () => {
  it('takes the first letter or digit, upper case, skipping quotes and emoji', () => {
    expect(logoInitial('mr vegas')).toBe('M');
    expect(logoInitial("'Women's EHF")).toBe('W');
    expect(logoInitial('🎯 Darts')).toBe('D');
    expect(logoInitial('Éclair')).toBe('É');
    expect(logoInitial('1. FC Köln')).toBe('1');
    expect(logoInitial('  ')).toBe('?');
    expect(logoInitial(null)).toBe('?');
  });

  it('draws one solid circle and the initial, and the same name always gets the same colour', () => {
    const svg = fallbackLogoSvg('Sportfive');
    expect(svg).toContain('<circle');
    expect(svg).toContain('>S</text>');
    expect(fallbackLogoSvg('Sportfive')).toBe(svg);
    expect(fallbackLogoSvg('<b>&')).not.toContain('<b>');
  });

  it('is an image address, and the real logo wins when there is one', () => {
    expect(fallbackLogoSrc('Team Travel')).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(logoOrFallback('https://x/y.png', 'Team Travel')).toBe('https://x/y.png');
    expect(logoOrFallback('', 'Team Travel')).toBe(fallbackLogoSrc('Team Travel'));
    expect(logoOrFallback(undefined, 'Team Travel')).toBe(fallbackLogoSrc('Team Travel'));
  });

  it('shows what it is by its shape: partner circle, club shield, brand rounded square', () => {
    expect(fallbackLogoSvg('FTC')).toContain('<circle');
    expect(fallbackLogoSvg('FTC', { kind: 'club' })).toMatch(/<path d="M12 3a12 12/);
    expect(fallbackLogoSvg('FTC', { kind: 'brand' })).toMatch(/<path d="M12 3c7\.2/);
  });

  it('gives a club the colour of its sport, and everything else a colour from its name', () => {
    const hand = fallbackLogoSvg('Győr', { kind: 'club', sport: 'handball' });
    const hand2 = fallbackLogoSvg('Veszprém', { kind: 'club', sport: 'Kézilabda' });
    expect(hand.match(/fill="(#[0-9a-f]+)"/i)?.[1]).toBe(hand2.match(/fill="(#[0-9a-f]+)"/i)?.[1]);
    expect(fallbackLogoSvg('Győr', { kind: 'club', sport: 'handball' })).not.toBe(fallbackLogoSvg('Győr', { kind: 'club' }));
  });
});

