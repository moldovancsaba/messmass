// tests/page-owner-scope.test.ts
// WHAT: The owner of a report page, as the read gate's scope rule needs it (security-embargo issue 9),
//     and the rule that report pages and feeds gate only through gateScope.

import fs from 'fs';
import path from 'path';
import { ObjectId } from 'mongodb';
import { newWorld, fakeDb } from './fixtures/pageAccessWorld';

const ORG = new ObjectId('65a0000000000000000000aa');
const PROJECT = new ObjectId('65a0000000000000000000bb');

describe('resolveOwnerScope', () => {
  const world = newWorld();
  world.collections.organizations = [{ _id: ORG, slug: 'mlsz' }];
  world.collections.projects = [{ _id: PROJECT, viewSlug: 'view-1', organizationIds: [ORG, 'org-2'] }];

  beforeAll(() => {
    jest.resetModules();
    const db = fakeDb(world);
    jest.doMock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => db }) }));
  });

  it('finds an organization report by slug as well as by _id', async () => {
    const { resolveOwnerScope } = await import('@/lib/pageOwnerScope');
    expect(await resolveOwnerScope('mlsz', 'organization-report')).toEqual({ kind: 'organization', organizationId: ORG.toHexString() });
    expect(await resolveOwnerScope(ORG.toHexString(), 'organization-report')).toEqual({ kind: 'organization', organizationId: ORG.toHexString() });
  });

  it('gives an event the organizations it belongs to', async () => {
    const { resolveOwnerScope } = await import('@/lib/pageOwnerScope');
    expect(await resolveOwnerScope('view-1', 'event-report')).toEqual({
      kind: 'project', projectId: PROJECT.toHexString(), organizationId: ORG.toHexString(), organizationIds: [ORG.toHexString(), 'org-2'],
    });
  });

  it('hashtag and filter pages have no owner', async () => {
    const { resolveOwnerScope } = await import('@/lib/pageOwnerScope');
    expect(await resolveOwnerScope('tag', 'hashtag')).toEqual({ kind: 'unresolved' });
    expect(await resolveOwnerScope('f', 'filter')).toEqual({ kind: 'unresolved' });
  });
});

describe('report pages and feeds gate only through gateScope', () => {
  const REPORT_FILES = [
    'app/report/[slug]/layout.tsx',
    'app/partner-report/[slug]/page.tsx',
    'app/organization-report/[id]/page.tsx',
    'app/interactive-report/event/[id]/page.tsx',
    'app/interactive-report/partner/[slug]/page.tsx',
    'app/interactive-report/hashtag/[hashtag]/page.tsx',
    'app/interactive-report/filter/[slug]/page.tsx',
    'app/interactive-report/organization/[slug]/page.tsx',
    'app/interactive-report/global/page.tsx',
    'app/api/hashtags/filter-by-slug/[slug]/route.ts',
  ];
  it.each(REPORT_FILES)('%s does not call hasPageAccess or an admin-role shortcut', (file) => {
    const src = fs.readFileSync(path.join(process.cwd(), file), 'utf8');
    expect(src).not.toMatch(/\bhasPageAccess\(/);
    // The global report keeps its role check only for "never shared: nothing to show"; access goes through gateScope.
    if (!file.endsWith('global/page.tsx')) expect(src).not.toMatch(/user\.role === 'admin' \|\| user\.role === 'superadmin'/);
    expect(src).toMatch(/gateScope|filterAccess/);
  });

  it('the hashtag workspace offers no AI dashboard for a variant', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'app/admin/hashtags/[hashtag]/reports/page.tsx'), 'utf8');
    expect(src).toMatch(/interactiveReportHref: \(tag, slug\) => \(slug \? null :/);
    const ws = fs.readFileSync(path.join(process.cwd(), 'components/reports/ReportsWorkspace.tsx'), 'utf8');
    expect(ws).toMatch(/\{variantAiHref && \(/);
  });
});
