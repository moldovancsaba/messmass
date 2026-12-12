// lib/gdsAccent.ts
// WHAT: Colours of the shared design system's accent palette (name + shade), for places that cannot use CSS variables
//       (a generated SVG image, an inline style computed from data). Nothing is hand-picked here.
// WHY: One palette for the whole ecosystem (ClassScout, Sportolok, Management, messmass): the same accent+shade means the same colour everywhere.
import { resolveGdsAccentTokens } from '@sovereignsquad/gds-theme/server';

export type GdsAccent = 'forest' | 'teal' | 'ocean' | 'indigo' | 'grape' | 'plum' | 'magenta' | 'terracotta' | 'bronze';
export type GdsShade = 'base' | 'deep' | 'deeper' | 'deepest';

let tokens: Record<string, string> | null = null;
const read = (key: string): string => {
  tokens ??= resolveGdsAccentTokens(undefined, 'light') as Record<string, string>;
  return tokens[key];
};

/** The fill colour of an accent at a shade. */
export const accentFill = (accent: GdsAccent, shade: GdsShade): string => read(`--gds-accent-${accent}-${shade}`);
/** The text/icon colour that sits on that accent. */
export const accentOn = (accent: GdsAccent): string => read(`--gds-accent-${accent}-on`);
