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
export function formatShare(pct: number): string {
  if (!Number.isFinite(pct)) return '0%';
  const rounded = Math.abs(pct) >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return `${rounded}%`;
}

/** The donut centre shows the share of the FIRST element (the one the title is about), with its label. */
export function pieCenter(elements: RuleElement[]): { share: string; label: string } | null {
  const total = elements.reduce((sum, el) => sum + asNumber(el.value), 0);
  if (total <= 0 || elements.length === 0) return null;
  return { share: formatShare((asNumber(elements[0].value) / total) * 100), label: elements[0].label };
}

/** A donut with only one non-zero slice says nothing as a chart: it is shown as one number and its label. */
export function singleSlice(elements: RuleElement[]): { share: string; label: string } | null {
  const nonZero = elements.filter((el) => asNumber(el.value) > 0);
  return nonZero.length === 1 ? { share: '100%', label: nonZero[0].label } : null;
}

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

export type RowChart = { type?: string; title?: string; elements?: RuleElement[] };

const CARD_CHROME = 64; // card padding + one title line
const TITLE_LINE = 24; // a second title line when the title is long
const BAR_ROW = 46; // label line + bar + gap
const DONUT = 150; // smallest donut that still reads
const LEGEND_ROW = 26;
const LONG_TITLE = 30;
const LONG_LEGEND = 26;

/**
 * The height (px) a row needs so its donut and bar charts fit: title lines + bars, or title + donut + legend rows.
 * The row takes the larger of this and its width-based height. KPIs, pictures and texts set no minimum.
 */
export function rowHeightNeeded(charts: RowChart[]): number {
  let needed = 0;
  for (const chart of charts) {
    const elements = chart.elements ?? [];
    const titleExtra = (chart.title ?? '').length > LONG_TITLE ? TITLE_LINE : 0;
    if (chart.type === 'bar') {
      const bars = elements.filter((el) => asNumber(el.value) > 0).length || elements.length;
      needed = Math.max(needed, CARD_CHROME + titleExtra + bars * BAR_ROW);
    } else if (chart.type === 'pie' && !singleSlice(elements)) {
      const legendRows = elements.reduce((rows, el) => rows + (el.label.length > LONG_LEGEND ? 2 : 1), 0);
      needed = Math.max(needed, CARD_CHROME + titleExtra + DONUT + legendRows * LEGEND_ROW);
    }
  }
  return needed;
}
