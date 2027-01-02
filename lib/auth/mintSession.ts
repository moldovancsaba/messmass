// lib/auth/mintSession.ts
// WHAT: Resolves/auto-provisions the local messmass user for an
//     already-verified SSO identity + permission, mints a session token,
//     and sets the session cookies (lib/auth/sessionCookie.ts) on `response`.
// WHY: Used by the browser-facing OAuth callback (app/api/auth/sso/callback).

import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  createUser,
  findUserByEmail,
  findUserBySsoId,
  getUsersCollection,
  updateUserLastLogin,
  type UserRole,
} from '@/lib/users';
import { generateSessionToken, type SessionTokenData } from '@/lib/sessionTokens';
import { hasAppAccess, type AppPermission } from '@/lib/auth/ssoPermissions';
import { logAuthSuccess } from '@/lib/logger';
import { SESSION_MAX_AGE_SECONDS, setSessionCookies } from '@/lib/auth/sessionCookie';
import config from '@/lib/config';

const SSO_TOKENS_COOKIE = 'sso-tokens';

/** SSO app-role -> messmass's local role set. 'none' is handled via hasAppAccess() below. */
function mapSsoRoleToMessmassRole(ssoRole: AppPermission['role']): UserRole {
  if (ssoRole === 'superadmin') return 'superadmin';
  if (ssoRole === 'admin') return 'admin';
  return 'user';
}

export interface MintableSsoUser {
  id: string;
  email: string;
  name?: string;
}

export interface MintableSsoTokens {
  access_token: string;
  refresh_token?: string;
}

/** Returns null (and sets no cookies) if `permission` doesn't grant messmass access; the caller decides what to answer. */
export async function mintMessmassSessionForSsoUser(
  ssoUser: MintableSsoUser,
  permission: AppPermission,
  request: NextRequest,
  response: NextResponse,
  ssoTokens?: MintableSsoTokens
): Promise<{ userId: string; role: UserRole } | null> {
  if (!hasAppAccess(permission)) return null;

  // Resolve local user: by linked SSO id first, then by email (first-ever SSO
  // login for an existing local account links it), else auto-provision.
  let user = await findUserBySsoId(ssoUser.id);
  if (!user) {
    user = await findUserByEmail(ssoUser.email);
  }

  const mappedRole = mapSsoRoleToMessmassRole(permission.role);

  if (!user) {
    user = await createUser({
      email: ssoUser.email,
      name: ssoUser.name || ssoUser.email,
      role: mappedRole,
      ssoUserId: ssoUser.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } else {
    // SSO is the default source of truth for role, but a superadmin can pin a role
    // locally (roleManagedLocally) and that must survive the next sign-in -- before
    // this, the $set below silently reverted every local role change.
    // Access is NOT affected: hasAppAccess() above still gates sign-in, so a user
    // revoked in SSO cannot log in no matter what role is pinned here.
    const syncRole = !user.roleManagedLocally && user.role !== mappedRole;
    const linkSso = user.ssoUserId !== ssoUser.id;
    if (syncRole || linkSso) {
      const col = await getUsersCollection();
      const update: Record<string, unknown> = {
        ssoUserId: ssoUser.id,
        updatedAt: new Date().toISOString(),
      };
      if (syncRole) update.role = mappedRole;
      await col.updateOne({ _id: user._id }, { $set: update });
      user = { ...user, ssoUserId: ssoUser.id, ...(syncRole ? { role: mappedRole } : {}) };
    }
  }

  const tokenData: SessionTokenData = {
    token: crypto.randomBytes(32).toString('hex'),
    expiresAt: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000).toISOString(),
    userId: user._id!.toString(),
    role: user.role,
  };
  const sessionToken = generateSessionToken(tokenData);

  const isProduction = config.nodeEnv === 'production';

  const userId = user._id!.toString();
  try {
    await updateUserLastLogin(userId);
  } catch {
    // non-fatal
  }
  logAuthSuccess(userId, request.headers.get('x-forwarded-for') || undefined);

  // WHAT: Keep the SSO access/refresh tokens around (httpOnly, never sent to
  //     the client) so logout can revoke them at SSO instead of only
  //     forgetting the local session.
  // WHY: Without this, messmass had no way to end the SSO-side session at
  //     all -- logging out only cleared messmass's own cookie while the SSO
  //     tokens (and often SSO's own browser session) stayed live, so the
  //     very next SSO redirect silently signed the user back in.
  // SECURITY: host-only (no `domain` attribute), like the session cookie: only
  //     this app's own logout endpoint needs these credentials.
  if (ssoTokens?.access_token) {
    response.cookies.set(SSO_TOKENS_COOKIE, JSON.stringify(ssoTokens), {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
      path: '/',
    });
  }

  setSessionCookies(response, request.headers.get('host'), sessionToken);

  return { userId, role: user.role };
}
