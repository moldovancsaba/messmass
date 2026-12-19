/**
 * Report chart content rules (report layout audit, phase 1; owner answers 577-580, 2026-11-30).
 * WHAT: Pure rules the report charts apply at every width: how shares are written, what a donut shows in its centre,
 * when a donut is not worth drawing, the order of bars, and the height a row needs for its charts.
 * WHY: The audit found donut centres contradicting their titles (the biggest slice instead of the title's metric),
 * single-slice "100%" donuts, unsorted bars, mixed number formats, and bars spilling out of rows that were sized by
 * width / 4 instead of by their content.
 */

export type RuleElement = { label: string; value: unknown };

const asNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** One way to write a share everywhere: whole percent from 10 up, one decimal below ("40%", "3.3%", "0.9%"). */
/** A part of a whole in percent with one decimal; 0 when there is no whole. */
export function sharePct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

export function formatShare(pct: number): string {
  if (!Number.isFinite(pct)) return '0%';
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return `${rounded}%`;
}

/** Round a distribution together. A small slice needs tenths on both sides.
 * Allocate leftover units by largest remainder so even ties add up to 100%. */
export function pieShares(elements: RuleElement[]): string[] {
  const values = elements.map(el => Math.max(0, asNumber(el.value)));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total) return values.map(() => '0%');

  const scale = values.some(value => value > 0 && value < total / 10) ? 10 : 1;
  const units = 100 * scale;
  const exact = values.map(value => value / total * units);
  const rounded = exact.map(Math.floor);
  const remaining = units - rounded.reduce((sum, value) => sum + value, 0);
  const ranked = exact.map((value, i) => ({ i, remainder: value - rounded[i] }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { i } of ranked.slice(0, remaining)) rounded[i]++;
  return rounded.map(value => `${value / scale}%`);
}

/** The donut centre shows the share of the FIRST element (the one the title is about), with its label. */
export function pieCenter(elements: RuleElement[], shares = pieShares(elements)): { share: string; label: string } | null {
  const total = elements.reduce((sum, el) => sum + asNumber(el.value), 0);
  if (total <= 0 || elements.length === 0) return null;
  return { share: shares[0], label: elements[0].label };
}

/** A donut with only one non-zero slice says nothing as a chart: it is shown as one number and its label. */
export function singleSlice(elements: RuleElement[]): { share: string; label: string } | null {
  const nonZero = elements.filter((el) => asNumber(el.value) > 0);
  return nonZero.length === 1 ? { share: '100%', label: nonZero[0].label } : null;
}

/**
 * A two-part chart where one part was never recorded and the other was: drawn, it reads as a full 100% ("nothing refused" where
 * refusals were never counted). AI counts are left alone: there an absent count means none was seen.
 */
export function oneSideMissing(formulas: Array<string | undefined>, stats: Record<string, unknown>): boolean {
  if (formulas.length !== 2) return false;
  const names = formulas.map((f) => /^\s*\[?(?:stats\.)?([A-Za-z0-9_]+)\]?\s*$/.exec(f ?? '')?.[1]);
  if (!names[0] || !names[1] || names.some((n) => n!.startsWith('fanmass'))) return false;
  const missing = (n: string) => stats[n] === undefined || stats[n] === null || stats[n] === '';
  return (missing(names[0]) && Number(stats[names[1]]) > 0) || (missing(names[1]) && Number(stats[names[0]]) > 0);
}

/**
 * A comparison across sports needs two named sports: one sport (an event, a league, a championship) has nothing to be compared
 * with, and "Other" is not a sport (owner 2026-12-11: no data, no chart).
 */
export const comparableSports = (sports: string[]) =>
  new Set(sports.map((s) => s.trim().toLowerCase()).filter((s) => !/^(other|unknown)?$/.test(s))).size >= 2;

const OTHER = /^(other|others|egy[ée]b)$/i;
// ponytail: label heuristic for "this order means something" (age bands, totals first, numbered ranges).
// Add a per-chart "keep order" setting if a chart is ever mis-sorted.
const ORDERED = /\b(gen|generation|boomers?|millennials?|age|years?|total|all)\b|^\s*\d|\d\s*[-–]\s*\d/i;

/** Bars largest first with "Other" last, unless the labels say their order means something. */
export function orderBars<T extends RuleElement>(elements: T[]): T[] {
  if (elements.some((el) => ORDERED.test(el.label))) return elements;
  return [...elements].sort((a, b) => {
    const otherA = OTHER.test(a.label.trim());
    const otherB = OTHER.test(b.label.trim());
    if (otherA !== otherB) return otherA ? 1 : -1;
    return asNumber(b.value) - asNumber(a.value);
  });
}

export const isOtherBar = (label: string) => OTHER.test(label.trim());

export type RowChart = { type?: string; title?: string; subtitle?: string; comparison?: string; elements?: RuleElement[]; cellWidth?: number };

/**
 * A chart whose numbers are euros is a modelled estimate (fixed rates x counts), never a measured figure
 * (owner answer 555-1, 2026-12-01): it is labelled "Estimate" with its method wherever it is shown.
 */
type EuroFormatting = { prefix?: string; suffix?: string } | undefined;
export function isEuroChart(chart: { formatting?: EuroFormatting; kpiFormatting?: EuroFormatting; barFormatting?: EuroFormatting; elements?: Array<{ formatting?: EuroFormatting }> }): boolean {
  const all = [chart.formatting, chart.kpiFormatting, chart.barFormatting, ...(chart.elements ?? []).map((el) => el.formatting)];
  return all.some((f) => /€|£|\b(EUR|GBP)\b/i.test(`${f?.prefix ?? ''}${f?.suffix ?? ''}`));
}

/** The line under an estimate's title: "Estimate · <method>" (the chart's subtitle holds the method). */
export const estimateLine = (method?: string) => (method?.trim() ? `Estimate · ${method.trim()}` : 'Estimate');

const CARD_CHROME = 64; // card padding + one title line
const TITLE_LINE = 26; // each further title line
const BAR_ROW = 46; // label line + bar + gap
const DONUT = 150; // smallest donut that still reads
const LEGEND_ROW = 26;
const TITLE_CHAR = 10; // average px per character of a chart title (Inter/Montserrat ~1.1rem)
const LEGEND_CHAR = 7.5; // average px per character of a legend label
const CARD_PADDING_X = 48;
const SUBTITLE_LINE = 20; // subtitle / estimate line (0.8rem)
const SUBTITLE_CHAR = 7.5;
const KPI_BASE = 150; // title + value of a KPI tile

// ponytail: line counts estimated from character widths; measure the rendered title if estimates ever fall short.
const linesFor = (text: string, charPx: number, width: number) =>
  Math.max(1, Math.ceil((text.length * charPx) / Math.max(width, 80)));

/**
 * The height (px) a row needs so its donut and bar charts fit: title lines + bars, or title + donut + legend rows.
 * The row takes the larger of this and its width-based height. Pictures, texts and KPIs without an estimate or comparison
 * line set no minimum.
 */
export function rowHeightNeeded(charts: RowChart[]): number {
  let needed = 0;
  for (const chart of charts) {
    const elements = chart.elements ?? [];
    const textWidth = (chart.cellWidth ?? 360) - CARD_PADDING_X;
    const subtitleLines = chart.subtitle ? linesFor(chart.subtitle, SUBTITLE_CHAR, textWidth) * SUBTITLE_LINE : 0;
    const titleExtra = (linesFor(chart.title ?? '', TITLE_CHAR, textWidth) - 1) * TITLE_LINE + subtitleLines;
    const comparisonLines = chart.type === 'kpi' && chart.comparison ? linesFor(chart.comparison, SUBTITLE_CHAR, textWidth) * SUBTITLE_LINE : 0;
    if (chart.type === 'kpi' && (subtitleLines || comparisonLines)) {
      needed = Math.max(needed, KPI_BASE + titleExtra + comparisonLines);
    } else if (chart.type === 'bar') {
      const bars = elements.filter((el) => asNumber(el.value) > 0).length || elements.length;
      needed = Math.max(needed, CARD_CHROME + titleExtra + bars * BAR_ROW);
    } else if (chart.type === 'pie' && !singleSlice(elements)) {
      const legendRows = elements.reduce((rows, el) => rows + linesFor(el.label, LEGEND_CHAR, textWidth - 60), 0);
      needed = Math.max(needed, CARD_CHROME + titleExtra + DONUT + legendRows * LEGEND_ROW);
    }
  }
  return needed;
}

/**
 * Donut or split bar, from the cell's shape (owner's idea, phase 3): a donut needs a roughly square cell of at least
 * 240px each way; a wide-and-short cell (width >= 2.6 x height) or a small one gets a big number and a 100% split bar.
 */
export function pieFormFor(width: number, height: number): 'donut' | 'split' {
  if (width <= 0 || height <= 0) return 'donut';
  if (width < 240 || height < 240) return 'split';
  return width / height >= 2.6 ? 'split' : 'donut';
}

const COLUMN_MIN_WIDTH = 96; // one column with its value above and a two-line label under it
const COLUMN_MIN_HEIGHT = 220; // title + value line + a readable column + two label lines

/**
 * Horizontal bars or vertical columns, from the cell's shape (owner's idea, report layout audit: same data, the chart
 * form follows the cell). Category bars (3 to 8) in a wide-and-short cell (width >= 2.5 x height, the audit's rule
 * table) become columns with their labels under them, when every column gets at least COLUMN_MIN_WIDTH and the cell is
 * at least COLUMN_MIN_HEIGHT tall. Balanced, narrow and tall cells keep horizontal bars.
 */
export function barFormFor(width: number, height: number, count: number): 'bars' | 'columns' {
  if (width <= 0 || height <= 0) return 'bars';
  if (count < 3 || count > 8) return 'bars';
  if (height < COLUMN_MIN_HEIGHT || width / count < COLUMN_MIN_WIDTH) return 'bars';
  return width / height >= 2.5 ? 'columns' : 'bars';
}
