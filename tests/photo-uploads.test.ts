// tests/photo-uploads.test.ts
// WHAT: The photo-zip upload routes (admin side and fanmass side) against the contract in
//     /Users/Shared/Projects/_specs/photo-upload-zip.md.
// WHY: The consent tick is the legal basis for analysing these photos (owner answer 675),
//     a wrong part length would corrupt the zip fanmass rebuilds, and the status route
//     is the one place fanmass writes into messmass for this flow: it must not reach any
//     field beyond status, fanmass.* and updatedAt.
// HOW: A small in-memory fake of the Mongo calls lib/photoUploads.ts issues, a fake
//     admin session, and a mocked fetch standing in for the Cloudflare R2 REST API. No
//     database, no network.

let currentUser: Record<string, unknown> | null = null;

jest.mock('@/lib/auth', () => ({
  __esModule: true,
  getAdminUser: jest.fn(async () => currentUser),
}));
jest.mock('@/lib/config', () => ({
  __esModule: true,
  default: { dbName: 'test', fanmassIntegrationToken: 'secret-token' },
}));

jest.mock('@/lib/mongodb', () => {
  const store: Record<string, Record<string, any>[]> = {};

  function get(doc: any, key: string): any {
    return key.split('.').reduce((value, part) => (value == null ? undefined : value[part]), doc);
  }
  function matches(doc: any, filter: any): boolean {
    return Object.entries(filter).every(([key, cond]) => {
      const value = get(doc, key);
      if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond as any)._bsontype) {
        return Object.entries(cond as Record<string, any>).every(([op, operand]) => {
          if (op === '$in') {
            return operand.some((o: any) => String(o) === String(value));
          }
          throw new Error(`unsupported operator in test fake: ${op}`);
        });
      }
      return String(value) === String(cond);
    });
  }
  function setPath(doc: any, key: string, value: unknown) {
    const parts = key.split('.');
    let target = doc;
    for (const part of parts.slice(0, -1)) {
      if (target[part] == null || typeof target[part] !== 'object') target[part] = {};
      target = target[part];
    }
    target[parts[parts.length - 1]] = value;
  }
  function apply(doc: any, update: any) {
    for (const [key, value] of Object.entries(update.$set || {})) setPath(doc, key, value);
    for (const [key, value] of Object.entries(update.$addToSet || {})) {
      const list = (doc[key] ||= []);
      if (!list.includes(value)) list.push(value);
    }
  }
  function cursor(rows: any[]) {
    let out = [...rows];
    const api = {
      sort(spec: Record<string, 1 | -1>) {
        const [[key, dir]] = Object.entries(spec);
        out.sort((a, b) => (String(get(a, key)) < String(get(b, key)) ? -dir : String(get(a, key)) > String(get(b, key)) ? dir : 0));
        return api;
      },
      limit(n: number) {
        out = out.slice(0, n);
        return api;
      },
      toArray: async () => out,
    };
    return api;
  }
  const updates: Array<{ collection: string; update: any }> = [];
  function collection(name: string) {
    const docs = (store[name] ||= []);
    return {
      createIndex: async () => 'ok',
      insertOne: async (doc: any) => {
        docs.push({ _id: `id_${docs.length}`, ...doc });
        return { insertedId: `id_${docs.length}` };
      },
      findOne: async (filter: any) => docs.find((d) => matches(d, filter)) || null,
      find: (filter: any) => cursor(docs.filter((d) => matches(d, filter))),
      findOneAndUpdate: async (filter: any, update: any) => {
        updates.push({ collection: name, update });
        const doc = docs.find((d) => matches(d, filter));
        if (!doc) return null;
        apply(doc, update);
        return doc;
      },
      updateOne: async (filter: any, update: any) => {
        updates.push({ collection: name, update });
        const doc = docs.find((d) => matches(d, filter));
        if (doc) apply(doc, update);
        return { matchedCount: doc ? 1 : 0, modifiedCount: doc ? 1 : 0 };
      },
    };
  }
  return {
    __esModule: true,
    default: Promise.resolve({ db: () => ({ collection }) }),
    __store: store,
    __updates: updates,
  };
});

import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';
import { GET as listForEvent, POST as startUpload } from '@/app/api/photo-uploads/route';
import { PUT as putPart } from '@/app/api/photo-uploads/[uploadId]/parts/[index]/route';
import { POST as cancelRoute } from '@/app/api/photo-uploads/[uploadId]/cancel/route';
import { GET as listForFanmass } from '@/app/api/integrations/fanmass/photo-uploads/route';
import { GET as getPart } from '@/app/api/integrations/fanmass/photo-uploads/[uploadId]/parts/[index]/route';
import { POST as postStatus } from '@/app/api/integrations/fanmass/photo-uploads/[uploadId]/status/route';
import { PART_SIZE, expectedPartLength, partCountFor } from '@/lib/photoUploads';
import { uploadPartKey } from '@/lib/photoUploadStorage';

const { __store: store, __updates: updates } = jest.requireMock('@/lib/mongodb') as {
  __store: Record<string, Record<string, any>[]>;
  __updates: Array<{ collection: string; update: any }>;
};

const ADMIN = { id: 'u1', email: 'admin@example.com', name: 'Admin', role: 'admin', permissions: [] };
const EVENT_ID = new ObjectId().toString();
const PARTNER_ID = new ObjectId().toString();
const r2Objects = new Map<string, Buffer>();
const fetchMock = jest.fn();

function adminPost(body: unknown) {
  return startUpload(new NextRequest('http://localhost/api/photo-uploads', { method: 'POST', body: JSON.stringify(body) }));
}
function sendPart(uploadId: string, index: number | string, bytes: Buffer) {
  return putPart(
    new NextRequest(`http://localhost/api/photo-uploads/${uploadId}/parts/${index}`, {
      method: 'PUT',
      body: new Uint8Array(bytes),
      headers: { 'content-type': 'application/octet-stream' },
    }),
    { params: Promise.resolve({ uploadId, index: String(index) }) }
  );
}
const auth = { authorization: 'Bearer secret-token' };

beforeAll(() => {
  process.env.MESSMASS_R2_ACCOUNT_ID = 'a'.repeat(32);
  process.env.CLOUDFLARE_R2_API_TOKEN = 'test-token';
  process.env.MESSMASS_R2_UPLOADS_BUCKET = 'messmass-photo-uploads';
  global.fetch = fetchMock as unknown as typeof fetch;
});

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  updates.length = 0;
  r2Objects.clear();
  currentUser = ADMIN;
  store.projects = [{ _id: new ObjectId(EVENT_ID), eventName: 'Final', partner1Id: new ObjectId(PARTNER_ID) }];
  store.partners = [{ _id: new ObjectId(PARTNER_ID), name: 'Home Club' }];
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const key = decodeURIComponent(url.split('/objects/')[1]);
    if (init.method === 'PUT') {
      const bytes = Buffer.from(init.body as Uint8Array);
      r2Objects.set(key, bytes);
      return new Response(JSON.stringify({ success: true, result: { key, size: bytes.length } }), { status: 200 });
    }
    const bytes = r2Objects.get(key);
    return bytes ? new Response(new Uint8Array(bytes), { status: 200 }) : new Response('not found', { status: 404 });
  });
});

async function startOk(sizeBytes: number) {
  const res = await adminPost({ projectId: EVENT_ID, fileName: 'photos.zip', sizeBytes, consent: true, approval: 'approved' });
  expect(res.status).toBe(201);
  return res.json() as Promise<{ uploadId: string; partSize: number; partCount: number }>;
}

describe('POST /api/photo-uploads', () => {
  it('refuses an anonymous caller with 401 and a non-admin with 403', async () => {
    currentUser = null;
    expect((await adminPost({ projectId: EVENT_ID, fileName: 'a.zip', sizeBytes: 10, consent: true })).status).toBe(401);
    currentUser = { ...ADMIN, role: 'user' };
    expect((await adminPost({ projectId: EVENT_ID, fileName: 'a.zip', sizeBytes: 10, consent: true })).status).toBe(403);
    expect(store.photo_uploads ?? []).toHaveLength(0);
  });

  it('refuses an upload without the consent tick (400) and stores nothing', async () => {
    for (const consent of [undefined, false, 'true', 1]) {
      const res = await adminPost({ projectId: EVENT_ID, fileName: 'a.zip', sizeBytes: 10, consent });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('CONSENT_REQUIRED');
    }
    expect(store.photo_uploads ?? []).toHaveLength(0);
  });

  it('refuses an upload without the approved / declined choice (400) and stores the choice', async () => {
    for (const approval of [undefined, '', 'maybe']) {
      const res = await adminPost({ projectId: EVENT_ID, fileName: 'a.zip', sizeBytes: 10, consent: true, approval });
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('APPROVAL_REQUIRED');
    }
    expect(store.photo_uploads ?? []).toHaveLength(0);
    const res = await adminPost({ projectId: EVENT_ID, fileName: 'declined.zip', sizeBytes: 10, consent: true, approval: 'declined' });
    expect(res.status).toBe(201);
    expect(store.photo_uploads[0].approval).toBe('declined');
  });

  it('refuses a non-zip name, a bad size and an unknown event with 400', async () => {
    expect((await adminPost({ projectId: EVENT_ID, fileName: 'a.jpg', sizeBytes: 10, consent: true, approval: 'approved' })).status).toBe(400);
    expect((await adminPost({ projectId: EVENT_ID, fileName: 'a.zip', sizeBytes: 0, consent: true, approval: 'approved' })).status).toBe(400);
    expect((await adminPost({ projectId: EVENT_ID, fileName: 'a.zip', sizeBytes: 2_147_483_649, consent: true, approval: 'approved' })).status).toBe(400);
    expect((await adminPost({ projectId: new ObjectId().toString(), fileName: 'a.zip', sizeBytes: 10, consent: true, approval: 'approved' })).status).toBe(400);
  });

  it('starts an upload and stores the consent with who ticked it', async () => {
    const started = await startOk(PART_SIZE * 2 + 5);
    expect(started).toMatchObject({ partSize: 4_000_000, partCount: 3 });
    expect(started.uploadId).toMatch(/^[0-9a-f-]{36}$/);
    const doc = store.photo_uploads[0];
    expect(doc).toMatchObject({
      projectId: EVENT_ID,
      fileName: 'photos.zip',
      status: 'uploading',
      partsReceived: [],
      consent: { agreed: true, byUserId: 'u1', byEmail: 'admin@example.com' },
      createdBy: { id: 'u1', email: 'admin@example.com' },
    });
  });
});

describe('PUT /api/photo-uploads/<uploadId>/parts/<index>', () => {
  it('needs an admin session', async () => {
    const { uploadId } = await startOk(10);
    currentUser = null;
    expect((await sendPart(uploadId, 0, Buffer.alloc(10))).status).toBe(401);
  });

  it('refuses a part of the wrong length with 400 and stores nothing', async () => {
    const { uploadId } = await startOk(PART_SIZE + 7);
    expect((await sendPart(uploadId, 0, Buffer.alloc(PART_SIZE - 1))).status).toBe(400);
    expect((await sendPart(uploadId, 1, Buffer.alloc(8))).status).toBe(400);
    expect((await sendPart(uploadId, 2, Buffer.alloc(7))).status).toBe(400);
    expect(r2Objects.size).toBe(0);
    expect(store.photo_uploads[0].partsReceived).toEqual([]);
  });

  it('stores each part in R2 and the last part sets the upload ready', async () => {
    const { uploadId } = await startOk(PART_SIZE + 7);
    const first = await (await sendPart(uploadId, 0, Buffer.alloc(PART_SIZE, 1))).json();
    expect(first).toEqual({ success: true, received: 1, partCount: 2, status: 'uploading' });
    // A retried part counts once.
    await sendPart(uploadId, 0, Buffer.alloc(PART_SIZE, 1));
    const last = await (await sendPart(uploadId, 1, Buffer.alloc(7, 2))).json();
    expect(last).toEqual({ success: true, received: 2, partCount: 2, status: 'ready' });
    expect(store.photo_uploads[0].status).toBe('ready');
    expect(typeof store.photo_uploads[0].readyAt).toBe('string');
    expect(r2Objects.get(uploadPartKey(uploadId, 1))).toEqual(Buffer.alloc(7, 2));
    expect([...r2Objects.keys()].sort()).toEqual([`uploads/${uploadId}/part-00000`, `uploads/${uploadId}/part-00001`]);
    // No more parts once it is complete.
    expect((await sendPart(uploadId, 1, Buffer.alloc(7, 2))).status).toBe(409);
  });

  it('does not count a part that R2 did not confirm', async () => {
    const { uploadId } = await startOk(10);
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    expect((await sendPart(uploadId, 0, Buffer.alloc(10))).status).toBe(502);
    expect(store.photo_uploads[0].partsReceived).toEqual([]);
  });
});

function cancel(uploadId: string) {
  return cancelRoute(new NextRequest(`http://localhost/api/photo-uploads/${uploadId}/cancel`, { method: 'POST' }), {
    params: Promise.resolve({ uploadId }),
  });
}

describe('POST /api/photo-uploads/<uploadId>/cancel', () => {
  it('needs an admin session', async () => {
    const { uploadId } = await startOk(10);
    currentUser = null;
    expect((await cancel(uploadId)).status).toBe(401);
    currentUser = { ...ADMIN, role: 'user' };
    expect((await cancel(uploadId)).status).toBe(403);
    expect(store.photo_uploads[0].status).toBe('uploading');
  });

  it('cancels an upload that is still uploading; later parts are refused and fanmass never lists it', async () => {
    const { uploadId } = await startOk(PART_SIZE + 7);
    await sendPart(uploadId, 0, Buffer.alloc(PART_SIZE, 1));
    const res = await cancel(uploadId);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, status: 'cancelled' });
    expect(store.photo_uploads[0]).toMatchObject({ status: 'cancelled', cancelledBy: { id: 'u1', email: 'admin@example.com' } });
    const late = await sendPart(uploadId, 1, Buffer.alloc(7, 2));
    expect(late.status).toBe(409);
    expect((await late.json()).code).toBe('UPLOAD_CANCELLED');
    expect(store.photo_uploads[0].status).toBe('cancelled');
    const listed = await (await listForFanmass(new NextRequest('http://localhost/api/integrations/fanmass/photo-uploads', { headers: auth }))).json();
    expect(listed.uploads).toEqual([]);
    // Nothing was deleted: the part already sent is still stored.
    expect(r2Objects.has(uploadPartKey(uploadId, 0))).toBe(true);
  });

  it('refuses to cancel a complete upload (409) or an unknown one (404)', async () => {
    const { uploadId } = await startOk(10);
    await sendPart(uploadId, 0, Buffer.alloc(10));
    expect((await cancel(uploadId)).status).toBe(409);
    expect(store.photo_uploads[0].status).toBe('ready');
    expect((await cancel('00000000-0000-4000-8000-000000000000')).status).toBe(404);
  });
});

describe('GET /api/photo-uploads', () => {
  it('lists the event uploads newest first for an admin only', async () => {
    await startOk(10);
    await startOk(20);
    const body = await (await listForEvent(new NextRequest(`http://localhost/api/photo-uploads?projectId=${EVENT_ID}`))).json();
    expect(body.success).toBe(true);
    expect(body.uploads).toHaveLength(2);
    currentUser = null;
    expect((await listForEvent(new NextRequest(`http://localhost/api/photo-uploads?projectId=${EVENT_ID}`))).status).toBe(401);
  });
});

describe('fanmass integration routes', () => {
  it('refuse a caller without the integration key with 401', async () => {
    const { uploadId } = await startOk(10);
    expect((await listForFanmass(new NextRequest('http://localhost/api/integrations/fanmass/photo-uploads'))).status).toBe(401);
    expect(
      (await getPart(new NextRequest(`http://localhost/x`, { headers: { authorization: 'Bearer wrong' } }), {
        params: Promise.resolve({ uploadId, index: '0' }),
      })).status
    ).toBe(401);
    expect(
      (await postStatus(new NextRequest('http://localhost/x', { method: 'POST', body: '{}' }), {
        params: Promise.resolve({ uploadId }),
      })).status
    ).toBe(401);
  });

  it('list ready uploads with the event described like a drive-folders row, and serve the parts', async () => {
    const { uploadId } = await startOk(PART_SIZE + 3);
    await startOk(10); // still uploading: not listed
    await sendPart(uploadId, 0, Buffer.alloc(PART_SIZE, 9));
    await sendPart(uploadId, 1, Buffer.from([1, 2, 3]));

    const body = await (await listForFanmass(new NextRequest('http://localhost/x', { headers: auth }))).json();
    expect(body).toEqual({
      success: true,
      uploads: [
        {
          uploadId,
          fileName: 'photos.zip',
          sizeBytes: PART_SIZE + 3,
          partSize: PART_SIZE,
          partCount: 2,
          consent: expect.objectContaining({ agreed: true, byUserId: 'u1' }),
          eventId: EVENT_ID,
          eventName: 'Final',
          partnerIds: [PARTNER_ID],
          partnerNames: ['Home Club'],
        },
      ],
    });

    const part = await getPart(new NextRequest('http://localhost/x', { headers: auth }), {
      params: Promise.resolve({ uploadId, index: '1' }),
    });
    expect(part.status).toBe(200);
    expect(part.headers.get('content-type')).toBe('application/octet-stream');
    expect(Buffer.from(await part.arrayBuffer())).toEqual(Buffer.from([1, 2, 3]));
  });

  it('the status route sets only status, fanmass.* and updatedAt', async () => {
    const { uploadId } = await startOk(10);
    await sendPart(uploadId, 0, Buffer.alloc(10));
    const before = JSON.parse(JSON.stringify(store.photo_uploads[0]));
    updates.length = 0;

    const res = await postStatus(
      new NextRequest('http://localhost/x', {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({
          status: 'transferred',
          fanmass: { status: 'received', photoCount: 12, analysedCount: 0, skippedCount: 2, logoScansCurrent: 3, ageReviewPending: 4, resultDeliveryPending: 1, recoveredAgeBands: 2, extra: 'no' },
          projectId: 'other',
          consent: { agreed: false },
          partsReceived: [],
          fileName: 'evil.zip',
        }),
      }),
      { params: Promise.resolve({ uploadId }) }
    );
    expect(res.status).toBe(200);
    expect(updates).toHaveLength(1);
    const keys = Object.keys(updates[0].update).sort();
    expect(keys).toEqual(['$set']);
    expect(Object.keys(updates[0].update.$set).sort()).toEqual(
      ['fanmass.logoScansCurrent', 'fanmass.ageReviewPending', 'fanmass.resultDeliveryPending', 'fanmass.recoveredAgeBands', 'fanmass.analysedCount', 'fanmass.photoCount', 'fanmass.skippedCount', 'fanmass.status', 'fanmass.updatedAt', 'status', 'updatedAt'].sort()
    );
    const after = store.photo_uploads[0];
    expect(after.status).toBe('transferred');
    expect(after.fanmass).toMatchObject({ status: 'received', photoCount: 12, analysedCount: 0, skippedCount: 2 });
    for (const field of ['projectId', 'consent', 'partsReceived', 'fileName', 'sizeBytes', 'createdBy', 'readyAt']) {
      expect(after[field]).toEqual(before[field]);
    }
  });

  it('accepts transferred only from ready', async () => {
    const { uploadId } = await startOk(10); // still uploading
    const res = await postStatus(
      new NextRequest('http://localhost/x', { method: 'POST', headers: auth, body: JSON.stringify({ status: 'transferred', fanmass: { status: 'received' } }) }),
      { params: Promise.resolve({ uploadId }) }
    );
    expect(res.status).toBe(409);
    expect(store.photo_uploads[0].status).toBe('uploading');
  });

  it('refuses an unknown status or a missing fanmass report with 400', async () => {
    const { uploadId } = await startOk(10);
    await sendPart(uploadId, 0, Buffer.alloc(10));
    for (const body of [{ status: 'ready', fanmass: { status: 'received' } }, { status: 'failed' }, { fanmass: { status: 'nope' } }, { fanmass: { status: 'done', photoCount: -1 } }]) {
      const res = await postStatus(
        new NextRequest('http://localhost/x', { method: 'POST', headers: auth, body: JSON.stringify(body) }),
        { params: Promise.resolve({ uploadId }) }
      );
      expect(res.status).toBe(400);
    }
    expect(store.photo_uploads[0].status).toBe('ready');
  });
});

describe('part arithmetic', () => {
  it('splits a size into 4,000,000-byte parts with a shorter last part', () => {
    expect(partCountFor(1)).toBe(1);
    expect(partCountFor(PART_SIZE)).toBe(1);
    expect(partCountFor(PART_SIZE + 1)).toBe(2);
    expect(partCountFor(2_147_483_648)).toBe(537);
    const upload = { sizeBytes: PART_SIZE * 2 + 5, partSize: PART_SIZE, partCount: 3 };
    expect([0, 1, 2].map((i) => expectedPartLength(upload, i))).toEqual([PART_SIZE, PART_SIZE, 5]);
  });
});
