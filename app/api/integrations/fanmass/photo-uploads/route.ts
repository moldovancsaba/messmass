// app/api/integrations/fanmass/photo-uploads/route.ts
// WHAT: Photo zips waiting for fanmass (status 'ready'), oldest first, at most 20.
//     Each row carries eventId, eventName, partnerIds and partnerNames with exactly the
//     meaning and source of one row of GET /api/integrations/fanmass/drive-folders
//     (describeEventsForFanmass in lib/driveFolders.ts), so the zip lands in the same
//     fanmass project as the event's Drive photos.
// AUTH: requireFanmassIntegrationAuth.
// RESPONSE: { success: true, uploads: [{ uploadId, fileName, sizeBytes, partSize, partCount,
//     consent, eventId, eventName, partnerIds, partnerNames }] }

import { NextRequest, NextResponse } from 'next/server';
import { handleRouteError, requireFanmassIntegrationAuth } from '@/lib/fanmassIntegration';
import { listReadyUploadsForFanmass } from '@/lib/photoUploads';

export async function GET(request: NextRequest) {
  const authError = requireFanmassIntegrationAuth(request);
  if (authError) return authError;
  try {
    const uploads = await listReadyUploadsForFanmass();
    return NextResponse.json({ success: true, uploads });
  } catch (err) {
    return handleRouteError(err);
  }
}
