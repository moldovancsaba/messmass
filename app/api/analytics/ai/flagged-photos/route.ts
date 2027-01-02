// app/api/analytics/ai/flagged-photos/route.ts
// WHAT: GET the photos the content safety check flagged, all of them or one event's (`?eventId=`).
// AUTH: signed-in admin or superadmin. Reads only.

import { ObjectId } from 'mongodb';
import { NextResponse } from 'next/server';
import { getAdminUser } from '@/lib/auth';
import config from '@/lib/config';
import { getDb } from '@/lib/fanmassIntegration';
import { listFlaggedPhotos } from '@/lib/flaggedPhotos';
import { resolveAnalyticsScope, outsideScope } from '@/lib/auth/analyticsScope';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await getAdminUser();
    if (!user) {
      return NextResponse.json({ success: false, error: { code: 'UNAUTHENTICATED', message: 'Sign in to view photo analysis.' } }, { status: 401 });
    }
    if (user.role !== 'admin' && user.role !== 'superadmin') {
      return NextResponse.json({ success: false, error: 'Administrator access required.' }, { status: 403 });
    }
    const eventId = new URL(request.url).searchParams.get('eventId') ?? undefined;
    if (eventId !== undefined && !ObjectId.isValid(eventId)) {
      return NextResponse.json({ success: false, error: 'Invalid event ID' }, { status: 422 });
    }
    const scope = await resolveAnalyticsScope(user);
    const outside = outsideScope(scope, { events: [eventId] });
    if (outside) return outside;
    const events = eventId ? [eventId] : scope.kind === 'all' ? undefined : scope.projectIds.map(String);
    const photos = await listFlaggedPhotos(await getDb(), config.cameraBaseUrl || 'https://camera.messmass.com', events);
    return NextResponse.json({ success: true, data: { photos } });
  } catch (error) {
    console.error('Flagged photos failed:', error);
    return NextResponse.json({ success: false, error: { code: 'FLAGGED_PHOTOS_FAILED', message: 'Could not load the flagged photos.' } }, { status: 500 });
  }
}
