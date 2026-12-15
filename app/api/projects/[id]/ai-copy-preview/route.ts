// app/api/projects/[id]/ai-copy-preview/route.ts
// WHAT: Read-only dry-run preview comparing an event's combined AI photo analysis
//     summary against its classic `project.stats.*` variables.
// WHY: Lets editors in /edit/[slug] inspect which classic variables are 0 (ready
//     to auto-fill), which already hold non-zero values (conflicts requiring an
//     explicit choice), and which already match — before anything is written.
// AUTH: requireProjectWriteAccess (admin session OR per-event edit grant, INV-001).

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireProjectWriteAccess } from '@/lib/apiGuards';
import { getAnalysisSummary } from '@/lib/aiAnalysisSummary';
import { computeAiCopyPreview, loadAiToClassicMappings } from '@/lib/aiClassicCopy';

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

    const project = await db.collection('projects').findOne(
      { _id: new ObjectId(id) },
      { projection: { stats: 1, lastAiCopy: 1, aiCopyAttribution: 1, eventName: 1 } },
    );
    if (!project) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }

    const aiDoc = await getAnalysisSummary(id);
    if (!aiDoc || !aiDoc.summary) {
      return NextResponse.json({
        success: true,
        available: false,
        message: 'No AI photo analysis results are available for this event yet.',
        lastAiCopy: project.lastAiCopy || null,
      });
    }

    const summary = aiDoc.summary as Record<string, unknown>;
    const photoResultsReceived = Number(summary.photoResultsReceived ?? 0);
    const peopleMeasured = Number((summary.peopleCounts as Record<string, unknown> | undefined)?.measured ?? 0);
    const lastAnalyzedAt = typeof summary.lastAnalyzedAt === 'string' ? summary.lastAnalyzedAt : aiDoc.receivedAt;

    let inProgressCount = 0;
    try {
      const driveColl = db.collection('fanmass_event_drive_photos');
      if (typeof driveColl.countDocuments === 'function') {
        inProgressCount = await driveColl.countDocuments({
          eventId: id,
          status: { $in: ['pending', 'uploading', 'queued', 'processing'] },
        });
      }
    } catch {
      inProgressCount = 0;
    }

    const rules = await loadAiToClassicMappings(db);
    const currentStats = (project.stats && typeof project.stats === 'object' ? project.stats : {}) as Record<string, unknown>;
    const preview = computeAiCopyPreview(currentStats, summary, rules);

    const hasAnyAiData =
      photoResultsReceived > 0 ||
      peopleMeasured > 0 ||
      preview.conflicts.some((c) => c.aiValue > 0) ||
      preview.readyToFill.length > 0;

    return NextResponse.json({
      success: true,
      available: hasAnyAiData,
      isAdmin: access.isAdmin,
      summaryMeta: {
        photoResultsReceived,
        peopleMeasured,
        lastAnalyzedAt,
        aiSnapshotAt: aiDoc.receivedAt,
        inProgressCount,
      },
      conflicts: preview.conflicts,
      readyToFill: preview.readyToFill,
      unchanged: preview.unchanged,
      lastAiCopy: project.lastAiCopy || null,
    });
  } catch (err) {
    const status = (err as { status?: number })?.status ?? 500;
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load AI copy preview.' },
      { status },
    );
  }
}
