// lib/v3/metricRecordInput.ts
// WHAT: What one data point sent to POST /api/v3/metrics/record may hold.
// WHY: A recorded figure appears in reports, so it is stored only when every
//     field is what it should be. Nothing is corrected or guessed: one bad
//     point refuses the whole batch and says which field is wrong.

export const MAX_DATA_POINTS = 1000;
const MAX_ISSUES = 20;
const METRIC_KEY = /^[A-Za-z0-9_.-]{1,64}$/;
const ID_HEX = /^[0-9a-f]{24}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;
const EARLIEST = Date.UTC(2000, 0, 1);
const DAY_MS = 24 * 60 * 60 * 1000;
const FIELDS = new Set(['metricKey', 'entityId', 'activityId', 'value', 'timestamp', 'metadata']);

export interface MetricDataPoint {
  metricKey: string;
  entityId: string;
  activityId: string | null;
  value: number;
  timestamp: Date;
  metadata: Record<string, string | number | boolean | null>;
}

export interface MetricIssue {
  index: number;
  field: string;
  reason: string;
}

function metadataProblem(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'not_an_object';
  const entries = Object.entries(value);
  if (entries.length > 20) return 'too_many_keys';
  if (entries.some(([key]) => !key || key.includes('.') || key.startsWith('$') || key === '__proto__')) return 'invalid_key';
  if (entries.some(([, v]) => !(v === null || typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v)))) return 'not_flat';
  return JSON.stringify(value).length > 2048 ? 'too_large' : null;
}

/** Call after the batch size check. Either every point is good, or the issues (at most 20) say what is not. */
export function parseMetricDataPoints(
  raw: unknown[],
  now: Date = new Date()
): { ok: true; points: MetricDataPoint[] } | { ok: false; issues: MetricIssue[] } {
  const issues: MetricIssue[] = [];
  const points: MetricDataPoint[] = [];

  raw.forEach((item, index) => {
    const bad = (field: string, reason: string) => issues.push({ index, field, reason });
    if (!item || typeof item !== 'object' || Array.isArray(item)) return bad('point', 'not_an_object');
    const p = item as Record<string, unknown>;

    for (const key of Object.keys(p)) if (!FIELDS.has(key)) bad(key.slice(0, 64), 'unknown_field');
    if (typeof p.metricKey !== 'string' || !METRIC_KEY.test(p.metricKey)) bad('metricKey', 'invalid');
    if (typeof p.entityId !== 'string' || !ID_HEX.test(p.entityId)) bad('entityId', 'invalid_id');
    if (p.activityId != null && (typeof p.activityId !== 'string' || !ID_HEX.test(p.activityId))) bad('activityId', 'invalid_id');
    if (typeof p.value !== 'number' || !Number.isFinite(p.value)) bad('value', 'not_finite');

    let timestamp = now;
    if (p.timestamp !== undefined) {
      const time = typeof p.timestamp === 'string' && ISO_DATE.test(p.timestamp) ? Date.parse(p.timestamp) : NaN;
      if (Number.isNaN(time)) bad('timestamp', 'invalid_date');
      else if (time < EARLIEST || time > now.getTime() + DAY_MS) bad('timestamp', 'out_of_range');
      else timestamp = new Date(time);
    }

    const problem = p.metadata === undefined ? null : metadataProblem(p.metadata);
    if (problem) bad('metadata', problem);

    points.push({
      metricKey: p.metricKey as string,
      entityId: p.entityId as string,
      activityId: (p.activityId as string | null | undefined) ?? null,
      value: p.value as number,
      timestamp,
      metadata: (p.metadata as MetricDataPoint['metadata'] | undefined) ?? {},
    });
  });

  return issues.length > 0 ? { ok: false, issues: issues.slice(0, MAX_ISSUES) } : { ok: true, points };
}
