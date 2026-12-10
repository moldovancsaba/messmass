// lib/fanmassDrivePhotos.ts
// WHAT: Drive photos that Fanmass placed in a Messmass event: the SZRT drive library, whose files carry no event, placed
//     by the owner's rule (photo order, club reads, fixture dates; scripts/szrt_assign_all.py in Fanmass) with a confidence.
// WHY: The hashtag report counts these photos for the events they were placed in. Each record says how sure the placement
//     is, that the opt-in was recorded (an image reaches the drive only with one), and, once Fanmass analysed the photo,
//     the measured people and the brand and club names read from the picture. No consent text, no identity, no image.
//     Every photo also carries the hashtags Fanmass gave it (library, sport, event, clubs, brands, emotions, people), so a
//     hashtag report finds the photo by its own hashtags; Messmass adds the hashtags of its event (lib/photoHashtags.ts).

import type { Db } from 'mongodb';
import { ObjectId } from 'mongodb';
import { eventHashtags, parsePhotoHashtags, withEventHashtags } from './photoHashtags';
import { ageGroupsFromAges } from './peopleBreakdown';

export const DRIVE_PHOTOS_CONTRACT = 'fanmass.messmass.event-drive-photos.v1';
export const DRIVE_PHOTOS_COLLECTION = 'fanmass_event_drive_photos';
export const MAX_DRIVE_PHOTOS_PER_REQUEST = 500;

// The drive library's photos carry the drive policy; photos uploaded as a zip on the event (lib/photoUploads.ts)
// carry the uploader's consent tick (owner answer 675). Fanmass sends both through this route (2026-12-03).
export const DRIVE_PHOTO_OPT_IN_BASES = ['local_drive_policy', 'messmass_upload_consent'] as const;
export type DrivePhotoOptInBasis = (typeof DRIVE_PHOTO_OPT_IN_BASES)[number];

export interface DrivePhotoAnalysis {
  people: number;
  genders: { male: number; female: number };
  ageGroups: { children: number; teens: number; adults: number; seniors: number };
  emotions: Record<string, number>;
  referenceMarks?: string[];
  countryMarks?: string[];
  merchandiseCounts?: Record<string, number>;
  brandAppearanceTypes?: Record<string, number>;
  // Sent by the one-list people reader (messmass#638); older rows have none of these.
  unidentified?: number;
  /** Key: age in years. ageGroups are derived from it. */
  ages?: Record<string, number>;
  ageUnknown?: number;
  smiling?: Record<string, number>;
  accessories?: Record<string, number>;
  readerVersion?: number;
  /** When Fanmass last read the photo (ISO). */
  analysedAt?: string;
  /** The content safety check (nudity only, fanmass#216): checked 1, then flagged and nudity 0 or 1. Absent: not checked. */
  safety?: Record<string, number>;
  /** Names read from the picture only. */
  brands: string[];
  clubs: string[];
}

interface UploadDetails {
  version: 1;
  imageId: string;
  sourceSha256: string | null;
  result: Record<string, unknown>;
  evidenceJpegs: Record<string, string>;
}

export interface DrivePhoto {
  photoId: string;
  sport: string;
  assignment: { confidence: number; method: string };
  optIn: { received: true; basis: DrivePhotoOptInBasis };
  analysis: DrivePhotoAnalysis | null;
  uploadDetails?: UploadDetails;
  /** Lowercase, without the leading #. */
  hashtags: string[];
}

function invalid(message: string): never {
  throw Object.assign(new Error(message), { status: 400, code: 'INVALID_DRIVE_PHOTOS' });
}

const rec = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;

function count(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100000) invalid(`${field} must be a whole number.`);
  return value as number;
}

function isoDate(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(value) || Number.isNaN(Date.parse(value))) invalid(`${field} must be a date.`);
  return value as string;
}

function names(value: unknown, field: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50) invalid(`${field} must be a list of names.`);
  const out = (value as unknown[]).map((v) => (typeof v === 'string' ? v.trim() : ''));
  if (out.some((v) => !v || v.length > 100)) invalid(`${field} must hold names of 1 to 100 characters.`);
  return [...new Set(out)];
}

function parseUploadDetails(value: unknown, at: string): UploadDetails {
  const d = rec(value);
  if (!d || d.version !== 1 || typeof d.imageId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(d.imageId)) invalid(`${at}.uploadDetails is invalid.`);
  if (d.sourceSha256 !== null && (typeof d.sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(d.sourceSha256))) invalid(`${at}.sourceSha256 is invalid.`);
  const result = rec(d.result) ?? invalid(`${at}.result is required.`);
  const crops = rec(d.evidenceJpegs) ?? invalid(`${at}.evidenceJpegs is required.`);
  const evidenceJpegs: Record<string, string> = {};
  for (const [ref, data] of Object.entries(crops)) {
    if (!/^[\w-]+(?:\/[\w.-]+)+$/.test(ref) || ref.includes('..') || typeof data !== 'string' || !data.startsWith('/9j/') || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) invalid(`${at} has invalid JPEG evidence.`);
    evidenceJpegs[ref] = data;
  }
  return { version: 1, imageId: d.imageId, sourceSha256: d.sourceSha256, result, evidenceJpegs };
}

function analysis(value: unknown, at: string): DrivePhotoAnalysis | null {
  if (value === null || value === undefined) return null;
  const a = rec(value) ?? invalid(`${at}.analysis must be an object or null.`);
  const g = rec(a.genders) ?? {};
  const ag = rec(a.ageGroups) ?? {};
  const emotions: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec(a.emotions) ?? {})) {
    if (!/^[a-z_]{1,30}$/.test(k)) invalid(`${at}.analysis.emotions has an invalid name.`);
    emotions[k] = count(v, `${at}.analysis.emotions.${k}`);
  }
  function ages(): Record<string, number> | undefined {
    if (a.ages === undefined) return undefined;
    const values = rec(a.ages) ?? invalid(`${at}.analysis.ages must be an object.`);
    return Object.fromEntries(Object.entries(values).map(([k, v]) => {
      if (!/^(?:[0-9]|[1-9][0-9]|1[01][0-9]|120)$/.test(k)) invalid(`${at}.analysis.ages has an invalid age.`);
      return [k, count(v, `${at}.analysis.ages.${k}`)];
    }));
  }
  const byYear = ages();
  const optionalCount = (field: string) => (a[field] === undefined ? {} : { [field]: count(a[field], `${at}.analysis.${field}`) });
  function itemCounts(field: string, allowed: string[]) {
    if (a[field] === undefined) return {};
    const values = rec(a[field]) ?? invalid(`${at}.analysis.${field} must be an object.`);
    const entries = Object.entries(values).map(([k, v]) => {
      if (!allowed.includes(k)) invalid(`${at}.analysis.${field} has an invalid item type.`);
      return [k, count(v, `${at}.analysis.${field}.${k}`)];
    });
    return { [field]: Object.fromEntries(entries) };
  }
  return {
    ...itemCounts('merchandiseCounts', ['kit', 'jersey', 'scarf', 'cap', 'flag', 'banner', 'logo', 'other']),
    ...itemCounts('brandAppearanceTypes', ['clothing', 'shoes', 'bag', 'accessory', 'logo', 'other']),
    people: count(a.people ?? 0, `${at}.analysis.people`),
    genders: { male: count(g.male ?? 0, `${at}.male`), female: count(g.female ?? 0, `${at}.female`) },
    ageGroups: byYear ? ageGroupsFromAges(byYear) : {
      children: count(ag.children ?? 0, `${at}.children`), teens: count(ag.teens ?? 0, `${at}.teens`),
      adults: count(ag.adults ?? 0, `${at}.adults`), seniors: count(ag.seniors ?? 0, `${at}.seniors`),
    },
    emotions,
    ...(byYear ? { ages: byYear } : {}),
    ...optionalCount('unidentified'),
    ...optionalCount('ageUnknown'),
    ...optionalCount('readerVersion'),
    ...(a.analysedAt !== undefined ? { analysedAt: isoDate(a.analysedAt, `${at}.analysis.analysedAt`) } : {}),
    ...itemCounts('smiling', ['yes', 'no', 'unknown']),
    ...itemCounts('safety', ['checked', 'flagged', 'nudity']),
    ...itemCounts('accessories', ['withCap', 'withoutCap', 'capUnknown', 'withGlasses', 'withoutGlasses', 'glassesUnknown']),
    ...(a.referenceMarks !== undefined ? { referenceMarks: names(a.referenceMarks, `${at}.analysis.referenceMarks`) } : {}),
    ...(a.countryMarks !== undefined ? { countryMarks: names(a.countryMarks, `${at}.analysis.countryMarks`) } : {}),
    brands: names(a.brands, `${at}.analysis.brands`),
    clubs: names(a.clubs, `${at}.analysis.clubs`),
  };
}

// The library's own file names: letters with accents, digits, spaces and brackets ("x (1).jpg"); never a / or a path
const PHOTO_ID = /^[\p{L}\p{M} ]{1,30}\/[\p{L}\p{M}\p{N}._() -]{1,160}$/u;

/**
 * Read a request: `photos` to place in this event and `remove`, the ids of photos that left it (their cluster was
 * decided again and moved them, or they wait for evidence). At least one of the two holds something.
 * With no event (null), the photos belong to the library only: not placed in an event yet, or placed in a fixture that
 * has no Messmass event. They still carry their hashtags, so a hashtag report finds them.
 */
export function parseDrivePhotos(body: unknown, eventIdFromPath: string | null): { messmassEventId: string | null; photos: DrivePhoto[]; remove: string[] } {
  const raw = rec(body) ?? invalid('A JSON object is required.');
  if (raw.contractVersion !== DRIVE_PHOTOS_CONTRACT) {
    throw Object.assign(new Error(`Expected ${DRIVE_PHOTOS_CONTRACT}.`), { status: 409, code: 'CONTRACT_MISMATCH' });
  }
  if ((raw.messmassEventId ?? null) !== eventIdFromPath) invalid(eventIdFromPath ? 'messmassEventId must match the path.' : 'messmassEventId must be null for library photos.');
  const rawRemove = raw.remove === undefined ? [] : raw.remove;
  if (!Array.isArray(rawRemove) || rawRemove.length > MAX_DRIVE_PHOTOS_PER_REQUEST || rawRemove.some((id) => typeof id !== 'string' || !PHOTO_ID.test(id))) {
    invalid(`remove must list at most ${MAX_DRIVE_PHOTOS_PER_REQUEST} photo ids (<sport>/<file>).`);
  }
  if (!Array.isArray(raw.photos) || raw.photos.length > MAX_DRIVE_PHOTOS_PER_REQUEST || (raw.photos.length === 0 && rawRemove.length === 0)) {
    invalid(`photos must hold up to ${MAX_DRIVE_PHOTOS_PER_REQUEST} photos, and a request must place or remove at least one.`);
  }
  const photos = (raw.photos as unknown[]).map((item, i) => {
    const at = `photos[${i}]`;
    const p = rec(item) ?? invalid(`${at} must be an object.`);
    const photoId = typeof p.photoId === 'string' ? p.photoId.trim() : '';
    if (!PHOTO_ID.test(photoId)) invalid(`${at}.photoId must be <sport>/<file>.`);
    const assignment = rec(p.assignment) ?? invalid(`${at}.assignment is required.`);
    const confidence = assignment.confidence;
    if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1)) invalid(`${at}.assignment.confidence must be 0 to 1.`);
    const method = typeof assignment.method === 'string' ? assignment.method.trim() : '';
    if (!/^[a-z_]{1,40}$/.test(method)) invalid(`${at}.assignment.method is required.`);
    const optIn = rec(p.optIn);
    if (!optIn || optIn.received !== true || !DRIVE_PHOTO_OPT_IN_BASES.includes(optIn.basis as DrivePhotoOptInBasis)) {
      invalid(`${at}.optIn must record the opt-in (received true, basis ${DRIVE_PHOTO_OPT_IN_BASES.join(' or ')}).`);
    }
    if (p.uploadDetails !== undefined && (!eventIdFromPath || optIn.basis !== 'messmass_upload_consent' ||
      assignment.method !== 'messmass_upload' || !photoId.startsWith('Upload/'))) invalid(`${at}.uploadDetails requires a consented event upload.`);
    return {
      ...(p.uploadDetails !== undefined ? { uploadDetails: parseUploadDetails(p.uploadDetails, at) } : {}),
      photoId,
      sport: photoId.split('/')[0],
      assignment: { confidence: Math.round((confidence as number) * 1000) / 1000, method },
      optIn: { received: true as const, basis: optIn.basis as DrivePhotoOptInBasis },
      analysis: analysis(p.analysis, at),
      hashtags: parsePhotoHashtags(p.hashtags, (message) => invalid(`${at}.${message}`)),
    };
  });
  return { messmassEventId: eventIdFromPath, photos, remove: [...new Set(rawRemove as string[])] };
}

/**
 * Store the photos under the event, or under no event (null) (a photo filed earlier elsewhere moves here: one photo, one
 * place) and drop the photos that left it. Only a photo still filed here is dropped, so a late request cannot remove a
 * photo that has since moved on.
 */
export async function storeDrivePhotos(
  db: Db,
  eventId: string | null,
  photos: DrivePhoto[],
  remove: string[] = [],
  now = new Date().toISOString(),
): Promise<{ stored: number; removed: number }> {
  if (eventId !== null && !ObjectId.isValid(eventId)) invalid('Invalid Messmass event id.');
  const event = eventId === null ? {} : await db.collection('projects').findOne({ _id: new ObjectId(eventId) }, { projection: { hashtags: 1, categorizedHashtags: 1 } });
  if (!event) throw Object.assign(new Error('Messmass event was not found.'), { status: 404, code: 'EVENT_NOT_FOUND' });
  const tagsOfEvent = eventHashtags(event);
  const collection = db.collection<Record<string, unknown> & { _id: string }>(DRIVE_PHOTOS_COLLECTION);
  await collection.createIndex({ eventId: 1 }, { name: 'drive_photos_by_event' });
  await collection.createIndex({ hashtags: 1 }, { name: 'drive_photos_by_hashtag' });
  const removed = remove.length ? (await collection.deleteMany({ _id: { $in: remove }, eventId })).deletedCount ?? 0 : 0;
  if (photos.length === 0) return { stored: 0, removed };
  await collection.bulkWrite(
    photos.map((photo) => ({
      updateOne: {
        filter: { _id: photo.photoId },
        update: { $set: { eventId, sport: photo.sport, assignment: photo.assignment, optIn: photo.optIn, analysis: photo.analysis, ...(photo.uploadDetails ? { uploadDetails: photo.uploadDetails } : {}), hashtags: withEventHashtags(photo.hashtags, tagsOfEvent), receivedAt: now } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  return { stored: photos.length, removed };
}
