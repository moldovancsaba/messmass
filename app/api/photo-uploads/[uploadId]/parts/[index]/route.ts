// app/api/photo-uploads/[uploadId]/parts/[index]/route.ts
// WHAT: Receives one part of an uploaded photo zip (application/octet-stream) and stores
//     it in the private R2 bucket.
// WHY: Vercel caps a request body at 4.5 MB, so the browser sends the zip in parts of
//     4,000,000 bytes (lib/photoUploads.ts PART_SIZE).
// AUTH: requireAdmin (admin or superadmin session).
// RULES: The length must be exactly partSize, except the last part (what is left). The
//     upload must still be 'uploading'. Re-sending a part overwrites it, so a retry is
//     safe. When every part is in, the upload becomes 'ready' for fanmass.
//     -> 200 { success, received, partCount, status }

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { checkPart, findPhotoUpload, markPartReceived, parsePartIndex, PART_SIZE } from '@/lib/photoUploads';
import { putUploadPart } from '@/lib/photoUploadStorage';
import { error as logError } from '@/lib/logger';

function fail(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ success: false, error: message, code }, { status });
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ uploadId: string; index: string }> }
) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const { uploadId, index: rawIndex } = await params;
    // Refuse an oversized body before reading it, when the client declared its length.
    const declared = Number(request.headers.get('content-length') || 0);
    if (declared > PART_SIZE) return fail(400, 'INVALID_PART_LENGTH', `A part is at most ${PART_SIZE} bytes.`);

    const upload = await findPhotoUpload(uploadId);
    const index = parsePartIndex(rawIndex);
    const bytes = Buffer.from(await request.arrayBuffer());
    checkPart(upload, index, bytes.length);

    const stored = await putUploadPart(uploadId, index as number, bytes);
    if (!stored) return fail(502, 'STORAGE_FAILED', 'The part could not be stored. Try again.');

    const result = await markPartReceived(uploadId, index as number);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    const error = err as Error & { status?: number; code?: string };
    if (error.status && error.status < 500) return fail(error.status, error.code || 'INVALID_REQUEST', error.message);
    logError('PUT /api/photo-uploads/[uploadId]/parts/[index] error', { context: 'photo-uploads' }, err instanceof Error ? err : new Error(String(err)));
    return fail(500, 'INTERNAL_ERROR', 'Internal server error');
  }
}
