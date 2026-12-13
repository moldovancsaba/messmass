/**
 * Project Stats Utilities
 *
 * WHAT: Ensure required derived metrics exist on project.stats
 * WHY: Benchmarking and insights modules expect `stats.allImages` and `stats.totalFans`
 *      to be present on the projects collection for fast lookups. Some historical
 *      documents may lack these derived fields. This utility centralizes the logic
 *      to compute and persist them consistently across create/update/migrations.
 */

import type { ProjectStats } from './analyticsCalculator';
import { getStoredOrDerivedTotalFans } from './totalFans';
import { submittedPhotos } from './eventTotals';

/**
 * Add or recompute derived metrics on a stats object (audit MS-027: one meaning everywhere).
 * - allImages = the photos submitted: the largest of all images, approved + rejected, remote + hostess + selfies (`submittedPhotos`)
 * - totalFans = the people counted, female + male (`fansCounted`); a stored remote + stadium total is replaced, not kept
 */
export function addDerivedMetrics<T extends Partial<ProjectStats>>(stats: T): T & { allImages: number; totalFans: number } {
  const allImages = submittedPhotos(stats as unknown as Record<string, unknown>);
  const totalFans = getStoredOrDerivedTotalFans(stats);

  // Return a new object preserving original fields plus derived metrics
  return {
    ...(stats as any),
    allImages,
    totalFans,
  };
}
