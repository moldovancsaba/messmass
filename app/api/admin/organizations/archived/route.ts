// GET /api/admin/organizations/archived: the newest 100 deleted organizations, for the "Deleted" list (register 878)
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { listArchived } from '@/lib/archive';
import { getDb } from '@/lib/db';
import { error as logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    return NextResponse.json({ success: true, items: await listArchived(await getDb(), 'organizations') });
  } catch (error) {
    logError('archive.list_failed', { collection: 'organizations' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ success: false, error: 'Failed to load the deleted list' }, { status: 500 });
  }
}
