// app/api/photo-uploads/[uploadId]/cancel/route.ts
// WHAT: Cancels a photo-zip upload that is still uploading (owner 2026-12-03).
// AUTH: requireAdmin (admin or superadmin session).
// RULES: Only `uploading` can be cancelled (409 otherwise). Nothing is deleted; later parts
//     are refused and fanmass never takes a cancelled upload.
//     -> 200 { success, status: 'cancelled' }

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { getAdminUser } from '@/lib/auth';
import { cancelPhotoUpload } from '@/lib/photoUploads';
import { error as logError } from '@/lib/logger';

export async function POST(_request: NextRequest, { params }: { params: Promise<{ uploadId: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const user = await getAdminUser();
    if (!user) return NextResponse.json({ success: false, error: 'Sign in to perform this action.', code: 'UNAUTHENTICATED' }, { status: 401 });
    const { uploadId } = await params;
    const upload = await cancelPhotoUpload(uploadId, { id: String(user.id), email: String(user.email || '') });
    return NextResponse.json({ success: true, status: upload.status });
  } catch (err) {
    const error = err as Error & { status?: number; code?: string };
    if (error.status && error.status < 500) {
      return NextResponse.json({ success: false, error: error.message, code: error.code || 'INVALID_REQUEST' }, { status: error.status });
    }
    logError('POST /api/photo-uploads/[uploadId]/cancel error', { context: 'photo-uploads' }, err instanceof Error ? err : new Error(String(err)));
    return NextResponse.json({ success: false, error: 'Internal server error', code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
