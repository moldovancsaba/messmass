// tests/partner-delete-in-use.test.ts
// WHAT: DELETE /api/partners refuses while events use the partner, and deletes only an unused one.
// WHY: Owner answer 785 (and "never delete without consent"): deleting a club that events use left them without a team, a logo and a style.
import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';

const id = '65a000000000000000000011';

function setup(usedBy: number) {
  const deleteOne = jest.fn(async () => ({ deletedCount: 1 }));
  const countDocuments = jest.fn(async () => usedBy);
  jest.doMock('@/lib/apiGuards', () => ({
    __esModule: true,
    requireSession: jest.fn(async () => null),
    requireAdmin: jest.fn(async () => null as NextResponse | null),
    requireSuperadmin: jest.fn(async () => null),
  }));
  jest.doMock('@/lib/mongodb', () => ({
    __esModule: true,
    default: Promise.resolve({ db: () => ({ collection: (name: string) => (name === 'projects' ? { countDocuments } : { deleteOne }) }) }),
  }));
  return { deleteOne, countDocuments };
}

async function callDelete() {
  const route = await import('@/app/api/partners/route');
  return route.DELETE(new NextRequest(`http://localhost/api/partners?partnerId=${id}`, { method: 'DELETE' }));
}

beforeEach(() => jest.resetModules());

describe('DELETE /api/partners', () => {
  it('refuses with 409 and deletes nothing while an event uses the partner', async () => {
    const { deleteOne, countDocuments } = setup(3);
    const res = await callDelete();
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.usedBy).toBe(3);
    expect(body.error).toContain('3 events');
    expect(deleteOne).not.toHaveBeenCalled();
    // text and ObjectId ids are both matched, in all five event fields
    const filter = (countDocuments.mock.calls[0] as unknown[])[0] as { $or: Array<Record<string, { $in: unknown[] }>> };
    expect(filter.$or).toHaveLength(5);
    expect(filter.$or[0].partner1.$in).toEqual([id, new ObjectId(id)]);
  });

  it('says "1 event" for one', async () => {
    setup(1);
    expect((await (await callDelete()).json()).error).toContain('1 event.');
  });

  it('deletes a partner no event uses', async () => {
    const { deleteOne } = setup(0);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(deleteOne).toHaveBeenCalledTimes(1);
  });
});
