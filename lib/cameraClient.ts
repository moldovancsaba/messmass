/**
 * Client for the camera provisioning API (camera PR #87). messmass (the master)
 * calls camera's token-authed /api/internal/messmass/* endpoints to create/link
 * organisations, partners and events. Auth = lib/security/integrationSecret.ts.
 */
import { NextRequest, NextResponse } from 'next/server';
import config from '@/lib/config';
import { checkCameraSecret, secretForCamera, type FromCamera, type ToCamera } from '@/lib/security/integrationSecret';

/**
 * WHAT: Validates that an inbound request comes from camera, with the secret of its purpose.
 * WHY: Used by every camera -> messmass endpoint under app/api/integrations/camera (partners, style-context,
 *     frame-context, link-stats and photo-stats), so the check stays in exactly one place. The other four routes in that
 *     folder (link-partners, provision-missing, link-existing, sync-linked) are operator calls and take the
 *     fanmass integration token instead (requireFanmassIntegrationAuth).
 */
export function assertCameraSecret(request: NextRequest, capability: FromCamera): NextResponse | null {
  const result = checkCameraSecret(request, capability);
  if (result === 'ok') return null;
  return result === 'not_configured'
    ? NextResponse.json({ success: false, error: 'camera_integration_not_configured' }, { status: 503 })
    : NextResponse.json({ success: false, error: 'invalid_camera_secret' }, { status: 401 });
}

function base(): string {
  return (config.cameraBaseUrl || '').replace(/\/$/, '');
}
export function cameraConfigured(capability: ToCamera = 'provision'): boolean {
  return Boolean(config.cameraBaseUrl && secretForCamera(capability));
}

async function req(method: string, path: string, body?: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(`${base()}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-messmass-secret': secretForCamera('provision'),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(`camera_${res.status}:${JSON.stringify(json).slice(0, 200)}`);
  }
  return (json.data !== undefined ? json.data : json) as Record<string, unknown>;
}

/**
 * WHAT: Best-effort cross-app login -- forwards the SSO access token messmass
 *     just received (never the refresh token) to camera's /api/internal/messmass/sso-session, which
 *     independently re-verifies them against SSO and mints a REAL camera
 *     session if the user has camera access. Returns the Set-Cookie
 *     header(s) camera produced (to be appended onto messmass's own
 *     response), or null if camera is unconfigured, unreachable, or the
 *     user doesn't have camera access -- all non-fatal, never throws.
 * WHY: Together with SESSION_COOKIE_DOMAIN=.messmass.com on camera's side,
 *     this is what makes "log into messmass -> also logged into camera"
 *     work without a second OAuth round-trip. See docs/... shared session.
 */
export async function pushSsoSessionToCamera(tokens: {
  access_token: string;
  expires_in: number;
}): Promise<string[] | null> {
  if (!cameraConfigured('session')) return null;
  try {
    const res = await fetch(`${base()}/api/internal/messmass/sso-session`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-messmass-secret': secretForCamera('session'),
      },
      body: JSON.stringify({
        accessToken: tokens.access_token,
        expiresIn: tokens.expires_in,
      }),
    });
    if (!res.ok) return null;
    const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    return cookies.length ? cookies : null;
  } catch {
    return null;
  }
}

export const cameraClient = {
  upsertOrganization: (name: string, messmassOrganizationId: string) =>
    req('POST', '/api/internal/messmass/organizations', { name, messmassOrganizationId }).then((d) => d.organization as { organizationId: string }),
  upsertPartner: (input: { name: string; messmassPartnerId: string; organizationId?: string; logoUrl?: string }) =>
    req('POST', '/api/internal/messmass/partners', input).then((d) => d.partner as { partnerId: string; linked: boolean; created: boolean }),
  findPartners: (params: { name?: string; messmassPartnerId?: string }) => {
    const q = new URLSearchParams();
    if (params.name) q.set('name', params.name);
    if (params.messmassPartnerId) q.set('messmassPartnerId', params.messmassPartnerId);
    return req('GET', `/api/internal/messmass/partners?${q.toString()}`).then((d) => (d.partners as Array<{ partnerId: string; name: string; messmassPartnerId?: string | null }>) || []);
  },
  provisionEvent: (input: {
    messmassEventId: string;
    partnerId: string;
    eventName: string;
    eventDate: string | null;
    cameraEventId?: string;
    replaceMessmassEventId?: string;
  }) =>
    req('POST', '/api/internal/messmass/events', input).then((d) => d.event as { eventId: string; mongoId: string; created: boolean }),
};
