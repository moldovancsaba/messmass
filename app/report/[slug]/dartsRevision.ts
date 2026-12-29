const DARTS_EVENT_ID = '6af4222bf67f343074248810';
const VEGAS_TEMPLATE_ID = '6b099aeb12f88f6889315ece';

export function usesDartsRevision(eventId: string, setting = process.env.DARTS_REPORT_REVISION) {
  return eventId === DARTS_EVENT_ID && (setting === undefined || setting === 'approved-v1');
}

export type DartsSource = {
  eventName?: unknown;
  eventDate?: unknown;
  reportTemplateId?: unknown;
  stats?: Record<string, unknown> | null;
  unverifiedStats?: Record<string, unknown> | null;
};

export function dartsReportData(source: DartsSource) {
  if (String(source.reportTemplateId) !== VEGAS_TEMPLATE_ID || typeof source.eventName !== 'string' || !source.eventName.trim()) {
    return null;
  }

  function count(key: string) {
    const value = source.stats?.[key];
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      && !Object.hasOwn(source.unverifiedStats ?? {}, key) ? value : null;
  }

  const approved = count('approvedImages');
  const refused = count('rejectedImages');
  const total = approved !== null && refused !== null ? approved + refused : 0;
  let decisions = null;
  if (approved !== null && refused !== null && Number.isSafeInteger(total) && total > 0) {
    // Round one share to tenths, then use its complement to keep the printed total at 100%.
    const approvedTenths = Number((BigInt(approved) * BigInt(2000) + BigInt(total)) / (BigInt(2) * BigInt(total)));
    decisions = { approved, refused, total, approvedShare: approvedTenths / 10, refusedShare: (1000 - approvedTenths) / 10 };
  }

  const date = typeof source.eventDate === 'string' ? new Date(source.eventDate) : null;
  return {
    name: source.eventName,
    date: date && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
      : null,
    decisions,
    displaySeconds: count('screenTime') || null,
    venueScans: count('ventQr') || null,
    countriesReached: count('countriesReached') || null,
  };
}
