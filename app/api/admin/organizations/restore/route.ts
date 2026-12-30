// POST /api/admin/organizations/restore { archiveId }: a deleted organization moves back from `organizations_deleted` (register 878)
// Who may delete may restore: hasMinimumRole() in the delete route counts 'admin' (SSO) as superadmin, so requireAdmin is the same rule.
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
    const result = await restoreDoc(await getClient(), await getDb(), 'organizations', new ObjectId(archiveId), { actorId: (await getAdminUser())?.id ?? 'unknown' });
    if (result.outcome === 'not_found') {
      return NextResponse.json({ success: false, error: 'Deleted organization not found', code: 'archive_not_found' }, { status: 404 });
    }
    if (result.outcome === 'conflict') {
      return NextResponse.json(
        { success: false, error: `Another organization now uses the same ${result.field}. Nothing was restored.`, code: 'slug_conflict', field: result.field },
        { status: 409 },
      );
    }
    logInfo('organization.restore.ok', { organizationId: archiveId });
    return NextResponse.json({ success: true, restored: true, organizationId: archiveId });
  } catch (error) {
    logError('organization.restore.failed', { organizationId: archiveId }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ success: false, error: 'Failed to restore organization', code: 'restore_failed' }, { status: 500 });
  }
}
