// lib/cameraLinkStats.ts
// WHAT: The scan and click counts camera measures on its tracked short links (camera#320), written onto the four event stats the reports already read:
//     visitQrCode (scans of QR codes), visitShortUrl (clicks on short links), qrscanAndroid and qrscanIphone (the device split of the QR scans).
// WHY: Camera owns the links and counts the hits; messmass owns the analytics. The same stats are also typed by operators and filled from sheets, so a
//     report may only add what Camera counted since its previous report: stat = stat now + (new total - previous total). Rebuilding the stat from the
//     value it held at the first report threw away everything counted by hand after it. Camera sends whole totals every time, so a repeated report
//     changes nothing. A failed report is sent again by Camera's 15-minute retry job (/api/internal/messmass-sync-retry, register 545).
// HOW: One single-document update with an aggregation pipeline: every expression reads the document as it was before the update, so the previous total
//     and the current stat are read and written atomically. The collection is a parameter so the update can be tried on a scratch collection.

import type { Collection, Document, ObjectId } from 'mongodb';

export const LINK_STAT_KEYS = ['visitQrCode', 'visitShortUrl', 'qrscanAndroid', 'qrscanIphone'] as const;
export type LinkStatKey = (typeof LINK_STAT_KEYS)[number];
export type LinkStatTotals = Record<LinkStatKey, number>;

/** No real event counts more than this; it keeps a typo from becoming a stat. */
const MAX_TOTAL = 1_000_000_000;

export type ParsedLinkStats = { ok: true; totals: LinkStatTotals } | { ok: false; error: string };

/** The totals of a request body: all four present, each a whole number from 0 to 1e9. */
export function parseLinkStatTotals(body: unknown): ParsedLinkStats {
  const raw = body && typeof body === 'object' ? (body as { totals?: unknown }).totals : undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'totals must be an object' };
  const totals = {} as LinkStatTotals;
  for (const key of LINK_STAT_KEYS) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_TOTAL) {
      return { ok: false, error: `${key} must be a whole number from 0 to ${MAX_TOTAL}` };
    }
    totals[key] = value;
  }
  return { ok: true, totals };
}

/**
 * Adds to the four stats of one event what Camera counted since its previous report (everything, on the first). Returns false when the event does not
 * exist. A stat never goes below 0 (a total can fall when Camera drops a link).
 */
export async function applyLinkStats(projects: Collection<Document>, projectId: ObjectId, totals: LinkStatTotals, now: string): Promise<boolean> {
  const stats = Object.fromEntries(
    LINK_STAT_KEYS.map((key) => [
      `stats.${key}`,
      { $max: [0, { $add: [{ $ifNull: [`$stats.${key}`, 0] }, { $subtract: [totals[key], { $ifNull: [`$cameraLinkStats.totals.${key}`, 0] }] }] }] },
    ])
  );
  const result = await projects.updateOne({ _id: projectId }, [{ $set: { 'cameraLinkStats.totals': totals, 'cameraLinkStats.updatedAt': now, ...stats } }]);
  return result.matchedCount === 1;
}
