import jwt from 'jsonwebtoken';
import { NextRequest, NextResponse } from 'next/server';
import { requiresCsrfProtection } from '@/lib/csrf';
import { clearSessionCookies, readSessionCookie, sessionCookieName, setSessionCookies } from '@/lib/auth/sessionCookie';

const HOST = 'www.messmass.com';
const SECRET = 'test-secret-at-least-32-characters-long-xx';
const env = process.env as Record<string, string | undefined>;
const before = { NODE_ENV: env.NODE_ENV, JWT_SECRET: env.JWT_SECRET, SSO_BASE_URL: env.SSO_BASE_URL };
beforeEach(() => { env.NODE_ENV = 'production'; env.JWT_SECRET = SECRET; delete env.SSO_BASE_URL; });
afterAll(() => { Object.assign(env, before); if (before.SSO_BASE_URL === undefined) delete env.SSO_BASE_URL; });

const token = (expiresIn: jwt.SignOptions['expiresIn'] = '3d') =>
  jwt.sign({ userId: 'u1', role: 'admin', token: 'id-1' }, SECRET, { algorithm: 'HS256', expiresIn });
const open = async (path: string, cookie: string, method = 'GET', host = HOST) => {
  const { middleware } = await import('@/middleware');
  return middleware(new NextRequest(`https://${host}${path}`, { method, headers: { cookie, host } }));
};

describe('the session cookie', () => {
  it('belongs to this host only, and the former ones are deleted', () => {
    const response = NextResponse.json({});
    setSessionCookies(response, HOST, 'value');
    const cookies = response.headers.getSetCookie();
    expect(cookies).toContain('__Host-admin-session=value; Path=/; Max-Age=604800; SameSite=Lax; Secure; HttpOnly');
    expect(cookies.filter((c) => c.includes('Domain=')).every((c) => c.includes('Max-Age=0'))).toBe(true);
    expect(cookies.filter((c) => c.startsWith('admin-session=;') && c.includes('Max-Age=0'))).toHaveLength(2);
    expect(cookies.at(-1)).toBe('auth-source=sso; Path=/; Max-Age=604800; SameSite=Lax; Secure');
  });

  it('never names the messmass.com domain on another host', () => {
    for (const host of ['messmass.doneisbetter.com', 'notmessmass.com', null]) {
      const response = NextResponse.json({});
      clearSessionCookies(response, host);
      expect(response.headers.getSetCookie().join()).not.toContain('Domain=');
    }
  });

  it('keeps its plain name outside production', () => {
    env.NODE_ENV = 'development';
    expect(sessionCookieName()).toBe('admin-session');
    expect(readSessionCookie({ get: (n) => (n === 'admin-session' ? { value: 'v' } : undefined) })).toEqual({ value: 'v', isOld: false });
  });
});

describe('someone signed in before the release', () => {
  it.each(['www.messmass.com', 'messmass.doneisbetter.com'])('stays signed in on %s and gets the new cookie with the same expiry', async (host) => {
    const old = token();
    const response = await open('/admin/events', `admin-session=${old}`, 'GET', host);
    expect(response.headers.get('location')).toBeNull();
    const issued = response.headers.getSetCookie().find((c) => c.startsWith('__Host-admin-session='))!;
    expect(issued).toContain(old);
    const maxAge = Number(issued.match(/Max-Age=(\d+)/)![1]);
    expect(Math.abs(maxAge - 3 * 24 * 60 * 60)).toBeLessThan(5);
  });

  it('is not exchanged by API calls, by a forged cookie, or when the new cookie is there', async () => {
    const issued = async (...args: Parameters<typeof open>) => (await open(...args)).headers.getSetCookie();
    expect(await issued('/api/auth/check', `admin-session=${token()}`)).toEqual([]);
    expect(await issued('/filter/x', 'admin-session=forged')).toEqual([]);
    expect(await issued('/admin/events', `__Host-admin-session=${token()}; admin-session=${token()}`)).toEqual([]);
    expect((await open('/admin/events', 'admin-session=forged')).headers.get('location')).toContain('/admin/login');
  });
});

describe('page passwords', () => {
  const needsToken = (method: string) => requiresCsrfProtection(new NextRequest(`https://${HOST}/api/page-passwords`, { method }));
  it('a visitor can enter one; creating or removing one needs the CSRF token', () => {
    expect(needsToken('PUT')).toBe(false);
    expect(needsToken('POST')).toBe(true);
    expect(needsToken('DELETE')).toBe(true);
  });
});
