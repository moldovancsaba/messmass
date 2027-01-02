import { NextRequest } from 'next/server';
import { getAdminUser } from '@/lib/auth';
import { generateSessionToken } from '@/lib/sessionTokens';
import { DELETE } from '@/app/api/admin/login/route';

const revoked = new Map<string, unknown>();
let failing = false;
const collection = {
  findOne: async ({ _id }: { _id: string }) => (revoked.has(_id) ? { _id } : null),
  updateOne: async ({ _id }: { _id: string }, { $setOnInsert }: { $setOnInsert: unknown }) => {
    if (failing) throw new Error('database down');
    if (!revoked.has(_id)) revoked.set(_id, $setOnInsert);
  },
  createIndex: jest.fn(),
};
jest.mock('@/lib/db', () => ({ __esModule: true, default: async () => ({ collection: () => collection }) }));
jest.mock('@/lib/users', () => ({ findUserById: async (id: string) => ({ _id: id, role: 'admin', name: 'A', email: 'a@example.test' }) }));
let cookie = '';
jest.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (name === 'admin-session' && cookie ? { value: cookie } : undefined), delete: () => undefined }),
}));

const session = (id: string) => generateSessionToken({ token: id, userId: 'u1', role: 'admin', expiresAt: new Date().toISOString() });
const signOut = () => DELETE(new NextRequest('http://localhost/api/admin/login', { method: 'DELETE' }));
beforeEach(() => { revoked.clear(); failing = false; });

it('signing out ends that session everywhere and no other one', async () => {
  const copy = (cookie = session('one'));
  expect(await getAdminUser()).toMatchObject({ id: 'u1' });
  expect(await (await signOut()).json()).toEqual({ success: true, message: 'Logged out successfully' });
  await signOut();
  cookie = copy;
  expect(await getAdminUser()).toBeNull();
  cookie = session('two');
  expect(await getAdminUser()).toMatchObject({ id: 'u1' });
});

it('signing out still clears the browser when the session cannot be ended on the server', async () => {
  cookie = session('one');
  failing = true;
  const response = await signOut();
  expect(await response.json()).toMatchObject({ success: true, serverRevoked: false });
  expect(response.headers.getSetCookie().some((c) => c.startsWith('admin-session=;') && c.includes('Max-Age=0'))).toBe(true);
});
