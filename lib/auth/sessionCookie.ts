// lib/auth/sessionCookie.ts
// WHAT: The one reader and the one writer of the admin session cookies.
// WHY: The session belongs to this host only. Releases up to 12.11.32 set it for every
//     messmass.com host; those cookies are exchanged on first use, so people who were signed in
//     stay signed in (middleware.ts). The old name can go 7 days after the release, when every
//     old session has expired.
// HOW: Edge-safe (no Node imports): the middleware uses it too.

import type { NextResponse } from 'next/server';

const OLD_NAME = 'admin-session';
const OLD_DOMAIN = '.messmass.com';
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

const isSecure = () => process.env.NODE_ENV === 'production';

/** Over HTTPS the browser itself refuses a `__Host-` cookie that is not host-only and secure. */
export const sessionCookieName = () => (isSecure() ? `__Host-${OLD_NAME}` : OLD_NAME);

type CookieReader = { get(name: string): { value: string } | undefined };

/** The session token of a request. `isOld` is true when only the former cookie was sent. */
export function readSessionCookie(cookies: CookieReader): { value: string; isOld: boolean } | null {
  const current = cookies.get(sessionCookieName())?.value;
  if (current) return { value: current, isOld: false };
  const old = cookies.get(OLD_NAME)?.value;
  return old ? { value: old, isOld: true } : null;
}

function cookie(name: string, value: string, maxAge: number, extra = ''): string {
  return `${name}=${value}; Path=/; Max-Age=${Math.max(0, Math.floor(maxAge))}; SameSite=Lax${isSecure() ? '; Secure' : ''}${extra}`;
}

/**
 * WHAT: Writes the session cookies and deletes the former ones.
 * NOTE: Call it after every `response.cookies.set()`: that call rewrites all Set-Cookie headers from its own
 *     list, which holds one cookie per name, while a former cookie needs one deletion per domain.
 */
export function setSessionCookies(response: NextResponse, host: string | null, token: string, maxAge = SESSION_MAX_AGE_SECONDS): void {
  const add = (value: string) => response.headers.append('set-cookie', value);
  const onSharedDomain = isSecure() && /(^|\.)messmass\.com(:\d+)?$/.test(host || '');

  for (const name of [OLD_NAME, 'session-format']) {
    if (name !== sessionCookieName()) add(cookie(name, '', 0, '; HttpOnly'));
    if (onSharedDomain) add(cookie(name, '', 0, `; HttpOnly; Domain=${OLD_DOMAIN}`));
  }
  if (onSharedDomain) add(cookie('auth-source', '', 0, `; Domain=${OLD_DOMAIN}`));

  add(cookie(sessionCookieName(), token, maxAge, '; HttpOnly'));
  add(cookie('auth-source', token ? 'sso' : '', maxAge));
}

export function clearSessionCookies(response: NextResponse, host: string | null): void {
  setSessionCookies(response, host, '', 0);
}
