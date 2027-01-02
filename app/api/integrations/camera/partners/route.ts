// app/api/integrations/camera/partners/route.ts
// WHAT: Inbound endpoint receiving partner data pushed FROM camera -- the
//     reverse of camera's own /api/internal/messmass/partners (which receives
//     messmass -> camera pushes). Lets partners created directly in camera's
//     admin UI flow back into messmass instead of only existing on camera's side.
// WHY: Bidirectional partner sync, requested after users noticed camera-native
//     partners never appeared in messmass.
// AUTH: camera's secret for this purpose, via assertCameraSecret (lib/security/integrationSecret.ts).

import { NextRequest, NextResponse } from 'next/server';
import { assertCameraSecret } from '@/lib/cameraClient';
import { upsertPartnerFromCamera } from '@/lib/cameraPartnerSync';
import { error as logError } from '@/lib/logger';

export async function POST(request: NextRequest) {
  const authError = assertCameraSecret(request, 'partners');
  if (authError) return authError;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'invalid_json' }, { status: 400 });
  }

  const cameraPartnerId = String(body?.cameraPartnerId || '').trim();
  const name = String(body?.name || '').trim();
  if (!cameraPartnerId || !name) {
    return NextResponse.json({ success: false, error: 'cameraPartnerId and name are required' }, { status: 400 });
  }

  try {
    const partner = await upsertPartnerFromCamera({
      cameraPartnerId,
      name,
      logoUrl: typeof body?.logoUrl === 'string' ? body.logoUrl : undefined,
    });
    return NextResponse.json({ success: true, partner });
  } catch (error) {
    logError('Camera partner sync failed', { cameraPartnerId }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ success: false, error: 'sync_failed' }, { status: 500 });
  }
}
