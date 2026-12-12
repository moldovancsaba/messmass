// lib/logoFallback.ts
// WHAT: The standard stand-in for a logo that is missing or cannot be shown: a solid circle with the first letter of the name.
// WHY: Owner 2026-12-12: no logo means this generated mark, everywhere, never an empty slot or a made-up logo.
//      It is only drawn on screen. It is never stored as a partner's logo, so a real logo can still be collected later.

import { LOGO_FALLBACK_PALETTE as PALETTE, LOGO_FALLBACK_TEXT } from '@/lib/theme/logoFallbackPalette';

/** First letter or digit of the name, upper case; '?' when there is none. */
export function logoInitial(name?: string | null): string {
  const first = Array.from((name ?? '').trim()).find((ch) => /[\p{L}\p{N}]/u.test(ch));
  return first ? first.toLocaleUpperCase() : '?';
}

function colorFor(name?: string | null): string {
  const key = (name ?? '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The SVG text itself (for a server response or a file). */
export function fallbackLogoSvg(name?: string | null): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img"><circle cx="50" cy="50" r="50" fill="${colorFor(name)}"/><text x="50" y="50" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="700" fill="${LOGO_FALLBACK_TEXT}">${esc(logoInitial(name))}</text></svg>`;
}

/** The same SVG as an image address, for src="". */
export function fallbackLogoSrc(name?: string | null): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackLogoSvg(name))}`;
}

/** The logo address to show: the real one when there is one, else the stand-in. */
export function logoOrFallback(url: string | null | undefined, name?: string | null): string {
  return url && url.trim() ? url : fallbackLogoSrc(name);
}
