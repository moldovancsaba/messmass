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
  /** The row sends its own cap and glasses counts, which the drive summary adds up. */
  counted?: boolean;
  fashionNames: string[];
  sportsItems?: Array<{ name?: string; entityType?: string }>;
  regions?: Array<{ shortName?: string; brandType?: string; evidence?: { tier?: string } }>;
  referenceMarks?: string[];
  countryMarks?: string[];
  proven: string[];
  /** The row sends its own safety count, which the drive summary adds up. */
  safetyCounted?: boolean;
  moderation?: { status?: string; flagged?: boolean; severity?: string; flags?: string[] };
}

export async function uploadPhotoFindings(db: Db, eventId: string) {
  const coll = db.collection(DRIVE_PHOTOS_COLLECTION);
  const rows = typeof coll.aggregate === 'function' ? await coll.aggregate<DetailRow>([
    { $match: { eventId, 'optIn.basis': 'messmass_upload_consent', 'uploadDetails.version': 1, 'analysis.people': { $type: 'number' } } },
    { $project: {
      _id: 0, people: '$analysis.people', personBoxes: uploadPersonBoxes, faceBoxes: uploadFaceBoxes,
      excluded: `${root}.excludedFromCounts`,
      counted: { $eq: [{ $type: '$analysis.accessories' }, 'object'] },
      safetyCounted: { $eq: [{ $type: '$analysis.safety' }, 'object'] },
      subjects: { $map: { input: { $ifNull: [`${root}.people`, []] }, as: 'p',
        in: { subjectType: '$$p.subjectType', hasCap: '$$p.hasCap', hasGlasses: '$$p.hasGlasses' } } },
      referenceMarks: '$analysis.referenceMarks',
      countryMarks: '$analysis.countryMarks',
      sportsItems: { $map: { input: { $ifNull: [`${root}.sportsMerchandise.items`, []] }, as: 'item',
        in: { name: '$$item.name', entityType: '$$item.entityType' } } },
      regions: { $map: { input: { $ifNull: [`${root}.detection.brandRegions`, []] }, as: 'r',
        in: { shortName: '$$r.shortName', brandType: '$$r.brandType', evidence: { tier: '$$r.evidence.tier' } } } },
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
  const sportsCandidates = new Map<string, number>();
  const referenceMarks = new Map<string, number>();
  const countryMarks = new Map<string, number>();
  const ranked = (counts: Map<string, number>) => [...counts].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  let personBoxes = 0, faceBoxes = 0, reviewed = 0, flagged = 0;
  const bump = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1; };
  for (const row of rows) {
    bump(groupSizes, String(row.people));
    personBoxes += row.personBoxes;
    faceBoxes += row.faceBoxes;
    for (const p of row.excluded || row.counted ? [] : row.subjects) {
      if ((p.subjectType ?? 'real') !== 'real') continue;
      if (typeof p.hasCap === 'boolean') bump(accessories, p.hasCap ? 'withCap' : 'withoutCap');
      if (typeof p.hasGlasses === 'boolean') bump(accessories, p.hasGlasses ? 'withGlasses' : 'withoutGlasses');
    }
    const proven = new Set(row.proven.map((name) => name.toLowerCase()));
    for (const name of new Set(row.referenceMarks ?? [])) referenceMarks.set(name, (referenceMarks.get(name) ?? 0) + 1);
    for (const name of new Set(row.countryMarks ?? [])) countryMarks.set(name, (countryMarks.get(name) ?? 0) + 1);
    const visual = (row.regions ?? []).filter(r => r.evidence?.tier === 'model_identified');
    const sports = (row.sportsItems ?? []).filter(i => ['club', 'league', 'federation', 'nationalTeam'].includes(i.entityType ?? '')).map(i => i.name);
    for (const name of new Set([...sports, ...visual.filter(r => r.brandType === 'sports').map(r => r.shortName)])) {
      if (name?.trim() && !proven.has(name.toLowerCase())) sportsCandidates.set(name, (sportsCandidates.get(name) ?? 0) + 1);
    }
    const fashion = [...row.fashionNames, ...visual.filter(r => r.brandType === 'fashion').map(r => r.shortName)];
    for (const name of new Set(fashion)) {
      if (typeof name === 'string' && name.trim() && !proven.has(name.toLowerCase())) candidates.set(name, (candidates.get(name) ?? 0) + 1);
    }
    if (!row.safetyCounted && row.moderation?.status === 'completed') {
      reviewed++;
      if (row.moderation.flagged) flagged++;
      if (row.moderation.severity) bump(severity, row.moderation.severity);
      for (const flag of new Set(row.moderation.flags ?? [])) bump(flags, flag);
    }
  }
  return { groupSizes, personBoxes, faceBoxes, accessories, reviewed, flagged, severity, flags,
    candidates: ranked(candidates), sportsCandidates: ranked(sportsCandidates), referenceMarks: ranked(referenceMarks), countryMarks: ranked(countryMarks) };
}
