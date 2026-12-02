// tests/gate-scope.test.ts
// WHAT: gateScope, the one read gate for report pages and feeds (security-embargo issue 9).
// WHY: Variant passwords were not checked everywhere, a hashtag password did not protect the
//     bare-hashtag filter page, and any signed-in session skipped every password.

import { newWorld, setupPageAccessWorld, grant, protect, type World } from './fixtures/pageAccessWorld';

let world: World;

async function load() {
  setupPageAccessWorld(world);
  return import('@/lib/pageAccess');
}

beforeEach(() => {
  jest.resetModules();
  world = newWorld();
  delete process.env.PAGE_ACCESS_SESSION_BYPASS;
});

describe('gateScope', () => {
  it('allows an unprotected page', async () => {
    const { gateScope } = await load();
    expect(await gateScope({ targets: [{ pageType: 'event-report', baseIds: ['v1', 'id1'] }] })).toMatchObject({ allowed: true, via: 'unprotected' });
  });

  it('refuses anonymous with 401 PAGE_PASSWORD_REQUIRED naming the protected id', async () => {
    protect(world, 'event-report', 'id1');
    const { gateScope } = await load();
    const r = await gateScope({ targets: [{ pageType: 'event-report', baseIds: ['v1', 'id1'] }] });
    expect(r.allowed).toBe(false);
    if (r.allowed) return;
    expect(r.prompt).toEqual({ pageType: 'event-report', pageId: 'id1' });
    expect(r.response.status).toBe(401);
    expect(await r.response.json()).toMatchObject({ code: 'PAGE_PASSWORD_REQUIRED', gate: { pageType: 'event-report', pageId: 'id1' } });
    expect(r.response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('accepts a grant on any alias', async () => {
    protect(world, 'event-report', 'id1');
    const { gateScope } = await load();
    await grant(world, 'event-report', 'v1');
    expect(await gateScope({ targets: [{ pageType: 'event-report', baseIds: ['v1', 'id1'] }] })).toMatchObject({ allowed: true, via: 'grant' });
  });

  it('a grant of another page type does not pass (wrong scope)', async () => {
    protect(world, 'event-report', 'id1');
    const { gateScope } = await load();
    await grant(world, 'partner-report', 'id1');
    expect((await gateScope({ targets: [{ pageType: 'event-report', baseIds: ['id1'] }] })).allowed).toBe(false);
  });

  it('checks the variant id: a password on the variant only protects the variant', async () => {
    protect(world, 'partner-report', 'p1::variant=vip');
    const { gateScope } = await load();
    expect((await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }] })).allowed).toBe(true);
    const r = await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }], variant: 'vip' });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.prompt.pageId).toBe('p1::variant=vip');
    await grant(world, 'partner-report', 'p1::variant=vip');
    expect((await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }], variant: 'vip' })).allowed).toBe(true);
  });

  it('a base password still applies to a variant', async () => {
    protect(world, 'partner-report', 'p1');
    const { gateScope } = await load();
    expect((await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }], variant: 'vip' })).allowed).toBe(false);
  });

  it('several targets: a password on either protects, a grant on either unlocks', async () => {
    protect(world, 'hashtag', 'mytag');
    const { gateScope } = await load();
    const targets = [{ pageType: 'filter', baseIds: ['mytag'] }, { pageType: 'hashtag', baseIds: ['mytag'] }];
    const r = await gateScope({ targets });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.prompt).toEqual({ pageType: 'hashtag', pageId: 'mytag' });
    await grant(world, 'hashtag', 'mytag');
    expect((await gateScope({ targets })).allowed).toBe(true);
  });

  it.each(['admin', 'superadmin'])('a %s session passes', async (role) => {
    protect(world, 'partner-report', 'p1');
    world.user = { id: 'u', role };
    const { gateScope } = await load();
    expect(await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }] })).toMatchObject({ allowed: true, via: 'admin' });
  });

  it('a user session in the owner organization passes by scope', async () => {
    protect(world, 'partner-report', 'p1');
    world.user = { id: 'u', role: 'user', organizationIds: ['org1'] };
    world.owners['partner-report:p1'] = { kind: 'organization', organizationId: 'org1' };
    const { gateScope } = await load();
    expect(await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }] })).toMatchObject({ allowed: true, via: 'scope' });
  });

  describe('a session outside the owner scope', () => {
    beforeEach(() => {
      protect(world, 'partner-report', 'p1');
      world.owners['partner-report:p1'] = { kind: 'organization', organizationId: 'org1' };
    });

    it('log mode (default): passes and logs page_access.session_bypass_would_deny', async () => {
      world.user = { id: 'u', role: 'user', organizationIds: ['org2'] };
      const info = jest.fn();
      jest.doMock('@/lib/logger', () => ({ __esModule: true, ...jest.requireActual('@/lib/logger'), info }));
      const { gateScope } = await load();
      const r = await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }] });
      expect(r.allowed).toBe(true);
      expect(info).toHaveBeenCalledWith('page_access.session_bypass_would_deny', expect.objectContaining({ role: 'user', pageType: 'partner-report' }));
    });

    it.each(['user', 'guest'])('enforce mode: a %s session gets the gate', async (role) => {
      process.env.PAGE_ACCESS_SESSION_BYPASS = 'enforce';
      world.user = { id: 'u', role, organizationIds: ['org2'] };
      const { gateScope } = await load();
      const r = await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ['p1'] }] });
      expect(r.allowed).toBe(false);
    });

    it('enforce mode: a hashtag report never passes by scope', async () => {
      process.env.PAGE_ACCESS_SESSION_BYPASS = 'enforce';
      protect(world, 'hashtag', 'tag');
      world.user = { id: 'u', role: 'user', organizationIds: ['org1'] };
      const { gateScope } = await load();
      expect((await gateScope({ targets: [{ pageType: 'hashtag', baseIds: ['tag'] }] })).allowed).toBe(false);
    });
  });

  it('requirePageAccessDecision follows the same rule and keeps its result shape', async () => {
    protect(world, 'event-report', 'id1');
    const { requirePageAccessDecision } = await load();
    expect((await requirePageAccessDecision('event-report', ['id1'])).allowed).toBe(false);
    await grant(world, 'event-report', 'id1');
    expect(await requirePageAccessDecision('event-report', ['id1'])).toEqual({ allowed: true, via: 'grant', heldPageIds: ['id1'] });
  });
});

describe('filterAccess', () => {
  async function loadFilter() {
    setupPageAccessWorld(world);
    const db = (await import('@/lib/db')).getDb as unknown as () => Promise<unknown>;
    const { filterAccess } = await import('@/lib/reportAccessIds');
    return { filterAccess, db: (await db()) as never };
  }

  it('a hashtag password protects the bare-hashtag filter page', async () => {
    protect(world, 'hashtag', 'mytag');
    const { filterAccess, db } = await loadFilter();
    const r = await filterAccess(db, 'mytag');
    expect(r.allowed).toBe(false);
    if (!r.allowed && 'prompt' in r) expect(r.prompt).toEqual({ pageType: 'hashtag', pageId: 'mytag' });
  });

  it('a saved filter is gated by its slug and _id aliases and its variant', async () => {
    world.collections.filter_slugs = [{ _id: '65a000000000000000000011', slug: 'saved' }];
    protect(world, 'filter', '65a000000000000000000011');
    const { filterAccess, db } = await loadFilter();
    expect((await filterAccess(db, 'saved')).allowed).toBe(false);
    await grant(world, 'filter', 'saved');
    expect((await filterAccess(db, 'saved')).allowed).toBe(true);
  });

  it('an unsaved list needs every protected hashtag unlocked', async () => {
    protect(world, 'hashtag', 'b');
    const { filterAccess, db } = await loadFilter();
    expect((await filterAccess(db, 'a,b,c')).allowed).toBe(false);
    await grant(world, 'hashtag', 'b');
    expect((await filterAccess(db, 'a,b,c')).allowed).toBe(true);
  });

  it('refuses more than 20 hashtags', async () => {
    const { filterAccess, db } = await loadFilter();
    const r = await filterAccess(db, Array.from({ length: 21 }, (_, i) => `t${i}`).join(','));
    expect(r).toEqual({ allowed: false, invalid: 'too_many_tags' });
  });
});
