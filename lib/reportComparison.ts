/**
 * KPI reference values (report layout audit phase 4, register 664).
 * WHAT: Pure rules for the comparison line under a KPI tile ("+12% vs partner avg") and the headline row above the
 * report. The reference is the average of the same KPI over the partner's earlier events.
 * WHY: The audit found every KPI number standing alone ("688" carries no judgement); every analytics product's KPI
 * card carries a reference value.
 * RULES (owner, 2026-12-03, answers 673 and 674): only real stored figures, and only good news: a KPI below the
 * partner's average shows no line, and the headline row shows only when at least one KPI is above it. A KPI is compared only when its own value and every reference
 * value come from stored inputs (every variable the formula reads is a stored number) and are above 0, when at least
 * MIN_REFERENCE_EVENTS earlier events have it, and when it is not a modelled euro estimate. Otherwise nothing is
 * shown: never 0, never an estimate.
 */
import { extractVariablesFromFormula } from './formulaEngine';
import { isEuroChart } from './reportChartRules';

/** Fewer earlier events than this make an average that says nothing. */
export const MIN_REFERENCE_EVENTS = 3;
/** The average uses the partner's most recent earlier events, at most this many. */
export const MAX_REFERENCE_EVENTS = 10;

export type KpiReference = { average: number; events: number };
export type KpiReferences = {
  basis: 'partner-average';
  partnerName: string;
  /** Earlier events looked at (the most recent MAX_REFERENCE_EVENTS public ones). */
  events: number;
  /** chartId -> average of the KPI over the earlier events that have it. */
  values: Record<string, KpiReference>;
};

type ComparableChart = {
  type?: string;
  formula?: string;
  elements?: Array<{ formula?: string; formatting?: { prefix?: string; suffix?: string } }>;
  formatting?: { prefix?: string; suffix?: string };
};

const KPI_FORMULA = (chart: ComparableChart) => chart.formula || chart.elements?.[0]?.formula || '';

/** A KPI that may carry a comparison at all: a single-number KPI with a formula that is not a euro estimate. */
export function isComparableKpi(chart: ComparableChart): boolean {
  if (chart.type !== 'kpi') return false;
  if (!KPI_FORMULA(chart).trim()) return false;
  return !isEuroChart(chart);
}

/**
 * Every variable the KPI's formula reads is a stored, finite number in these stats (no gaps filled with 0) and is not
 * marked unverified on the event (`unverifiedStats`: hand-typed attendance, venue capacities without a source).
 */
export function kpiInputsStored(
  chart: ComparableChart,
  stats: Record<string, unknown> | null | undefined,
  unverifiedKeys: readonly string[] = []
): boolean {
  if (!stats) return false;
  const variables = extractVariablesFromFormula(KPI_FORMULA(chart));
  if (variables.length === 0) return false; // a constant is not a measured figure
  return variables.every((name) => {
    if (name.includes(':')) return false; // PARAM / MANUAL / MEDIA / TEXT tokens are not stored event figures
    const key = name.startsWith('stats.') ? name.slice(6) : name;
    if (unverifiedKeys.includes(key)) return false;
    const value = stats[key];
    return typeof value === 'number' && Number.isFinite(value);
  });
}

/** A KPI result usable as a figure: a finite number above 0. */
export function kpiNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Averages per chart over the events that have the figure; charts with fewer than MIN_REFERENCE_EVENTS are dropped. */
export function averageReferences(perEvent: Array<Record<string, number>>): Record<string, KpiReference> {
  const sums: Record<string, { sum: number; n: number }> = {};
  for (const event of perEvent) {
    for (const [chartId, value] of Object.entries(event)) {
      if (kpiNumber(value) === null) continue;
      sums[chartId] = sums[chartId] || { sum: 0, n: 0 };
      sums[chartId].sum += value;
      sums[chartId].n += 1;
    }
  }
  const out: Record<string, KpiReference> = {};
  for (const [chartId, { sum, n }] of Object.entries(sums)) {
    if (n >= MIN_REFERENCE_EVENTS) out[chartId] = { average: sum / n, events: n };
  }
  return out;
}

export type KpiComparison = { text: string; direction: 'up' | 'down' | 'same'; detail: string };

const isPercentKpi = (chart: ComparableChart) =>
  (chart.formatting?.suffix ?? chart.elements?.[0]?.formatting?.suffix) === '%';

const formatReference = (value: number, percent: boolean) =>
  percent ? `${Math.round(value * 10) / 10}%` : Math.round(value).toLocaleString('en-US');

/**
 * The line under a KPI value: relative change against the partner's average ("+12% vs partner avg"); percent KPIs
 * use percentage points ("+3 pts vs partner avg"). Null when there is nothing real to compare.
 */
export function kpiComparison(
  chart: ComparableChart,
  current: unknown,
  reference: KpiReference | undefined,
  partnerName: string
): KpiComparison | null {
  const value = kpiNumber(current);
  if (value === null || !reference || reference.events < MIN_REFERENCE_EVENTS) return null;
  const average = kpiNumber(reference.average);
  if (average === null) return null;
  const percent = isPercentKpi(chart);
  const delta = percent ? value - average : ((value - average) / average) * 100;
  const rounded = Math.abs(delta) >= 10 || !percent ? Math.round(delta) : Math.round(delta * 10) / 10;
  const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'same';
  // Owner answer 674 (2026-12-03): a figure below the partner's average shows no comparison at all.
  if (direction === 'down') return null;
  const unit = percent ? ' pts' : '%';
  const text = direction === 'same' ? 'Same as partner avg' : `+${rounded}${unit} vs partner avg`;
  const who = partnerName ? `${partnerName}'s` : 'the partner’s';
  const detail = `Average of ${who} ${reference.events} earlier events: ${formatReference(average, percent)}`;
  return { text, direction, detail };
}

/**
 * The headline row: how many of the report's KPIs sit above the partner's average (owner answer 674: only something
 * positive is said). Null when none is above, so the row is hidden.
 */
export function headlineSummary(
  comparisons: KpiComparison[],
  references: Pick<KpiReferences, 'partnerName' | 'events'>
): string | null {
  const above = comparisons.filter((c) => c.direction === 'up').length;
  if (above === 0 || comparisons.length < 2) return null; // one figure is not a headline
  const who = references.partnerName ? `${references.partnerName}'s` : 'the partner\u2019s';
  const n = comparisons.length;
  return `${above} of ${n} compared key figures above ${who} average of earlier events`;
}
