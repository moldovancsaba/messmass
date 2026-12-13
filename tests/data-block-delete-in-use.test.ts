// tests/data-block-delete-in-use.test.ts
// WHAT: DELETE /api/data-blocks refuses while a report template lists the block.
// WHY: Audit RE-014 and "never delete without consent": the delete checked nothing, so a template lost a part of its reports.
import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';

const id = '65a0000000000000000000a1';

function setup(templates: Array<{ _id: ObjectId; name: string }>) {
  const deleteOne = jest.fn(async () => ({ deletedCount: 1 }));
  const find = jest.fn(() => ({ toArray: async () => templates }));
  jest.doMock('@/lib/apiGuards', () => ({ __esModule: true, requireAdmin: jest.fn(async () => null as NextResponse | null), requireSession: jest.fn(async () => null) }));
  jest.doMock('@/lib/mongodb', () => ({
    __esModule: true,
    default: Promise.resolve({ db: () => ({ collection: (name: string) => (name === 'report_templates' ? { find } : { deleteOne }) }) }),
  }));
  return { deleteOne, find };
}

async function callDelete() {
  const route = await import('@/app/api/data-blocks/route');
  return route.DELETE(new NextRequest(`http://localhost/api/data-blocks?id=${id}`, { method: 'DELETE' }));
}

beforeEach(() => jest.resetModules());

describe('DELETE /api/data-blocks', () => {
  it('refuses with 409 and names the templates, deleting nothing', async () => {
    const { deleteOne, find } = setup([{ _id: new ObjectId(), name: 'Seyu Data Dashboard' }, { _id: new ObjectId(), name: 'Default' }]);
    const res = await callDelete();
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('2 report templates (Seyu Data Dashboard, Default)');
    expect(deleteOne).not.toHaveBeenCalled();
    const filter = (find.mock.calls[0] as unknown[])[0] as Record<string, { $in: unknown[] }>;
    expect(filter['dataBlocks.blockId'].$in).toHaveLength(2); // text and ObjectId
  });

  it('deletes a block no template lists', async () => {
    const { deleteOne } = setup([]);
    expect((await callDelete()).status).toBe(200);
    expect(deleteOne).toHaveBeenCalledTimes(1);
  });
});
