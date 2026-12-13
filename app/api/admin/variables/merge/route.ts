// POST /api/admin/variables/merge
// AUTH: getAdminUser() + admin/superadmin role.
// WHAT: Disabled endpoint — variable merge execution is blocked (Step 1 guard rail).
// WHY: Data refactor audit found that applying variable merges removes figures and
//     replaces whole stored records. Read-time alias resolution replaces destructive merges.

import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser, type AdminUser } from '@/lib/auth';

export const runtime = 'nodejs';

function isAdmin(u: AdminUser | null): u is AdminUser {
  return !!u && (u.role === 'admin' || u.role === 'superadmin');
}

export async function POST(_request: NextRequest) {
  const user = await getAdminUser();
  if (!isAdmin(user)) {
    return NextResponse.json({ success: false, error: 'unauthorized' }, { status: 401 });
  }

  return NextResponse.json(
    {
      success: false,
      code: 'TOOL_DISABLED',
      error:
        'The variable merge tool is disabled because it removes figures and replaces whole stored records. Variable aliases are resolved at read time without mutating historical event data.',
    },
    { status: 410 }
  );
}
