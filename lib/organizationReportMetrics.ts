import type { UploadVetting } from './photoUploads';
import type { ChartResult } from './report-calculator';

type Stats = Record<string, unknown>;

// Use the uploader's labels only for a complete split. Never replace a larger
// operator count with a partial upload or change the underlying event.
export function reportPhotoStats(stats: Stats, upload?: UploadVetting): Stats {
  if (!upload || !upload.photos || upload.delivered !== upload.photos ||
      upload.approved + upload.declined !== upload.photos) return stats;
  const recorded = Number(stats.approvedImages ?? 0) + Number(stats.rejectedImages ?? 0);
  if (recorded > upload.photos || Number(stats.allImages) > upload.photos) return stats;
  return { ...stats, allImages: upload.photos, approvedImages: upload.approved, rejectedImages: upload.declined };
}

// One opt-in rate for every report (register 850): opted in / unique users, and / registrations where an event has
// no unique users. null = this event cannot say: no opt-in figure, nothing to divide by, or more opt-ins than the base.
// The opted-in figure stays `marketingOptin`, the count the same reports print; campaign fields of their own are not added.
export function optInPair(stats: Stats): { optIns: number; base: number } | null {
  const count = (key: string) => (typeof stats[key] === 'number' && (stats[key] as number) > 0 ? (stats[key] as number) : 0);
  const base = count('uniqueUsers') || count('userRegistration');
  const optIns = stats.marketingOptin;
  return typeof optIns === 'number' && optIns >= 0 && base && optIns <= base ? { optIns, base } : null;
}

/** An event's figures with its matched pair, so that a route which adds figures up also adds up the two that belong together. */
export function withOptInParts<S extends Stats>(stats: S): S & { optInMatched: number; optInBase: number } {
  const pair = optInPair(stats);
  return { ...stats, optInMatched: pair?.optIns ?? 0, optInBase: pair?.base ?? 0 };
}

/** The rate in percent of one event's figures, or of a total built with `withOptInParts`; null when there is nothing to divide by. */
export function optInRateOf(stats: Stats): number | null {
  const pair = typeof stats.optInBase === 'number'
    ? { optIns: Number(stats.optInMatched) || 0, base: stats.optInBase }
    : optInPair(stats);
  return pair && pair.base > 0 ? (pair.optIns / pair.base) * 100 : null;
}

export const isOptInRateFormula = (formula?: string | null) =>
  formula?.replace(/[\s()]/g, '') === '[marketingOptin]/[uniqueUsers]*100';

// The rate needs matching populations. Keep every observed opt-in in the
// separate count used for database value, even when the user count is absent.
export function optInCoverage(events: Stats[]) {
  const pairs = events.map(optInPair).filter((pair) => pair !== null);
  return {
    optIns: pairs.reduce((sum, pair) => sum + pair.optIns, 0),
    users: pairs.reduce((sum, pair) => sum + pair.base, 0),
    covered: pairs.length,
    total: events.length,
  };
}

export function withOptInCoverage(result: ChartResult, formula?: string, coverage?: ReturnType<typeof optInCoverage>) {
  if (!coverage || coverage.covered === coverage.total || result.type !== 'kpi' ||
      !isOptInRateFormula(formula)) return result;
  const { optIns, users, covered, total } = coverage;
  return {
    ...result,
    title: `${result.title} (${covered} of ${total} events)`,
    kpiValue: users ? optIns / users * 100 : 'NA',
    subtitle: users ? `${optIns} opt-ins among ${users} users` : 'No events with both counts',
  };
}
