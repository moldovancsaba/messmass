// lib/eventTotals.ts
// WHAT: What may be added up when a report totals several events.
// WHY: The partner and organization totals added every numeric field, so percentages and rates came out in the hundreds or thousands, and one campaign
//     that stores each of two months both as a month row and as week rows was counted twice.

// camelCase words that name a share, not a count (capacityUtilizationRate, optInRate, fanmassSmilingPct, ...Conversion)
const NOT_A_COUNT = /(Pct|Percent|Percentage|Rate|Ratio|Utili[sz]ation|Conversion)/;

export function isAdditiveStat(key: string): boolean {
  return !NOT_A_COUNT.test(key);
}

const MONTH_ROWS: Record<string, string> = { január: 'JANUÁR Statisztika', február: 'FEBRUÁR Statisztika' };

/**
 * The events to add up: a week statistics row is left out when its month's own row is in the list.
 * ponytail: matched by the names of the one campaign that stores two granularities; a stored period on those rows would replace this.
 */
export function countedOnce<T extends object>(events: T[]): T[] {
  const nameOf = (event: T) => String((event as { eventName?: unknown }).eventName);
  const names = new Set(events.map(nameOf));
  return events.filter((event) => {
    const week = /^\d{4}\. (január|február) \d.*Statisztika$/.exec(nameOf(event));
    return !week || !names.has(MONTH_ROWS[week[1]]);
  });
}

/** A stored count: anything that is not a finite positive number counts as 0. */
function count(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Photos submitted for an event: the largest of the three stored views of the same photos (all, approved + rejected,
 * remote + hostess + selfie). A stored total of 0 next to recorded approvals and refusals used to show 100% approved.
 */
export function submittedPhotos(stats: Record<string, unknown>): number {
  return Math.max(
    count(stats.allImages),
    count(stats.approvedImages) + count(stats.rejectedImages),
    count(stats.remoteImages) + count(stats.hostessImages) + count(stats.selfies),
  );
}

/** The photo count the admin hubs show: the first of the three stored totals that is recorded. A recorded 0 stays 0. */
export function storedPhotos(stats: { images?: unknown; allImages?: unknown; photoResultsReceived?: unknown }): number {
  return Number(stats.images ?? stats.allImages ?? stats.photoResultsReceived ?? 0) || 0;
}

/** Remote + hostess + selfie only, as the event lists count photos. A report counts them with `submittedPhotos`. */
export function photoParts(stats?: { remoteImages?: unknown; hostessImages?: unknown; selfies?: unknown } | null): number {
  return (Number(stats?.remoteImages) || 0) + (Number(stats?.hostessImages) || 0) + (Number(stats?.selfies) || 0);
}
