// tests/admin-routes-require-admin-role.test.ts
// WHAT: Routes behind admin-only menus must check the admin ROLE, not just that someone is signed in.
// WHY: requireSession() accepts every SSO account, including the 'user' role (lib/auth/mintSession.ts). These routes used it, so a
//     'user' account could rewrite logos on every partner, delete club records, wipe the report cache, change or delete any event,
//     and read edit links (review 541, 2026-11-29). tests/api-mutation-auth.test.ts only checks that SOME guard exists.
// HOW: Source-level: each file must use the stated role guard and must not use requireSession.

import fs from 'fs';
import path from 'path';

const ROUTES: Record<string, 'requireAdmin' | 'requireSuperadmin'> = {
  'app/api/club-logos/route.ts': 'requireAdmin',
  'app/api/club-logos/[slug]/route.ts': 'requireAdmin',
  'app/api/club-clusters/route.ts': 'requireAdmin',
  'app/api/projects/[id]/route.ts': 'requireAdmin',
  'app/api/partners/[id]/route.ts': 'requireAdmin',
  'app/api/organizations/[id]/route.ts': 'requireAdmin',
  'app/api/photo-uploads/route.ts': 'requireAdmin',
  'app/api/photo-uploads/[uploadId]/parts/[index]/route.ts': 'requireAdmin',
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('admin-only routes check the admin role', () => {
  it.each(Object.entries(ROUTES))('%s uses %s and never requireSession', (rel, guard) => {
    const src = read(rel);
    expect(src).not.toMatch(/\brequireSession\b/);
    expect(src).toMatch(new RegExp(`await ${guard}\\(\\)`));
  });

  it('organization edits stay superadmin-only, like admin/organizations/[id]', () => {
    const src = read('app/api/organizations/[id]/route.ts');
    const put = src.slice(src.indexOf('export async function PUT'));
    expect(put).toMatch(/await requireSuperadmin\(\)/);
  });
});
