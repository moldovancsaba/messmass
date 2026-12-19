// lib/attendanceRate.ts
// WHAT: "N per 100 attendees", over the events that have both numbers (owner answer 774).
// WHY: "Photo participation %" divided people seen at all events by the attendance of the few that had one, and printed 150% and 300%.
//     A sighting is one person in one photo, so it is a count per 100, never a share of the attendees.

export interface Per100 {
  per100: number;
  people: number;
  attendance: number;
  events: number;
}

export function per100Attendees<M extends { attendance?: number }>(matches: M[], countOf: (match: M) => number): Per100 | null {
  const both = matches.filter((m) => (m.attendance ?? 0) > 0 && countOf(m) > 0);
  if (both.length === 0) return null;
  const people = both.reduce((sum, m) => sum + countOf(m), 0);
  const attendance = both.reduce((sum, m) => sum + (m.attendance as number), 0);
  return { per100: Math.round((people / attendance) * 1000) / 10, people, attendance, events: both.length };
}

/** Seat occupancy in percent over the matches that have both an attendance and a capacity; 0 when none has both. */
export function seatFillPct(matches: Array<{ attendance?: number | null; venueCapacity?: number | null }>): number {
  const both = matches.filter((m) => (m.attendance ?? 0) > 0 && (m.venueCapacity ?? 0) > 0);
  const capacity = both.reduce((sum, m) => sum + (m.venueCapacity as number), 0);
  return capacity > 0 ? Math.round((both.reduce((sum, m) => sum + (m.attendance as number), 0) / capacity) * 1000) / 10 : 0;
}
