// app/api/auto-generate-chart-block/route.ts
// WHAT: Create the chart and its block for a report content slot
//     (reportImageN / reportTextN) the first time the slot is used.
// WHY: A picture or text saved in an editor should be usable in the report
//     builder at once. One chart per slot serves every report, so an existing
//     one is never changed here: how it looks is set in the chart admin.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { ChartConfiguration } from '@/lib/chartConfigTypes';
import { error as logError, info as logInfo } from '@/lib/logger';
import { CHART_COLOR } from '@/lib/theme/chartPalette';
import { requireEditorAccess } from '@/lib/apiGuards';
import { parseContentSlot } from '@/lib/reportContentSlots';

export async function POST(request: NextRequest) {
  try {
    // Not requireAdmin: ReportContentManager calls this from the editors, which
    // operators open with a page password, not an admin session.
    const denied = await requireEditorAccess();
    if (denied) return denied;

    // `value` is accepted and ignored: editors send it, nothing depends on it.
    const slot = parseContentSlot(await request.json().catch(() => null));
    if (typeof slot === 'string') {
      return NextResponse.json({ success: false, error: slot }, { status: 400 });
    }
    const { type, index } = slot;
    const isImage = type === 'image';
    const chartId = `report-${type}-${index}`;
    const title = `Report ${isImage ? 'Image' : 'Text'} ${index}`;
    const now = new Date().toISOString();

    const chart: Omit<ChartConfiguration, '_id'> = {
      chartId,
      title,
      type,
      order: 9000 + index, // at the end of the chart list
      isActive: true,
      elements: [{
        id: `${type}-element-${index}`,
        label: title,
        formula: `stats.${isImage ? 'reportImage' : 'reportText'}${index}`,
        color: CHART_COLOR.blue, // not visible for image and text charts
        type: 'number', // placeholder, not used for image and text charts
      }],
      ...(isImage && { aspectRatio: '16:9' as const }),
      icon: isImage ? 'image' : 'article',
      iconVariant: 'outlined',
      createdAt: now,
      updatedAt: now,
    };

    const db = await getDb();
    const result = await db
      .collection('chart_configurations')
      .updateOne({ chartId }, { $setOnInsert: chart }, { upsert: true });
    if (!result.upsertedId) {
      return NextResponse.json({ success: true, action: 'exists', chartId });
    }

    // The report builder places blocks, not charts.
    const blocks = db.collection('data_blocks');
    if (!(await blocks.findOne({ 'charts.chartId': chartId }, { projection: { _id: 1 } }))) {
      await blocks.insertOne({
        name: `${title} Block`,
        charts: [{ chartId, width: 2, unitSize: 2, aspectRatio: isImage ? '16:9' : '2:1', order: 0, conditions: [] }],
        order: 9000 + index,
        isActive: true,
        showTitle: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    logInfo('Created chart block', { context: 'auto-generate-chart-block', chartId });
    return NextResponse.json({ success: true, action: 'created', chartId });
  } catch (error) {
    logError('Failed to auto-generate chart block', { context: 'auto-generate-chart-block' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({ success: false, error: 'Failed to auto-generate chart block' }, { status: 500 });
  }
}
