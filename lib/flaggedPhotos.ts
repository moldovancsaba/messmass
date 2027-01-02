// lib/flaggedPhotos.ts
// WHAT: The photos the content safety check flagged, from the three places they come from: Camera, uploaded zips and
//     the folder library.
// WHY: The reports show how many photos are flagged; a person has to know which ones to decide about them (owner 754).
// HOW: Reads only. No picture is copied: a Camera photo links to Camera's own review page, the others are named by
//     file.

import { ObjectId, type Db } from 'mongodb';
import { DRIVE_PHOTOS_COLLECTION } from './fanmassDrivePhotos';
import { PHOTO_ANALYSIS_COLLECTION } from './fanmassPhotoAnalyses';
import { withoutDriveDuplicates } from './hashtagReport/measured';

// ponytail: per source; page the list if there are ever more flagged photos than this
const LIMIT = 1000;

export interface FlaggedPhoto {
  source: 'Camera' | 'Upload' | 'Folder';
  /** Null for a folder photo that is placed in no event. */
  eventId: string | null;
  eventName: string | null;
  /** The file name; for a Camera photo its id (an imported Camera photo is a file of that name). */
  photo: string;
  checkedAt: string | null;
  /** Camera's review page for this photo; null when Camera cannot open it by this id. */
  viewUrl: string | null;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

export async function listFlaggedPhotos(db: Db, cameraBaseUrl: string, eventIds?: string[]): Promise<FlaggedPhoto[]> {
  const only = eventIds ? { eventId: { $in: eventIds } } : {};
  const [camera, drive] = await Promise.all([
    db.collection(PHOTO_ANALYSIS_COLLECTION)
      .find(
        withoutDriveDuplicates({ ...only, status: 'completed', tombstone: { $ne: true }, 'summary.moderation.status': 'completed', 'summary.moderation.flagged': true }),
        { projection: { eventId: 1, cameraPhotoId: 1, analyzedAt: 1 } },
      )
      .limit(LIMIT)
      .toArray(),
    db.collection(DRIVE_PHOTOS_COLLECTION)
      .find({ ...only, 'analysis.safety.flagged': 1 }, { projection: { eventId: 1, 'optIn.basis': 1, 'analysis.analysedAt': 1 } })
      .limit(LIMIT)
      .toArray(),
  ]);

  const ids = [...new Set([...camera, ...drive].map((row) => String(row.eventId ?? '')).filter((id) => ObjectId.isValid(id)))];
  const projects = ids.length
    ? await db.collection('projects')
      .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { eventName: 1, 'externalRefs.camera': 1 } })
      .toArray()
    : [];
  const byId = new Map(projects.map((project) => [String(project._id), project]));
  const event = (id: unknown) => {
    const key = id ? String(id) : null;
    return { eventId: key, eventName: key ? String(byId.get(key)?.eventName ?? 'Unknown event') : null };
  };
  const base = cameraBaseUrl.replace(/\/$/, '');

  const photos: FlaggedPhoto[] = [
    ...camera.map((row): FlaggedPhoto => {
      const cameraEvent = text(byId.get(String(row.eventId))?.externalRefs?.camera?.mongoId);
      const photo = String(row.cameraPhotoId ?? '');
      return {
        source: 'Camera',
        ...event(row.eventId),
        photo,
        checkedAt: text(row.analyzedAt),
        viewUrl: cameraEvent && ObjectId.isValid(cameraEvent) && ObjectId.isValid(photo)
          ? `${base}/admin/events/${cameraEvent}/analysis/fanmass/review?photo=${photo}`
          : null,
      };
    }),
    ...drive.map((row): FlaggedPhoto => {
      const uploaded = row.optIn?.basis === 'messmass_upload_consent';
      const id = String(row._id);
      return {
        source: uploaded ? 'Upload' : 'Folder',
        ...event(row.eventId),
        // An upload's id is "Upload/<file>"; a folder photo's id is its path in the folder.
        photo: uploaded ? id.slice(id.indexOf('/') + 1) : id,
        checkedAt: text(row.analysis?.analysedAt),
        viewUrl: null,
      };
    }),
  ];
  // Events by name, the photos with no event last; newest check first inside each.
  return photos.sort((a, b) =>
    (a.eventName === null ? 1 : 0) - (b.eventName === null ? 1 : 0)
    || (a.eventName ?? '').localeCompare(b.eventName ?? '')
    || (b.checkedAt ?? '').localeCompare(a.checkedAt ?? '')
    || a.photo.localeCompare(b.photo));
}
