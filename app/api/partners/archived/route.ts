// GET /api/partners/archived: the newest 100 deleted partners, for the "Deleted" list (messmass#583)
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
    return NextResponse.json({ success: true, items: await listArchived(await getDb(), 'partners') });
  } catch (error) {
    logError('archive.list_failed', { collection: 'partners' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ success: false, error: 'Failed to load the deleted list' }, { status: 500 });
  }
}
