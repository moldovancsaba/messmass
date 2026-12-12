// WHAT: The standard failover logo: a solid circle with the first letter of the name.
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
});
