// lib/photoUploads.ts
// WHAT: Data access for the `photo_uploads` collection: a zip of event photos an admin
//     uploads on an event, for fanmass to download and analyse.
// WHY: Sits next to the Drive-folder flow (lib/driveFolders.ts): same event box in
//     /admin/events, same fanmass project per event, same analysis and report. Owner
//     answers 675 (the uploader must tick a consent box; no tick, no upload; the tick is
//     stored with the upload) and 676 (the zip is kept, never deleted automatically).
//     Contract: /Users/Shared/Projects/_specs/photo-upload-zip.md.
// HOW: One document per upload. Insert once, then field-scoped $set / $addToSet only;
//     nothing here deletes or replaces a document. The bytes live in the private R2
//     bucket (lib/photoUploadStorage.ts), never in Mongo. This never touches the
//     hand-entered clicker stats of the event.

import { randomUUID } from 'node:crypto';
import { Db, ObjectId } from 'mongodb';
import { getDb } from './fanmassIntegration';
import { describeEventsForFanmass } from './driveFolders';

export const PHOTO_UPLOADS_COLLECTION = 'photo_uploads';
export const PART_SIZE = 4_000_000;
export const MAX_ZIP_BYTES = 2_147_483_648; // 2 GiB
const FANMASS_LIST_LIMIT = 20;
const MAX_ERROR_LENGTH = 500;

export type PhotoUploadStatus = 'uploading' | 'ready' | 'transferred' | 'failed' | 'cancelled';
// Owner answer 678: the uploader says whether the zip holds approved or declined photos (they zip them separately).
export type PhotoUploadApproval = 'approved' | 'declined';
export const PHOTO_UPLOAD_APPROVALS: PhotoUploadApproval[] = ['approved', 'declined'];
export type FanmassUploadStatus = 'received' | 'analysing' | 'done' | 'failed';
const FANMASS_STATUSES: FanmassUploadStatus[] = ['received', 'analysing', 'done', 'failed'];

export interface PhotoUploadConsent {
  agreed: true;
  byUserId: string;
  byEmail: string;
  at: string;
}

export interface PhotoUpload {
  uploadId: string;
  projectId: string;
  fileName: string;
  sizeBytes: number;
  partSize: number;
  partCount: number;
  partsReceived: number[];
  status: PhotoUploadStatus;
  /** Missing only on uploads made before 2026-12-03 afternoon. */
  approval?: PhotoUploadApproval;
  consent: PhotoUploadConsent;
  createdBy: { id: string; email: string };
  createdAt: string;
  updatedAt: string;
  readyAt?: string;
  cancelledAt?: string;
  cancelledBy?: { id: string; email: string };
  fanmass?: {
    status: FanmassUploadStatus;
    photoCount?: number;
    analysedCount?: number;
    skippedCount?: number;
    merchandiseFailed?: number;
    moderationUnassessed?: number;
    countedPeople?: number;
    ageKnown?: number;
    logoScansCurrent?: number;
    ageReviewPending?: number;
    resultDeliveryPending?: number;
    recoveredAgeBands?: number;
    error?: string;
    updatedAt: string;
  };
}

export interface FanmassReadyUpload {
  uploadId: string;
  fileName: string;
  sizeBytes: number;
  partSize: number;
  partCount: number;
  consent: PhotoUploadConsent;
  eventId: string;
  eventName: string;
  partnerIds: string[];
  partnerNames: string[];
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fail(status: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { status, code });
}

function nowIso(): string {
  return new Date().toISOString();
}

export function isUploadId(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4.test(value);
}

// WHAT: The part index from the URL: digits only, at most 5 of them.
export function parsePartIndex(raw: string): number | null {
  if (!/^\d{1,5}$/.test(raw)) return null;
  return Number(raw);
}

export function partCountFor(sizeBytes: number, partSize = PART_SIZE): number {
  return Math.ceil(sizeBytes / partSize);
}

// WHAT: The exact byte length a part must have: partSize, except the last part, which
//     carries what is left (sizeBytes - partSize x (partCount - 1)).
export function expectedPartLength(upload: Pick<PhotoUpload, 'sizeBytes' | 'partSize' | 'partCount'>, index: number): number {
  return index === upload.partCount - 1 ? upload.sizeBytes - upload.partSize * (upload.partCount - 1) : upload.partSize;
}

function toPublic(doc: Record<string, any>): PhotoUpload {
  const { _id, ...rest } = doc;
  void _id;
  return rest as PhotoUpload;
}

export async function ensurePhotoUploadIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection(PHOTO_UPLOADS_COLLECTION).createIndex({ uploadId: 1 }, { unique: true }),
    db.collection(PHOTO_UPLOADS_COLLECTION).createIndex({ projectId: 1, createdAt: -1 }),
    db.collection(PHOTO_UPLOADS_COLLECTION).createIndex({ status: 1, readyAt: 1 }),
  ]);
}

export async function createPhotoUpload(input: {
  projectId: unknown;
  fileName: unknown;
  sizeBytes: unknown;
  consent: unknown;
  approval: unknown;
  user: { id: string; email: string };
}): Promise<PhotoUpload> {
  // Consent first: no tick, no upload (owner answer 675).
  if (input.consent !== true) fail(400, 'CONSENT_REQUIRED', 'Tick the box to confirm the people in these photos agreed to the analysis.');
  if (!PHOTO_UPLOAD_APPROVALS.includes(input.approval as PhotoUploadApproval)) {
    fail(400, 'APPROVAL_REQUIRED', 'Choose whether the zip holds approved or declined photos.');
  }
  if (typeof input.projectId !== 'string' || !ObjectId.isValid(input.projectId)) fail(400, 'INVALID_EVENT_ID', 'Invalid event id.');
  const fileName = typeof input.fileName === 'string' ? input.fileName.split(/[\\/]/).pop()!.trim() : '';
  // eslint-disable-next-line no-control-regex
  if (!fileName || fileName.length > 255 || /[\u0000-\u001f]/.test(fileName) || !/\.zip$/i.test(fileName)) {
    fail(400, 'INVALID_FILE_NAME', 'Choose a .zip file.');
  }
  const sizeBytes = input.sizeBytes;
  if (typeof sizeBytes !== 'number' || !Number.isInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_ZIP_BYTES) {
    fail(400, 'INVALID_SIZE', 'The zip must be larger than 0 bytes and at most 2 GB.');
  }

  const db = await getDb();
  const event = await db.collection('projects').findOne({ _id: new ObjectId(input.projectId) }, { projection: { _id: 1 } });
  if (!event) fail(400, 'EVENT_NOT_FOUND', 'Event was not found.');
  await ensurePhotoUploadIndexes(db);

  const timestamp = nowIso();
  const doc: PhotoUpload = {
    uploadId: randomUUID(),
    projectId: input.projectId,
    fileName,
    sizeBytes,
    partSize: PART_SIZE,
    partCount: partCountFor(sizeBytes),
    partsReceived: [],
    status: 'uploading',
    approval: input.approval as PhotoUploadApproval,
    consent: { agreed: true, byUserId: input.user.id, byEmail: input.user.email, at: timestamp },
    createdBy: { id: input.user.id, email: input.user.email },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await db.collection(PHOTO_UPLOADS_COLLECTION).insertOne({ ...doc });
  return doc;
}

export async function listPhotoUploadsForEvent(projectId: string): Promise<PhotoUpload[]> {
  if (!ObjectId.isValid(projectId)) fail(400, 'INVALID_EVENT_ID', 'Invalid event id.');
  const db = await getDb();
  const docs = await db
    .collection(PHOTO_UPLOADS_COLLECTION)
    .find({ projectId })
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();
  return docs.map(toPublic);
}

export async function findPhotoUpload(uploadId: string): Promise<PhotoUpload | null> {
  if (!isUploadId(uploadId)) return null;
  const db = await getDb();
  const doc = await db.collection(PHOTO_UPLOADS_COLLECTION).findOne({ uploadId });
  return doc ? toPublic(doc) : null;
}

// WHAT: Cancels an upload that is still arriving (owner 2026-12-03: a duplicate upload of the
//     same zip had to be stopped). Only `uploading` can be cancelled: once `ready`, fanmass
//     may already be taking it. Nothing is deleted (owner answer 676); later parts are
//     refused by checkPart and fanmass never lists a cancelled upload.
export async function cancelPhotoUpload(uploadId: string, user: { id: string; email: string }): Promise<PhotoUpload> {
  if (!isUploadId(uploadId)) fail(404, 'UPLOAD_NOT_FOUND', 'Upload was not found.');
  const db = await getDb();
  const collection = db.collection(PHOTO_UPLOADS_COLLECTION);
  const timestamp = nowIso();
  const result = await collection.updateOne(
    { uploadId, status: 'uploading' },
    { $set: { status: 'cancelled', cancelledAt: timestamp, cancelledBy: { id: user.id, email: user.email }, updatedAt: timestamp } }
  );
  if (result.matchedCount === 0) {
    const existing = await collection.findOne({ uploadId }, { projection: { status: 1 } });
    if (!existing) fail(404, 'UPLOAD_NOT_FOUND', 'Upload was not found.');
    fail(409, 'UPLOAD_NOT_UPLOADING', `Only an upload that is still uploading can be cancelled; this one is '${existing.status}'.`);
  }
  return (await findPhotoUpload(uploadId)) as PhotoUpload;
}

// WHAT: Checks a part before it is stored: the upload exists and is still uploading, the
//     index is in range, and the body has exactly the expected length.
export function checkPart(upload: PhotoUpload | null, index: number | null, length: number): PhotoUpload {
  if (!upload) fail(404, 'UPLOAD_NOT_FOUND', 'Upload was not found.');
  if (upload.status === 'cancelled') fail(409, 'UPLOAD_CANCELLED', 'This upload was cancelled.');
  if (upload.status !== 'uploading') fail(409, 'UPLOAD_NOT_UPLOADING', 'This upload is already complete.');
  if (index === null || index < 0 || index >= upload.partCount) fail(400, 'INVALID_PART_INDEX', 'Invalid part number.');
  const expected = expectedPartLength(upload, index);
  if (length !== expected) fail(400, 'INVALID_PART_LENGTH', `Part ${index} must be exactly ${expected} bytes.`);
  return upload;
}

// WHAT: Records a stored part and, when every part is in, marks the upload ready.
// HOW: $addToSet makes a re-sent part count once. The ready switch is filtered on
//     status 'uploading', so two last parts arriving together set it once.
export async function markPartReceived(
  uploadId: string,
  index: number
): Promise<{ received: number; partCount: number; status: PhotoUploadStatus }> {
  const db = await getDb();
  const collection = db.collection(PHOTO_UPLOADS_COLLECTION);
  const timestamp = nowIso();
  const after = await collection.findOneAndUpdate(
    { uploadId, status: 'uploading' },
    { $addToSet: { partsReceived: index }, $set: { updatedAt: timestamp } },
    { returnDocument: 'after' }
  );
  if (!after) fail(409, 'UPLOAD_NOT_UPLOADING', 'This upload is already complete.');
  const received = Array.isArray(after.partsReceived) ? after.partsReceived.length : 0;
  const partCount = Number(after.partCount);
  let status: PhotoUploadStatus = 'uploading';
  if (received >= partCount) {
    await collection.updateOne(
      { uploadId, status: 'uploading' },
      { $set: { status: 'ready', readyAt: timestamp, updatedAt: timestamp } }
    );
    status = 'ready';
  }
  return { received, partCount, status };
}

// WHAT: Uploads waiting for fanmass, oldest first, at most 20, each with the event
//     described exactly like one row of GET /api/integrations/fanmass/drive-folders.
// HOW: An upload whose event no longer exists is left out, like an orphaned Drive link.
export async function listReadyUploadsForFanmass(): Promise<FanmassReadyUpload[]> {
  const db = await getDb();
  await ensurePhotoUploadIndexes(db);
  const docs = await db
    .collection(PHOTO_UPLOADS_COLLECTION)
    .find({ status: 'ready' })
    .sort({ readyAt: 1, createdAt: 1 })
    .limit(FANMASS_LIST_LIMIT * 5)
    .toArray();
  if (docs.length === 0) return [];
  const events = await describeEventsForFanmass(db, Array.from(new Set(docs.map((doc) => String(doc.projectId)))));
  const rows: FanmassReadyUpload[] = [];
  for (const doc of docs) {
    const event = events.get(String(doc.projectId));
    if (!event) continue;
    rows.push({
      uploadId: doc.uploadId,
      fileName: doc.fileName,
      sizeBytes: doc.sizeBytes,
      partSize: doc.partSize,
      partCount: doc.partCount,
      consent: doc.consent,
      ...event,
    });
    if (rows.length >= FANMASS_LIST_LIMIT) break;
  }
  return rows;
}

function optionalCount(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    fail(400, 'INVALID_COUNT', `${field} must be a non-negative whole number.`);
  }
  return value;
}

// WHAT: fanmass reports what it did with an upload.
// HOW: $set touches only `status` (when given), `fanmass.*` and `updatedAt`; any other
//     field in the body is ignored. `transferred` is accepted only from `ready` (or
//     again on an upload already transferred, so a retried report is harmless);
//     `failed` only after the upload was complete.
export async function applyFanmassUploadStatus(uploadId: string, body: unknown): Promise<PhotoUpload> {
  if (!isUploadId(uploadId)) fail(404, 'UPLOAD_NOT_FOUND', 'Upload was not found.');
  const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const status = input.status;
  if (status !== undefined && status !== 'transferred' && status !== 'failed') {
    fail(400, 'INVALID_STATUS', "status must be 'transferred' or 'failed'.");
  }
  const fanmass = input.fanmass;
  if (!fanmass || typeof fanmass !== 'object' || Array.isArray(fanmass)) fail(400, 'FANMASS_REQUIRED', 'fanmass is required.');
  const report = fanmass as Record<string, unknown>;
  if (!FANMASS_STATUSES.includes(report.status as FanmassUploadStatus)) {
    fail(400, 'INVALID_FANMASS_STATUS', `fanmass.status must be one of: ${FANMASS_STATUSES.join(', ')}`);
  }
  if (report.error !== undefined && report.error !== null && typeof report.error !== 'string') {
    fail(400, 'INVALID_ERROR', 'fanmass.error must be text.');
  }

  const timestamp = nowIso();
  const set: Record<string, unknown> = {
    'fanmass.status': report.status,
    'fanmass.updatedAt': timestamp,
    updatedAt: timestamp,
  };
  for (const field of ['photoCount', 'analysedCount', 'skippedCount', 'merchandiseFailed', 'moderationUnassessed', 'countedPeople', 'ageKnown', 'logoScansCurrent', 'ageReviewPending', 'resultDeliveryPending', 'recoveredAgeBands'] as const) {
    const count = optionalCount(report[field], `fanmass.${field}`);
    if (count !== undefined) set[`fanmass.${field}`] = count;
  }
  if (typeof report.error === 'string' && report.error.trim()) set['fanmass.error'] = report.error.trim().slice(0, MAX_ERROR_LENGTH);
  if (status !== undefined) set.status = status;

  const allowedFrom: PhotoUploadStatus[] =
    status === 'transferred' ? ['ready', 'transferred'] : ['ready', 'transferred', 'failed'];

  const db = await getDb();
  const collection = db.collection(PHOTO_UPLOADS_COLLECTION);
  const updated = await collection.findOneAndUpdate(
    { uploadId, status: { $in: allowedFrom } },
    { $set: set },
    { returnDocument: 'after' }
  );
  if (!updated) {
    const existing = await collection.findOne({ uploadId }, { projection: { status: 1 } });
    if (!existing) fail(404, 'UPLOAD_NOT_FOUND', 'Upload was not found.');
    fail(409, 'INVALID_TRANSITION', `Upload is '${existing.status}'; this report does not apply.`);
  }
  return toPublic(updated);
}

// WHAT: Per event, the photos Fanmass took in from uploads, split by the uploader's approval, and how many of them
//     Fanmass has already sent back as results (photo ids `Upload/upload_<uploadId>_...` on the event drive-photos route).
// WHY: Owner answers 680 and 681 (2026-12-03): the report's photo-vetting rate comes from the uploaded approved and
//     declined zips when an event has them, and the image total counts every uploaded photo, not only those already sent.
export interface UploadVetting { approved: number; declined: number; photos: number; delivered: number }

export async function loadUploadVetting(db: Db, eventIds: string[]): Promise<Map<string, UploadVetting>> {
  const out = new Map<string, UploadVetting>();
  const ids = [...new Set(eventIds.filter((id) => ObjectId.isValid(id)))];
  if (ids.length === 0) return out;
  const [uploads, delivered] = await Promise.all([
    db.collection(PHOTO_UPLOADS_COLLECTION)
      .find({ projectId: { $in: ids }, status: 'transferred' }, { projection: { projectId: 1, approval: 1, 'fanmass.photoCount': 1 } })
      .toArray(),
    db.collection('fanmass_event_drive_photos')
      .aggregate<{ _id: string; n: number }>([
        { $match: { eventId: { $in: ids }, 'optIn.basis': 'messmass_upload_consent' } },
        { $group: { _id: '$eventId', n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  for (const upload of uploads) {
    const id = String(upload.projectId);
    const row = out.get(id) ?? { approved: 0, declined: 0, photos: 0, delivered: 0 };
    const n = Math.max(0, Math.round(Number(upload.fanmass?.photoCount) || 0));
    row.photos += n;
    if (upload.approval === 'approved') row.approved += n;
    if (upload.approval === 'declined') row.declined += n;
    out.set(id, row);
  }
  for (const d of delivered) {
    const row = out.get(String(d._id));
    if (row) row.delivered = Math.max(0, Math.round(Number(d.n) || 0));
  }
  return out;
}
