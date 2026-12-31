// What a client reads for the report without a filter: its stored name is the internal "DEFAULT".

interface VariantLike {
  name?: string;
  slug?: string;
  period?: { label?: string } | null;
}

export function variantLabel(name?: string): string {
  return !name || name === 'DEFAULT' ? 'All events' : name;
}

/** The line under a report's name: "All events", "This Year" or "Name · This Year". */
export function variantSubtitle(variant?: VariantLike | null): string | undefined {
  if (!variant) return undefined;
  const period = variant.period?.label && variant.period.label !== 'All Time' ? variant.period.label : '';
  const name = variantLabel(variant.name);
  if (name === 'All events') return period || name;
  return period ? `${name} · ${period}` : name;
}
