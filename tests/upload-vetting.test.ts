// tests/upload-vetting.test.ts
// WHAT: loadUploadVetting, the per-event figures the interactive report takes from photo-zip uploads.
// WHY: Owner answers 680 and 681 (2026-12-03): the photo-vetting rate of an event with uploaded approved / declined zips
//     comes from those photos, and the image total counts every uploaded photo, not only those Fanmass already sent back.

jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn() }));

import { loadUploadVetting } from '@/lib/photoUploads';

const EVENT = '6b0ee89d06a14f66c40e332d';

function fakeDb(uploads: any[], delivered: any[]) {
  return {
    collection: (name: string) => ({
      find: (filter: any) => ({
        toArray: async () => uploads.filter((u) => filter.projectId.$in.includes(u.projectId) && u.status === filter.status),
      }),
      aggregate: () => ({ toArray: async () => (name === 'fanmass_event_drive_photos' ? delivered : []) }),
    }),
  } as any;
}

describe('loadUploadVetting', () => {
  it('splits the taken-in photos by the uploader\'s approval and counts those already sent back', async () => {
    const db = fakeDb(
      [
        { projectId: EVENT, status: 'transferred', approval: 'declined', fanmass: { photoCount: 61 } },
        { projectId: EVENT, status: 'transferred', approval: 'approved', fanmass: { photoCount: 432 } },
        { projectId: EVENT, status: 'cancelled', approval: 'approved', fanmass: {} }, // not taken in: left out
      ],
      [{ _id: EVENT, n: 109 }],
    );
    const v = (await loadUploadVetting(db, [EVENT])).get(EVENT);
    expect(v).toEqual({ approved: 432, declined: 61, photos: 493, delivered: 109 });
    expect(Math.round((v!.approved / (v!.approved + v!.declined)) * 1000) / 10).toBe(87.6);
  });

  it('leaves an upload without an approval out of the vetting figures but in the photo total', async () => {
    const db = fakeDb([{ projectId: EVENT, status: 'transferred', fanmass: { photoCount: 10 } }], []);
    expect((await loadUploadVetting(db, [EVENT])).get(EVENT)).toEqual({ approved: 0, declined: 0, photos: 10, delivered: 0 });
  });

  it('reads nothing for no events', async () => {
    expect((await loadUploadVetting(fakeDb([], []), ['not-an-id'])).size).toBe(0);
  });
});
