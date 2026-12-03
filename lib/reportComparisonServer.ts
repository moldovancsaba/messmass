/**
 * KPI reference values for an event report (report layout audit phase 4, register 664).
 * WHAT: The average of every comparable KPI over the partner's earlier events, computed on the server so no other
 * event's figures reach the browser, only one average per KPI.
 * WHICH EVENTS: same partner1Id, dated before this event, not a synthetic rollup, and with a public report (no event
 * page password on its view slug or id), at most MAX_REFERENCE_EVENTS, newest first. Inputs listed in an event's
 * unverifiedStats are not used. An average built only from
 * public reports discloses nothing a visitor could not already add up.
 * READ-ONLY: find only.
 */
import { ObjectId, type Db } from 'mongodb';
import { ReportCalculator, type Chart } from './report-calculator';
import { ensureDerivedMetrics } from './dataValidator';
import {
  MAX_REFERENCE_EVENTS,
  averageReferences,
  isComparableKpi,
  kpiInputsStored,
  kpiNumber,
  type KpiReferences,
} from './reportComparison';

type ProjectLike = {
  _id: unknown;
  eventDate?: unknown;
  partner1Id?: unknown;
  partner1?: { name?: string } | null;
};

const asObjectId = (value: unknown): ObjectId | null => {
  const text = value == null ? '' : String(value);
  return ObjectId.isValid(text) ? new ObjectId(text) : null;
};

function quietly<T>(run: () => T): T {
  const saved = { log: console.log, warn: console.warn, error: console.error, debug: console.debug };
  const silent = () => undefined;
  console.log = silent;
  console.warn = silent;
  console.error = silent;
  console.debug = silent;
  try {
    return run();
  } finally {
    Object.assign(console, saved);
  }
}

export async function kpiReferencesFor(db: Db, project: ProjectLike): Promise<KpiReferences | null> {
  const partnerId = asObjectId(project.partner1Id);
  const eventDate = typeof project.eventDate === 'string' ? project.eventDate : null;
  const projectId = asObjectId(project._id);
  if (!partnerId || !eventDate || !projectId) return null;

  // Earlier events of the same partner, newest first (eventDate is stored as YYYY-MM-DD text).
  const candidates = await db
    .collection('projects')
    .find(
      {
        _id: { $ne: projectId },
        partner1Id: { $in: [partnerId, String(partnerId)] },
        eventDate: { $lt: eventDate },
        isSyntheticRollup: { $ne: true },
        stats: { $type: 'object' },
      },
      { projection: { stats: 1, viewSlug: 1, eventDate: 1, unverifiedStats: 1 } }
    )
    .sort({ eventDate: -1 })
    .limit(MAX_REFERENCE_EVENTS * 2)
    .toArray();
  if (candidates.length === 0) return null;

  // Only events whose report is public.
  const ids = candidates.flatMap((p) => [String(p._id), p.viewSlug ? String(p.viewSlug) : '']).filter(Boolean);
  const protectedIds = new Set(
    (
      await db
        .collection('page_passwords')
        .find({ pageType: 'event-report', pageId: { $in: ids } }, { projection: { pageId: 1 } })
        .toArray()
    ).map((row) => String(row.pageId))
  );
  const events = candidates
    .filter((p) => !protectedIds.has(String(p._id)) && !(p.viewSlug && protectedIds.has(String(p.viewSlug))))
    .slice(0, MAX_REFERENCE_EVENTS);
  if (events.length === 0) return null;

  const charts = (
    await db
      .collection('chart_configurations')
      .find({ isActive: true, type: 'kpi' }, { projection: { chartId: 1, title: 1, type: 1, elements: 1, order: 1, isActive: 1 } })
      .toArray()
  )
    .map((c) => ({
      chartId: String(c.chartId),
      title: c.title,
      type: c.type,
      order: c.order,
      isActive: c.isActive === true, // the calculator skips charts that are not marked active
      elements: c.elements,
      formula: c.elements?.[0]?.formula || '',
      formatting: c.elements?.[0]?.formatting,
    }))
    .filter(isComparableKpi) as unknown as Chart[];
  if (charts.length === 0) return null;

  // The formula engine logs every complex formula and every division by zero (an event with 0 in a denominator);
  // for up to MAX_REFERENCE_EVENTS x every KPI per report view that would flood the server log. The calculation is
  // synchronous, so the console is quiet only for its own duration. Such results are not above 0 and are skipped.
  const perEvent = quietly(() => events.map((event) => {
    const stats = (event.stats || {}) as Record<string, unknown>;
    const calculator = new ReportCalculator(charts, ensureDerivedMetrics(stats as never) as never);
    const values: Record<string, number> = {};
    for (const chart of charts) {
      const unverified = Object.keys((event.unverifiedStats as Record<string, unknown> | undefined) || {});
      if (!kpiInputsStored(chart as never, stats, unverified)) continue;
      const value = kpiNumber(calculator.calculateChart(chart.chartId)?.kpiValue);
      if (value !== null) values[chart.chartId] = value;
    }
    return values;
  }));

  const values = averageReferences(perEvent);
  if (Object.keys(values).length === 0) return null;
  return {
    basis: 'partner-average',
    partnerName: project.partner1?.name ? String(project.partner1.name) : '',
    events: events.length,
    values,
  };
}
