# {messmass} Authentication & Access Control System
Status: Active
Last Updated: 2026-09-28T12:00:00.000Z
Canonical: Yes
Owner: Security
Auth flow verified against code @ 7aa072cf (messmass#349; re-verified 2026-09-28)

**Version:** 12.11.34
**Last Updated:** 2026-09-28T12:00:00.000Z (UTC)
**Status:** Production
**Maintainer:** Security

---

## Executive Summary

{messmass} has **four independent auth layers**, each checked server-side: the admin session (DoneIsBetter SSO), page passwords, machine/API tokens, and stakeholder sessions (see "Core Concepts" below):

### Key Features

✅ **SSO-Only Admin Authentication**
- Interactive sign-in is exclusively DoneIsBetter SSO (OAuth2 authorization-code). The
  legacy local email/password login at `POST /api/admin/login` is retired and returns
  **410 Gone** — there are no MongoDB-stored passwords to authenticate against.
- HttpOnly `admin-session` cookie (signed JWT, 7-day expiration)
- Role-based access control (guest, user, admin, superadmin, api), sourced from the SSO
  central per-app permission store
- Session validation on every request

✅ **Page-Specific Password System**
- Unique MD5-style passwords per page/event
- Employee access without admin privileges
- Usage tracking and audit trails
- Time-based expiration support

✅ **Enterprise Security**
- Rate limiting (DDoS protection)
- CSRF protection (cross-site attack prevention)
- Comprehensive audit logging
- CORS configuration for cross-origin access

✅ **Production-Ready**
- Zero authentication failures in testing
- Cookie persistence across domains (apex + www)
- Edge and Node.js runtime compatibility
- Graceful error handling and recovery

✅ **DoneIsBetter SSO (the only interactive sign-in, #46)**
- Configured with `SSO_BASE_URL` + `SSO_CLIENT_ID` + `SSO_CLIENT_SECRET`. The login page
  exposes `Sign in with DoneIsBetter`; `/api/auth/sso/login` redirects to
  `SSO_BASE_URL/api/oauth/authorize` (`response_type=code`, scopes `openid profile email`);
  `/api/auth/sso/callback` exchanges the code at `SSO_BASE_URL/api/oauth/token`, reads the
  user's permission from the central per-app permission store, and sets `admin-session`
  (signed JWT) + `auth-source=sso`. This is a full OAuth2 authorization-code exchange, not
  the retired `/api/validate` token-validate shortcut.
- Accounts are **auto-provisioned** on first successful sign-in; a user without approved
  access is denied with `no_access` (there is no `no_account` rejection).
- Successful SSO login returns the user to `/admin` by default, or to another safe `/admin...` path supplied as the redirect target.
- Page-password and share URLs unchanged.

✅ **V3 Multi-Tenant Authorization (v12.1.0+)**
- All V3 API requests are scoped via `organizationId`.
- Admin users are authorized to access data within their assigned organization(s).
- Organizations aggregate data from multiple Partners, enforcing a hierarchical data island.

---

## Quick Start

### 1. Admin Login (Bypasses Page Passwords)

Interactive sign-in is DoneIsBetter SSO only. There is no email/password endpoint to
`curl` — `POST /api/admin/login` returns **410 Gone**. Sign in by visiting any `/admin`
route while signed out; you are redirected into the SSO authorization-code flow:

```
GET /api/auth/sso/login
  → 307 redirect to SSO_BASE_URL/api/oauth/authorize?response_type=code&client_id=...&scope=openid+profile+email
  → user authenticates at DoneIsBetter
  → 307 redirect back to /api/auth/sso/callback?code=...
  → callback exchanges the code at SSO_BASE_URL/api/oauth/token, checks the app permission,
    and (on approved access) sets the admin-session cookie
```

- HttpOnly cookie `admin-session` (signed JWT) issued by the SSO callback
- Cookie valid for 7 days
- Admin session bypasses all page password requirements
- Denied (no approved permission for this app) → redirect to `/admin/login?error=no_access`

### 2. Generate Page Password (For Employees)

```bash
# POST /api/page-passwords
curl -X POST https://messmass.com/api/page-passwords \
  -H "Content-Type: application/json" \
  -d '{"pageId":"my-event-slug","pageType":"event-report"}'
```

Response:
```json
{
  "shareableLink": {
    "url": "https://messmass.com/report/my-event-slug",
    "password": "a1b2c3d4e5f6789012345678901234ab"
  }
}
```

- Share URL + password with employees/clients
- Password is 32-character MD5-style hex string
- One password per page (pageId + pageType combination)

### 3. Validate Page Password (Employee Access)

```bash
# PUT /api/page-passwords
curl -X PUT https://messmass.com/api/page-passwords \
  -H "Content-Type: application/json" \
  -d '{"pageId":"my-event-slug","pageType":"event-report","password":"a1b2c3d4..."}'
```

Response:
```json
{
  "success": true,
  "isValid": true,
  "isAdmin": false,
  "message": "Page password accepted"
}
```

- If valid, the response sets the signed HttpOnly `page-access` cookie with a grant for this page (see "Page-access grants" below). Each grant expires 12 hours after it was last issued.
- Usage counter incremented automatically
- `lastUsedAt` timestamp updated

### Client Password Gate Component

```typescript
// Minimal client prompt example
import { useState } from 'react'

export default function PasswordGate({
  pageId,
  pageType
}: {
  pageId: string
  pageType: 'event-report'|'edit'|'filter'
}) {
  const [pwd, setPwd] = useState('')
  const [ok, setOk] = useState<boolean | null>(null)
  const [error, setError] = useState('')

  async function validate() {
    setError('')
    const res = await fetch('/api/page-passwords', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pageId, pageType, password: pwd })
    })
    const data = await res.json()
    if (res.ok && data.success && data.isValid) {
      setOk(true)
      // The response set the page-access grant cookie; the page's data routes
      // now accept this browser. Nothing needs storing client-side.
    } else {
      setError(data?.error || 'Invalid password')
    }
  }

  if (ok) return null // allow content to render

  return (
    <div>
      <input
        placeholder="Enter page password"
        value={pwd}
        onChange={(e) => setPwd(e.target.value)}
      />
      <button onClick={validate}>Unlock</button>
      {error && <p>{error}</p>}
    </div>
  )
}
```

---

## System Architecture

### Authentication Layers

```
┌─────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                          │
│  • Browser (Next.js App Router pages)                       │
│  • HTTP-only cookies (admin-session, csrf-token)            │
│  • page-access cookie (signed HttpOnly grant, lib/pageAccess) │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                     MIDDLEWARE LAYER                         │
│  1. Rate Limiting (DDoS protection)                         │
│  2. CSRF Validation (state-changing requests)               │
│  3. CORS Headers (cross-origin support)                     │
│  4. Request Logging (audit trail)                           │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                   AUTHENTICATION LAYER                       │
│  • Admin Session: lib/auth.ts (getAdminUser)                │
│  • Page Passwords: lib/pagePassword.ts + lib/pageAccess.ts   │
│  • Zero-Trust Rule: Admin OR valid password required        │
└─────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────┐
│                      DATA ACCESS LAYER                       │
│  • MongoDB: Users collection (admin credentials)            │
│  • MongoDB: page_passwords collection (access tokens)       │
│  • MongoDB: Projects, Partners, Analytics (business data)   │
└─────────────────────────────────────────────────────────────┘
```

### Core Concepts

**Zero-Trust Model:**
- Protected endpoints require EITHER:
  1. Valid admin session (HttpOnly cookie), OR
  2. Valid page-specific password, held as a `page-access` grant (for an event editor with no password, opening its UUID edit link issues that grant; see "Page-access grants and editor saves" below)
- Never trust client-only checks; always validate server-side
- Admin session bypasses page password requirements

**Where the password prompt appears** (verified against code @ v12.3.22, 2026-09-07):

| Page type | Page | Prompt rendered by | Data route enforcement |
|---|---|---|---|
| `event-report` | `/report/[slug]` | server layout `app/report/[slug]/layout.tsx` → `ServerPageGate` (added v12.3.22; before that the page had **no prompt at all**, so a protected share link crashed with a JSON-parse message) | `requirePageAccess('event-report', slug)` in `GET /api/projects/stats/[slug]` |
| `partner-report` | `/partner-report/[slug]` | server component → `ServerPageGate` | server component reads the DB only after the check |
| `organization-report` | `/organization-report/[id]` | none | none (1 password configured; not traced) |
| `filter` | `/filter/[slug]` | client `PagePasswordLogin` | `requirePageAccess('filter', slug)` |
| `hashtag` | `/hashtag/[hashtag]` | client `PagePasswordLogin` | none |
| `global-report` | `/report/global` (`app/interactive-report/global/page.tsx`, pageId `all`) | server component → `ServerPageGate`; with no password issued the page is a 404 for everyone but an admin | server component reads the DB only after the check |
| `edit` | `/edit/[slug]` | client `PagePasswordLogin` | `GET /api/projects/edit/[slug]` via `requirePageAccessDecision('edit', [slug, editSlug, _id])`; `PUT /api/projects` via `requireProjectWriteAccess` |
| `partner-edit` / `organization-edit` | `/partner-edit/[slug]`, `/organization-edit/[id]` | client `PagePasswordLogin` | `GET`/`PUT /api/partners/edit/[slug]` (route-local gate + write check) and `PUT /api/partners` via `requirePartnerWriteAccess` / `requireOrgEditAccess` (`app/api/organizations/edit/[id]/route.ts`; an administrator, an account of the organization, or the grant of the page's own password; without a password, sign-in only) |

All prompts submit to `PUT /api/page-passwords`, which mints the `page-access` grant cookie; a signed-in admin bypasses every prompt and every data-route check.

**Page-access grants and editor saves** (`lib/pageAccess.ts`, `lib/apiGuards.ts`; incident 2026-09-27):
- A grant is a `<pageType>:<pageId>` entry in the signed HttpOnly `page-access` cookie (HS256, `JWT_SECRET`, at most 40 grants, oldest dropped first).
- Grants are issued in two places:
  - `PUT /api/page-passwords`, for a correct password. It also mints one, without a password, for an admin or superadmin session; any other account enters the page's password like a person without an account.
  - `GET /api/projects/edit/[slug]`, when it serves an event editor with no `edit` password on any of its addresses and the caller opened it by its UUID edit link. The grant is keyed `edit:<editSlug>`. Before this, only a password issued grants, so an unprotected editor loaded for its operator and then refused every save with 401.
  - The editor loaders never convert an admin session into a grant: the session already authorises saves, and a grant would outlive a sign-out on a shared event device. The event editor opened by its public `_id` issues no new grant: without a session or a current grant it answers 403 `EDIT_LINK_REQUIRED`.
- Expiry is per grant: 12 hours from when that grant was last issued. The editor loaders (`GET /api/projects/edit/[slug]`, `GET /api/partners/edit/[slug]`) re-issue the grants the caller already holds for the page they serve. An editor that re-fetches (tab focus, access re-check after a refused save) therefore keeps saving past 12 hours. Renewing one page never extends another page's grant.
- Setting or regenerating a page's password cuts off earlier holders. The loaders and the write guards count a grant only if it was issued no earlier than the newest password on any of the page's addresses. An older grant is neither honoured nor renewed, so its holder gets the password prompt on the next load and 401 `EDIT_ACCESS_REQUIRED` on the next save. `requireEditorAccess` (`POST /api/hashtags`, `POST /api/auto-generate-chart-block`) names no page, so it cannot make this check: a cut-off grant still passes there until its own 12 hours end.
- Partners: an unprotected partner editor issues no grant. Its slug is the partner's public report slug, so holding it proves nothing. Saving a partner (`PUT /api/partners`, `PUT /api/partners/edit/[slug]?variant=`) needs an admin session, an account of the partner's organization, or a current grant from the partner-edit password; a custom variant also accepts a grant from that variant's own password. This holds on partners with no password too: a custom-variant save used to write for anyone the read gate let in, which on an unprotected partner meant anyone holding the public report link. Without one, `GET /api/partners/edit/[slug]` answers `canSave: false` and the editor opens read-only.
- A signed-in account below admin saves by its account only what its own organizations own: an event one of them organises, a partner that belongs to one (`accountMayWriteProject`, `accountMayWritePartner`). On every other event or partner it needs the page's password like anyone else: a protected editor asks for it, an unprotected one opens read-only.
- Figures are saved one by one, never as a whole object. A whole `stats` from anyone but an administrator is answered with 409 `STATS_WHOLE_REFUSED` and a request to reload the editor; from an administrator each value in it is written and nothing is removed.
- A grant holder may change only what its editor saves, and so may a signed-in account whose role is not admin or superadmin (guest, user, api). `PUT /api/projects` accepts `EVENT_EDITOR_WRITABLE_FIELDS` from them: stats (field-level `statsChanges` / `statsRemoved` / `statsIncrements`), hashtags and categorizedHashtags; the event's name and date and its partner, style and template references are ignored. `PUT /api/partners` accepts `PARTNER_EDITOR_WRITABLE_FIELDS`: report content, emoji, logo, style, template and the events-list switches. Other fields are ignored and stay with admin and superadmin sessions, the role `requireAdmin` asks for on POST and DELETE of the same routes.
- An event editor has one `edit` password, whichever of its addresses (editSlug, `_id`) it is set on. `getOrCreatePagePassword` deletes the row on the other address when it creates or regenerates one; `removePagePassword` removes the rows on both; `GET /api/page-passwords` reports the editor protected when either has one. Before, removing the current password brought an older one left on the other address back into force, while Share called the editor unprotected.
- Editor URLs never reach Google Analytics (`components/GoogleAnalytics.tsx`): an unprotected editor's `/edit/<editSlug>` link is a write credential. The tag is not loaded on `/edit/*`, `/partner-edit/*` or `/organization-edit/*`, measurement is switched off while one is shown after client-side navigation, and a page location that names one is reported as `/edit/[slug]`.
- Both editor loaders return `canSave`, computed by the same rule as the save routes. With `canSave: false` the editor is read-only (every input disabled, a notice at the top), not a form that silently stores nothing. A refused save answers 401 `EDIT_ACCESS_REQUIRED`. The editor keeps the change queued and in a local draft, re-loads the page to renew or re-issue the grant (or shows the password prompt), and resumes saving.

**Who may write what** (every write handler names one of these; `tests/api-mutation-auth.test.ts` checks it):

| What | Who |
|------|-----|
| Shared setup: styles, templates, charts, blocks, fonts, content assets, grid, brands, clubs, sync jobs, V3 records | `requireAdmin`, or `withOrgContext(..., { minRole: 'admin' })` |
| One event or partner | administrator, an account of the organization that owns it, or the page's grant |
| Google Sheet pull and push | administrator; for a single event also its organisers' accounts (`requireAdminOrEventAccount`) |
| Report variants | administrator, or an account of the organization that owns the report (`requireReportOwnerAccess`) |
| Image uploads | administrator, an account with an organization, or any edit grant (`requireUploadAccess`) |
| `/api/integrations/*` | the calling app's own key |

**Admin Session (SSO):**
- Admins log in via DoneIsBetter SSO (OAuth2). The email+password login is retired (`POST /api/admin/login` → 410 Gone); the `users` collection holds the auto-provisioned profile and role, not a login credential.
- Successful login mints a JWT signed HS256 with `JWT_SECRET` (`lib/sessionTokens.ts:2`); the old unsigned base64 format was removed (F-002)
- Payload: `{userId, role, expiresAt, token}` plus the standard `iat`/`exp` claims
- Cookie: HttpOnly, SameSite=Lax, Secure (production), 7-day expiration
- `middleware.ts` verifies the signature and expiry of this cookie with Web Crypto (`lib/edgeSessionToken.ts`) before any `/admin/**` page loads (F-003, #392, 502b72f6); user existence and role are checked per route by `getAdminUser()` / `requireAdmin()`

**Stakeholder Session (messmass#231, 0a0e9f49):**
- An admin invites an external sponsor/agency/media/operator with `POST /api/stakeholder/invite`, which writes a grant (email, role, scope) to the `stakeholder_grants` collection (`lib/stakeholderGrants.ts`).
- The stakeholder signs in through the same SSO client via `GET /api/auth/sso/stakeholder-login`; `GET /api/auth/sso/stakeholder-callback` exchanges the code exactly like the admin callback, then looks the verified email up in `stakeholder_grants` instead of the SSO per-app permission store, so no SSO staff permission is needed.
- On a match it sets a separate HttpOnly `stakeholder-session` cookie (JWT HS256, `JWT_SECRET`, 30 days; `lib/auth/stakeholderSession.ts`) scoped to one report.
- `requireStakeholderRole` (`lib/apiGuards.ts`) is the guard for it; as of 7aa072cf no route consumes it yet. The `stakeholder-callback` redirect_uri must be registered on SSO before the flow is reachable.

**Page-Specific Passwords:**
- Each page (`event-report`, `partner-report`, `organization-report`, `competition-report`, `edit`, `partner-edit`, `organization-edit`, `filter`, `hashtag`, `global-report`) can have a unique MD5-style token (32 hex chars)
- Generated via `randomBytes(16).toString('hex')` (Node crypto)
- Stored in MongoDB `page_passwords` collection with usage tracking
- Optional expiration date (`expiresAt`) for temporary access

---

## Database Schema

### Users Collection (`users`)

```typescript
// UserDoc in lib/users.ts; roles from lib/roles.ts:13
{
  _id: ObjectId,                    // MongoDB auto-generated ID
  email: string,                     // Unique, lowercase, indexed
  name: string,                      // Display name (e.g., "John Doe")
  role: 'guest' | 'user' | 'admin' | 'superadmin' | 'api',
  password?: string,                 // Legacy plaintext local password (deprecated)
  passwordHash?: string,             // Bcrypt hash of the local password
  apiKeyHash?: string,               // Bcrypt hash of the public API key (the only API credential)
  apiKeyEnabled?: boolean,           // Public API access on/off (default false)
  apiUsageCount?: number,
  lastAPICallAt?: string,
  apiWriteEnabled?: boolean,         // Public API write access on/off (default false)
  apiWriteCount?: number,
  lastAPIWriteAt?: string,
  ssoUserId?: string,                // SSO subject id (OIDC sub)
  roleManagedLocally?: boolean,      // Role pinned in messmass; SSO login leaves it alone
  organizationIds?: string[],        // V3 organization scoping
  lastLogin?: string,
  createdAt: string,                 // ISO 8601 with milliseconds (UTC)
  updatedAt: string                  // ISO 8601 with milliseconds (UTC)
}
```

**Indexes:**
- `email` (unique, ascending)

**Example Document:**
```json
{
  "_id": "507f1f77bcf86cd799439011",
  "email": "admin@messmass.com",
  "name": "System Administrator",
  "role": "superadmin",
  "createdAt": "2025-01-27T10:00:00.000Z",
  "updatedAt": "2025-01-27T12:00:00.000Z"
}
```

### Page Passwords Collection (`page_passwords`)

```typescript
{
  _id: ObjectId,                     // MongoDB auto-generated ID
  pageId: string,                     // Project slug, edit slug, or filter hash
  pageType: 'event-report' | 'partner-report' | 'organization-report' | 'competition-report' | 'edit'
          | 'partner-edit' | 'organization-edit' | 'filter' | 'hashtag'
          | 'global-report',  // lib/pagePassword.ts PageType; global-report uses pageId 'all'
  password: string,                   // MD5-style random token (32 hex chars)
  createdAt: string,                  // ISO 8601 with milliseconds (UTC)
  expiresAt?: string,                 // Optional expiration (null = never expires)
  usageCount: number,                 // Number of successful validations
  lastUsedAt?: string                 // Last successful validation timestamp
}
```

**Indexes:**
- `{pageId: 1, pageType: 1}` (compound, unique)
- `expiresAt` (ascending, for cleanup queries)

**Example Document:**
```json
{
  "_id": "507f191e810c19729de860ea",
  "pageId": "championship-final-2025",
  "pageType": "event-report",
  "password": "d4e5f6a1b2c3789012345678901234cd",
  "createdAt": "2025-01-27T12:00:00.000Z",
  "expiresAt": null,
  "usageCount": 42,
  "lastUsedAt": "2025-01-27T16:15:00.000Z"
}
```

---

## Admin Authentication

### Login: retired local endpoint + the real SSO callback

**`POST /api/admin/login` is retired (410 Gone).** `app/api/admin/login/route.ts`'s POST
handler returns `410` with `{ error: 'Local login has been removed. Sign in with
DoneIsBetter instead.', ssoLoginUrl: '/api/auth/sso/login' }`. There is no
email/password verification, no local password store, and no `crypto.randomBytes` session
token. The only live method on that route is `DELETE` (logout).

**The real interactive login is the SSO callback.**

**Implementation:** `app/api/auth/sso/login/route.ts` (redirect out) and
`app/api/auth/sso/callback/route.ts` (code exchange + session mint); OAuth client in
`lib/auth/ssoOAuth.ts`; permission read in `lib/auth/ssoPermissions.ts`; session mint in
`lib/auth/mintSession.ts`.

**Flow:**
1. `GET /api/auth/sso/login` → 307 to `SSO_BASE_URL/api/oauth/authorize`
   (`response_type=code`, scopes `openid profile email`; confidential client sends no PKCE
   challenge, public client uses PKCE S256).
2. `GET /api/auth/sso/callback?code=...` exchanges the code at
   `SSO_BASE_URL/api/oauth/token` (`grant_type=authorization_code`) for access/refresh/id
   tokens.
3. Reads the caller's role + access from the central per-app permission store
   (`GET /api/users/{userId}/apps/{clientId}/permissions` → `{ hasAccess, status, role }`).
4. Approved (`hasAccess && status === 'approved'`) → resolve-or-**create** the local user
   (`lib/auth/mintSession.ts`), mint the session, set cookies. Denied → redirect with
   `error=no_access`.

**Cookies set by the callback:**
```typescript
// __Host-admin-session (admin-session in development) — the session JWT, for this host only.
// Written and read only by lib/auth/sessionCookie.ts; a former admin-session cookie is exchanged on first use.
{ httpOnly: true, secure: true /* prod */, sameSite: 'lax', maxAge: 604800 /* 7d */, path: '/' }
// auth-source=sso — readable by client + checked by middleware for dashboard routes (NOT httpOnly)
// sso-tokens — HttpOnly, host-only; holds the SSO tokens for logout revocation
```

**Session token structure (JWT, HS256):**
```typescript
// Signed with JWT_SECRET (>=32 chars, required in production). The old unsigned
// base64-JSON token was REMOVED, not just disabled, because it was forgeable (audit F-002).
{
  userId: string,   // MongoDB ObjectId as string
  role: 'guest' | 'user' | 'admin' | 'superadmin' | 'api',
  // standard JWT claims: iat, exp (7 days)
}
```
`lib/sessionTokens.ts` (`generateSessionToken` / `validateSessionToken`) issues and
verifies these with `jsonwebtoken` HS256.

### Session Validation: `getAdminUser()`

**File:** `lib/auth.ts`

**Process:**
1. Read the session cookie from the request (`readSessionCookie`, `lib/auth/sessionCookie.ts`)
2. Verify the JWT signature with `JWT_SECRET` (HS256) via `validateSessionToken` — a
   tampered or unsigned token is rejected here
3. Check expiration (`exp`); reject if expired
4. Query MongoDB for the user by `userId`, and refuse a session that was signed out (`lib/auth/revokedSessions.ts`)
5. Return sanitized `AdminUser` object (or `null`)

**Response Types:**

Success:
```typescript
{
  id: "507f1f77bcf86cd799439011",
  name: "John Doe",
  email: "john@messmass.com",
  role: "admin",
  permissions: ["read", "write", "delete", "manage-users"]
}
```

Failure:
```typescript
null  // Indicates no valid session
```

**Usage in API Routes:**
```typescript
import { getAdminUser } from '@/lib/auth'

export async function GET(request: NextRequest) {
  const user = await getAdminUser()

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // User is authenticated, proceed with logic
  return NextResponse.json({ success: true, user })
}
```

### Logout Endpoint: `DELETE /api/admin/login`

**Request:**
```typescript
// No body required, cookie deletion is automatic
fetch('/api/admin/login', { method: 'DELETE' })
```

**Response:**
```json
{
  "success": true,
  "message": "Logged out successfully"
}
```

**Implementation:**
```typescript
// app/api/admin/login/route.ts: ends the session on the server (revokeSession), revokes the SSO tokens,
// then deletes the cookies (clearSessionCookies).
```

### Auth Check Endpoint: `GET /api/auth/check`

**Purpose:** Verify current session status (for client-side checks)

**Response (Authenticated):**
```json
{
  "authenticated": true,
  "user": {
    "name": "John Doe",
    "email": "john@messmass.com",
    "role": "admin"
  }
}
```

**Response (Not Authenticated):**
```json
{
  "authenticated": false,
  "user": null
}
```

---

## Page-Level Access Control

### One read gate for every report: `gateScope` (`lib/pageAccess.ts`)

Every report page and report feed decides access through `gateScope` (security-embargo issue 9). It checks every id the report answers to (`lib/reportAccessIds.ts`: an event's `viewSlug`, `_id` and URL id; a partner's canonical slug, `_id`, view and legacy slugs; an organization's `_id`, slug and URL id; a saved filter's slug and `_id`) and, with `?variant=`, each of those ids with `::variant=<slug>`. A variant password only adds protection; a base password still applies. A bare-hashtag filter page (`/filter/<tag>`) is also protected by the hashtag's own password, and an unsaved list of hashtags needs every protected one unlocked. Order of checks: no password on any id → open; a grant newer than the password on any id → open; an admin or superadmin session → open; a session whose `organizationIds` contain the report owner's organization → open (hashtag, filter and global reports have no owner, so never by scope); any other signed-in session → **`PAGE_ACCESS_SESSION_BYPASS`**: `log` (default for the first release: let through and logged as `page_access.session_bypass_would_deny` with role and page type only) or `enforce` (asked for the password). The 401 body adds `gate: { pageType, pageId }`, the password to ask for. After the 7-day log review the variable is set to `enforce` (code-free change; rollback: set it back to `log`).

### Generate Password: `POST /api/page-passwords`

**File:** `app/api/page-passwords/route.ts`

**Runtime:** Node.js (required for `crypto.randomBytes()`)

**Request:**
```json
{
  "pageId": "championship-final-2025",
  "pageType": "event-report",
  "regenerate": false
}
```

**Response:**
```json
{
  "success": true,
  "shareableLink": {
    "url": "https://messmass.com/report/championship-final-2025",
    "password": "d4e5f6a1b2c3789012345678901234cd",
    "pageType": "event-report",
    "expiresAt": null
  },
  "pagePassword": {
    "pageId": "championship-final-2025",
    "pageType": "event-report",
    "password": "d4e5f6a1b2c3789012345678901234cd",
    "createdAt": "2025-01-27T16:00:00.000Z",
    "usageCount": 0
  }
}
```

**Parameters:**
- `pageId`: Unique identifier (slug) for the page
- `pageType`: One of `event-report`, `partner-report`, `organization-report`, `competition-report`, `edit`,
  `partner-edit`, `organization-edit`, `filter`, `hashtag`, `global-report`
- `regenerate`: If `true`, creates new password (invalidates old one)

**Security:**
- ✅ Rate limited (30 requests/minute)
- ❌ CSRF exempt (authentication endpoint)
- ✅ Admin authentication recommended (but not required)

### Validate Password: `PUT /api/page-passwords`

**Request:**
```json
{
  "pageId": "championship-final-2025",
  "pageType": "event-report",
  "password": "d4e5f6a1b2c3789012345678901234cd"
}
```

**Response (Valid):**
```json
{
  "success": true,
  "isValid": true,
  "isAdmin": false,
  "message": "Page password accepted"
}
```

**Response (Admin Bypass):**
```json
{
  "success": true,
  "isValid": true,
  "isAdmin": true,
  "message": "Admin session accepted"
}
```

**Response (Invalid):**
```json
{
  "success": false,
  "isValid": false,
  "isAdmin": false,
  "error": "Invalid password"
}
```

**Admin Bypass Logic:**
```typescript
// 1. Check for admin session first
const admin = await getAdminUser()
if (admin) {
  return { success: true, isValid: true, isAdmin: true }
}

// 2. Only validate page password if no admin session
const validation = await validatePagePassword(pageId, pageType, password)
return { success: true, isValid: validation, isAdmin: false }
```

**Usage Tracking:**
On successful validation, the system automatically:
- Increments `usageCount` by 1
- Updates `lastUsedAt` timestamp to current time
- Logs access event for audit trail

### Check Status: `GET /api/page-passwords`

**File:** `app/api/page-passwords/route.ts`

Read-only -- never creates or changes anything, unlike `POST`. Added so `SharePopup` no longer
has to call `POST` just to check whether a page is protected (that used to silently
password-protect any previously-public page the moment an admin opened the Share dialog).

**Request:**
```
GET /api/page-passwords?pageId=championship-final-2025&pageType=event-report
```

**Response:**
```json
{
  "success": true,
  "url": "https://messmass.com/report/championship-final-2025",
  "isProtected": true
}
```

**Parameters:**
- `pageId`: Unique identifier (slug) for the page
- `pageType`: One of `event-report`, `partner-report`, `organization-report`, `competition-report`, `edit`,
  `partner-edit`, `organization-edit`, `filter`, `hashtag`, `global-report`

**Security:**
- ✅ Requires a signed-in session (`requireSession()`) -- returns 401 `UNAUTHENTICATED` otherwise
- ✅ Requires the caller have a genuine relationship to the specific `pageId`+`pageType` --
  an organization member, a holder of a page-specific access grant, or superadmin -- returns
  403 `FORBIDDEN` otherwise (fails closed on any unresolvable scope)
- ❌ No CSRF check needed (read-only, no state change)

### Remove Password: `DELETE /api/page-passwords`

**File:** `app/api/page-passwords/route.ts`

Removes password protection entirely, making the page public. Used by `SharePopup`'s
"Remove password protection" action.

**Request:**
```
DELETE /api/page-passwords?pageId=championship-final-2025&pageType=event-report
```

**Response:**
```json
{
  "success": true,
  "removed": true
}
```
`removed` distinguishes "this call actually deleted a password record" (`true`) from "there was
nothing to delete" (`false`) -- both are a 200 success; only the boolean differs.

**Parameters:**
- `pageId` / `pageType`: same as `GET`, above.

**Security:**
- ✅ Requires a signed-in session (`requireSession()`) -- returns 401 `UNAUTHENTICATED` otherwise
- ✅ Requires the caller have a genuine relationship to the specific `pageId`+`pageType`, same
  scoped-access check as `GET` above -- returns 403 `FORBIDDEN` otherwise

### Password Statistics: `getPasswordStats()`

**File:** `lib/pagePassword.ts`

**Purpose:** Monitor password usage for security auditing

**Usage:**
```typescript
import { getPasswordStats } from '@/lib/pagePassword'

// Global statistics
const globalStats = await getPasswordStats()
// {
//   total: 150,
//   used: 98,
//   neverUsed: 52,
//   mostUsed: {
//     pageId: "championship-final-2025",
//     pageType: "event-report",
//     usageCount: 247,
//     lastUsedAt: "2025-01-27T16:25:00.000Z"
//   }
// }

// Page-specific statistics
const pageStats = await getPasswordStats('championship-final-2025')
// {
//   total: 1,
//   used: 1,
//   neverUsed: 0,
//   mostUsed: { ... }
// }
```

---

## Security Layers

### 1. Rate Limiting

**Purpose:** Prevent DDoS attacks and brute-force attempts

**Implementation:** `lib/rateLimit.ts`

**Algorithm:** Fixed-window counter per client IP and path (not a token bucket, no sliding window)

**Rate Limits:**

| Endpoint Type | Window | Max Requests | Use Case |
|---------------|--------|--------------|----------|
| Authentication | 15 min | 5 | `/api/admin/login`, `/api/auth/*` (not DELETE) |
| Editor Saves | 1 min | 120 | `PUT /api/projects`, `PUT /api/partners`, `PUT /api/partners/edit/<id-or-slug>` |
| Write Operations | 1 min | 30 | Other POST, PUT, PATCH, DELETE (including `PUT /api/page-passwords`) |
| Read Operations | 1 min | 120 | GET requests, including the API calls a report page makes |
| Public Pages | 1 min | 60 | `GET`/`HEAD` of `/report/*`, `/partner-report/*`, `/filter/*`, `/hashtag/*` (the page document) |

**Response Headers:**
```http
X-RateLimit-Limit: 5
X-RateLimit-Remaining: 3
X-RateLimit-Reset: 2025-01-27T16:45:00.000Z
```

**Rate Limit Exceeded:**
```json
{
  "error": "Too many requests",
  "retryAfter": 847,
  "resetTime": "2025-01-27T16:45:00.000Z"
}
```

**Identifier Strategy:**
```typescript
// Priority order for client identification:
1. X-Forwarded-For header (behind proxy/CDN)
2. X-Real-IP header (Vercel-specific)
3. Host header (fallback)
```

### 2. CSRF Protection

**Purpose:** Prevent cross-site request forgery attacks

**Implementation:** `lib/csrf.ts`

**Method:** Double-submit cookie pattern

**Process:**
1. Token Generation: 32 bytes cryptographically secure random
2. Cookie Storage: HttpOnly, SameSite=Lax, 24-hour expiration
3. Header Validation: Compare `X-CSRF-Token` header with cookie value
4. Constant-Time Comparison: Prevents timing attacks

**Protected Methods:**
- ✅ POST
- ✅ PUT
- ✅ DELETE
- ✅ PATCH

**Exempt Methods:**
- ❌ GET (safe by HTTP spec)
- ❌ HEAD (safe by HTTP spec)
- ❌ OPTIONS (preflight requests)

**Exempt Endpoints:**
```typescript
[
  '/api/admin/login',      // Can't have CSRF token before authentication
  'PUT /api/page-passwords' // Checking a page password; setting or removing one needs the token
]
```

**Client Usage:**
```typescript
import { apiPost } from '@/lib/apiClient'

// Automatic CSRF token handling
const response = await apiPost('/api/projects', {
  eventName: 'Championship Final 2025',
  eventDate: '2025-01-27'
})
```

### 3. CORS Configuration

**Purpose:** Control cross-origin access for security

**Implementation:** `lib/cors.ts`

**Allowed Origins:** there is no hard-coded list. `ALLOWED_ORIGINS` (environment variable) holds a comma-separated list of exact origins, for example `https://messmass.com,https://preview.messmass.com`, with no wildcards. When it is unset, only `localhost` and `127.0.0.1` origins (any port) are allowed (`isOriginAllowed` in `lib/cors.ts`). The architecture overview has a short CORS section: [architecture.md](../architecture.md), "6. CORS".

**Response Headers:**
```http
Access-Control-Allow-Origin: https://messmass.com
Access-Control-Allow-Credentials: true
Access-Control-Allow-Methods: GET,POST,PUT,DELETE,PATCH,OPTIONS
Access-Control-Allow-Headers: Content-Type, X-CSRF-Token, Authorization
Vary: Origin
```

### 4. Audit Logging

**Purpose:** Track all authentication and access events

**Implementation:** `lib/logger.ts`

**Log Levels:**
- `DEBUG`: Development diagnostics
- `INFO`: Successful operations
- `WARN`: Security violations, rate limits
- `ERROR`: Failed operations, exceptions

**Log Format (Production):**
```json
{
  "level": "INFO",
  "message": "User authenticated",
  "timestamp": "2025-01-27T16:30:00.000Z",
  "userId": "507f1f77bcf86cd799439011",
  "email": "admin@messmass.com",
  "ip": "192.168.1.100",
  "userAgent": "Mozilla/5.0..."
}
```

**Sensitive Data Redaction:**
Automatically removes:
- `password` fields
- `token` values
- Cookie values
- Authorization headers

---

## Implementation Patterns

### Pattern 1: Server Component with Admin Check

```typescript
// app/admin/dashboard/page.tsx
import { getAdminUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

export default async function DashboardPage() {
  // Server-side authentication check
  const user = await getAdminUser()

  if (!user) {
    redirect('/admin/login')
  }

  return (
    <div>
      <h1>Welcome, {user.name}</h1>
      <p>Role: {user.role}</p>
    </div>
  )
}
```

### Pattern 2: API Route with Admin Check

```typescript
// app/api/admin/sensitive-data/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth'

export async function GET(request: NextRequest) {
  const user = await getAdminUser()

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Super-admin only
  if (user.role !== 'super-admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // Fetch and return sensitive data
  const data = await getSensitiveData()
  return NextResponse.json({ success: true, data })
}
```

### Pattern 3: Dual-Layer Protection (Admin OR Password)

```typescript
// app/api/protected-data/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth'
import { validatePagePassword } from '@/lib/pagePassword'

export async function POST(request: NextRequest) {
  // Layer 1: Check admin session (bypass)
  const admin = await getAdminUser()
  if (admin) {
    const data = await getData()
    return NextResponse.json({ success: true, data })
  }

  // Layer 2: Validate page password
  const { pageId, pageType, password } = await request.json()
  const isValid = await validatePagePassword(pageId, pageType, password)

  if (!isValid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Valid page password, proceed
  const data = await getData()
  return NextResponse.json({ success: true, data })
}
```

---

## Troubleshooting Guide

### Issue 1: Cookie Not Persisting

**Symptoms:**
- Login returns 200 OK
- Subsequent requests show 401 Unauthorized
- `getAdminUser()` returns null

**Diagnosis:**
```bash
# Check browser DevTools → Application → Cookies
# Look for 'admin-session' cookie
# Verify Domain, Secure, HttpOnly, SameSite attributes
```

**Common Causes:**
1. Domain mismatch (cookie domain doesn't match request domain)
2. Secure flag (using HTTP instead of HTTPS in production)
3. SameSite=Strict (browser blocking cookie on cross-origin navigation)
4. Browser settings (cookies disabled or third-party cookies blocked)

**Solutions:**
```typescript
// Fix 1: Ensure domain matches environment
const domain = isProduction ? '.messmass.com' : undefined

// Fix 2: Conditional Secure flag
const secure = isProduction  // false in dev (HTTP allowed)

// Fix 3: Use SameSite=Lax (not Strict)
sameSite: 'lax'  // Allows navigation-initiated requests
```

### Issue 2: CSRF Token Validation Failed

**Symptoms:**
- POST/PUT/DELETE requests return 403 Forbidden
- Error: "Invalid CSRF token"
- Works in Postman/curl but not in browser

**Solution:**
```typescript
// Use apiClient for automatic CSRF handling
import { apiPost } from '@/lib/apiClient'

// ✅ CORRECT: Automatic CSRF token
const data = await apiPost('/api/projects', { eventName: 'New Event' })

// ❌ WRONG: Manual fetch without CSRF
fetch('/api/projects', {
  method: 'POST',
  body: JSON.stringify({ eventName: 'New Event' })
})
```

### Issue 3: Rate Limit Exceeded

**Symptoms:**
- 429 Too Many Requests
- `Retry-After` header present
- Happens during development/testing

**Solutions:**
```typescript
// Option 1: Wait for rate limit reset
const retryAfter = response.headers.get('Retry-After')
setTimeout(() => retry(), retryAfter * 1000)

// Option 2: Increase limits in development
if (process.env.NODE_ENV === 'development') {
  RATE_LIMITS.AUTH.maxRequests = 100  // Higher limit for testing
}
```

---

## Performance Metrics

### Authentication Performance (Average)

**Login Flow:**
- Database query: 12ms
- Password comparison: <1ms
- Session token generation: 2ms
- Cookie setting: 1ms
- **Total: ~16ms**

**Session Validation:**
- Cookie read: <1ms
- Base64 decode + JSON parse: <1ms
- Expiration check: <1ms
- Database query: 8ms
- **Total: ~10ms**

**Page Password Validation:**
- Cookie check (admin bypass): <1ms
- Database query: 10ms
- Password comparison: <1ms
- Usage counter update: 5ms
- **Total: ~16ms**

### Security Layer Overhead (Per Request)

- Rate limiting: +2ms
- CSRF validation: +1ms (state-changing requests only)
- CORS headers: <1ms
- Audit logging: +1ms
- **Total: ~4ms (negligible)**

### Database Performance

**Users Collection:**
- Find by email: 8-12ms (indexed)
- Find by ID: 6-10ms (indexed)
- Create user: 15-20ms
- Update user: 10-15ms

**Page Passwords Collection:**
- Find by pageId: 8-12ms (compound index)
- Create password: 15-20ms
- Increment usage: 5-8ms

---

## Audit & Compliance

### Access Levels for External Auditors

**Level 1: Public Stats Viewer**
- Access: Page password only
- Can see: Public activation reports, charts, demographics
- Cannot see: Partner profiles, raw clicker data, admin configuration

**Level 2: Read-Only Admin Access**
- Access: Dedicated read-only admin account
- Can see: All events, partners, hashtags, charts, user list
- Cannot do: Create, edit, delete records or change configuration

**Level 3: MongoDB Atlas Read-Only**
- Access: MongoDB Atlas invite with read-only role
- Can see: All collections (read-only), indexes, schema, metrics
- Cannot do: Modify data, create/drop collections, access credentials

**Level 4: GitHub Repository Access**
- Access: GitHub collaborator invite (read-only)
- Can see: Full source code, commit history, documentation
- Cannot do: Push commits, create branches, approve/merge PRs

### Data Sensitivity Classification

| Collection | Sensitivity | Auditor Access | Notes |
|------------|-------------|----------------|-------|
| `projects` | Low (aggregate data) | ✅ Full read | Event statistics, no PII |
| `partners` | Medium (business data) | ✅ Full read | Organizational profiles, no personal data |
| `bitly_links` | Low (marketing data) | ✅ Full read | Public URL tracking |
| `users` | High (admin PII) | ⚠️ Redacted read | Emails visible, passwords hashed |
| `notifications` | Low (activity log) | ✅ Full read | System notifications, no sensitive content |
| `chartConfigurations` | Low (config) | ✅ Full read | Chart definitions |
| `variablesConfig` | Low (config) | ✅ Full read | Variable metadata |

---

## API Reference Summary

### Admin Authentication

- `POST /api/admin/login` - **410 Gone** (retired; use SSO). `DELETE` still logs out.
- `DELETE /api/admin/login` - Logout (delete session cookie)
- `GET /api/auth/check` - Check current session status

### Page Password Management

- `GET /api/page-passwords` - Check protection status (read-only)
- `POST /api/page-passwords` - Generate/retrieve page password
- `PUT /api/page-passwords` - Validate page password
- `DELETE /api/page-passwords` - Remove password protection

### User Management (Admin Only)

- `GET /api/admin/local-users` - List all admin users
- `POST /api/admin/local-users` - Create new admin user
- `PUT /api/admin/local-users/[id]` - Regenerate user password
- `DELETE /api/admin/local-users/[id]` - Delete admin user
- `POST /api/admin/local-users/[id]/api-access` - Rotate the user's API key (admin/superadmin; plaintext returned once)
- `PUT /api/admin/local-users/[id]/api-access` - Enable/disable the user's API access (`{ enabled }`)

---

## Key Files Reference

**Core Authentication:**
- `lib/auth.ts` - Session validation and admin user helpers
- `lib/users.ts` - User CRUD operations and database helpers
- `lib/pagePassword.ts` - Page password generation and validation
- `app/api/admin/login/route.ts` - Login and logout endpoints
- `app/api/page-passwords/route.ts` - Page password endpoints

**Security:**
- `middleware.ts` - Rate limiting, CSRF, CORS, logging
- `lib/rateLimit.ts` - Rate limiting implementation
- `lib/csrf.ts` - CSRF protection implementation
- `lib/cors.ts` - CORS configuration
- `lib/logger.ts` - Audit logging system
- `lib/apiClient.ts` - Client-side API wrapper with CSRF handling

**Configuration:**
- `lib/config.ts` - Environment configuration
- `lib/mongodb.ts` - MongoDB connection
- `lib/db.ts` - Database helper functions

---

## Future Enhancements

### Planned (High Priority)

1. **Password Change on First Login**
   - Force password reset after initial setup
   - Email-based password reset flow

2. **Two-Factor Authentication (2FA)**
   - TOTP-based (Google Authenticator, Authy)
   - SMS backup codes

3. **Session Management Dashboard**
   - View active sessions per user
   - Remote session termination

4. **Audit Log UI**
   - Search and filter auth events
   - Export logs for compliance

### Planned (Medium Priority)

5. **Resource-Level Permissions**
   - Per-role permissions already exist (`lib/roles.ts` `ROLE_PERMISSIONS`, F-005/#391):
     superadmin read/write/delete/manage-users, admin read/write/delete, api/user/guest
     read. Still planned: per-project/resource-level permissions.

6. **Email Notifications**
   - Login from new device
   - Password change confirmation

DoneIsBetter SSO (OAuth2) is not planned work: it is already the only interactive sign-in
(see "Admin Authentication" above).

---

## Machine API Keys

Public REST callers (`/api/public/*` only) authenticate with a per-user Bearer key checked by
`requireAPIAuth` (`lib/apiAuth.ts`).

- **Issuing / rotating**: the admin users page's "Rotate API Key" action calls
  `POST /api/admin/local-users/[id]/api-access`. Since 12.3.37 it requires an `admin` or
  `superadmin` session, and only a superadmin can act on a superadmin's key. A fresh key is
  generated, only its bcrypt hash is stored (`apiKeyHash`), and the plaintext is returned
  exactly once.
- **Enable / disable**: `PUT` on the same route with `{ enabled: boolean }` toggles
  `apiKeyEnabled` (same role rule). `apiWriteEnabled` is checked only by
  `requireAPIWriteAuth`, which no route calls as of 7aa072cf, and no admin endpoint
  sets it (`toggleAPIWriteAccess` in `lib/users.ts` has no route caller).
- **No password fallback**: login passwords are never accepted as API keys; the legacy
  password-as-key path was removed (e7b82f5c, #397/F-011). An account without an
  `apiKeyHash` has no working key until an admin rotates one.
- **Error codes** (`lib/apiAuth.ts`): `MISSING_TOKEN`, `INVALID_TOKEN`,
  `API_ACCESS_DISABLED`, `AUTH_ERROR` and `COOKIES_NOT_ALLOWED` (all 401),
  `WRITE_ACCESS_DISABLED` (403).

---

**Document Status:** ✅ Production-Ready
**Review Date:** 2025-01-27T12:31:36.000Z
**Approved For:** Professional Code Review, Enterprise Deployment, Team Onboarding
**Maintained By:** Security

---

*This document consolidates and replaces:*
- *AUTHENTICATION_AND_ACCESS.md (v8.0.0)*
- *AUTHENTICATION_SYSTEM.md (v6.31.0)*
- *docs/audit/08_ACCESS_DOCUMENTATION.md (v6.22.3)*
