import { NextResponse } from 'next/server';
import connectV3 from '@/lib/mongoose-v3';
import V3MetricValue from '@/lib/models/v3/MetricValue';
import V3Entity from '@/lib/models/v3/Entity';
import { MAX_DATA_POINTS, parseMetricDataPoints } from '@/lib/v3/metricRecordInput';
import { withOrgContext } from '@/lib/middleware/v3/orgContext';
import { withRateLimit, RATE_LIMIT_POLICIES } from '@/lib/middleware/rateLimit';

/**
 * POST /api/v3/metrics/record
 *
 * Records metric values for entities of the caller's organization.
 * Administrators only. The whole batch is checked before anything is stored.
 */
async function recordMetrics(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { dataPoints?: unknown } | null;
    const dataPoints = body?.dataPoints;
    if (!Array.isArray(dataPoints) || dataPoints.length === 0) {
      return NextResponse.json({ error: 'dataPoints array is required' }, { status: 400 });
    }
    if (dataPoints.length > MAX_DATA_POINTS) {
      return NextResponse.json({ error: 'too_many_data_points' }, { status: 413 });
    }
    const parsed = parseMetricDataPoints(dataPoints);
    if (!parsed.ok) {
      return NextResponse.json({ error: 'invalid_data_points', details: parsed.issues }, { status: 400 });
    }

    await connectV3();
    const organizationId = req.headers.get('x-v3-org-id');

    const entityIds = Array.from(new Set(parsed.points.map((point) => point.entityId.toLowerCase())));
    const owned = await V3Entity.countDocuments({ _id: { $in: entityIds }, organizationId });
    if (owned !== entityIds.length) {
      return NextResponse.json({ error: 'entity_outside_organization' }, { status: 403 });
    }

    const result = await V3MetricValue.insertMany(
      parsed.points.map((point) => ({ ...point, organizationId })),
      { ordered: true }
    );

    return NextResponse.json({
      message: 'Metrics recorded successfully',
      insertedCount: result.length
    }, { status: 201 });
  } catch (error: unknown) {
    console.error('❌ Bulk Ingestion Failed:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

// Wrap with Rate Limiting first, then Organization Context Middleware
export const POST = (req: Request) =>
  withRateLimit(req, RATE_LIMIT_POLICIES.API, () => withOrgContext(req, recordMetrics, { minRole: 'admin' }));
