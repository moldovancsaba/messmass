// WHAT: When Fanmass worked on one event's photos, and the last "analyse again" asked for it.
// WHY: Owner 2026-12-10: "a simple ui on messmass where i can see when fanmass worked on the event photos and i can fire
//     a reanalysis if i need it." Read from the photo results Messmass already stores; nothing new is written.
// HOW: Shown by components/FanmassActivity.tsx. The request is the command `event.reanalyse` (lib/fanmassCommands.ts);
//     Fanmass answers it with how many photos it took.

import type { Db } from 'mongodb';
import { DRIVE_PHOTOS_COLLECTION } from './fanmassDrivePhotos';
import { withoutDriveDuplicates } from './hashtagReport/measured';

export type FanmassSource = 'upload' | 'folder' | 'camera';

export interface FanmassSourceActivity {
  source: FanmassSource;
  photos: number;
  analysed: number;
  /** Analysed with the one-list people reader (messmass#638). */
  newPeopleCount: number;
  /** Analysed since the last request. */
  sinceRequest: number;
  lastAnalysedAt: string | null;
}

export interface FanmassActivity {
  sources: FanmassSourceActivity[];
  request: { requestedAt: string; accepted: boolean; photos: number | null } | null;
}

function group(id: unknown, analysed: unknown, version: string, at: unknown, since: string) {
  const when = (condition: unknown) => ({ $sum: { $cond: [condition, 1, 0] } });
  return { $group: {
    _id: id,
    photos: { $sum: 1 },
    analysed: when(analysed),
    newPeopleCount: when({ $ifNull: [version, false] }),
    sinceRequest: when(since ? { $and: [analysed, { $gte: [at, since] }] } : false),
    lastAnalysedAt: { $max: { $cond: [analysed, at, null] } },
  } };
}

export async function fanmassActivity(db: Db, eventId: string): Promise<FanmassActivity> {
  const command = await db.collection('fanmass_commands')
    .find({ type: 'event.reanalyse', 'payload.messmassEventId': eventId })
    .sort({ requestedAt: -1 }).limit(1).next();
  const since = command ? String(command.requestedAt) : '';
  const analysed = { $eq: [{ $type: '$analysis' }, 'object'] };
  const drive = await db.collection(DRIVE_PHOTOS_COLLECTION).aggregate([
    { $match: { eventId } },
    group({ $cond: [{ $eq: ['$optIn.basis', 'messmass_upload_consent'] }, 'upload', 'folder'] }, analysed,
      '$analysis.readerVersion', { $ifNull: ['$analysis.analysedAt', '$receivedAt'] }, since),
  ]).toArray();
  const camera = await db.collection('fanmass_camera_photo_analyses').aggregate([
    { $match: withoutDriveDuplicates({ eventId, tombstone: { $ne: true }, status: 'completed' }) },
    group('camera', true, '$summary.readerVersion', { $ifNull: ['$analyzedAt', '$receivedAt'] }, since),
  ]).toArray();
  const accepted = command?.status === 'applied';
  const ack = (command?.ackResult ?? {}) as Record<string, unknown>;
  const asked = ['uploadPhotos', 'folderPhotos', 'cameraPhotos'].reduce((sum, key) => sum + (Number(ack[key]) || 0), 0);
  return {
    sources: [...drive, ...camera].map((row) => ({
      source: row._id as FanmassSource,
      photos: Number(row.photos) || 0,
      analysed: Number(row.analysed) || 0,
      newPeopleCount: Number(row.newPeopleCount) || 0,
      sinceRequest: Number(row.sinceRequest) || 0,
      lastAnalysedAt: typeof row.lastAnalysedAt === 'string' ? row.lastAnalysedAt : null,
    })),
    request: command ? { requestedAt: since, accepted, photos: accepted ? asked : null } : null,
  };
}
