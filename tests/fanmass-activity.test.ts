// WHAT: The Fanmass block of an event: what it counts, how a request reads, and one pending request per event.

let pending: Array<Record<string, unknown>> = [];
jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({
  __esModule: true,
  getDb: async () => ({ collection: () => ({ createIndex: async () => '', find: () => ({ toArray: async () => pending }) }) }),
}));
jest.mock('@/lib/apiClient', () => ({ __esModule: true, apiPost: jest.fn(), apiRequest: jest.fn() }));

import type { Db } from 'mongodb';
import { fanmassActivity } from '@/lib/fanmassActivity';
import { findPendingDuplicate } from '@/lib/fanmassCommands';
import { requestState } from '@/components/FanmassActivity';

const row = { _id: 'upload', photos: 5, analysed: 4, newPeopleCount: 2, sinceRequest: 2, lastAnalysedAt: '2026-12-10T12:00:00Z' };
const db = (command: Record<string, unknown> | null) => ({ collection: (name: string) => ({
  find: () => ({ sort: () => ({ limit: () => ({ next: async () => command }) }) }),
  aggregate: () => ({ toArray: async () => (name === 'fanmass_event_drive_photos' ? [row] : []) }),
}) }) as unknown as Db;

describe('Fanmass activity of an event', () => {
  it('reads the sources and follows a request to its end', async () => {
    const none = await fanmassActivity(db(null), 'ev');
    expect(none.request).toBeNull();
    expect(none.sources).toEqual([{ source: 'upload', photos: 5, analysed: 4, newPeopleCount: 2, sinceRequest: 2, lastAnalysedAt: '2026-12-10T12:00:00Z' }]);
    expect(requestState(none)).toBeNull();

    const command = { requestedAt: '2026-12-10T11:00:00Z', status: 'pending' };
    expect(requestState(await fanmassActivity(db(command), 'ev'))).toMatchObject({ open: true, text: expect.stringContaining('Waiting for Fanmass') });
    const accepted = { ...command, status: 'applied', ackResult: { uploadPhotos: 5, folderPhotos: 0, cameraPhotos: 0 } };
    expect(requestState(await fanmassActivity(db(accepted), 'ev'))).toMatchObject({ open: true, text: expect.stringContaining('2 of 5') });
    expect(requestState(await fanmassActivity(db({ ...accepted, ackResult: { uploadPhotos: 2 } }), 'ev'))).toMatchObject({ open: false, text: expect.stringContaining('Done') });
  });

  it('refuses a second pending request for the same event only', async () => {
    pending = [{ commandId: 'c1', type: 'event.reanalyse', status: 'pending', payload: { messmassEventId: 'a' } }];
    expect(await findPendingDuplicate('event.reanalyse', { messmassEventId: 'a' })).toMatchObject({ commandId: 'c1' });
    expect(await findPendingDuplicate('event.reanalyse', { messmassEventId: 'b' })).toBeNull();
  });
});
