// Event-level views of the complete photo details received from Fanmass.
import type { Db } from 'mongodb';
import { DRIVE_PHOTOS_COLLECTION } from './fanmassDrivePhotos';

const root = '$uploadDetails.result';
const countedBoxes = (field: string, personOnly: boolean) => ({
  $size: { $filter: {
    input: { $ifNull: [field, []] }, as: 'box',
    cond: { $and: [
      { $eq: [{ $type: '$$box.bbox' }, 'object'] },
      ...(personOnly ? [{ $eq: ['$$box.label', 'person'] }] : []),
    ] },
  } },
});
export const uploadPersonBoxes = countedBoxes(`${root}.detection.objects.detections`, true);
export const uploadFaceBoxes = countedBoxes(`${root}.detection.faces.faces`, false);

interface DetailRow {
  people: number;
  personBoxes: number;
  faceBoxes: number;
  subjects: Array<{ subjectType?: string; hasCap?: boolean; hasGlasses?: boolean }>;
  excluded?: boolean;
  fashionNames: string[];
  proven: string[];
  moderation?: { status?: string; flagged?: boolean; severity?: string; flags?: string[] };
}

export async function uploadPhotoFindings(db: Db, eventId: string) {
  const coll = db.collection(DRIVE_PHOTOS_COLLECTION);
  const rows = typeof coll.aggregate === 'function' ? await coll.aggregate<DetailRow>([
    { $match: { eventId, 'optIn.basis': 'messmass_upload_consent', 'uploadDetails.version': 1, 'analysis.people': { $type: 'number' } } },
    { $project: {
      _id: 0, people: '$analysis.people', personBoxes: uploadPersonBoxes, faceBoxes: uploadFaceBoxes,
      excluded: `${root}.excludedFromCounts`,
      subjects: { $map: { input: { $ifNull: [`${root}.people`, []] }, as: 'p',
        in: { subjectType: '$$p.subjectType', hasCap: '$$p.hasCap', hasGlasses: '$$p.hasGlasses' } } },
      fashionNames: { $ifNull: [`${root}.fashionBrands.items.name`, []] },
      proven: { $concatArrays: [{ $ifNull: ['$analysis.brands', []] }, { $ifNull: ['$analysis.clubs', []] }] },
      moderation: { status: `${root}.moderation.status`, flagged: `${root}.moderation.flagged`,
        severity: `${root}.moderation.severity`, flags: `${root}.moderation.flags` },
    } },
  ]).toArray() : [];
  return summarizeUploadFindings(rows);
}

export function summarizeUploadFindings(rows: DetailRow[]) {
  const groupSizes: Record<string, number> = {};
  const accessories: Record<string, number> = {};
  const severity: Record<string, number> = {};
  const flags: Record<string, number> = {};
  const candidates = new Map<string, number>();
  let personBoxes = 0, faceBoxes = 0, reviewed = 0, flagged = 0;
  const bump = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1; };
  for (const row of rows) {
    bump(groupSizes, String(row.people));
    personBoxes += row.personBoxes;
    faceBoxes += row.faceBoxes;
    for (const p of row.excluded ? [] : row.subjects) {
      if ((p.subjectType ?? 'real') !== 'real') continue;
      if (typeof p.hasCap === 'boolean') bump(accessories, p.hasCap ? 'withCap' : 'withoutCap');
      if (typeof p.hasGlasses === 'boolean') bump(accessories, p.hasGlasses ? 'withGlasses' : 'withoutGlasses');
    }
    const proven = new Set(row.proven.map((name) => name.toLowerCase()));
    for (const name of new Set(row.fashionNames)) {
      if (typeof name === 'string' && name.trim() && !proven.has(name.toLowerCase())) candidates.set(name, (candidates.get(name) ?? 0) + 1);
    }
    if (row.moderation?.status === 'completed') {
      reviewed++;
      if (row.moderation.flagged) flagged++;
      if (row.moderation.severity) bump(severity, row.moderation.severity);
      for (const flag of new Set(row.moderation.flags ?? [])) bump(flags, flag);
    }
  }
  return { groupSizes, personBoxes, faceBoxes, accessories, reviewed, flagged, severity, flags,
    candidates: [...candidates].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) };
}
