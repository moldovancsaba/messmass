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
