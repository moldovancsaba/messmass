// app/api/admin/metrics/quick-create/route.ts
// WHAT: 1-Click "+ Add Metric" endpoint that atomically:
//     1) Creates the variable in `variables_metadata`
//     2) Places it into the chosen section of the universal Editor Layout
//     3) Optionally wires it onto the Unified Report Layout (as a new KPI block
//        or appended to an existing chart block) — zero manual formula typing.
// AUTH: requireAdmin.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import { isWritableEventStatKey } from '@/lib/eventSaveRules';
import {
  LAYOUT_STUDIO_COLLECTION,
  loadLayoutStudioConfig,
  slugifyMetricName,
  type UnifiedReportBlock,
} from '@/lib/layoutStudio';

export const runtime = 'nodejs';

const ALLOWED_TYPES = new Set(['count', 'numeric', 'percentage', 'currency', 'text']);

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
    }
    const input = body as Record<string, unknown>;
    const label = typeof input.label === 'string' ? input.label.trim() : '';
    if (label.length < 1 || label.length > 80) {
      return NextResponse.json({ success: false, error: 'Metric label must be 1–80 characters.' }, { status: 400 });
    }

    const rawName = typeof input.name === 'string' && input.name.trim() ? input.name.trim() : slugifyMetricName(label);
    if (!isWritableEventStatKey(rawName) || rawName.startsWith('fanmass') || rawName.startsWith('camera_')) {
      return NextResponse.json(
        { success: false, error: `Invalid metric key "${rawName}". Use letters and numbers only.` },
        { status: 400 },
      );
    }

    const type = typeof input.type === 'string' && ALLOWED_TYPES.has(input.type) ? input.type : 'count';
    const sectionId = typeof input.sectionId === 'string' ? input.sectionId.trim() : 'more_metrics';
    const reportMode = input.reportMode === 'kpi' || input.reportMode === 'add_to_block' ? input.reportMode : 'none';
    const existingBlockId = typeof input.existingBlockId === 'string' ? input.existingBlockId.trim() : '';

    const db = await getDb();
    const existingVar = await db.collection('variables_metadata').findOne({ name: rawName });
    if (existingVar) {
      return NextResponse.json(
        { success: false, error: `A metric with key "${rawName}" already exists.` },
        { status: 409 },
      );
    }

    const now = new Date().toISOString();
    const variableDoc = {
      name: rawName,
      label,
      type,
      category: 'Custom',
      description: typeof input.description === 'string' ? input.description.trim() : `Custom metric: ${label}`,
      derived: false,
      isSystem: false,
      isCustom: true,
      flags: {
        visibleInClicker: type === 'count',
        editableInManual: true,
      },
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('variables_metadata').insertOne(variableDoc);

    // Update unified Layout Studio config
    const { editorLayout, reportLayout } = await loadLayoutStudioConfig(db);
    const targetSecIdx = editorLayout.sections.findIndex((s) => s.id === sectionId);
    const secIdx = targetSecIdx >= 0 ? targetSecIdx : editorLayout.sections.length - 1;
    if (secIdx >= 0 && !editorLayout.sections[secIdx].variables.includes(rawName)) {
      editorLayout.sections[secIdx].variables.push(rawName);
    }

    let createdBlock: UnifiedReportBlock | null = null;
    if (reportMode === 'kpi') {
      createdBlock = {
        id: `blk_${rawName}`,
        kind: 'classic',
        title: label,
        chartType: 'kpi',
        width: 'half',
        variables: [rawName],
        autoHideWhenEmpty: true,
        enabled: true,
      };
      reportLayout.blocks.push(createdBlock);
    } else if (reportMode === 'add_to_block' && existingBlockId) {
      const targetBlk = reportLayout.blocks.find((b) => b.id === existingBlockId && b.kind === 'classic');
      if (targetBlk && !targetBlk.variables.includes(rawName)) {
        targetBlk.variables.push(rawName);
      }
    }

    await db.collection(LAYOUT_STUDIO_COLLECTION).updateOne(
      { _id: 'default' as never },
      {
        $set: {
          editorLayout: { ...editorLayout, updatedAt: now },
          reportLayout: { ...reportLayout, updatedAt: now },
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );

    return NextResponse.json({
      success: true,
      variable: variableDoc,
      placedInSection: editorLayout.sections[secIdx]?.id ?? null,
      createdBlock,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to create metric.' },
      { status: 500 },
    );
  }
}
