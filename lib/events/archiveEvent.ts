// lib/events/archiveEvent.ts
// WHAT: What deleting and restoring an event does (messmass#583). The event itself moves in one transaction (lib/archive.ts); then the things that
//     hang on it follow, one step at a time: short-link rows, hashtag counts, photo results, photo summary. Restore runs the same steps backwards.
// WHY: The steps cannot share the transaction (they recalculate other events' links and can touch thousands of photo rows), so each finished step is
//     recorded on the archive entry and an unfinished one can be run again without doing the others twice.
import { NextResponse } from 'next/server';
import { ObjectId, type Db, type Document } from 'mongodb';
import { archiveDoc, deletedCollection, moveRows, restoreDoc } from '@/lib/archive';
import { getAdminUser } from '@/lib/auth';
import { handleProjectDeletion, recalculateProjectLinks } from '@/lib/bitly-recalculator';
import { getClient, getDb } from '@/lib/db';
import { rebuildFanmassPhotoEventSummary } from '@/lib/fanmassPhotoAnalyses';
import { getAllHashtagRepresentations } from '@/lib/hashtagCategoryUtils';
import { cleanupRemovedHashtags } from '@/lib/hashtagCounts';
import { error as logError, info as logInfo, warn as logWarn } from '@/lib/logger';

export type CascadeStep = { step: string; ok: boolean; affected: number; error?: 'step_failed' };
type Steps = Record<string, () => Promise<number>>;

const PHOTOS = 'fanmass_camera_photo_analyses';
const SUMMARIES = 'ai_analysis_summaries';
const LINKS = 'bitly_project_links';

const hashtagsOf = (event: Document) => getAllHashtagRepresentations({
  hashtags: event.hashtags || [],
  categorizedHashtags: event.categorizedHashtags || {},
}).map((tag: string) => tag.toLowerCase());

function deleteSteps(db: Db, event: Document): Steps {
  const id = event._id as ObjectId;
  const eventId = String(id);
  return {
    // The other events on the same short link take over the deleted event's dates
    links: () => handleProjectDeletion(id),
    hashtags: async () => {
      const tags = hashtagsOf(event);
      for (const hashtag of tags) await db.collection('hashtags').updateOne({ hashtag }, { $inc: { count: -1 } });
      await cleanupRemovedHashtags(db, tags);
      return tags.length;
    },
    photos: async () => (await db.collection(PHOTOS).updateMany(
      { eventId, tombstone: { $ne: true } },
      { $set: { tombstone: true, tombstoneReason: 'event_deleted', eventArchiveId: eventId, tombstonedAt: new Date() } },
    )).modifiedCount,
    summary: () => moveRows(db, SUMMARIES, `${SUMMARIES}_deleted`, { eventId }),
  };
}

function restoreSteps(db: Db, event: Document): Steps {
  const id = event._id as ObjectId;
  const eventId = String(id);
  return {
    links: async () => {
      await moveRows(db, `${LINKS}_deleted`, LINKS, { projectId: id });
      return recalculateProjectLinks(id);
    },
    hashtags: async () => {
      if (!event.archive.cascade?.hashtags) return 0; // never counted down
      const tags = hashtagsOf(event);
      for (const hashtag of tags) {
        await db.collection('hashtags').updateOne(
          { hashtag },
          { $inc: { count: 1 }, $setOnInsert: { createdAt: new Date().toISOString() } },
          { upsert: true },
        );
      }
      return tags.length;
    },
    // Only what this delete hid. A photo erased for privacy meanwhile has status 'deleted' and stays erased.
    photos: async () => (await db.collection(PHOTOS).updateMany(
      { eventId, tombstoneReason: 'event_deleted', eventArchiveId: eventId, status: { $ne: 'deleted' } },
      { $set: { tombstone: false }, $unset: { tombstoneReason: '', eventArchiveId: '', tombstonedAt: '' } },
    )).modifiedCount,
    summary: async () => {
      const archived = await db.collection(`${SUMMARIES}_deleted`).countDocuments({ eventId });
      // An erasure during the delete rebuilds an empty summary in the live collection; the archived one takes its place
      if (archived > 0) await db.collection(SUMMARIES).deleteMany({ eventId });
      const moved = await moveRows(db, `${SUMMARIES}_deleted`, SUMMARIES, { eventId });
      // ... and still counts the erased photo, so it is counted again from the photos that are left
      const erased = await db.collection(PHOTOS).countDocuments(
        { eventId, status: 'deleted', receivedAt: { $gte: event.archive.archivedAt.toISOString() } }, { limit: 1 });
      if (erased > 0) await rebuildFanmassPhotoEventSummary(eventId);
      return moved;
    },
  };
}

/** Runs the steps this archive entry still needs: after a delete, after a restore, or again after a step failed. */
export async function runEventCascade(db: Db, id: ObjectId): Promise<CascadeStep[] | null> {
  const entries = deletedCollection(db, 'projects');
  const entry = await entries.findOne({ _id: id });
  if (!entry) return null;
  const restored = Boolean(entry.archive.restoredAt);
  const field = restored ? 'restoreCascade' : 'cascade';
  const steps = restored ? restoreSteps(db, entry) : deleteSteps(db, entry);

  const results: CascadeStep[] = [];
  for (const [step, run] of Object.entries(steps)) {
    if (entry.archive[field]?.[step]) {
      results.push({ step, ok: true, affected: 0 });
      continue;
    }
    try {
      const affected = await run();
      await entries.updateOne({ _id: id }, { $set: { [`archive.${field}.${step}`]: true } });
      results.push({ step, ok: true, affected });
    } catch (error) {
      logWarn('event.archive.cascade_failed', { projectId: String(id), step }, error instanceof Error ? error : new Error(String(error)));
      results.push({ step, ok: false, affected: 0, error: 'step_failed' });
    }
  }
  return results;
}

const cascadeResponse = (body: Record<string, unknown>, cascade: CascadeStep[]) =>
  NextResponse.json({ success: true, ...body, cascade }, { status: cascade.every((step) => step.ok) ? 200 : 207 });

const refuse = (status: number, error: string, code: string, extra = {}) =>
  NextResponse.json({ success: false, error, code, ...extra }, { status });

/** The answer of both delete routes. The caller has checked requireAdmin(). */
export async function deleteEventResponse(rawId: string | null, route: string): Promise<NextResponse> {
  if (!rawId || !/^[0-9a-f]{24}$/i.test(rawId)) return refuse(400, 'Invalid project ID', 'invalid_project_id');
  const id = new ObjectId(rawId);
  const startedAt = Date.now();
  try {
    const db = await getDb();
    const result = await archiveDoc(await getClient(), db, 'projects', id, { actorId: (await getAdminUser())?.id ?? 'unknown', route });
    if (result.outcome === 'already_archived') return refuse(404, 'This event is already deleted', 'already_archived');
    if (result.outcome === 'not_found') return refuse(404, 'Project not found', 'project_not_found');
    logInfo('event.archive.ok', { projectId: rawId, durationMs: Date.now() - startedAt });
    return cascadeResponse({ archived: true, archiveId: String(id) }, (await runEventCascade(db, id)) ?? []);
  } catch (error) {
    logError('event.archive.failed', { projectId: rawId }, error instanceof Error ? error : new Error(String(error)));
    return refuse(500, 'Failed to delete event', 'archive_failed');
  }
}

export async function restoreEventResponse(rawId: unknown): Promise<NextResponse> {
  if (typeof rawId !== 'string' || !/^[0-9a-f]{24}$/i.test(rawId)) return refuse(400, 'Invalid archive ID', 'invalid_archive_id');
  const id = new ObjectId(rawId);
  const startedAt = Date.now();
  try {
    const db = await getDb();
    const result = await restoreDoc(await getClient(), db, 'projects', id, { actorId: (await getAdminUser())?.id ?? 'unknown' });
    if (result.outcome === 'not_found') return refuse(404, 'Deleted event not found', 'archive_not_found');
    if (result.outcome === 'conflict') {
      logWarn('event.restore.conflict', { projectId: rawId, field: result.field });
      return refuse(409, `Another event now uses the same ${result.field}. Nothing was restored.`, 'slug_conflict', { field: result.field });
    }
    logInfo('event.restore.ok', { projectId: rawId, durationMs: Date.now() - startedAt });
    return cascadeResponse({ restored: true, projectId: String(id) }, (await runEventCascade(db, id)) ?? []);
  } catch (error) {
    logError('event.restore.failed', { projectId: rawId }, error instanceof Error ? error : new Error(String(error)));
    return refuse(500, 'Failed to restore event', 'restore_failed');
  }
}

/** POST /api/projects/archive-cascade: finishes the steps a delete or a restore left open. */
export async function retryCascadeResponse(rawId: unknown): Promise<NextResponse> {
  if (typeof rawId !== 'string' || !/^[0-9a-f]{24}$/i.test(rawId)) return refuse(400, 'Invalid archive ID', 'invalid_archive_id');
  try {
    const cascade = await runEventCascade(await getDb(), new ObjectId(rawId));
    return cascade ? cascadeResponse({ archiveId: rawId }, cascade) : refuse(404, 'Deleted event not found', 'archive_not_found');
  } catch (error) {
    logError('event.archive.cascade_failed', { projectId: rawId }, error instanceof Error ? error : new Error(String(error)));
    return refuse(500, 'Failed to finish the cleanup', 'cascade_failed');
  }
}
