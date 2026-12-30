// lib/archive.ts
// WHAT: Delete that can be undone. A deleted record moves, whole, from its live collection to `<name>_deleted` in one transaction; restore moves it back.
// WHY: messmass#583, register 877 ("never delete without my consent"): deleteOne on an event or partner lost it for good.
//      A separate collection, not a flag on the live record: over 100 readers of `projects` would each have to remember the flag.
import { ObjectId, type Collection, type Db, type Document, type Filter, type MongoClient } from 'mongodb';

export type ArchivableCollection = 'projects' | 'partners' | 'organizations';

const TRANSACTION = { writeConcern: { w: 'majority' as const }, maxCommitTimeMS: 10_000 };

/** The archive entries that are still deleted (not restored since). */
export const NOT_RESTORED = { 'archive.restoredAt': { $exists: false } };

export const deletedCollection = (db: Db, name: string): Collection => db.collection(`${name}_deleted`);

export type ArchiveResult = { outcome: 'archived'; doc: Document } | { outcome: 'already_archived' | 'not_found' };

export async function archiveDoc(
  client: MongoClient,
  db: Db,
  name: ArchivableCollection,
  id: ObjectId,
  by: { actorId: string; route: string },
): Promise<ArchiveResult> {
  return client.withSession((session) => session.withTransaction(async (): Promise<ArchiveResult> => {
    const live = db.collection(name);
    const deleted = deletedCollection(db, name);
    const doc = await live.findOne({ _id: id }, { session });
    const previous = await deleted.findOne({ _id: id }, { session, projection: { archive: 1 } });
    if (!doc) return { outcome: previous && !previous.archive?.restoredAt ? 'already_archived' : 'not_found' };

    // Deleted, restored and deleted again: the copy is replaced (it must be exact), the earlier delete stays in `history`
    const { history = [], ...last } = previous?.archive ?? {};
    const archive = {
      archivedAt: new Date(),
      archivedBy: by.actorId,
      route: by.route,
      ...(previous ? { history: [...history, last] } : {}),
    };
    if (previous) await deleted.replaceOne({ _id: id }, { ...doc, archive }, { session });
    else await deleted.insertOne({ ...doc, archive }, { session });

    const removed = await live.deleteOne({ _id: id }, { session });
    if (removed.deletedCount !== 1) throw new Error('archive_remove_failed');
    return { outcome: 'archived', doc };
  }, TRANSACTION));
}

export type RestoreResult =
  | { outcome: 'restored'; doc: Document }
  | { outcome: 'not_found' }
  | { outcome: 'conflict'; field: string };

export async function restoreDoc(
  client: MongoClient,
  db: Db,
  name: ArchivableCollection,
  id: ObjectId,
  by: { actorId: string },
): Promise<RestoreResult> {
  try {
    return await client.withSession((session) => session.withTransaction(async (): Promise<RestoreResult> => {
      const deleted = deletedCollection(db, name);
      const entry = await deleted.findOne({ _id: id, ...NOT_RESTORED }, { session });
      if (!entry) return { outcome: 'not_found' };
      const { archive: _archive, ...doc } = entry;
      // `organizations` has no unique index on its address, so the database does not refuse a second one by itself
      if (name === 'organizations' && doc.slug && (await db.collection(name).findOne({ slug: doc.slug }, { session, projection: { _id: 1 } }))) {
        return { outcome: 'conflict', field: 'slug' };
      }
      await db.collection(name).insertOne(doc, { session });
      await deleted.updateOne(
        { _id: id },
        { $set: { 'archive.restoredAt': new Date(), 'archive.restoredBy': by.actorId } },
        { session },
      );
      return { outcome: 'restored', doc };
    }, TRANSACTION));
  } catch (error) {
    const duplicate = error as { code?: number; keyPattern?: Record<string, unknown> };
    if (duplicate?.code === 11000) return { outcome: 'conflict', field: Object.keys(duplicate.keyPattern ?? {})[0] ?? 'unknown' };
    throw error;
  }
}

/** The newest 100 deleted records, only what the "Deleted" list shows. */
export async function listArchived(db: Db, name: ArchivableCollection) {
  const label = name === 'projects' ? 'eventName' : 'name';
  const rows = await deletedCollection(db, name)
    .find(NOT_RESTORED, { projection: { [label]: 1, eventDate: 1, 'archive.archivedAt': 1 } })
    .sort({ 'archive.archivedAt': -1 })
    .limit(100)
    .toArray();
  return rows.map((row) => ({
    archiveId: String(row._id),
    name: String(row[label] ?? ''),
    eventDate: row.eventDate ?? null,
    archivedAt: row.archive.archivedAt,
  }));
}

/**
 * Moves dependent rows between two collections: copied first, removed after, so a stop in between leaves both, never neither.
 * Running it again finishes the move.
 */
export async function moveRows(db: Db, from: string, to: string, filter: Filter<Document>): Promise<number> {
  const rows = await db.collection(from).find(filter).toArray();
  if (rows.length === 0) return 0;
  await db.collection(to).bulkWrite(rows.map((row) => ({ replaceOne: { filter: { _id: row._id }, replacement: row, upsert: true } })));
  await db.collection(from).deleteMany({ _id: { $in: rows.map((row) => row._id) } });
  return rows.length;
}
