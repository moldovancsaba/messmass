// lib/googleSheets/sheetEventUpdate.ts
// WHAT: The one update a Google Sheets pull may write into an existing event,
//     the partner condition every pulled event must meet, and the database
//     adapter the manual pull and the nightly cron share.
// WHY: messmass#581. Both pull paths wrote `$set: { stats: <the row's columns> }`,
//     replacing the whole stats object, so every key the sheet has no column
//     for (camera_* counters, Fanmass figures, report images and texts,
//     clicker values) disappeared on each pull. They also matched events by
//     googleSheetUuid alone, so a UUID pasted into another partner's sheet
//     overwrote that partner's event. Now a pull writes `stats.<key>` only for
//     mapped, non-empty columns, never `stats` as a whole and never removes a stat,
//     and touches only events that belong to the partner whose sheet is pulled.
//     A pull also kept pushing the sheet's old numbers back over newer clicker counts.
//     So the event remembers what its row last said (`googleSheetValues`): a stat is
//     written only when the cell changed since then, or the event has no number yet.

import { ObjectId, type Collection, type Document } from 'mongodb';
import { isWritableEventStatKey, isWritableEventStatValue } from '../eventSaveRules';
import { info as logInfo, warn as logWarn } from '../logger';
import type { ForeignUuidRow, SheetEventUpdate, SyncDbAccess } from './types';

/** One event as rowToEvent builds it from a sheet row. */
export type SheetEventRow = {
  eventName?: unknown;
  eventDate?: unknown;
  googleSheetModifiedAt?: unknown;
  stats?: Record<string, unknown> | null;
};

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** What the stored event holds, as far as a pull looks at it. */
export type StoredSheetEvent = { stats?: unknown; googleSheetValues?: unknown } | null | undefined;

// WHAT: The field-scoped `$set` for one existing event, built from one row.
// WHY: Only what the row actually carries is written. An empty cell, a removed
//     column or a key that is not a plain stat name leaves the stored value as
//     it is; nothing is removed.
export function buildSheetEventUpdate(row: SheetEventRow, now: string, stored?: StoredSheetEvent): SheetEventUpdate {
  const stats = (stored?.stats ?? {}) as Record<string, unknown>;
  const remembered = (stored?.googleSheetValues ?? {}) as Record<string, unknown>;
  const set: Record<string, unknown> = {
    googleSheetModifiedAt: nonEmptyString(row.googleSheetModifiedAt) ? row.googleSheetModifiedAt : now,
    googleSheetSource: 'sheet',
    googleSheetSyncedAt: now,
    updatedAt: now,
  };
  if (nonEmptyString(row.eventName)) set.eventName = row.eventName;
  if (nonEmptyString(row.eventDate)) set.eventDate = row.eventDate;
  for (const [key, value] of Object.entries(row.stats ?? {})) {
    if (!isWritableEventStatKey(key)) continue;
    if (value === undefined || value === null || value === '') continue;
    if (!isWritableEventStatValue(value)) continue;
    set[`googleSheetValues.${key}`] = value;
    const current = stats[key];
    const empty = current === undefined || current === null || current === '' || current === 0;
    // without a memory of the row there is no telling which side is newer, so a number the event already has stays
    if (Object.prototype.hasOwnProperty.call(remembered, key) ? remembered[key] !== value : empty) set[`stats.${key}`] = value;
  }
  return { $set: set as SheetEventUpdate['$set'] };
}

// WHAT: The condition "this event belongs to this partner", in every form a
//     project links to its partner (sheet-created events carry partnerId; the
//     editor and /admin/project-partners write partner1Id / partner1).
export function partnerMatch(partnerId: ObjectId): { $or: Array<Record<string, unknown>> } {
  const s = partnerId.toHexString();
  return {
    $or: [
      { partnerId },
      { partnerId: s },
      { partner1Id: partnerId },
      { partner1Id: s },
      { partner1: partnerId },
      { 'partnerContext.partnerId': partnerId },
    ],
  };
}

function ownerPartnerIdOf(doc: Document): string | null {
  const candidates = [doc.partnerId, doc.partner1Id, doc.partner1, doc.partnerContext?.partnerId];
  for (const c of candidates) {
    if (c instanceof ObjectId) return c.toHexString();
    if (typeof c === 'string' && c) return c;
  }
  return null;
}

export function isStatsObject(value: unknown): boolean {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

type AdapterInput = {
  projects: Collection<Document>;
  partners: Collection<Document>;
  partnerId: ObjectId;
  dryRun: boolean;
};

// WHAT: The database side of a pull, shared by POST /api/partners/[id]/google-sheet/pull
//     and GET /api/cron/google-sheets-sync, so the two cannot drift apart again.
export function createSheetSyncDbAccess({ projects, partners, partnerId, dryRun }: AdapterInput): SyncDbAccess {
  return {
    getEventsByUuids: async (uuids: string[]) => {
      const docs = await projects
        .find({ googleSheetUuid: { $in: uuids }, ...partnerMatch(partnerId) })
        .toArray();
      return docs.map((p) => ({ id: p._id.toString(), uuid: p.googleSheetUuid, data: p }));
    },

    getForeignUuids: async (uuids: string[]): Promise<ForeignUuidRow[]> => {
      const docs = await projects
        .find(
          { googleSheetUuid: { $in: uuids }, $nor: [partnerMatch(partnerId)] },
          { projection: { googleSheetUuid: 1, partnerId: 1, partner1Id: 1, partner1: 1, 'partnerContext.partnerId': 1 } }
        )
        .toArray();
      return docs.map((d) => ({ uuid: String(d.googleSheetUuid), ownerPartnerId: ownerPartnerIdOf(d) }));
    },

    createEvents: async (events: Document[]) => {
      if (dryRun) return events.map((e, i) => ({ id: `dryrun-create-${i}`, data: e }));
      const now = new Date().toISOString();
      const docs = events.map((event) => ({
        ...event,
        _id: new ObjectId(),
        partnerId,
        createdAt: now,
        updatedAt: now,
      }));
      const result = await projects.insertMany(docs);
      return Object.values(result.insertedIds).map((id, index) => ({ id: id.toString(), data: docs[index] }));
    },

    updateEvents: async (updates) => {
      if (dryRun) return updates.map((u) => ({ id: u.id, data: u.update.$set }));
      const done = [];
      for (const u of updates) {
        const _id = new ObjectId(u.id);
        // A dotted $set on a null or non-object `stats` fails in MongoDB, so
        // such a parent becomes {} first (same rule as PUT /api/projects).
        if (!u.statsIsObject) {
          await projects.updateOne({ _id, stats: { $not: { $type: 'object' } } }, { $set: { stats: {} } });
        }
        const result = await projects.updateOne({ _id, ...partnerMatch(partnerId) }, u.update);
        if (result.matchedCount > 0) done.push({ id: u.id, data: u.update.$set });
      }
      return done;
    },

    updateSheetWithUuid: async (rowNumber: number) =>
      dryRun ? { success: true, message: `Dry run: would update row ${rowNumber}` } : { success: true },

    updatePartnerSyncStats: async (syncStats: unknown) => {
      if (dryRun) return { success: true, message: 'Dry run: would update partner stats' };
      const now = new Date().toISOString();
      await partners.updateOne(
        { _id: partnerId },
        {
          $set: {
            googleSheetStats: syncStats,
            'googleSheetConfig.lastSyncAt': now,
            'googleSheetConfig.lastSyncStatus': 'success',
            'googleSheetConfig.lastSyncError': null,
            updatedAt: now,
          },
        }
      );
      return { success: true };
    },

    updatePartnerError: async (error: string) => {
      if (dryRun) return { success: true, message: 'Dry run: would update partner error' };
      await partners.updateOne(
        { _id: partnerId },
        {
          $set: {
            'googleSheetConfig.lastSyncStatus': 'error',
            'googleSheetConfig.lastSyncError': error,
            updatedAt: new Date().toISOString(),
          },
        }
      );
      return { success: true };
    },
  };
}

export function logRowSkippedForeignUuid(partnerId: string, row: number, ownerPartnerId: string | null): void {
  logWarn('sheets_pull.row_skipped_foreign_uuid', { context: 'google-sheets', partnerId, row, ownerPartnerId });
}

export function logPartnerDone(fields: {
  partnerId: string;
  mode: 'cron' | 'manual';
  dryRun: boolean;
  rows: number;
  updated: number;
  created: number;
  skippedForeignUuid: number;
  errors: number;
  durationMs: number;
}): void {
  logInfo('sheets_pull.partner_done', { context: 'google-sheets', ...fields });
}
