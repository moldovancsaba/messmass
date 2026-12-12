// lib/logoFallback.ts
// WHAT: The standard stand-in for a logo that is missing or cannot be shown: a solid shape with the first letter of the name.
//       Shape tells what it is (circle = partner, shield = club, rounded square = brand); the colour is a design-system accent
//       (the sport's colour for a club whose sport is known, else picked from the name so it is always the same).
// WHY: Owner 2026-12-12 (788-791): no logo means this generated mark, everywhere, never an empty slot or a made-up logo.
//      It is only drawn on screen. It is never stored as a partner's logo, so a real logo can still be collected later.
//      ponytail: mirrors the shared GDS mark until messmass moves to the GDS release that ships it; then this file becomes a thin adapter.
import { accentFill, accentOn, type GdsAccent, type GdsShade } from '@/lib/gdsAccent';
import { findSportIdentity } from '@/lib/sportIdentity';

export type LogoKind = 'partner' | 'club' | 'brand';
export type LogoShape = 'circle' | 'shield' | 'squircle';
export interface FallbackLogoOptions {
  /** partner = circle (default), club = shield, brand = rounded square. */
  kind?: LogoKind;
  /** The sport of a club: its colour is the sport's colour. */
  sport?: string | null;
}

const SHAPE_FOR_KIND: Record<LogoKind, LogoShape> = { partner: 'circle', club: 'shield', brand: 'squircle' };
// 24-unit silhouettes (Tabler geometry, the same the design system's badge shapes use), cropped to their own bounds in the viewBox.
const SHAPE_PATH: Record<Exclude<LogoShape, 'circle'>, string> = {
  shield: 'M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3',
  squircle: 'M12 3c7.2 0 9 1.8 9 9c0 7.2 -1.8 9 -9 9c-7.2 0 -9 -1.8 -9 -9c0 -7.2 1.8 -9 9 -9',
};
// Closed pool for a name's colour (no slate, which is for "unknown"). Deep shade: white text stays readable on every one.
const NAME_ACCENTS: GdsAccent[] = ['forest', 'teal', 'ocean', 'indigo', 'grape', 'plum', 'magenta', 'terracotta', 'bronze'];
const NAME_SHADE: GdsShade = 'deeper';

/** First letter or digit of the name, upper case; '?' when there is none. */
export function logoInitial(name?: string | null): string {
  const first = Array.from((name ?? '').trim()).find((ch) => /[\p{L}\p{N}]/u.test(ch));
  return first ? first.toLocaleUpperCase() : '?';
}

function colorsFor(name?: string | null, sport?: string | null): { fill: string; on: string } {
  const sportId = findSportIdentity(sport);
  if (sportId) return { fill: accentFill(sportId.accent, sportId.shade), on: accentOn(sportId.accent) };
  const key = (name ?? '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const accent = NAME_ACCENTS[h % NAME_ACCENTS.length];
  return { fill: accentFill(accent, NAME_SHADE), on: accentOn(accent) };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The SVG text itself (for a server response or a file). */
export function fallbackLogoSvg(name?: string | null, opts: FallbackLogoOptions = {}): string {
  const shape = SHAPE_FOR_KIND[opts.kind ?? 'partner'];
  const { fill, on } = colorsFor(name, opts.sport);
  const body = shape === 'circle' ? `<circle cx="12" cy="12" r="9" fill="${fill}"/>` : `<path d="${SHAPE_PATH[shape]}" fill="${fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3 3 18 18" role="img">${body}<text x="12" y="12.4" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="9" font-weight="700" fill="${on}">${esc(logoInitial(name))}</text></svg>`;
}

/** The same SVG as an image address, for src="". */
export function fallbackLogoSrc(name?: string | null, opts?: FallbackLogoOptions): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackLogoSvg(name, opts))}`;
}

/** The logo address to show: the real one when there is one, else the stand-in. */
export function logoOrFallback(url: string | null | undefined, name?: string | null, opts?: FallbackLogoOptions): string {
  return url && url.trim() ? url : fallbackLogoSrc(name, opts);
}
