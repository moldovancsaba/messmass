// lib/pagePasswordAccess.ts
// WHAT: Resource-scoped authorization gate for GET/POST/DELETE /api/page-passwords.
// WHY: Finding F-MM-01 -- requireSession() only proves the caller is signed in,
//     not that they have any relationship to the specific pageId+pageType being
//     read or unprotected. Every role, including guest, passed identically.
// HOW: Mirrors resolveCanonicalPageId's per-pageType dispatch (lib/pagePassword.ts)
//     to find the owning partner/organization/project, then reuses the same
//     scoped-access primitives requireProjectWrite/requirePartnerWrite already
//     rely on (validateOrganizationAccess, hasPageAccess) -- without their
//     "any admin session passes" shortcut, since that shortcut is exactly the
//     unscoped-authorization bug this closes.

import { NextResponse } from 'next/server';
import { getAdminUser } from '@/lib/auth';
import { hasPageAccess } from '@/lib/pageAccess';
import { validateOrganizationAccess } from '@/lib/auth/orgGuard';
import { resolveOwnerScope } from '@/lib/pageOwnerScope';
import { warn as logWarn } from '@/lib/logger';
import type { PageType } from '@/lib/pagePassword';

// The owner resolution moved to lib/pageOwnerScope.ts (security-embargo issue 9) so the read
// gate in lib/pageAccess.ts can use it without an import cycle; re-exported for existing callers.
export { resolveOwnerScope, type OwnerScope } from '@/lib/pageOwnerScope';

function forbidden(): NextResponse {
  return NextResponse.json(
    { success: false, error: 'You do not have access to this page.', code: 'FORBIDDEN' },
    { status: 403 }
  );
}

// WHAT: Require the caller to have a genuine relationship to pageId+pageType.
// WHY: Called after requireSession() succeeds and before the route reads,
//     sets or removes the page's password. Returns null to proceed, or a 403
//     response.
// NOTE: Fails closed -- an owner scope that cannot be resolved at all denies
//     everyone but superadmin, it never falls back to allowing the request.
export async function requirePageResourceAccess(
  pageId: string,
  pageType: PageType
): Promise<NextResponse | null> {
  const user = await getAdminUser();
  if (!user) return forbidden();
  if (user.role === 'superadmin') return null;

  const scope = await resolveOwnerScope(pageId, pageType);

  let allowed = false;
  if (scope.kind === 'organization' && scope.organizationId) {
    allowed = (await validateOrganizationAccess(scope.organizationId)) !== null;
    if (!allowed) {
      allowed = (await hasPageAccess(pageType, pageId)) || (scope.partnerId ? await hasPageAccess(pageType, scope.partnerId) : false);
    }
  } else if (scope.kind === 'partner' && scope.partnerId) {
    allowed = (await hasPageAccess(pageType, pageId)) || (await hasPageAccess(pageType, scope.partnerId));
  } else if (scope.kind === 'project' && scope.projectId) {
    // WHAT: Events/projects are NOT organization-scoped in resolveOwnerScope (it
    //     returns {kind:'project'} with no org), and the Manage Events console is
    //     a global surface — a console admin sees and manages every event, not a
    //     per-org subset. So a full 'admin' (or superadmin, already fast-pathed
    //     above) may manage an event's share status; guest/user/api roles still
    //     need a page-access grant for the specific event.
    // WHY: #376 scoped this route to stop guest accounts stripping page passwords,
    //     but the project branch had no admin path, so the Share Edit/Report modal
    //     403'd for every non-superadmin admin ("Failed to load share status").
    //     The cross-org restriction that #376 enforces still applies to the
    //     org/partner branches above (see the "denies an admin assigned to a
    //     different organization" test), which this does not touch.
    allowed = user.role === 'admin'
      || (await hasPageAccess(pageType, pageId))
      || (await hasPageAccess(pageType, scope.projectId));
  }

  if (allowed) return null;

  logWarn('Denied page-password access: no relationship to resolved scope', {
    context: 'page-passwords',
    role: user.role,
    pageType,
    scopeKind: scope.kind,
  });

  return forbidden();
}
