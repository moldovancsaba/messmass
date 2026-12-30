// lib/hashtagCounts.ts
// WHAT: Keeps the `hashtags` count documents in step with the events. Moved out of app/api/projects/route.ts when deleting an event moved to
//     lib/events/archiveEvent.ts (messmass#583); both use it.
import type { Db } from 'mongodb';
import { error as logError, info as logInfo, warn as logWarn } from '@/lib/logger';

// WHAT: Case-insensitive exact match for one hashtag value. On an array field
//     it matches when any element matches (same idiom as lib/cameraPartnerSync.ts).
function exactCaseInsensitive(value: string) {
  return { $regex: `^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' };
}

// WHAT: Filter matching any project that still produces `representation` under
//     the rules getAllHashtagRepresentations uses to build it:
//       "tag"      <- a plain `hashtags` entry equal to "tag" (any case)
//       "cat:tag"  <- a `categorizedHashtags.cat` entry equal to "tag" (any case)
//     A representation with a colon is checked both ways, because a plain
//     hashtag containing a colon produces the same string.
// WHY: Category names are stored lowercase (CATEGORY_NAME_VALIDATION.PATTERN,
//     normalizeCategoryName), so the category is matched as the literal field
//     key. A category part that is not a safe field path cannot be queried, so
//     it returns null and the caller keeps that representation.
function representationInUseFilter(representation: string): Record<string, unknown> | null {
  const clauses: Record<string, unknown>[] = [{ hashtags: exactCaseInsensitive(representation) }];
  const colonIndex = representation.indexOf(':');
  if (colonIndex > 0) {
    const category = representation.slice(0, colonIndex);
    const value = representation.slice(colonIndex + 1);
    if (category.includes('.') || category.startsWith('$')) return null;
    clauses.push({ [`categorizedHashtags.${category}`]: exactCaseInsensitive(value) });
  }
  return clauses.length === 1 ? clauses[0] : { $or: clauses };
}

// WHAT: Most removed representations one request checks for remaining use.
// WHY: Each check is a case-insensitive regex (an $or of two for "cat:tag")
//     that no index serves, so it is a scan of the projects collection -- a
//     full one for a representation nothing uses any more. The checks run one
//     at a time, so a request never has more than one such scan open, and this
//     cap bounds how many scans one request can start in total. Removing a few
//     hashtags in one edit, the normal case, is always checked in full; a body
//     that drops hundreds of hashtags cannot turn one save into hundreds of
//     collection scans.
// NOTE: A representation past the cap is skipped, not deleted: its count doc
//     stays at its decremented count. That is harmless -- nothing displays the
//     `hashtags` counts collection (GET /api/hashtags aggregates from the
//     projects themselves), and deleting a hashtag from /admin/hashtags still
//     removes its count docs.
const MAX_HASHTAG_CLEANUP_CHECKS = 20;

// WHAT: Delete the `hashtags` count docs for the representations a request just
//     dropped, but only those no project uses any more.
// WHY: The previous cleanupUnusedHashtags(db) ran on EVERY save and loaded every
//     project document in full (find({}).toArray()) to rebuild the used set. The
//     live editor saves on every click, so each click read the whole projects
//     collection. Only a representation this request removed can have become
//     unused, so only those need checking.
// HOW: One existence check per removed representation, sequentially and at most
//     MAX_HASHTAG_CLEANUP_CHECKS of them (countDocuments with limit 1: the scan
//     stops at the first hit and only a number comes back), then a single
//     deleteMany over the ones with no remaining use.
//     Two deliberate differences from the old full sweep: a "cat:tag" doc that
//     is still in use is kept (the old used-set held only unprefixed values, so
//     it deleted every prefixed doc on every save), and docs this request did
//     not touch are left alone.
// NOTE: Must run AFTER the project write, so the project being saved or deleted
//     no longer counts as a user of what it dropped. Failures are logged and
//     never fail the save, as before.
export async function cleanupRemovedHashtags(db: Db, removedRepresentations: string[]): Promise<number> {
  const candidates = Array.from(new Set(removedRepresentations.map((h) => h.toLowerCase())));
  if (candidates.length === 0) return 0;

  try {
    const projectsCollection = db.collection('projects');
    const unused: string[] = [];
    let checked = 0;
    let skipped = 0;

    // Sequential on purpose: one scan at a time (see MAX_HASHTAG_CLEANUP_CHECKS).
    for (const representation of candidates) {
      const filter = representationInUseFilter(representation);
      if (!filter) continue; // not queryable: keep it, costs nothing
      if (checked >= MAX_HASHTAG_CLEANUP_CHECKS) {
        skipped += 1;
        continue;
      }
      checked += 1;
      if ((await projectsCollection.countDocuments(filter, { limit: 1 })) === 0) {
        unused.push(representation);
      }
    }

    if (skipped > 0) {
      logWarn('Hashtag cleanup capped; skipped representations keep their count docs', {
        context: 'projects',
        checked,
        skipped,
        limit: MAX_HASHTAG_CLEANUP_CHECKS,
      });
    }

    if (unused.length === 0) return 0;

    const deleteResult = await db.collection('hashtags').deleteMany({ hashtag: { $in: unused } });
    logInfo('Cleaned up unused hashtags', { context: 'projects', checked, deletedCount: deleteResult.deletedCount });
    return deleteResult.deletedCount;
  } catch (error) {
    logError('Failed to cleanup hashtags', { context: 'projects' }, error instanceof Error ? error : new Error(String(error)));
    return 0;
  }
}
