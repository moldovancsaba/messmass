// Receive and serve live Fanmass worker & people-reread queue heartbeat snapshots.
import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { getDb, handleRouteError, jsonSuccess, requireFanmassIntegrationAuth } from '@/lib/fanmassIntegration';

export const dynamic = 'force-dynamic';

const WORKER_STATUS_DOC_ID = 'fanmass_worker_status';
const COLLECTION = 'szrt_vision_progress';

function nonNegInt(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : 0;
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const db = await getDb();
    const doc = await db.collection(COLLECTION).findOne({ _id: WORKER_STATUS_DOC_ID as unknown as never });
    return NextResponse.json({ success: true, workerStatus: doc || null });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: NextRequest) {
  const authError = requireFanmassIntegrationAuth(request);
  if (authError) return authError;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid worker status payload' }, { status: 400 });
    }
    const now = new Date().toISOString();
    const doc = {
      status: typeof body.status === 'string' && body.status.trim() ? body.status.trim().slice(0, 40) : 'running',
      currentPhase: typeof body.currentPhase === 'string' && body.currentPhase.trim() ? body.currentPhase.trim().slice(0, 40) : null,
      readerVersion: nonNegInt(body.readerVersion),
      deployedSha: typeof body.deployedSha === 'string' ? body.deployedSha.trim().slice(0, 64) : null,
      cameraRereadLeft: body.cameraRereadLeft === null || body.cameraRereadLeft === undefined ? null : nonNegInt(body.cameraRereadLeft),
      vegasLeft: body.vegasLeft === null || body.vegasLeft === undefined ? null : nonNegInt(body.vegasLeft),
      uploadsLeft: nonNegInt(body.uploadsLeft),
      cameraQueueWaiting: nonNegInt(body.cameraQueueWaiting),
      folderLeft: body.folderLeft === null || body.folderLeft === undefined ? null : nonNegInt(body.folderLeft),
      notReadable: nonNegInt(body.notReadable),
      activeJobs: nonNegInt(body.activeJobs),
      reanalysisEventsCount: nonNegInt(body.reanalysisEventsCount),
      completedSinceStart: nonNegInt(body.completedSinceStart),
      lastPhoto: typeof body.lastPhoto === 'string' && body.lastPhoto.trim() ? body.lastPhoto.trim().slice(0, 160) : null,
      lastPhotoAt: typeof body.lastPhotoAt === 'string' && body.lastPhotoAt.trim() ? body.lastPhotoAt.trim().slice(0, 64) : null,
      updatedAt: typeof body.updatedAt === 'string' && body.updatedAt.trim() ? body.updatedAt.trim() : now,
      receivedAt: now,
    };

    const db = await getDb();
    await db.collection(COLLECTION).updateOne(
      { _id: WORKER_STATUS_DOC_ID as unknown as never },
      { $set: doc },
      { upsert: true },
    );

    return jsonSuccess(doc);
  } catch (err) {
    return handleRouteError(err);
  }
}
