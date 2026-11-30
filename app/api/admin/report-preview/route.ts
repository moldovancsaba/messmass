/**
 * GET /api/admin/report-preview
 *   no query          -> { templates: [{_id, name, type, styleId}], styles: [{_id, name}] } for the pickers
 *   ?templateId=<id>  -> { report } : the template's layout, resolved the same way a live report resolves it
 * WHAT: Backs the admin Report preview (app/admin/report-preview), which shows any template in any theme with sample values.
 * WHY: Presenting a theme must not need a demo event stored in messmass (owner, 2026-11-30): nothing here writes.
 * AUTH: admin.
 */

import { NextRequest, NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import config from '@/lib/config';
import { requireAdmin } from '@/lib/apiGuards';
import { resolveRuntimeReportById } from '@/lib/reportRuntime';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;

  const db = (await clientPromise).db(config.dbName);
  const templateId = request.nextUrl.searchParams.get('templateId');

  if (!templateId) {
    const [templates, styles] = await Promise.all([
      db.collection('report_templates').find({}, { projection: { name: 1, type: 1, styleId: 1 } }).sort({ name: 1 }).toArray(),
      db.collection('report_styles').find({}, { projection: { name: 1 } }).sort({ name: 1 }).toArray(),
    ]);
    return NextResponse.json({
      success: true,
      templates: templates.map((t) => ({ _id: String(t._id), name: t.name, type: t.type, styleId: t.styleId ? String(t.styleId) : null })),
      styles: styles.map((s) => ({ _id: String(s._id), name: s.name })),
    });
  }

  const resolution = await resolveRuntimeReportById(db, templateId, 'partner');
  if (resolution.resolvedFrom !== 'template') {
    return NextResponse.json({ success: false, error: 'Template not found' }, { status: 404 });
  }
  return NextResponse.json({ success: true, report: resolution.report });
}
