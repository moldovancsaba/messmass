// app/api/photo-uploads/route.ts
// WHAT: Admin endpoints for uploading a zip of event photos for fanmass to analyse.
//     Sits next to /api/drive-folders: the same event box in /admin/events, the same
//     fanmass project per event. Contract: /Users/Shared/Projects/_specs/photo-upload-zip.md.
// AUTH: requireAdmin (admin or superadmin session).
// ENDPOINTS:
//   GET  ?projectId=  - This event's uploads, newest first, and `activity`: when Fanmass worked on its photos
//   POST              - Start an upload: { projectId, fileName, sizeBytes, consent: true }
//                       -> 201 { success, uploadId, partSize, partCount }; the parts follow
//                       through PUT /api/photo-uploads/<uploadId>/parts/<index>.

import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { getAdminUser } from '@/lib/auth';
import { createPhotoUpload, listPhotoUploadsForEvent } from '@/lib/photoUploads';
import { fanmassActivity } from '@/lib/fanmassActivity';
import { getDb } from '@/lib/fanmassIntegration';
import { error as logError } from '@/lib/logger';

function errorResponse(err: unknown, where: string): NextResponse {
  const error = err as Error & { status?: number; code?: string };
  const status = error.status || 500;
  if (status >= 500) {
    logError(where, { context: 'photo-uploads' }, err instanceof Error ? err : new Error(String(err)));
  }
  return NextResponse.json(
    { success: false, error: status >= 500 ? 'Internal server error' : error.message, code: error.code || 'INTERNAL_ERROR' },
    { status }
  );
}

export async function GET(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const projectId = new URL(request.url).searchParams.get('projectId');
    if (!projectId) {
      return NextResponse.json({ success: false, error: 'projectId is required', code: 'INVALID_EVENT_ID' }, { status: 400 });
    }
    const uploads = await listPhotoUploadsForEvent(projectId);
    // The upload list must show even if the activity cannot be read
    const activity = await getDb().then((db) => fanmassActivity(db, projectId)).catch((err) => {
      logError('GET /api/photo-uploads activity error', { context: 'photo-uploads' }, err instanceof Error ? err : new Error(String(err)));
      return null;
    });
    return NextResponse.json({ success: true, uploads, activity });
  } catch (err) {
    return errorResponse(err, 'GET /api/photo-uploads error');
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const user = await getAdminUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Sign in to perform this action.', code: 'UNAUTHENTICATED' }, { status: 401 });
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const upload = await createPhotoUpload({
      projectId: body.projectId,
      fileName: body.fileName,
      sizeBytes: body.sizeBytes,
      consent: body.consent,
      approval: body.approval,
      user: { id: String(user.id), email: String(user.email || '') },
    });
    return NextResponse.json(
      { success: true, uploadId: upload.uploadId, partSize: upload.partSize, partCount: upload.partCount },
      { status: 201 }
    );
  } catch (err) {
    return errorResponse(err, 'POST /api/photo-uploads error');
  }
}
