// app/api/projects/[id]/enrich-preview/route.ts
// WHAT: Read-only preview of authoritative event enrichment candidates
//     (official attendance, stadium capacity, final score, venue/city/country).
// AUTH: requireProjectWriteAccess (admin session OR per-event edit grant, INV-001).

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireProjectWriteAccess } from '@/lib/apiGuards';
import { loadEventEnrichmentPreview } from '@/lib/eventEnrichment';

export const runtime = 'nodejs';

const OBJECT_ID_HEX = /^[a-fA-F0-9]{24}$/;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!id || !OBJECT_ID_HEX.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid event ID.' }, { status: 400 });
    }

    const db = await getDb();
    const access = await requireProjectWriteAccess(db, id);
    if (!access.allowed) return access.response;

    const preview = await loadEventEnrichmentPreview(db, id);
    if (!preview) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      available: preview.candidates.length > 0 || preview.venueContext !== null,
      ...preview,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load enrichment preview.' },
      { status: 500 },
    );
  }
}
