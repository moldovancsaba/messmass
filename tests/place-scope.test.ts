// tests/place-scope.test.ts
// WHAT: The overview and the figures tab of a partner or organization report count the same photos: those of its events and those
//     placed at its place (no event), through one rule, placeScopeFor.
// WHY: Audit MS-006. The overview added the photos placed at the partner's place and the figures tab did not, so one partner showed two totals
//     (30 partners showed 0 photos on the tab and hundreds on the overview). Numbers are worked out by hand from the three photos below.

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(), nowIso: () => '2026-12-01T00:00:00.000Z' }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));

import { buildProjectsReport } from '@/lib/hashtagReport';
import { placeScopeFor, type ReportDb } from '@/lib/hashtagReport/measured';
import { driveAggregate } from './helpers/driveFacet';

type Row = Record<string, any>;
const photo = (extra: Row, people: number): Row => ({ analysis: { people }, ...extra });
const ROWS: Row[] = [
  photo({ eventId: 'e1' }, 3), // tied to the partner's event
  photo({ eventId: null, placePartnerId: 'p1' }, 5), // placed at the partner's place, no event
  photo({ eventId: null, placePartnerId: 'p2' }, 7), // another partner's place
  photo({ eventId: null, placeOrganizationIds: 'o1' }, 11), // an organization's place
];

// The few filter shapes loadMeasuredLayerForProjects builds for the drive photos
function matches(filter: Row, row: Row): boolean {
  if (filter.$or) return (filter.$or as Row[]).some((branch) => matches(branch, row));
  return Object.entries(filter).every(([key, want]) => {
    if (want && typeof want === 'object' && '$in' in (want as Row)) return (want as { $in: unknown[] }).$in.includes(row[key]);
    if (want === null) return (row[key] ?? null) === null;
    return row[key] === want;
  });
}

const db = {
  collection: (name: string) => name === 'fanmass_event_drive_photos'
    ? { aggregate: driveAggregate((filter) => ROWS.filter((row) => matches(filter, row))) }
    : { countDocuments: async () => 0, aggregate: () => ({ toArray: async () => [] }), find: () => ({ toArray: async () => [] }) },
} as unknown as ReportDb;

const events = [{ _id: 'e1', eventName: 'Derby', eventDate: '2026-02-01' }];
const totals = (report: Awaited<ReturnType<typeof buildProjectsReport>>) => ({ photos: report.measured.drive.photos, people: report.measured.drive.people });

describe('placeScopeFor', () => {
  it('gives a place scope to a partner and an organization, and to nothing else', () => {
    expect(placeScopeFor('partner', { partnerId: 'p1' }, 'all')).toEqual({ partnerId: 'p1', sportFilter: 'all' });
    expect(placeScopeFor('organization', { organizationId: 'o1' })).toEqual({ organizationId: 'o1', sportFilter: undefined });
    expect(placeScopeFor('partner', { partnerId: undefined })).toBeUndefined();
    for (const type of ['event', 'hashtag', 'filter', 'global']) expect(placeScopeFor(type, { partnerId: 'p1', organizationId: 'o1' })).toBeUndefined();
  });

  it('reads an ObjectId-like id as text', () => {
    expect(placeScopeFor('partner', { partnerId: { toString: () => 'abc' } })?.partnerId).toBe('abc');
  });
});

describe('the figures tab counts what the overview counts', () => {
  it('without a place scope only the event photo counts (the old figures tab)', async () => {
    expect(totals(await buildProjectsReport(db, events, 'x'))).toEqual({ photos: 1, people: 3 });
  });

  it('with the partner place scope the photo placed at the partner counts too, and no other partner\'s', async () => {
    expect(totals(await buildProjectsReport(db, events, 'x', placeScopeFor('partner', { partnerId: 'p1' })))).toEqual({ photos: 2, people: 8 }); // 3 + 5
  });

  it('with the organization place scope the organization\'s photo counts', async () => {
    expect(totals(await buildProjectsReport(db, events, 'x', placeScopeFor('organization', { organizationId: 'o1' })))).toEqual({ photos: 2, people: 14 }); // 3 + 11
  });

  it('a partner with no events still shows the photos placed at its place', async () => {
    expect(totals(await buildProjectsReport(db, [], 'x', placeScopeFor('partner', { partnerId: 'p1' })))).toEqual({ photos: 1, people: 5 });
  });
});
