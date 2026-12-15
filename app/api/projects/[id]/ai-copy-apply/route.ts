// app/api/projects/[id]/ai-copy-apply/route.ts
// WHAT: Apply editor-approved AI photo analysis values into classic `project.stats.*`
//     fields using a single atomic, field-scoped `$set`.
// WHY: Never overwrites unmapped or unrelated fields (QR scans, Bitly, social,
//     attendance, pricing, report texts/images, fanmass*/camera_*), detects
//     concurrent edits via optimistic `expectedCurrent` (409 STALE_DATA), and
//     records `lastAiCopy` + `aiCopyAttribution` for auditability and 1-click undo.
// AUTH: requireProjectWriteAccess (admin session OR per-event edit grant, INV-001).

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireProjectWriteAccess } from '@/lib/apiGuards';
import { getAnalysisSummary } from '@/lib/aiAnalysisSummary';
import {
  loadAiToClassicMappings,
  validateAiCopySelections,
  type LastAiCopyRecord,
} from '@/lib/aiClassicCopy';

export const runtime = 'nodejs';

const OBJECT_ID_HEX = /^[a-fA-F0-9]{24}$/;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    if (!id || !OBJECT_ID_HEX.test(id)) {
      return NextResponse.json({ success: false, error: 'Invalid event ID.' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
    }

    const db = await getDb();
    const access = await requireProjectWriteAccess(db, id);
    if (!access.allowed) return access.response;

    const project = await db.collection('projects').findOne(
      { _id: new ObjectId(id) },
      { projection: { stats: 1, viewSlug: 1, slug: 1 } },
    );
    if (!project) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }

    const aiDoc = await getAnalysisSummary(id);
    if (!aiDoc || !aiDoc.summary) {
      return NextResponse.json(
        { success: false, code: 'SUMMARY_NOT_FOUND', error: 'No AI analysis summary is available for this event.' },
        { status: 404 },
      );
    }

    const summary = aiDoc.summary as Record<string, unknown>;
    const rules = await loadAiToClassicMappings(db);
    const currentStats = (project.stats && typeof project.stats === 'object' ? project.stats : {}) as Record<string, unknown>;

    const validated = validateAiCopySelections(
      (body as Record<string, unknown>).selections,
      currentStats,
      summary,
      rules,
    );
    if (!validated.ok) {
      return NextResponse.json(
        {
          success: false,
          code: validated.code,
          error: validated.error,
          ...(validated.staleFields ? { staleFields: validated.staleFields } : {}),
        },
        { status: validated.status },
      );
    }

    const changedEntries = Object.entries(validated.changes);
    if (changedEntries.length === 0) {
      return NextResponse.json({
        success: true,
        appliedCount: 0,
        changes: {},
      });
    }

    const now = new Date().toISOString();
    const photoCount = Number(summary.photoResultsReceived ?? 0);
    const aiSnapshotAt = typeof aiDoc.receivedAt === 'string' ? aiDoc.receivedAt : null;

    const lastAiCopy: LastAiCopyRecord = {
      copiedAt: now,
      aiSnapshotAt,
      actorType: access.isAdmin ? 'admin' : 'edit_grant',
      photoCount,
      changes: validated.changes,
    };

    const set: Record<string, unknown> = {
      lastAiCopy,
      updatedAt: now,
    };
    for (const [targetVar, change] of changedEntries) {
      set[`stats.${targetVar}`] = change.applied;
      set[`aiCopyAttribution.${targetVar}`] = {
        source: 'ai_report',
        copiedAt: now,
        photoCount,
      };
    }

    await db.collection('projects').updateOne({ _id: new ObjectId(id) }, { $set: set });

    try {
      const { revalidatePath } = await import('next/cache');
      revalidatePath('/report', 'layout');
      revalidatePath('/partner-report', 'layout');
      const slug = typeof project.viewSlug === 'string' ? project.viewSlug : typeof project.slug === 'string' ? project.slug : null;
      if (slug) revalidatePath(`/report/${slug}`);
    } catch {
      // Best-effort cache revalidation outside Next.js request context
    }

    return NextResponse.json({
      success: true,
      appliedCount: changedEntries.length,
      changes: validated.changes,
      lastAiCopy,
    });
  } catch (err) {
    const status = (err as { status?: number })?.status ?? 500;
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to apply AI values.' },
      { status },
    );
  }
}
