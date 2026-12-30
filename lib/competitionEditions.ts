// lib/competitionEditions.ts
// WHAT: Edition records a person maintains on a competition (`competitions.editions`).
// WHY: register 862. The season stored on an event (`competition.season`) is the link to
//      its edition, so a record adds a name, dates and co-organisers and never moves a report number.

export interface CompetitionEdition {
  /** "2026" or "2025/2026"; unique within the competition and the value of `?edition=` in report links. */
  season: string;
  /** Official name with the title sponsor, e.g. "MOL Magyar Kupa 2025/2026". */
  name: string | null;
  startDate: string | null;
  endDate: string | null;
  coOrganizerIds: string[];
}

const SEASON = /^(\d{4})(?:\/(\d{4}))?$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

export function isSeason(value: string): boolean {
  const match = SEASON.exec(value);
  return Boolean(match) && (!match![2] || Number(match![2]) === Number(match![1]) + 1);
}

function isDate(value: string): boolean {
  const time = Date.parse(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** Checks what the form sent. The error is a sentence for the person who saves. */
export function parseEditions(input: unknown): { editions: CompetitionEdition[] } | { error: string } {
  if (!Array.isArray(input)) return { error: 'Editions must be a list.' };
  const editions: CompetitionEdition[] = [];
  for (const row of input) {
    const season = text(row?.season);
    if (!isSeason(season)) return { error: `"${season}" is not a season. Use 2026 or 2025/2026.` };
    if (editions.some((e) => e.season === season)) return { error: `Edition ${season} is listed twice.` };
    const startDate = text(row?.startDate) || null;
    const endDate = text(row?.endDate) || null;
    if ((startDate && !isDate(startDate)) || (endDate && !isDate(endDate))) {
      return { error: `Edition ${season} has a date that is not valid.` };
    }
    if (startDate && endDate && endDate < startDate) return { error: `Edition ${season} ends before it starts.` };
    const ids: unknown[] = Array.isArray(row?.coOrganizerIds) ? row.coOrganizerIds : [];
    editions.push({
      season,
      name: text(row?.name) || null,
      startDate,
      endDate,
      coOrganizerIds: Array.from(new Set(ids.map(String).filter((id) => OBJECT_ID.test(id)))),
    });
  }
  return { editions: editions.sort((a, b) => b.season.localeCompare(a.season)) };
}

/** Every edition of a competition, newest first: the stored records plus the seasons its events already carry. */
export function listEditions(stored: unknown, eventSeasons: Array<string | null>): Array<CompetitionEdition & { eventCount: number }> {
  const counts = new Map<string, number>();
  for (const season of eventSeasons) if (season) counts.set(season, (counts.get(season) || 0) + 1);
  const rows = (Array.isArray(stored) ? (stored as CompetitionEdition[]) : []).map((e) => ({
    ...e,
    eventCount: counts.get(e.season) || 0,
  }));
  for (const [season, eventCount] of counts) {
    if (!rows.some((e) => e.season === season)) {
      rows.push({ season, name: null, startDate: null, endDate: null, coOrganizerIds: [], eventCount });
    }
  }
  return rows.sort((a, b) => b.season.localeCompare(a.season));
}

/** The edition whose dates contain the day; null when no record says so. */
export function seasonByDates(stored: unknown, eventDate?: string | null): string | null {
  const day = String(eventDate || '').slice(0, 10);
  if (!day || !Array.isArray(stored)) return null;
  const match = (stored as CompetitionEdition[]).find(
    (e) => e.startDate && e.endDate && e.startDate <= day && day <= e.endDate
  );
  return match?.season ?? null;
}
