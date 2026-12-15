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

// The rate needs matching populations. Keep every observed opt-in in the
// separate count used for database value, even when the user count is absent.
export function optInCoverage(events: Stats[]) {
  let optIns = 0, users = 0, covered = 0;
  for (const { marketingOptin: n, uniqueUsers: d } of events) {
    if (typeof n !== 'number' || typeof d !== 'number' || !Number.isSafeInteger(n) ||
        !Number.isSafeInteger(d) || d <= 0 || n < 0 || n > d) continue;
    optIns += n;
    users += d;
    covered++;
  }
  return { optIns, users, covered, total: events.length };
}

export function withOptInCoverage(result: ChartResult, formula?: string, coverage?: ReturnType<typeof optInCoverage>) {
  if (!coverage || coverage.covered === coverage.total || result.type !== 'kpi' ||
      formula?.replace(/[\s()]/g, '') !== '[marketingOptin]/[uniqueUsers]*100') return result;
  const { optIns, users, covered, total } = coverage;
  return {
    ...result,
    title: `${result.title} (${covered} of ${total} events)`,
    kpiValue: users ? optIns / users * 100 : 'NA',
    subtitle: users ? `${optIns} opt-ins among ${users} users` : 'No events with both counts',
  };
}
