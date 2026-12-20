// lib/linkClicks.ts
// WHAT: A link's all-time clicks are stored on every event that uses it, so a total over events counted a shared link
//       once per event (owner decision 810, register 855). Events that share no link keep their stored figure; a link
//       shared between them counts once, with the link's own clicks.
import type { Db } from 'mongodb';

type ClickEvent = { _id?: unknown; stats?: Record<string, unknown> | null };
export type LinkClicks = { total: number; unique: number };

/** Stored figure -> the link's own figure; null where links carry none (QR clicks). */
const FIGURES = { bitlyTotalClicks: 'total', bitlyUniqueClicks: 'unique', bitlyClicksFromQRCode: null } as const;
const stored = (event: ClickEvent, key: string) => Number(event.stats?.[key]) || 0;

/**
 * Take the repeated clicks out of `totals`, which already holds the plain sum of `events`. Anything else in a total
 * (a partner's or report's own starting figures) is left in it.
 */
export function countLinkClicksOnce(
  totals: Record<string, unknown>,
  events: ClickEvent[],
  linksOf: Map<string, string[]>,
  clicksOf: Map<string, LinkClicks>
): void {
  for (const [key, field] of Object.entries(FIGURES)) {
    const holders = events
      .map((event) => ({ value: stored(event, key), links: linksOf.get(String(event._id)) ?? [] }))
      .filter((holder) => holder.value > 0);
    const uses = new Map<string, number>();
    for (const link of holders.flatMap((holder) => holder.links)) uses.set(link, (uses.get(link) ?? 0) + 1);
    const shared = holders.filter((holder) => holder.links.some((link) => uses.get(link)! > 1));
    const total = totals[key];
    if (!shared.length || typeof total !== 'number') continue;

    let once = 0;
    if (field) {
      for (const link of new Set(shared.flatMap((holder) => holder.links))) once += clicksOf.get(link)?.[field] ?? 0;
    } else {
      // No per-link figure: count an event only if none of its links is counted yet, so nothing is counted twice.
      const seen = new Set<string>();
      for (const holder of [...shared].sort((a, b) => b.value - a.value)) {
        if (holder.links.some((link) => seen.has(link))) continue;
        once += holder.value;
        holder.links.forEach((link) => seen.add(link));
      }
    }
    totals[key] = total - shared.reduce((sum, holder) => sum + holder.value, 0) + once;
  }
}

/** Read which links the events use, then apply the rule above to their totals. */
export async function applyLinkClickTotals(db: Db, events: ClickEvent[], totals: Record<string, unknown>): Promise<void> {
  const holders = events.filter((event) => Object.keys(FIGURES).some((key) => stored(event, key) > 0));
  if (holders.length < 2) return;
  const rows = await db
    .collection('bitly_project_links')
    .find({ projectId: { $in: holders.map((event) => event._id) } }, { projection: { projectId: 1, bitlyLinkId: 1 } })
    .toArray();
  const links = await db
    .collection('bitly_links')
    .find({ _id: { $in: rows.map((row) => row.bitlyLinkId) } }, { projection: { total_clicks: 1, unique_clicks: 1 } })
    .toArray();

  const linksOf = new Map<string, string[]>();
  for (const row of rows) linksOf.set(String(row.projectId), [...(linksOf.get(String(row.projectId)) ?? []), String(row.bitlyLinkId)]);
  // total_clicks / unique_clicks are where the events' stored figures came from. A later re-sync (click_summary) holds
  // counts the events never got, so it is not mixed in.
  const clicksOf = new Map<string, LinkClicks>(
    links.map((link) => [String(link._id), { total: Number(link.total_clicks) || 0, unique: Number(link.unique_clicks) || 0 }])
  );
  countLinkClicksOnce(totals, events, linksOf, clicksOf);
}
