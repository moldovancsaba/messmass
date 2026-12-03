// app/api/integrations/fanmass/photo-uploads/[uploadId]/parts/[index]/route.ts
// WHAT: One part of an uploaded photo zip, raw bytes, for fanmass to download in order.
// WHY: Vercel caps a response body at 4.5 MB; each part is at most 4,000,000 bytes.
// AUTH: requireFanmassIntegrationAuth.

import { NextRequest, NextResponse } from 'next/server';
import { handleRouteError, jsonError, requireFanmassIntegrationAuth } from '@/lib/fanmassIntegration';
import { findPhotoUpload, parsePartIndex } from '@/lib/photoUploads';
import { getUploadPart } from '@/lib/photoUploadStorage';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ uploadId: string; index: string }> }
) {
  const authError = requireFanmassIntegrationAuth(request);
  if (authError) return authError;
  try {
    const { uploadId, index: rawIndex } = await params;
    const upload = await findPhotoUpload(uploadId);
    if (!upload) return jsonError(404, 'UPLOAD_NOT_FOUND', 'Upload was not found.');
    if (upload.status === 'uploading') return jsonError(409, 'UPLOAD_NOT_READY', 'This upload is not complete yet.');
    const index = parsePartIndex(rawIndex);
    if (index === null || index >= upload.partCount) return jsonError(400, 'INVALID_PART_INDEX', 'Invalid part number.');

    const bytes = await getUploadPart(uploadId, index);
    if (!bytes) return jsonError(502, 'PART_UNAVAILABLE', 'The part could not be read from storage.');
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(bytes.length),
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
