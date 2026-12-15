// app/api/projects/[id]/enrich-apply/route.ts
// WHAT: Apply editor-approved authoritative event enrichment values via atomic
//     field-scoped `$set` on allowlisted fields only, with optimistic concurrency.
// AUTH: requireProjectWriteAccess (admin session OR per-event edit grant, INV-001).

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireProjectWriteAccess } from '@/lib/apiGuards';
import { countableNumber } from '@/lib/eventSaveRules';
import { isAllowedEnrichmentTarget, loadEventEnrichmentPreview } from '@/lib/eventEnrichment';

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
    const selections = (body as { selections?: unknown } | null)?.selections;
    if (!Array.isArray(selections) || selections.length === 0) {
      return NextResponse.json({ success: false, error: 'Select at least one enriched field to apply.' }, { status: 400 });
    }

    const db = await getDb();
    const access = await requireProjectWriteAccess(db, id);
    if (!access.allowed) return access.response;

    const preview = await loadEventEnrichmentPreview(db, id);
    if (!preview) {
      return NextResponse.json({ success: false, error: 'Event not found.' }, { status: 404 });
    }

    const byTarget = new Map(preview.candidates.map((c) => [c.targetVar, c]));
    const project = await db.collection('projects').findOne(
      { _id: new ObjectId(id) },
      { projection: { stats: 1 } },
    );
    const currentStats = (project?.stats && typeof project.stats === 'object' ? project.stats : {}) as Record<string, unknown>;

    const now = new Date().toISOString();
    const set: Record<string, unknown> = { updatedAt: now };
    let appliedCount = 0;

    for (const raw of selections) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return NextResponse.json({ success: false, error: 'Invalid selection item.' }, { status: 400 });
      }
      const item = raw as Record<string, unknown>;
      const targetVar = typeof item.targetVar === 'string' ? item.targetVar : '';
      if (!isAllowedEnrichmentTarget(targetVar)) {
        return NextResponse.json({ success: false, error: `Field "${targetVar}" is not an enrichment target.` }, { status: 400 });
      }
      const candidate = byTarget.get(targetVar);
      if (!candidate) {
        return NextResponse.json({ success: false, error: `No authoritative value available for "${targetVar}".` }, { status: 409 });
      }
      const expectedCurrent = item.expectedCurrent;
      const actualCurrent = Math.max(0, Math.round(countableNumber(currentStats[targetVar])));
      if (typeof expectedCurrent !== 'number' || actualCurrent !== expectedCurrent || item.value !== candidate.proposedValue) {
        return NextResponse.json(
          { success: false, code: 'STALE_DATA', error: 'Values changed while this dialog was open. Refresh and try again.' },
          { status: 409 },
        );
      }

      if (actualCurrent !== candidate.proposedValue) {
        set[`stats.${targetVar}`] = candidate.proposedValue;
        set[`enrichmentAttribution.${targetVar}`] = {
          source: candidate.source,
          evidence: candidate.evidence,
          appliedAt: now,
        };
        appliedCount++;
      }
    }

    if (appliedCount > 0) {
      await db.collection('projects').updateOne({ _id: new ObjectId(id) }, { $set: set });
    }

    return NextResponse.json({ success: true, appliedCount });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to apply enriched values.' },
      { status: 500 },
    );
  }
}
