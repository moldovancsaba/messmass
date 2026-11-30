/**
 * Sample values for previewing report templates and themes without an event.
 *
 * WHAT: Plausible fixed numbers for the common KYC variables, sample pictures and texts for every content slot, and a
 * stable made-up number for any other variable a chart formula uses, so every chart in a template shows something.
 * WHY: The owner presents themes on screen (2026-11-30) and must never do it with a demo event stored in messmass: a stored
 * event would enter every total, and test data in production is forbidden. These values live only in the browser.
 * Used by the Report Builder (app/admin/visualization) and the Report preview (app/admin/report-preview).
 */

export const SAMPLE_STATS: Record<string, number> = {
  remoteImages: 120, hostessImages: 80, selfies: 40,
  indoor: 200, outdoor: 150, stadium: 50,
  female: 180, male: 220,
  genAlpha: 60, genYZ: 180, genX: 100, boomer: 60,
  merched: 90, jersey: 70, scarf: 40, flags: 30, baseballCap: 25, other: 15,
  approvedImages: 180, rejectedImages: 20,
  visitQrCode: 120, visitShortUrl: 40, visitWeb: 300, visitFacebook: 80, visitInstagram: 120,
  visitYoutube: 40, visitTiktok: 50, visitX: 35, visitTrustpilot: 10,
  eventAttendees: 12000, eventTicketPurchases: 9500,
  eventResultHome: 2, eventResultVisitor: 1,
  eventValuePropositionVisited: 600, eventValuePropositionPurchases: 75,
  jerseyPrice: 70, scarfPrice: 15, flagsPrice: 20, capPrice: 25, otherPrice: 10,
  ventCtaPopup: 791,
  uniqueUsers: 3326,
  marketingOptin: 450,
  remoteFans: 85,
  stadiumFans: 115,
  ventQr: 240, ventFacebook: 110, ventInstagram: 180, ventShortUrl: 45, ventWeb: 320,
  ventYoutube: 40, ventTiktok: 50, ventX: 35, ventTrustpilot: 10,
};

const CONTENT_SLOTS = 100;

/** A stable number from 25 to 475 for a variable name, so the same preview always shows the same values. */
function stableSampleNumber(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return 25 + (hash % 451);
}

/** Sample stats covering the fixed values, every content slot, and every other variable the given formulas use. */
export function sampleStatsFor(formulas: string[] = []): Record<string, number | string> {
  const stats: Record<string, number | string> = { ...SAMPLE_STATS };
  for (let i = 1; i <= CONTENT_SLOTS; i++) {
    stats[`reportImage${i}`] = `https://picsum.photos/seed/messmass-sample-${i}/800/600`;
    stats[`reportText${i}`] = `Sample text content ${i}`;
  }
  for (const formula of formulas) {
    for (const [, token] of formula.matchAll(/\[(?:stats\.)?([A-Za-z0-9_]+)\]/g)) {
      if (!(token in stats)) stats[token] = stableSampleNumber(token);
    }
  }
  return stats;
}
