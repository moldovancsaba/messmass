// app/api/admin/layout-studio/route.ts
// WHAT: Read and save the unified Layout Studio configuration (single universal
//     Editor Input Layout + unified Classic & AI Report Layout) along with real
//     cross-event variable usage % stats.
// AUTH: requireAdmin (both GET and PUT).

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import { loadKycGroupingPresets } from '@/lib/kycGroupings';
import {
  computeVariableUsageStats,
  LAYOUT_STUDIO_COLLECTION,
  loadLayoutStudioConfig,
  mergeUnplacedVariablesIntoLayout,
  validateEditorLayoutConfig,
  validateReportLayoutConfig,
} from '@/lib/layoutStudio';

export const runtime = 'nodejs';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const db = await getDb();
    const [{ editorLayout, reportLayout }, usageByVar, rawVars, kycPresets] = await Promise.all([
      loadLayoutStudioConfig(db),
      computeVariableUsageStats(db),
      db
        .collection('variables_metadata')
        .find({}, { projection: { _id: 0, name: 1, label: 1, type: 1, category: 1, flags: 1 } })
        .toArray(),
      loadKycGroupingPresets(db),
    ]);

    const varNames = rawVars
      .map((v) => (typeof v.name === 'string' ? v.name : ''))
      .filter(Boolean);
    const mergedEditorLayout = mergeUnplacedVariablesIntoLayout(editorLayout, varNames, usageByVar);

    return NextResponse.json({
      success: true,
      editorLayout: mergedEditorLayout,
      reportLayout,
      usageByVar,
      variables: rawVars,
      kycPresets,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load Layout Studio.' },
      { status: 500 },
    );
  }
}

export async function PUT(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, error: 'Invalid JSON body.' }, { status: 400 });
    }
    const payload = body as Record<string, unknown>;
    const now = new Date().toISOString();
    const set: Record<string, unknown> = { updatedAt: now };

    if (payload.editorLayout !== undefined) {
      const parsed = validateEditorLayoutConfig(payload.editorLayout);
      if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
      set.editorLayout = { ...parsed.value, updatedAt: now };
    }

    if (payload.reportLayout !== undefined) {
      const parsed = validateReportLayoutConfig(payload.reportLayout);
      if (!parsed.ok) return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
      set.reportLayout = { ...parsed.value, updatedAt: now };
    }

    if (Object.keys(set).length === 1) {
      return NextResponse.json({ success: false, error: 'Provide editorLayout and/or reportLayout.' }, { status: 400 });
    }

    const db = await getDb();
    await db.collection(LAYOUT_STUDIO_COLLECTION).updateOne(
      { _id: 'default' as never },
      { $set: set, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );

    return NextResponse.json({ success: true, updatedAt: now });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save Layout Studio.' },
      { status: 500 },
    );
  }
}
