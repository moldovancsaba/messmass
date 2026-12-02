// tests/fixtures/pageAccessWorld.ts
// WHAT: A small in-memory world for the page-access gate: stored page passwords, the
//     caller's grant cookie, the caller's session and the owner of each page.
// WHY: The report gates (lib/pageAccess.ts gateScope and the feeds built on it) are tested
//     against the real grant signing and the real gate logic; only the database, the cookie
//     jar, the session and the owner lookup are faked. Call setupPageAccessWorld() before
//     importing the module under test (it uses jest.doMock).

export type World = {
  passwords: Array<{ pageType: string; pageId: string; createdAt: Date }>;
  jar: Map<string, string>;
  user: { id: string; role: string; organizationIds?: string[] } | null;
  owners: Record<string, { kind: string; organizationId?: string; organizationIds?: string[] }>;
  collections: Record<string, Array<Record<string, unknown>>>;
};

export function newWorld(): World {
  return { passwords: [], jar: new Map(), user: null, owners: {}, collections: {} };
}

function matches(doc: Record<string, unknown>, query: Record<string, unknown>): boolean {
  return Object.entries(query).every(([key, cond]) => {
    if (key === '$or') return (cond as Array<Record<string, unknown>>).some((q) => matches(doc, q));
    const value = doc[key];
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !('_bsontype' in (cond as object))) {
      const c = cond as Record<string, unknown>;
      if ('$in' in c) return (c.$in as unknown[]).some((v) => String(v) === String(value));
      if ('$exists' in c) return (value !== undefined) === c.$exists;
      if ('$regex' in c) {
        const re = new RegExp(String(c.$regex), String(c.$options ?? ''));
        return (Array.isArray(value) ? value : [value]).some((v) => typeof v === 'string' && re.test(v));
      }
      return false;
    }
    if (Array.isArray(value)) return value.some((v) => String(v) === String(cond));
    return value !== undefined && String(value) === String(cond);
  });
}

export function fakeDb(world: World) {
  return {
    collection: (name: string) => ({
      findOne: jest.fn(async (query: Record<string, unknown>) => {
        if (name === 'page_passwords') {
          return world.passwords.find((p) => p.pageId === query.pageId && p.pageType === query.pageType) ?? null;
        }
        return (world.collections[name] ?? []).find((d) => matches(d, query)) ?? null;
      }),
      find: jest.fn((query: Record<string, unknown>) => {
        const docs = (world.collections[name] ?? []).filter((d) => matches(d, query));
        const cursor = { sort: () => cursor, limit: () => cursor, project: () => cursor, toArray: async () => docs };
        return cursor;
      }),
    }),
  };
}

export function setupPageAccessWorld(world: World) {
  const db = fakeDb(world);
  jest.doMock('next/headers', () => ({
    __esModule: true,
    cookies: jest.fn(async () => ({
      get: (name: string) => (world.jar.has(name) ? { name, value: world.jar.get(name) } : undefined),
    })),
  }));
  jest.doMock('@/lib/auth', () => ({ __esModule: true, getAdminUser: jest.fn(async () => world.user) }));
  jest.doMock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(async () => db) }));
  jest.doMock('@/lib/db', () => ({ __esModule: true, default: jest.fn(async () => db), getDb: jest.fn(async () => db) }));
  jest.doMock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: jest.fn(() => db) }) }));
  jest.doMock('@/lib/pageOwnerScope', () => ({
    __esModule: true,
    resolveOwnerScope: jest.fn(async (pageId: string, pageType: string) => world.owners[`${pageType}:${pageId}`] ?? { kind: 'unresolved' }),
  }));
  return db;
}

// WHAT: Give the caller a grant for one page, as the password check does.
export async function grant(world: World, pageType: string, pageId: string) {
  const { mintPageAccessToken, PAGE_ACCESS_COOKIE } = await import('@/lib/pageAccess');
  world.jar.set(PAGE_ACCESS_COOKIE, mintPageAccessToken(world.jar.get(PAGE_ACCESS_COOKIE), pageType, pageId));
}

export function protect(world: World, pageType: string, pageId: string) {
  // Set a minute ago, so a grant minted now is newer.
  world.passwords.push({ pageType, pageId, createdAt: new Date(Date.now() - 60_000) });
}
