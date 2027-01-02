// tests/flagged-photos.test.ts
// WHAT: The flagged photo list names every source and links only what can be opened (owner 754).

import { ObjectId } from 'mongodb';
import { listFlaggedPhotos } from '@/lib/flaggedPhotos';

const eventId = new ObjectId().toHexString();
const cameraEvent = new ObjectId().toHexString();
const cameraPhoto = new ObjectId().toHexString();

function fakeDb(filters: Record<string, unknown>[], photoId = cameraPhoto) {
  const rows: Record<string, unknown[]> = {
    fanmass_camera_photo_analyses: [{ eventId, cameraPhotoId: photoId, analyzedAt: '2026-12-10T10:00:00.000Z' }],
    fanmass_event_drive_photos: [
      { _id: 'Basketball/a.jpg', eventId: null, optIn: { basis: 'local_drive_policy' }, analysis: { analysedAt: '2026-12-10T11:00:00.000Z' } },
      { _id: 'Upload/IMG_1.jpg', eventId, optIn: { basis: 'messmass_upload_consent' }, analysis: {} },
    ],
    projects: [{ _id: new ObjectId(eventId), eventName: 'Final', externalRefs: { camera: { mongoId: cameraEvent } } }],
  };
  return {
    collection: (name: string) => ({
      find: (filter: Record<string, unknown>) => {
        filters.push(filter);
        const cursor = { limit: () => cursor, toArray: async () => rows[name] };
        return cursor;
      },
    }),
  } as never;
}

describe('listFlaggedPhotos', () => {
  it('lists events first, links a Camera photo to its review page and names the others by file', async () => {
    const photos = await listFlaggedPhotos(fakeDb([]), 'https://camera.example/');
    expect(photos.map((p) => [p.source, p.eventName, p.photo])).toEqual([
      ['Camera', 'Final', cameraPhoto],
      ['Upload', 'Final', 'IMG_1.jpg'],
      ['Folder', null, 'Basketball/a.jpg'],
    ]);
    expect(photos[0].viewUrl).toBe(`https://camera.example/admin/events/${cameraEvent}/analysis/fanmass/review?photo=${cameraPhoto}`);
    expect(photos.slice(1).map((p) => p.viewUrl)).toEqual([null, null]);
  });

  it('links only an id Camera can open; an imported photo with a file name as id gets no link', async () => {
    // Camera's page is /admin/events/[id]/analysis/fanmass/review?photo=, both values are Camera's own 24-digit ids.
    const [photo] = await listFlaggedPhotos(fakeDb([], 'img_0001'), 'https://camera.example');
    expect(photo).toMatchObject({ source: 'Camera', photo: 'img_0001', viewUrl: null });
  });

  it('asks both sources for one event only when an event is given', async () => {
    const filters: Record<string, unknown>[] = [];
    await listFlaggedPhotos(fakeDb(filters), 'https://camera.example', [eventId]);
    expect(filters[0]).toMatchObject({ eventId: { $in: [eventId] }, 'summary.moderation.flagged': true });
    expect(filters[1]).toEqual({ eventId: { $in: [eventId] }, 'analysis.safety.flagged': 1 });
  });
});
