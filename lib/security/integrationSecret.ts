// lib/security/integrationSecret.ts
// WHAT: The one comparison for shared secrets, and which secret belongs to which call between messmass and camera.
// WHY: Every call used the same value (CAMERA_MESSMASS_INTERNAL_SECRET), so it could not be rotated for one purpose alone.
// HOW: A purpose uses its own variable when that is set and the shared value otherwise. Receiver first: an inbound purpose
//     with its own value still accepts the shared one until MESSMASS_CAMERA_LEGACY_SECRET_ACCEPTED=false.

import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import config from '@/lib/config';
import { info as logInfo, warn } from '@/lib/logger';

/** Constant-time; false when either side is missing. */
export function secretsMatch(provided: string | null | undefined, configured: string | null | undefined): boolean {
  if (!provided || !configured) return false;
  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest();
  return timingSafeEqual(digest(provided), digest(configured));
}

/** True when one of the two places a caller may put a secret in (a named header or Bearer) holds `configured`. */
export function requestHasSecret(request: NextRequest, header: string, configured: string | undefined): boolean {
  const bearer = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1].trim();
  const named = secretsMatch(request.headers.get(header)?.trim(), configured);
  return secretsMatch(bearer, configured) || named;
}

/** What camera calls messmass for. `partners` covers the partner push and the style and frame context reads. */
export type FromCamera = 'stats' | 'partners';
/** What messmass calls camera for. */
export type ToCamera = 'provision' | 'frames' | 'session' | 'email';

const lastLogged = new Map<string, number>();
function logOncePerMinute(event: string, capability: FromCamera, log: typeof logInfo) {
  const key = `${event}:${capability}`;
  if (Date.now() - (lastLogged.get(key) ?? 0) < 60_000) return;
  lastLogged.set(key, Date.now());
  log(event, { context: 'integration-auth', capability });
}

export function checkCameraSecret(request: NextRequest, capability: FromCamera): 'ok' | 'not_configured' | 'refused' {
  const own = config.fromCameraSecrets?.[capability];
  const shared = config.cameraSharedSecretRefused ? undefined : config.cameraProvisionToken;
  if (!own && !shared) return 'not_configured';
  const ownMatches = requestHasSecret(request, 'x-camera-secret', own);
  const sharedMatches = requestHasSecret(request, 'x-camera-secret', shared);
  if (ownMatches) return 'ok';
  if (sharedMatches) {
    // The sign that camera has not been switched yet: the shared value can be refused when this stops.
    if (own) logOncePerMinute('integration_auth.shared_secret_used', capability, logInfo);
    return 'ok';
  }
  logOncePerMinute('integration_auth.rejected', capability, warn);
  return 'refused';
}

export function secretForCamera(capability: ToCamera): string {
  return config.toCameraSecrets?.[capability] || config.cameraProvisionToken || '';
}
