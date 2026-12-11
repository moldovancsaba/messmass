// WHAT: How many of the people in a photo carry merchandise.
// WHY: A photo result lists the items seen, not who wears them: each item counts for one person, never more than the
//      people in that photo. An estimate, and a low one (an item kind is often listed once for several wearers).
export const FAN_MERCH_TYPES = ['kit', 'jersey', 'scarf', 'cap', 'flag'] as const;

export function fansWithMerch(items: unknown, people: number): number {
  const counts = (items ?? {}) as Record<string, unknown>;
  const carried = FAN_MERCH_TYPES.reduce((sum, kind) => sum + Math.max(0, Math.round(Number(counts[kind]) || 0)), 0);
  return Math.min(carried, Math.max(0, Math.round(people) || 0));
}
