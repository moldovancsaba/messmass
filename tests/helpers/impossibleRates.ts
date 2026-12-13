// WHAT: Walks any report object and lists every share, rate or percentage whose value cannot be true.
// WHY: "152 % participation" and "approved 100 %" reached clients because nothing looked at the result. Use it on the output of a builder.
// A key counts as a share when it ends in Rate, Pct, Percent, Share or Utilization. "Per100" figures are counts per 100 and may exceed 100.
const SHARE_KEY = /(Rate|Pct|Percent|Share|Utili[sz]ation)$/;

export function impossibleRates(value: unknown, path = ''): string[] {
  if (value === null || typeof value !== 'object') return [];
  const found: string[] = [];
  for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
    const here = path ? `${path}.${key}` : key;
    if (SHARE_KEY.test(key) && typeof inner === 'number' && !(Number.isFinite(inner) && inner >= 0 && inner <= 100)) found.push(`${here} = ${inner}`);
    // a Calculation ({ value, numerator, denominator }) is a share whatever its key is called
    if (inner && typeof inner === 'object' && 'numerator' in inner && 'denominator' in inner) {
      const v = (inner as unknown as { value: unknown }).value;
      if (typeof v === 'number' && !(Number.isFinite(v) && v >= 0 && v <= 100)) found.push(`${here}.value = ${v}`);
    }
    found.push(...impossibleRates(inner, here));
  }
  return found;
}
