// app/api/integrations/fanmass/photo-uploads/[uploadId]/status/route.ts
// WHAT: fanmass reports what it did with an uploaded photo zip.
// AUTH: requireFanmassIntegrationAuth.
// BODY: { status?: 'transferred' | 'failed',
//         fanmass: { status: 'received' | 'analysing' | 'done' | 'failed',
//                    photoCount?, analysedCount?, skippedCount?, error? } }
// WRITES: $set of `status` (when given), `fanmass.*` and `updatedAt` only
//     (applyFanmassUploadStatus in lib/photoUploads.ts); `transferred` only from `ready`.

import { NextRequest } from 'next/server';
import { handleRouteError, jsonSuccess, requireFanmassIntegrationAuth } from '@/lib/fanmassIntegration';
import { applyFanmassUploadStatus } from '@/lib/photoUploads';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ uploadId: string }> }
) {
  const authError = requireFanmassIntegrationAuth(request);
  if (authError) return authError;
  try {
    const { uploadId } = await params;
    const body = await request.json().catch(() => ({}));
    const upload = await applyFanmassUploadStatus(uploadId, body);
    return jsonSuccess({ upload });
  } catch (err) {
    return handleRouteError(err);
  }
}
