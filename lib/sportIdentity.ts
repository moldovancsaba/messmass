// lib/sportIdentity.ts
// WHAT: What a sport looks like everywhere: one icon, one colour (design-system accent + shade) and, for plain text only, one emoji.
// WHY: Owner 2026-12-12 (788-791): sport icons instead of a per-partner emoji, the same look as ClassScout/Sportolok pins.
//      This is a copy of the table in the design system's repo (GdsSportIdentity.ts, sovereignsquad/general-design-system#1089,
//      same sports, accent+shade, glyphs and aliases), which follows ClassScout's identity table.
//      ponytail: mirror until messmass moves to the GDS release that ships it (7.x); then delete this file and import the GDS one.
// Data only (no React), so server code can use it; components/SportIcon.tsx draws it.
import type { GdsAccent, GdsShade } from '@/lib/gdsAccent';

export type SportIconName =
  | 'ball-football' | 'ball-basketball' | 'helmet' | 'play-handball' | 'target' | 'motorbike' | 'steering-wheel'
  | 'ball-volleyball' | 'pool' | 'swimming' | 'ripple' | 'karate' | 'hand-stop' | 'ball-tennis' | 'music' | 'play-basketball' | 'trophy';

export interface SportIdentity {
  /** Canonical name, as in the design system's table. */
  key: string;
  accent: GdsAccent;
  shade: GdsShade;
  icon: SportIconName;
  /** For plain-text places (CSV, tab labels, tooltips) that cannot hold an SVG. */
  emoji: string;
}

const row = (key: string, accent: GdsAccent, shade: GdsShade, icon: SportIconName, emoji: string): SportIdentity => ({ key, accent, shade, icon, emoji });

export const SPORT_IDENTITIES: Record<string, SportIdentity> = {
  Sport: row('Sport', 'forest', 'base', 'trophy', '🏆'),
  'Multi-Sport': row('Multi-Sport', 'forest', 'base', 'play-basketball', '🏅'),
  Soccer: row('Soccer', 'forest', 'deep', 'ball-football', '⚽'),
  Basketball: row('Basketball', 'forest', 'deeper', 'ball-basketball', '🏀'),
  Tennis: row('Tennis', 'forest', 'deepest', 'ball-tennis', '🎾'),
  Volleyball: row('Volleyball', 'grape', 'deepest', 'ball-volleyball', '🏐'),
  Handball: row('Handball', 'plum', 'base', 'play-handball', '🤾'),
  'Ice Hockey': row('Ice Hockey', 'plum', 'deep', 'helmet', '🏒'),
  Swimming: row('Swimming', 'ocean', 'base', 'swimming', '🏊'),
  'Water Polo': row('Water Polo', 'bronze', 'deep', 'pool', '🤽'),
  'Artistic Swimming': row('Artistic Swimming', 'ocean', 'deepest', 'ripple', '🏊‍♀️'),
  Karate: row('Karate', 'plum', 'deeper', 'karate', '🥋'),
  'Martial Arts': row('Martial Arts', 'ocean', 'deeper', 'hand-stop', '🥋'),
  Darts: row('Darts', 'terracotta', 'deeper', 'target', '🎯'),
  Motorsport: row('Motorsport', 'indigo', 'deepest', 'steering-wheel', '🏎️'),
  'Motorcycle Racing': row('Motorcycle Racing', 'teal', 'deepest', 'motorbike', '🏍️'),
  Music: row('Music', 'magenta', 'deep', 'music', '🎵'),
};

/** Shown when the sport is unknown or not one of the above: never an empty slot. */
export const DEFAULT_SPORT_IDENTITY: SportIdentity = SPORT_IDENTITIES.Sport;

// WHY the order: first match wins, so a narrower sport comes before the broader one that contains its word
// (water polo before swimming, artistic swimming before swimming, motorcycle before motor). Same list as the design system's.
const ALIASES: ReadonlyArray<readonly [string, RegExp]> = [
  ['Multi-Sport', /multi ?sports?|multi ?activity/],
  ['Water Polo', /water ?polo|vizilabda/],
  ['Artistic Swimming', /artistic swim|synchroni[sz]ed swim|synchro swim|muveszi uszas|szinkronuszas/],
  ['Swimming', /swim|aquatic|uszas|uszo/],
  ['Ice Hockey', /hockey|icehl|jegkorong/],
  ['Handball', /handball|kezilabda/],
  ['Basketball', /basket|3x3|kosar/],
  ['Volleyball', /volley|roplabda/],
  ['Soccer', /soccer|football|futsal|labdarug/],
  ['Karate', /karate/],
  ['Martial Arts', /martial|judo|taekwondo|kickbox|jiu ?jitsu|dzsudo/],
  ['Tennis', /tennis|pickleball|padel|tenisz/],
  ['Darts', /\bdarts?\b|nyilhuzas/],
  ['Motorcycle Racing', /moto ?gp|motorcycle|motorbike|motocross|superbike|\bmoto\b/],
  ['Motorsport', /motor ?sport|formula|\bf1\b|rally|\bauto\b|\bmotor\b|karting/],
  ['Music', /music|concert|festival|zene|koncert/],
];

/** Lower case, accents removed (Hungarian é, ö, ő, ú...), "_" and "-" read as spaces. */
const fold = (text: string): string =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

const KEY_BY_FOLDED_NAME = new Map(Object.keys(SPORT_IDENTITIES).map((k) => [fold(k), k]));

/** The identity of a sport name or any text that mentions one (English or Hungarian, "ice_hockey", "Women's EHF Euro handball"...), or null when it is not a known sport. "all" gives the generic trophy. */
export function findSportIdentity(sport?: string | null): SportIdentity | null {
  const folded = fold(String(sport ?? ''));
  if (!folded) return null;
  const exact = KEY_BY_FOLDED_NAME.get(folded);
  if (exact) return SPORT_IDENTITIES[exact];
  if (folded === 'all' || folded === 'all sports') return DEFAULT_SPORT_IDENTITY;
  if (/american football|gridiron/.test(folded)) return null;
  const hit = ALIASES.find(([, pattern]) => pattern.test(folded));
  return hit ? SPORT_IDENTITIES[hit[0]] : null;
}

/** Like findSportIdentity, but never null: an unknown sport gets the generic mark. */
export function resolveSportIdentity(sport?: string | null): SportIdentity {
  return findSportIdentity(sport) ?? DEFAULT_SPORT_IDENTITY;
}
