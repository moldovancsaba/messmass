// lib/sportIdentity.ts
// WHAT: What a sport looks like everywhere: one icon, one colour (design-system accent + shade) and, for plain text only, one emoji.
// WHY: Owner 2026-12-12 (788-791): sport icons instead of a per-partner emoji, the same look as ClassScout/Sportolok pins.
//      The accent+shade and icon choices follow ClassScout's identity table so a sport has the same colour in every app.
//      ponytail: mirrors ClassScout until messmass moves to the shared GDS release that ships this table (GDS 7.x); then delete this file.
// Data only (no React), so server code can use it; components/SportIcon.tsx draws it.
import type { GdsAccent, GdsShade } from '@/lib/gdsAccent';

export type SportIconName =
  | 'ball-football' | 'ball-basketball' | 'helmet' | 'play-handball' | 'target-arrow' | 'motorbike' | 'steering-wheel'
  | 'ball-volleyball' | 'pool' | 'swimming' | 'karate' | 'ball-tennis' | 'music' | 'play-basketball' | 'trophy';

export interface SportIdentity {
  key: string;
  label: string;
  accent: GdsAccent;
  shade: GdsShade;
  icon: SportIconName;
  /** For plain-text places (CSV, tab labels, tooltips) that cannot hold an SVG. */
  emoji: string;
  /** Lower-case fragments; the first identity (in table order) with a fragment inside the text wins. */
  match: string[];
  /** Words that only count when they are the whole text (too short or too common to match inside other words). */
  exact?: string[];
}

// WHY the order: first match wins, so "water polo" must come before "swim", "motogp" before "motor", "artistic swimming" before "swim".
export const SPORT_IDENTITIES: SportIdentity[] = [
  { key: 'soccer', label: 'Soccer', accent: 'forest', shade: 'deep', icon: 'ball-football', emoji: '⚽', match: ['foot', 'soccer', 'futsal', 'labdarug', 'labdarúg'] },
  { key: 'basketball', label: 'Basketball', accent: 'forest', shade: 'deeper', icon: 'ball-basketball', emoji: '🏀', match: ['basket', '3x3', 'eurobasket', 'kosar', 'kosár'] },
  { key: 'ice-hockey', label: 'Ice Hockey', accent: 'plum', shade: 'deep', icon: 'helmet', emoji: '🏒', match: ['hockey', 'icehl', 'jegkorong', 'jégkorong'] },
  { key: 'handball', label: 'Handball', accent: 'plum', shade: 'base', icon: 'play-handball', emoji: '🤾', match: ['handball', 'hand', 'kezilabda', 'kézilabda'] },
  { key: 'darts', label: 'Darts', accent: 'indigo', shade: 'deep', icon: 'target-arrow', emoji: '🎯', match: ['dart'] },
  { key: 'motogp', label: 'MotoGP', accent: 'ocean', shade: 'deeper', icon: 'motorbike', emoji: '🏍️', match: ['motogp', 'moto ', 'motorcycle', 'motorbike'], exact: ['motor'] },
  { key: 'motorsport', label: 'Motorsport', accent: 'bronze', shade: 'deeper', icon: 'steering-wheel', emoji: '🏎️', match: ['motorsport', 'formula', 'rally', 'auto'], exact: ['f1'] },
  { key: 'volleyball', label: 'Volleyball', accent: 'grape', shade: 'deepest', icon: 'ball-volleyball', emoji: '🏐', match: ['volley', 'roplabda', 'röplabda'] },
  { key: 'water-polo', label: 'Water Polo', accent: 'bronze', shade: 'deep', icon: 'pool', emoji: '🤽', match: ['water polo', 'waterpolo', 'vizilabda', 'vízilabda'] },
  { key: 'artistic-swimming', label: 'Artistic Swimming', accent: 'ocean', shade: 'deep', icon: 'swimming', emoji: '🏊‍♀️', match: ['artistic swimming', 'synchronized swimming'] },
  { key: 'swimming', label: 'Swimming', accent: 'ocean', shade: 'base', icon: 'swimming', emoji: '🏊', match: ['swim', 'aquatic', 'uszas', 'úszás'] },
  { key: 'martial-arts', label: 'Martial Arts', accent: 'plum', shade: 'deeper', icon: 'karate', emoji: '🥋', match: ['karate', 'martial', 'judo', 'taekwondo'] },
  { key: 'tennis', label: 'Tennis', accent: 'forest', shade: 'deepest', icon: 'ball-tennis', emoji: '🎾', match: ['tennis', 'pickleball', 'padel'] },
  { key: 'music', label: 'Music', accent: 'magenta', shade: 'deep', icon: 'music', emoji: '🎸', match: ['music', 'concert', 'festival'] },
  { key: 'multi-sport', label: 'Multi-Sport', accent: 'forest', shade: 'base', icon: 'play-basketball', emoji: '🏅', match: ['multi-sport', 'multisport'] },
];

/** Shown when the sport is unknown or not one of the above: never an empty slot. */
export const DEFAULT_SPORT_IDENTITY: SportIdentity = { key: 'sport', label: 'Sport', accent: 'forest', shade: 'base', icon: 'trophy', emoji: '🏅', match: [] };
/** "All sports" in a filter. */
export const ALL_SPORTS_IDENTITY: SportIdentity = { ...DEFAULT_SPORT_IDENTITY, key: 'all', label: 'All sports', emoji: '🏆' };

/** The identity of a sport name (any case, English or Hungarian, "ice_hockey", "Women's EHF Euro"...), or null when it is not a known sport. */
export function findSportIdentity(sport?: string | null): SportIdentity | null {
  const low = String(sport ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!low) return null;
  if (low === 'all' || low === 'all sports') return ALL_SPORTS_IDENTITY;
  return SPORT_IDENTITIES.find((s) => s.match.some((m) => low.includes(m)) || s.exact?.includes(low)) ?? null;
}

/** Like findSportIdentity, but never null: an unknown sport gets the generic mark. */
export function resolveSportIdentity(sport?: string | null): SportIdentity {
  return findSportIdentity(sport) ?? DEFAULT_SPORT_IDENTITY;
}
