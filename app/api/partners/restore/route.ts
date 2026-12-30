// POST /api/partners/restore { archiveId }: a deleted partner moves back from `partners_deleted` (messmass#583, register 877)
import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { requireAdmin } from '@/lib/apiGuards';
import { restoreDoc } from '@/lib/archive';
import { getAdminUser } from '@/lib/auth';
import { getClient, getDb } from '@/lib/db';
import { error as logError, info as logInfo } from '@/lib/logger';

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const archiveId = (await request.json().catch(() => null))?.archiveId;
  if (typeof archiveId !== 'string' || !/^[0-9a-f]{24}$/i.test(archiveId)) {
    return NextResponse.json({ success: false, error: 'Invalid archive ID', code: 'invalid_archive_id' }, { status: 400 });
  }
  try {
    const result = await restoreDoc(await getClient(), await getDb(), 'partners', new ObjectId(archiveId), { actorId: (await getAdminUser())?.id ?? 'unknown' });
    if (result.outcome === 'not_found') {
      return NextResponse.json({ success: false, error: 'Deleted partner not found', code: 'archive_not_found' }, { status: 404 });
    }
    if (result.outcome === 'conflict') {
      return NextResponse.json(
        { success: false, error: `Another partner now uses the same ${result.field}. Nothing was restored.`, code: 'slug_conflict', field: result.field },
        { status: 409 },
      );
    }
    logInfo('partner.restore.ok', { partnerId: archiveId });
    return NextResponse.json({ success: true, restored: true, partnerId: archiveId });
  } catch (error) {
    logError('partner.restore.failed', { partnerId: archiveId }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ success: false, error: 'Failed to restore partner', code: 'restore_failed' }, { status: 500 });
  }
}
