// WHAT: Pure helpers for report content slot (reportImageN / reportTextN) validation
// WHY: Holes (gaps) in the occupied slot sequence misalign auto-generated chart blocks
//      (the Compact action re-numbers to fix them). Surfacing WHERE the gaps are lets
//      operators fix them before the report renders. Pure + DB-free so it is unit-testable.

/**
 * WHAT: Find gap indices in an ascending list of occupied slots.
 * WHY: A "hole" is an empty slot index below the highest occupied one — e.g. slots
 *      1 and 3 occupied → index 2 is a hole. Trailing free slots are not holes.
 * @param occupied ascending-by-index occupied slot entries (as returned by getOccupied)
 * @returns the missing indices between 1 and the highest occupied index
 */
export function findSlotHoles(occupied: { index: number }[]): number[] {
  if (occupied.length === 0) return [];
  const max = occupied.reduce((m, o) => Math.max(m, o.index), 0);
  const present = new Set(occupied.map((o) => o.index));
  const holes: number[] = [];
  for (let i = 1; i < max; i++) {
    if (!present.has(i)) holes.push(i);
  }
  return holes;
}

// WHAT: The highest report content slot (reportImageN / reportTextN).
export const REPORT_CONTENT_MAX_SLOTS = 500;

// WHAT: Read which slot a chart block is asked for, or why it cannot be one.
// WHY: The number becomes part of a stored chart id and its sort order, so it
//     must be a real slot number.
export function parseContentSlot(body: unknown): { type: 'image' | 'text'; index: number } | string {
  const { type, index } = (body ?? {}) as Record<string, unknown>;
  if (type !== 'image' && type !== 'text') return 'type must be image or text';
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 1 || index > REPORT_CONTENT_MAX_SLOTS) {
    return `index must be an integer from 1 to ${REPORT_CONTENT_MAX_SLOTS}`;
  }
  return { type, index };
}
