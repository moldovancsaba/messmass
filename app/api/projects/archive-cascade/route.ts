// POST /api/projects/archive-cascade { archiveId } (messmass#583, lib/events/archiveEvent.ts)
import { NextRequest } from 'next/server';
import { requireAdmin } from '@/lib/apiGuards';
import { retryCascadeResponse } from '@/lib/events/archiveEvent';

export const maxDuration = 20;

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await request.json().catch(() => null);
  return retryCascadeResponse(body?.archiveId);
}
