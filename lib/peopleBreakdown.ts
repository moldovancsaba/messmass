// WHAT: Every people breakdown adds up to the number of people: what is not known is counted as unknown (messmass#638).
// WHY: Gender, age, emotion, smile, cap and glasses totals that differ from the people count make reports look wrong.
//     Owner data rule 2026-12-10 (AGENTS.md). Rows read by the old method may count more faces than people; nothing is
//     scaled down for them, their breakdown simply gets no unknown part.

type Counts = Record<string, number>;

/** `counts` plus `key` = people minus the known parts; unchanged when nothing is missing. */
export function withUnknown(counts: Counts, people: number, key = 'unknown'): Counts {
  const missing = people - Object.values(counts).reduce((sum, n) => sum + n, 0);
  return missing > 0 ? { ...counts, [key]: (counts[key] ?? 0) + missing } : counts;
}

/** Cap and glasses are two separate questions, each with its own unknown part. */
export function accessoriesWithUnknown(counts: Counts, people: number): Counts {
  const only = (keys: string[]) => Object.fromEntries(keys.filter((k) => counts[k]).map((k) => [k, counts[k]]));
  return {
    ...counts,
    ...withUnknown(only(['withCap', 'withoutCap', 'capUnknown']), people, 'capUnknown'),
    ...withUnknown(only(['withGlasses', 'withoutGlasses', 'glassesUnknown']), people, 'glassesUnknown'),
  };
}

/** The four age groups from exact years (key: age in years). Exact years are what is stored; groups are derived. */
export function ageGroupsFromAges(ages: Record<string, unknown>) {
  const groups = { children: 0, teens: 0, adults: 0, seniors: 0 };
  for (const [key, n] of Object.entries(ages)) {
    const age = Number(key);
    if (typeof n !== 'number' || !(n > 0) || !Number.isInteger(age) || age < 0 || age > 120) continue;
    groups[age < 13 ? 'children' : age < 20 ? 'teens' : age < 65 ? 'adults' : 'seniors'] += Math.round(n);
  }
  return groups;
}
