// lib/sportIcons.ts
// WHAT: The emoji of a sport, for plain-text places (tab labels, CSV, tooltips) that cannot hold an SVG.
// WHY: One alias list for every sport lookup: lib/sportIdentity.ts. Visual places use components/SportIcon.tsx instead.
import { findSportIdentity } from '@/lib/sportIdentity';

export function resolveSportIcon(sport?: string | null, fallback = '🏅'): string {
  return findSportIdentity(sport)?.emoji ?? fallback;
}
