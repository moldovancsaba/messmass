// Photos = safe + flagged + not checked (fanmass#216).
import { DRIVE_PHOTOS_CONTRACT, parseDrivePhotos } from '@/lib/fanmassDrivePhotos';
import { aggregatePhotos } from '@/lib/fanmassPhotoAnalyses';
import { readDriveSummary } from '@/lib/hashtagReport/measured';
import { summarizeUploadFindings } from '@/lib/uploadPhotoFindings';
import { driveFacet } from './helpers/driveFacet';

const eventId = '6b167d6a8780008f4934f516';
const photo = (n: number, safety?: Record<string, number>) => ({
  photoId: `Football/${n}.jpg`, assignment: { confidence: 1, method: 'drive' }, optIn: { received: true, basis: 'local_drive_policy' },
  analysis: { people: 0, brands: [], clubs: [], ...(safety ? { safety } : {}) },
});
const body = (photos: unknown[]) => ({ contractVersion: DRIVE_PHOTOS_CONTRACT, messmassEventId: eventId, photos });

it('stores and adds up the safety result of folder photos; a photo without one is not checked', () => {
  const { photos } = parseDrivePhotos(body([photo(1, { checked: 1, flagged: 0, nudity: 0 }), photo(2, { checked: 1, flagged: 1, nudity: 1 }), photo(3)]), eventId);
  const { drive } = readDriveSummary(driveFacet(photos.map((p) => ({ ...p, eventId }))));
  expect(drive.safety).toEqual({ checked: 2, flagged: 1, nudity: 1 });
  expect(drive.photos - (drive.safety?.checked ?? 0)).toBe(1);
});

it('rejects a safety key it does not know', () => {
  expect(() => parseDrivePhotos(body([photo(1, { weapons: 1 })]), eventId)).toThrow('invalid item type');
});

it('does not count an upload photo twice', () => {
  const row = { people: 0, personBoxes: 0, faceBoxes: 0, subjects: [], fashionNames: [], proven: [], moderation: { status: 'completed', flagged: true, flags: ['nudity'] } };
  expect(summarizeUploadFindings([{ ...row, safetyCounted: true }, row])).toMatchObject({ reviewed: 1, flagged: 1, flags: { nudity: 1 } });
});

it('keeps a flagged Camera photo in the severity table although the check does not grade it', () => {
  const photo = (flagged: boolean) => ({ summary: { moderation: { status: 'completed', flagged, severity: flagged ? 'unrated' : 'none', flags: flagged ? ['nudity'] : [] } } });
  expect(aggregatePhotos(eventId, [photo(true), photo(false)])).toMatchObject({
    moderationPhotosReviewed: 2, moderationFlaggedPhotos: 1, moderationSeverityCounts: { none: 1, unrated: 1 },
  });
});
