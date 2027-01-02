/** @jest-environment node */
// The organization editor: who may open and save it, and that a save writes only what it names.
import { NextRequest } from 'next/server';
import { ObjectId } from 'mongodb';

const ID = 'a'.repeat(24);
const VARIANT = 'b'.repeat(24);
const stored = {
  _id: new ObjectId(ID), name: 'Org', slug: 'org', metadata: {
    emoji: 'x', logoUrl: 'https://img.example.test/a.png', reportTemplateId: 't1', reportId: 't1', federationId: 'keep',
    stats: { reportText1: 'one', reportText2: 'two' },
  },
};
const updateOne = jest.fn();
let user: unknown = null;
let passwordOn: string[] = [];
let grants: string[] = [];
const updateReportVariant = jest.fn(async (..._args: unknown[]) => ({ _id: VARIANT, slug: 'v', statsOverrides: {} }));

jest.mock('@/lib/db', () => ({ getDb: async () => ({ collection: () => ({ findOne: async () => stored, updateOne }) }) }));
jest.mock('@/lib/mongoose-v3', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/models/v3/Organization', () => ({ __esModule: true, default: {} }));
jest.mock('@/lib/auth', () => ({ getAdminUser: async () => user }));
jest.mock('@/lib/pageAccess', () => ({
  isPageProtected: async (_type: string, key: string) => passwordOn.includes(key),
  hasPageAccess: async (_type: string, key: string) => grants.includes(key),
}));
jest.mock('@/lib/reportVariants', () => ({
  listReportVariants: async () => ({ variants: [{ _id: VARIANT, slug: 'v' }] }),
  resolveReportVariant: jest.fn(),
  updateReportVariant: (...args: unknown[]) => updateReportVariant(...args),
}));

import { GET, PUT } from '@/app/api/organizations/edit/[id]/route';

const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const put = (metadata: unknown, query = '', id = ID) =>
  PUT(new NextRequest(`https://messmass.example.test/api/organizations/edit/${id}${query}`, { method: 'PUT', body: JSON.stringify({ metadata }) }), params(id));

describe('organization editor', () => {
  beforeEach(() => {
    updateOne.mockClear();
    updateReportVariant.mockClear();
    user = { role: 'admin' };
    passwordOn = [];
    grants = [];
  });

  it('without a password asks for a sign-in, by id and by public report address', async () => {
    user = null;
    grants = [ID]; // a grant without a password behind it proves nothing
    for (const id of [ID, 'org']) {
      const answer = await put({ emoji: 'y' }, '', id);
      expect(answer.status).toBe(401);
      expect((await answer.json()).code).toBe('SIGN_IN_REQUIRED');
      expect((await GET(new NextRequest('https://messmass.example.test/x'), params(id))).status).toBe(401);
    }
    user = { role: 'user', organizationIds: ['c'.repeat(24)] };
    expect((await put({ emoji: 'y' })).status).toBe(401);
    expect(updateOne).not.toHaveBeenCalled();
  });

  it("lets in an account of the organization and the password's grant", async () => {
    user = { role: 'user', organizationIds: [ID] };
    expect((await put({ emoji: 'y' })).status).toBe(200);
    user = null;
    passwordOn = [ID];
    const refused = await put({ emoji: 'y' });
    expect((await refused.json()).code).toBe('PAGE_PASSWORD_REQUIRED');
    grants = [ID];
    expect((await put({ emoji: 'y' })).status).toBe(200);
    expect((await put({ stats: { reportText1: 'old' } })).status).toBe(409);
  });

  it('writes only what the save names and keeps the rest', async () => {
    await put({ emoji: null, reportTemplateId: 't2', federationId: 'other', statsChanges: { reportText1: 'new' }, statsRemoved: ['reportText2'] });
    const update = updateOne.mock.calls[0][1];
    expect({ ...update.$set, updatedAt: undefined }).toEqual({
      'metadata.reportTemplateId': 't2', 'metadata.reportId': 't2', 'metadata.stats.reportText1': 'new', updatedAt: undefined,
    });
    expect(update.$unset).toEqual({ 'metadata.emoji': '', 'metadata.stats.reportText2': '' });
  });

  it("an older tab's whole content from an administrator removes nothing", async () => {
    await put({ emoji: 'x', stats: { reportText1: 'new' } });
    const update = updateOne.mock.calls[0][1];
    expect(update.$set['metadata.stats.reportText1']).toBe('new');
    expect(update.$unset).toBeUndefined();
  });

  it('a variant gets its changes value by value', async () => {
    expect((await put({ logoUrl: null, clickerSetId: 'c1', statsChanges: { reportText1: 'v' } }, '?variant=v')).status).toBe(200);
    expect(updateReportVariant.mock.calls[0].slice(1)).toEqual([
      VARIANT, { logoUrl: null }, { statsOverridesChanges: { changes: { reportText1: 'v' }, removed: [] } },
    ]);
    expect(updateOne).not.toHaveBeenCalled();
  });
});
