export function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return null;
}

/**
 * Fans = the people counted: female + male. One meaning everywhere (audit MS-027): the formula engine's [totalFans], the analytics
 * calculator, the admin lists and the sheet export. Stadium and remote only say where the people were, and many events do not fill them,
 * so the stored remote + stadium total (`stats.totalFans` written by older imports) is no longer used as the fan count.
 */
export function fansCounted(stats?: object | null): number {
  if (!stats) return 0;
  const { female, male } = stats as { female?: unknown; male?: unknown };
  const part = (v: unknown) => {
    const n = toFiniteNumber(v);
    return n !== null && n > 0 ? n : 0;
  };
  return part(female) + part(male);
}

/** Kept under its old name for the callers that import it: it now returns the people counted, never the stored remote + stadium total. */
export function getStoredOrDerivedTotalFans(stats?: object | null): number {
  return fansCounted(stats);
}
