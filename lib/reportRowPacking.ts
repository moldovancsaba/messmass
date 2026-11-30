/**
 * Report row packing (report layout audit, phase 2; owner answers 577-578, 2026-11-30).
 * WHAT: Splits a template row into as many display rows as the available width needs. A template row stays one row
 * while every chart in it still gets its smallest readable width; otherwise KPIs and larger charts go to separate
 * runs and each run wraps, so a phone shows two short KPIs side by side and one donut, bar or picture per row.
 * WHY: A block used to stay one row at every width, so six charts shared 1024px (135px cells: donuts as dots,
 * labels under icons, numbers to the edge). Blocks may now wrap (answer 578).
 */

export type PackChart = { chartId: string; width: number; order?: number; type?: string; title?: string };

const GAP = 16;
const COMPACT = new Set(['kpi', 'valuechain']);

/** Smallest cell width (px) at which a chart of this kind still reads. */
export function minCellWidth(chart: Pick<PackChart, 'type' | 'title'>): number {
  switch (chart.type) {
    case 'kpi':
    case 'valuechain':
      return (chart.title ?? '').length > 28 ? 240 : 140;
    case 'pie':
      return 280;
    case 'bar':
    case 'table':
      return 300;
    default:
      return 260; // image, text and anything else
  }
}

const unitsOf = (c: PackChart) => Math.min(Math.max(Math.round(c.width) || 1, 1), 4);

/** True when every chart keeps its smallest readable width in one row of this width (and the row holds at most 4 units). */
function fits(charts: PackChart[], rowWidth: number): boolean {
  const total = charts.reduce((sum, c) => sum + unitsOf(c), 0);
  if (total > 4) return false;
  const usable = rowWidth - GAP * (charts.length - 1);
  return charts.every((c) => (usable * unitsOf(c)) / total >= minCellWidth(c));
}

function greedy<T extends PackChart>(charts: T[], rowWidth: number): T[][] {
  const rows: T[][] = [];
  let current: T[] = [];
  for (const chart of charts) {
    if (current.length && !fits([...current, chart], rowWidth)) {
      rows.push(current);
      current = [];
    }
    current.push(chart);
  }
  if (current.length) rows.push(current);
  // A lonely last chart takes one from a row of three or more (5 KPIs: 3 + 2, not 4 + 1).
  const last = rows[rows.length - 1];
  const before = rows[rows.length - 2];
  if (last && before && last.length === 1 && before.length >= 3 && fits([before[before.length - 1], ...last], rowWidth)) {
    last.unshift(before.pop() as T);
  }
  return rows;
}

/** Pack charts (in order) into display rows for a row of `rowWidth` pixels. */
export function packRow<T extends PackChart>(charts: T[], rowWidth: number): T[][] {
  if (charts.length === 0) return [];
  if (fits(charts, rowWidth)) return [charts];
  // Keep KPIs and larger charts in separate runs once the row has to wrap, so a KPI never stretches to donut height.
  const runs: T[][] = [];
  for (const chart of charts) {
    const compact = COMPACT.has(chart.type ?? '');
    const run = runs[runs.length - 1];
    if (run && COMPACT.has(run[0].type ?? '') === compact) run.push(chart);
    else runs.push([chart]);
  }
  return runs.flatMap((run) => greedy(run, rowWidth));
}
