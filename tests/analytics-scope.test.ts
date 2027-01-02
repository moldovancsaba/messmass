// WHAT: Every analytics route shows a person the events and partners of their own organisations only.
// WHY: One route checked this and the others did not.
import fs from 'fs';
import path from 'path';
import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';
import { resolveAnalyticsScope } from '@/lib/auth/analyticsScope';

const id = (n: number) => new ObjectId(String(n).padStart(24, '0'));
const [ownOrg, otherOrg, sponsorOrg, ownPartner, otherPartner, ownEvent, otherEvent] = [1, 2, 3, 11, 12, 21, 22].map(id);
const day = new Date(Date.now() - 5 * 86_400_000).toISOString().slice(0, 10);
const earlier = new Date(Date.now() - 9 * 86_400_000).toISOString().slice(0, 10);

const aggregate = (projectId: ObjectId, partnerId: ObjectId, partnerName: string, fans: number, eventDate = day) => ({
  _id: new ObjectId(), projectId, eventDate, aggregationType: 'event', partnerContext: { partnerId, partnerName },
  fanMetrics: { totalFans: fans, engagementRate: 5 }, merchMetrics: { totalMerched: 1, penetrationRate: 1 }, adMetrics: { totalROI: fans }, rawStats: {},
});
const event = (_id: ObjectId, partner: ObjectId, eventName: string, extra = {}) => ({
  _id, eventName, eventDate: day, partnerId: partner, partner1Id: partner, stats: { eventAttendees: 100, female: 1, male: 1, remoteImages: 1 }, ...extra,
});
const collections: Record<string, Record<string, unknown>[]> = {
  organizations: [{ _id: ownOrg, name: 'Own org' }, { _id: otherOrg, name: 'Foreign org' }, { _id: sponsorOrg, name: 'Sponsor', metadata: { orgType: 'sponsor', sponsorTag: 'acme' } }],
  partners: [{ _id: ownPartner, name: 'Own FC', organizationId: ownOrg }, { _id: otherPartner, name: 'Foreign FC', organizationId: otherOrg }],
  projects: [event(ownEvent, ownPartner, 'Own match'), event(otherEvent, otherPartner, 'Foreign match', { hashtags: ['acme'] })],
  analytics_aggregates: [aggregate(ownEvent, ownPartner, 'Own FC', 10), aggregate(otherEvent, otherPartner, 'Foreign FC', 7000)],
  partner_analytics: [{ partnerId: String(ownPartner), partnerName: 'Own FC' }, { partnerId: String(otherPartner), partnerName: 'Foreign FC' }],
};

type Doc = Record<string, unknown>;
const at = (doc: Doc, key: string): unknown => key.split('.').reduce<unknown>((v, k) => (v as Doc | undefined)?.[k], doc);
const text = (value: unknown) => String(value);
function matches(doc: Doc, query: Doc): boolean {
  return Object.entries(query).every(([key, want]) => {
    if (key === '$or') return (want as Doc[]).some((q) => matches(doc, q));
    if (key === '$and') return (want as Doc[]).every((q) => matches(doc, q));
    const have = at(doc, key);
    const values = Array.isArray(have) ? have : [have];
    if (want === null || typeof want !== 'object' || want instanceof ObjectId) return values.some((v) => v !== undefined && text(v) === text(want));
    return Object.entries(want as Doc).every(([op, arg]) => {
      if (op === '$in') return values.some((v) => v !== undefined && (arg as unknown[]).map(text).includes(text(v)));
      if (op === '$exists') return (have !== undefined) === arg;
      if (op === '$ne') return have !== arg && text(have) !== text(arg);
      if (op === '$gte') return text(have) >= text(arg);
      if (op === '$lte') return text(have) <= text(arg);
      if (op === '$lt') return text(have) < text(arg);
      throw new Error(`operator ${op}`);
    });
  });
}
const db = {
  collection: (name: string) => ({
    findOne: async (query: Doc) => (collections[name] ?? []).find((doc) => matches(doc, query)) ?? null,
    countDocuments: async (query: Doc) => (collections[name] ?? []).filter((doc) => matches(doc, query)).length,
    find: (query: Doc) => {
      const cursor: Record<string, unknown> = { toArray: async () => (collections[name] ?? []).filter((doc) => matches(doc, query)) };
      for (const step of ['sort', 'limit', 'skip', 'project']) cursor[step] = () => cursor;
      return cursor;
    },
  }),
};
jest.mock('@/lib/mongodb', () => ({ __esModule: true, get default() { return Promise.resolve({ db: () => db }); } }));
jest.mock('@/lib/config', () => ({ __esModule: true, default: { dbName: 'test' } }));
jest.mock('@/lib/rateLimit', () => ({ rateLimitMiddleware: async () => null, RATE_LIMITS: {} }));
let user: { role: string; organizationIds?: string[] } | null;
jest.mock('@/lib/auth', () => ({ getAdminUser: async () => user }));
beforeEach(() => {
  for (const method of ['log', 'warn', 'error'] as const) jest.spyOn(console, method).mockImplementation(() => undefined);
});

const API = path.join(process.cwd(), 'app/api/analytics');
const call = async (route: string, query = '', params: Record<string, string> = {}) => {
  const { GET } = await import(path.join(API, route, 'route.ts'));
  const response: Response = await GET(new NextRequest(`http://localhost/api/analytics?${query}`), { params: Promise.resolve(params) });
  return { status: response.status, body: await response.text() };
};
const scoped = { role: 'user', organizationIds: [String(ownOrg)] };

const LISTS: [string, string][] = [
  ['trends', `startDate=${earlier}&endDate=${day}`],
  ['benchmarks', ''],
  ['executive/metrics', ''],
  ['executive/insights', 'priority=critical,high,medium,low'],
  ['executive/top-events', 'period=all'],
  ['compare/periods', `periodA=${day}&periodB=${earlier}&bucket=daily`],
  ['aggregates', ''],
  ['aggregates/partners', ''],
  ['insights', ''],
  ['insights/combined', ''],
  ['insights/summary', ''],
  ['sponsorship-hub', ''],
];
const BY_ID: [string, (event: ObjectId, partner: ObjectId, org: ObjectId) => [string, Record<string, string>]][] = [
  ['event/[projectId]', (e) => ['', { projectId: String(e) }]],
  ['insights/[projectId]', (e) => ['', { projectId: String(e) }]],
  ['partner/[partnerId]', (_e, p) => ['', { partnerId: String(p) }]],
  ['insights/partners/[partnerId]', (_e, p) => ['', { partnerId: String(p) }]],
  ['insights/organizations/[orgId]', (_e, _p, o) => ['', { orgId: String(o) }]],
  ['compare', (e) => [`projectIds=${e},${ownEvent}`, {}]],
  ['compare/partners', (_e, p) => [`partnerIds=${p},${ownPartner}`, {}]],
  ['trends', (_e, p) => [`startDate=${earlier}&endDate=${day}&partnerId=${p}`, {}]],
  ['aggregates', (_e, p) => [`partnerIds=${p}`, {}]],
  ['aggregates/partners', (_e, p) => [`partnerId=${p}`, {}]],
  ['insights/summary', (_e, p) => [`partnerId=${p}`, {}]],
  ['compare/periods', (_e, p) => [`periodA=2026&periodB=2027&bucket=yearly&partnerId=${p}`, {}]],
  ['sponsorship-hub', (_e, p) => [`scopeType=partner&scopeId=${p}`, {}]],
  ['sponsorship-hub', (_e, _p, o) => [`scopeType=organization&scopeId=${o}`, {}]],
  ['sponsorship-hub', (e) => [`scopeType=project&scopeId=${e}`, {}]],
];

describe('lists and totals', () => {
  it.each(LISTS)('%s holds only what the person may see', async (route, query) => {
    user = { role: 'superadmin' };
    const everything = await call(route, query);
    user = { role: 'admin', organizationIds: [] };
    const admin = await call(route, query);
    user = scoped;
    const own = await call(route, query);
    user = { role: 'user' };
    const nothing = await call(route, query);
    user = null;
    expect((await call(route, query)).status).toBe(401);

    expect([everything.status, admin.status, own.status, nothing.status]).toEqual([200, 200, 200, 200]);
    const withoutTimes = (body: string) => body.replace(/"(calculatedAt|timestamp|generatedAt|createdAt|aggregatedAt|queryTimeMs|generationTime\w*)":("[^"]*"|\d+)/g, '');
    expect(withoutTimes(admin.body)).toBe(withoutTimes(everything.body));
    for (const { body } of [own, nothing]) expect(body).not.toMatch(new RegExp(`Foreign|7000|7010|${otherEvent}|${otherPartner}`));
    expect(nothing.body).not.toMatch(new RegExp(`Own|${ownEvent}`));
  });

  it('a person sees the numbers of their own event, and everyone else the full total', async () => {
    const fans = async () => JSON.parse((await call('executive/metrics')).body).data.totalFans;
    user = { role: 'superadmin' };
    expect(await fans()).toBe(7010);
    user = scoped;
    expect(await fans()).toBe(10);
  });
});

describe('one event, partner or organisation', () => {
  it.each(BY_ID)('%s refuses what is not theirs and answers for what is', async (route, args) => {
    user = scoped;
    const refused = await call(route, ...args(otherEvent, otherPartner, otherOrg));
    expect(refused.status).toBe(403);
    expect(JSON.parse(refused.body)).toEqual({ success: false, error: 'You do not have access to this data.', code: 'CROSS_TENANT_ACCESS_DENIED' });
    expect((await call(route, ...args(ownEvent, ownPartner, ownOrg))).status).not.toBe(403);
    user = { role: 'user' };
    expect((await call(route, ...args(ownEvent, ownPartner, ownOrg))).status).toBe(403);
    user = { role: 'superadmin' };
    expect((await call(route, ...args(otherEvent, otherPartner, otherOrg))).status).not.toBe(403);
  });
});

it('an organisation of a sponsor includes the events its report shows', async () => {
  expect(await resolveAnalyticsScope({ role: 'user', organizationIds: [String(sponsorOrg)] })).toMatchObject({ partnerIds: [], projectIds: [otherEvent] });
});

it('every analytics route that reads data asks for the scope', () => {
  const retired = ['ai/coverage', 'ai/variables', 'ai/events/[eventId]/rescan']; // answer 410
  const routes = (fs.readdirSync(API, { recursive: true }) as string[]).filter((file) => file.endsWith('route.ts'));
  expect(routes.length).toBeGreaterThan(20);
  expect(routes.filter((file) => !retired.includes(path.dirname(file)) && !/(resolve|require)AnalyticsScope\(/.test(fs.readFileSync(path.join(API, file), 'utf8')))).toEqual([]);
});
