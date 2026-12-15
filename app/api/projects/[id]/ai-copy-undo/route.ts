// app/api/projects/[id]/ai-copy-undo/route.ts
// WHAT: Deterministic 1-click rollback of the most recent AI-to-Classic copy
//     (`lastAiCopy`), restoring previous values ONLY for fields that have not
//     been manually edited since the copy (INV-003).
// AUTH: requireProjectWriteAccess (admin session OR per-event edit grant, INV-001).

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireProjectWriteAccess } from '@/lib/apiGuards';
import { buildAiCopyUndoPlan, type LastAiCopyRecord } from '@/lib/aiClassicCopy';

export const runtime = 'nodejs';

const OBJECT_ID_HEX = /^[a-fA-F0-9]{24}$/;

export async function POST(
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

    const project = await db.collection('projects').findOne(
      { _id: new ObjectId(id) },
      { projection: { stats: 1, lastAiCopy: 1, viewSlug: 1, slug: 1 } },
    );
    if (!project) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }

    const lastAiCopy = (project.lastAiCopy || null) as LastAiCopyRecord | null;
    if (!lastAiCopy) {
      return NextResponse.json(
        { success: false, code: 'NO_AI_COPY_HISTORY', error: 'No recent AI copy to undo.' },
        { status: 404 },
      );
    }

    const currentStats = (project.stats && typeof project.stats === 'object' ? project.stats : {}) as Record<string, unknown>;
    const plan = buildAiCopyUndoPlan(currentStats, lastAiCopy);
    const restoreEntries = Object.entries(plan.toRestore);

    const now = new Date().toISOString();
    const set: Record<string, unknown> = { updatedAt: now };
    const unset: Record<string, ''> = { lastAiCopy: '' };

    for (const [targetVar, previousValue] of restoreEntries) {
      set[`stats.${targetVar}`] = previousValue;
      unset[`aiCopyAttribution.${targetVar}`] = '';
    }

    await db.collection('projects').updateOne(
      { _id: new ObjectId(id) },
      { $set: set, $unset: unset },
    );

    try {
      const { revalidatePath } = await import('next/cache');
      revalidatePath('/report', 'layout');
      revalidatePath('/partner-report', 'layout');
      const slug = typeof project.viewSlug === 'string' ? project.viewSlug : typeof project.slug === 'string' ? project.slug : null;
      if (slug) revalidatePath(`/report/${slug}`);
    } catch {
      // Best-effort cache revalidation
    }

    return NextResponse.json({
      success: true,
      restoredCount: restoreEntries.length,
      restored: plan.toRestore,
      skipped: plan.skipped,
    });
  } catch (err) {
    const status = (err as { status?: number })?.status ?? 500;
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to undo AI copy.' },
      { status },
    );
  }
}
