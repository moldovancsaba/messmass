// WHAT: Single Chart Renderer (v12.0.0)
// WHY: Atomic component for rendering individual chart types in reports
// HOW: Receives ChartResult from ReportCalculator and renders based on type

'use client';

import { formatChartValue, decimalsFor } from '@/lib/formatChartValue';
import { computeInnerBodyHeight, readExplicitBlockHeightToken } from '@/lib/chartInnerBodyHeight';
import React, { useRef, useState, useEffect } from 'react';
import { Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  ArcElement,
  Tooltip,
  Legend,
  ChartOptions
} from 'chart.js';
import type { ChartResult } from '@/lib/report-calculator';
import { preventPhraseBreaks } from '@/lib/chartLabelUtils';
import { replaceEmDashes } from '@/lib/contentFormat';
import MaterialIcon from '@/components/MaterialIcon';
import CellWrapper from '@/components/CellWrapper';
import ImageLightboxModal from '@/components/report/ImageLightboxModal';
import { ChartErrorBoundary } from '@/components/ChartErrorBoundary';
import styles from './ReportChart.module.css';
import { parseMarkdown } from '@/lib/markdownUtils';
import { parseTableMarkdown } from '@/lib/tableMarkdownUtils';
import { sanitizeHTML } from '@/lib/sanitize';
import { safeValidate, validateCriticalCSSVariable, CRITICAL_CSS_VARIABLES } from '@/lib/layoutGrammarRuntimeEnforcement';
import { getUserFriendlyErrorMessage } from '@/lib/chartErrorTypes';
import { validateChartData, formatValidationIssue } from '@/lib/export/chartValidation';
import type { Chart } from '@/lib/report-calculator';
import { barFormFor, formatShare, isOtherBar, orderBars, pieCenter, pieFormFor, singleSlice, isEuroChart } from '@/lib/reportChartRules';
import { CHART_COLOR, CHART_THEME_COLORS } from '@/lib/theme/chartPalette';

// Register Chart.js components for pie charts
ChartJS.register(ArcElement, Tooltip, Legend);

/**
 * Helper function to format values with prefix/suffix and decimals
 * WHAT: Formats numeric values with proper decimal places based on rounded flag
 * WHY: Support both rounded (whole numbers) and decimal (2 places) formatting
 * HOW: Uses rounded flag from formatting object, converts to decimals
 */
// WHAT: Display formatting is delegated to the shared implementation.
// WHY: This file previously had its own `toFixed` version while the admin builder
//     used `toLocaleString`, so the same value rendered differently to the author
//     and to the partner. One implementation, one result.
const formatValue = formatChartValue;
const getDecimalsFromFormatting = decimalsFor;

/**
 * Props for ReportChart component
 */
interface ReportChartProps {
  /** Chart result from ReportCalculator */
  result: ChartResult;
  
  /** Optional chart configuration (for type matching validation) */
  chart?: Chart | null;
  
  /** Optional width override (grid units) */
  width?: number;
  
  /** Block height from layout calculator (Report Layout Spec v2.0) */
  blockHeight?: number;
  
  // WHAT: P1 1.5 Phase 3 - Removed titleFontSize and subtitleFontSize props
  // WHY: CSS now uses --block-base-font-size and --block-subtitle-font-size directly (Phase 2)
  
  /** Unified font-size for text charts in block (rem) */
  unifiedTextFontSize?: number | null;
  
  /** Optional CSS class for container */
  className?: string;

  /** When true (e.g. static landing), KPI value row gets 40% height so description copy doesn't truncate */
  allowNA?: boolean;

  /** When true, all charts in this row are images so the card can size naturally without cropping */
  isImageOnlyRow?: boolean;

  /** When true, this chart shares a fixed-height row with a chart/image so KPI cards can scale up */
  isMixedRow?: boolean;
}

/**
 * ReportChart
 * 
 * WHAT: Renders a single chart based on its type and result data
 * WHY: Single atomic component for all chart types - clean and maintainable
 * 
 * Supported Chart Types:
 * - KPI: Large metric display with icon
 * - PIE: Two-element circular chart with percentages
 * - BAR: Five-element horizontal bar chart
 * - TEXT: Formatted text display
 * - IMAGE: Aspect ratio-aware image display
 * - VALUE: Composite (KPI + BAR) - renders both components
 */
export default function ReportChart({ result, chart, width, blockHeight, unifiedTextFontSize, className, allowNA = false, isImageOnlyRow = false, isMixedRow = false }: ReportChartProps) {
  // WHAT: A-R-11 - Check for calculation errors first
  // WHY: Display error messages to users instead of hiding charts
  // HOW: Show error placeholder if chartError or error exists
  const hasError = !!result.chartError;
  
  if (hasError) {
    return (
      <CellWrapper className={className}>
        <div className={`${styles.chart} ${styles.chartError}`}>
          <MaterialIcon name="error_outline" className={styles.chartErrorIcon} />
          <div className={styles.chartErrorTitle}>{result.title || 'Chart Error'}</div>
          <div className={styles.chartErrorMessage}>
            {result.chartError
              ? getUserFriendlyErrorMessage(result.chartError)
              : 'Chart calculation failed'}
          </div>
        </div>
      </CellWrapper>
    );
  }

  // A-R-13: Validate chart data structure and values
  const dataValidation = validateChartData(result, chart || null);
  if (!dataValidation.valid) {
    const errorIssues = dataValidation.issues.filter(i => i.severity === 'error');
    if (errorIssues.length > 0) {
      // Display first error issue
      return (
        <CellWrapper className={className}>
          <div className={`${styles.chart} ${styles.chartError}`}>
            <MaterialIcon name="error_outline" className={styles.chartErrorIcon} />
            <div className={styles.chartErrorTitle}>{result.title || 'Chart Error'}</div>
            <div className={styles.chartErrorMessage}>
              {formatValidationIssue(errorIssues[0])}
            </div>
          </div>
        </CellWrapper>
      );
    }
  }

  // WHAT: Check if chart has valid displayable data
  // WHY: Don't render placeholders for empty/NA/0 values
  // HOW: Type-specific validation matching ReportCalculator.hasValidData()
  const hasData = (() => {
    switch (result.type) {
      case 'text':
        return (
          typeof result.kpiValue === 'string' &&
          result.kpiValue.trim().length > 0 &&
          result.kpiValue.trim() !== 'NA' &&
          result.kpiValue.trim() !== '0'
        );
      
      case 'image':
        return (
          typeof result.kpiValue === 'string' &&
          result.kpiValue.trim().length > 0 &&
          result.kpiValue.trim() !== 'NA' &&
          result.kpiValue.trim() !== '0' &&
          !result.kpiValue.includes('/placeholders/image-missing.svg')
        );
      
      case 'table':
        return (
          typeof result.kpiValue === 'string' &&
          result.kpiValue.trim().length > 0 &&
          result.kpiValue.trim() !== 'NA' &&
          result.kpiValue.trim() !== '0'
        );
      
      case 'kpi': {
        if (allowNA) {
          return result.kpiValue !== undefined && result.kpiValue !== null;
        }
        if (result.kpiValue === undefined || result.kpiValue === null || result.kpiValue === 'NA') {
          return false;
        }
        if (typeof result.kpiValue === 'number') {
          return Number.isFinite(result.kpiValue) && result.kpiValue > 0;
        }
        if (typeof result.kpiValue === 'string') {
          const trimmed = result.kpiValue.trim();
          if (!trimmed || trimmed === 'NA' || trimmed === 'N/A') return false;
          const numericCleaned = trimmed.replace(/^[$€£¥+\s]+|[%\s,]+$/g, '').replace(/,/g, '');
          if (numericCleaned.length > 0 && /^-?\d+(\.\d+)?$/.test(numericCleaned)) {
            return Number(numericCleaned) > 0;
          }
          return true;
        }
        return false;
      }
      
      case 'pie':
      case 'bar':
      case 'value':
        return (
          Array.isArray(result.elements) &&
          result.elements.length > 0 &&
          (allowNA || result.elements.some((el) => typeof el.value === 'number' && Number.isFinite(el.value) && el.value > 0))
        );
      
      case 'valuechain':
        return !!(
          result.elements &&
          result.elements.length >= 2 &&
          (allowNA ||
            result.elements.some(
              (el) =>
                el.value !== undefined &&
                el.value !== null &&
                String(el.value).trim().length > 0 &&
                String(el.value).trim() !== 'NA' &&
                String(el.value).trim() !== '0'
            ))
        );
      
      default:
        return false;
    }
  })();

  // WHAT: Hide cells with no data (v11.48.0)
  // WHY: Clean reports - only show charts with actual data
  // HOW: Return null instead of placeholder when no data
  // NOTE: A-R-11 - Errors are shown above, empty data is still hidden
  if (!hasData) {
    return null;
  }

  // A-R-13: Render chart directly inside error boundary (avoid nested component declaration inside render)
  let chartElement: React.ReactNode;
  switch (result.type) {
    case 'kpi':
      chartElement = <KPIChart result={result} className={className} allowNA={allowNA} isMixedRow={isMixedRow} />;
      break;
    case 'pie':
      chartElement = <PieChart result={result} className={className} />;
      break;
    case 'bar':
      chartElement = <BarChart result={result} className={className} />;
      break;
    case 'text':
      chartElement = <TextChart result={result} unifiedTextFontSize={unifiedTextFontSize} className={className} />;
      break;
    case 'image':
      chartElement = <ImageChart result={result} className={className} isImageOnlyRow={isImageOnlyRow} />;
      break;
    case 'table':
      chartElement = <TableChart result={result} className={className} />;
      break;
    case 'value':
      // VALUE charts render KPI + BAR together
      chartElement = (
        <div className={`${styles.valueComposite} ${className || ''}`}>
          <KPIChart result={result} className={className} allowNA={allowNA} />
          <BarChart result={result} />
        </div>
      );
      break;
    case 'valuechain':
      chartElement = <ValueChainChart result={result} className={className} />;
      break;
    default:
      chartElement = (
        <div className={`${styles.chart} ${styles.unknown} ${className || ''}`}>
          <span>Unknown chart type: {result.type}</span>
        </div>
      );
  }

  // Wrap in error boundary for graceful degradation
  return (
    <ChartErrorBoundary
      chartId={result.chartId}
      chartTitle={result.title}
      fallback={
        <CellWrapper className={className}>
          <div className={`${styles.chart} ${styles.chartError}`}>
            <MaterialIcon name="error_outline" className={styles.chartErrorIcon} />
            <div className={styles.chartErrorTitle}>{result.title || 'Chart Error'}</div>
            <div className={styles.chartErrorMessage}>
              Chart rendering failed. Please refresh the page or contact support if the issue persists.
            </div>
          </div>
        </CellWrapper>
      }
    >
      {chartElement}
    </ChartErrorBoundary>
  );
}


/**
 * KPI Chart - 3-row grid layout with CSS-only auto-sizing
 * Icon (30%) → Value (40%) → Label (30%, CSS clamp + text wrap)
 * UPDATED: Uses CellWrapper for Report Layout Spec v2.0
 * A-03.2: Enhanced height calculation to prevent value/label clipping
 */
function KPIChart({ result, className, allowNA = false, isMixedRow = false }: { result: ChartResult; className?: string; allowNA?: boolean; isMixedRow?: boolean }) {
  // WHAT: Percent KPIs use the same share format as donuts and bars ("40%", not "40.26%" beside a "40%" donut).
  const isPercentKpi = result.formatting?.suffix === '%' && typeof result.kpiValue === 'number';
  const formattedValue = replaceEmDashes(isPercentKpi ? formatShare(result.kpiValue as number) : formatValue(result.kpiValue, result.formatting));
  // WHAT: Optional second value (a KPI's second element), smaller, beside the main one, e.g. "34%  1,250 opt-ins".
  const second = result.elements?.[0];
  const secondValue = second ? replaceEmDashes(formatValue(second.value, second.formatting)) : '';
  const protectedTitle = preventPhraseBreaks(replaceEmDashes(result.title || ''));
  const iconVariant = result.iconVariant || 'outlined';
  const showTitle = result.showTitle !== false;
  const hasIcon = !!result.icon;
  const kpiChartRef = useRef<HTMLDivElement>(null);

  return (
    <div 
      ref={kpiChartRef}
      className={`${styles.chart} ${styles.kpi} ${isMixedRow ? styles.kpiMixedRow : ''} ${!hasIcon ? (showTitle ? styles.kpiNoIcon : styles.kpiOnlyValue) : (!showTitle ? styles.kpiNoTitle : '')} report-chart ${className || ''}`}
      data-allow-na={allowNA ? 'true' : undefined}
    >
      <div className={styles.kpiHeaderRow}>
        {showTitle && (
          <div className={styles.kpiTitle}>
            <span>{protectedTitle}</span>
          </div>
        )}
        {hasIcon && (
          <div className={styles.kpiIconBadge}>
            <MaterialIcon 
              name={result.icon as string} 
              variant={iconVariant}
              className={styles.kpiIcon}
            />
          </div>
        )}
      </div>
      <div className={styles.kpiValueRow}>
        {formattedValue}
        {secondValue && <span className={styles.kpiSecondValue}>{secondValue}</span>}
      </div>
      {/* WHAT: Euro KPIs are modelled estimates and show how (owner answer 555-1). */}
      {result.estimate && result.subtitle && <div className={styles.kpiEstimate}>{replaceEmDashes(result.subtitle)}</div>}
      {/* WHAT: Reference value (report layout audit phase 4): "+12% vs partner avg", only from real stored figures and
          only at or above the partner's average (owner answer 674). */}
      {result.comparison && (
        <div className={styles.kpiComparison} data-direction={result.comparison.direction} title={result.comparison.detail}>
          <span aria-hidden="true" className={styles.kpiComparisonMark}>
            {result.comparison.direction === 'up' ? '\u25B2' : '\u25CF'}
          </span>
          <span>{result.comparison.text}</span>
          <span className="sr-only">. {result.comparison.detail}</span>
        </div>
      )}
    </div>
  );
}

/**
 * ValueChain Chart - Executive Summary Card with subtle icon badge, title & description
 */
function ValueChainChart({ result, className }: { result: ChartResult; className?: string }) {
  const textA = replaceEmDashes((result.elements?.[0]?.value != null ? String(result.elements[0].value) : '').trim());
  const textB = replaceEmDashes((result.elements?.[1]?.value != null ? String(result.elements[1].value) : '').trim());
  const iconVariant = result.iconVariant || 'outlined';
  const hasIcon = !!result.icon;

  const containerRef = useRef<HTMLDivElement>(null);
  const gridClass = !hasIcon ? (textB ? styles.valuechainNoIcon : styles.valuechainOnlyTitle) : (!textB ? styles.valuechainNoDesc : '');
  return (
    <div
      ref={containerRef}
      className={`${styles.chart} ${styles.valuechain} ${gridClass} report-chart ${className || ''}`}
    >
      <div className={styles.valuechainHeaderRow}>
        <div className={styles.valuechainTitleRow}>{textA || '\u00A0'}</div>
        {hasIcon && (
          <div className={styles.kpiIconBadge}>
            <MaterialIcon
              name={result.icon as string}
              variant={iconVariant}
              className={styles.valuechainIcon}
            />
          </div>
        )}
      </div>
      {textB ? (
        <div className={styles.valuechainDescRow}>
          <span>{preventPhraseBreaks(textB)}</span>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Pie Chart - Circular visualization using Chart.js
 * UPDATED: Uses CellWrapper for Report Layout Spec v2.0
 */
function PieChart({ result, className }: { result: ChartResult; className?: string }) {
  const chartRef = useRef<ChartJS<'doughnut'>>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pieLegendRef = useRef<HTMLDivElement>(null);
  const pieTitleRowRef = useRef<HTMLDivElement>(null);
  const pieGridRef = useRef<HTMLDivElement>(null);
  const pieChartContainerRef = useRef<HTMLDivElement>(null);
  const [, setStyleVersion] = useState(0);

  // WHAT: Pick the drawing from the cell's shape (report layout audit phase 3, owner's idea: same data, different
  //       shape). A donut needs a roughly square cell of 240px+; a wide-and-short or small cell gets a big number
  //       with a 100% split bar instead. The row height (--block-height) is used, not the card's own height, so the
  //       choice never depends on the form it produces.
  const [form, setForm] = useState<'donut' | 'split'>('donut');
  useEffect(() => {
    const card = pieGridRef.current?.closest('.report-chart') as HTMLElement | null;
    if (!card) return;
    const decide = () => {
      const width = card.clientWidth;
      const height = parseFloat(getComputedStyle(card).getPropertyValue('--block-height')) || card.clientHeight;
      setForm(pieFormFor(width, height));
    };
    decide();
    const observer = new ResizeObserver(decide);
    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  // Re-read CSS custom properties whenever useReportStyle injects/updates <style id="report-custom-style">
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const bump = () => setStyleVersion((v) => v + 1);
    bump();
    const observer = new MutationObserver(() => {
      bump();
    });
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  
  const hasElements = Array.isArray(result.elements) && result.elements.length > 0;

  // WHAT: Check if title should be shown (only when showTitle !== false AND non-empty title exists)
  const showTitle = result.showTitle !== false && Boolean(result.title && result.title.trim());
  
  // WHAT: Check if percentages should be shown (default: true for backward compatibility)
  // WHY: v11.38.0 - Allow hiding percentages in pie chart legends
  const showPercentages = result.showPercentages !== false;
  
  // ponytail: removed the measure→mutate→measure body-height effect. The pie container now
  // derives its height from its own width (aspect-ratio, see .pieChartContainer in
  // ReportChart.module.css), so it no longer needs a JS-measured --chart-body-height. This
  // also kills the ResizeObserver+MutationObserver loop that watched the same subtree it
  // mutated — the main aggravator of the mobile tiny-donut flicker.



  if (!hasElements) {
    return <div className={styles.chart}>No pie data</div>;
  }
  
  const rawElements = result.elements ?? [];
  const positivePieElements = rawElements.filter(
    (el) => typeof el.value === 'number' && Number.isFinite(el.value) && el.value > 0
  );
  const elements = positivePieElements.length > 0 ? positivePieElements : rawElements;
  const total = elements.reduce((sum, el) => sum + (typeof el.value === 'number' ? el.value : 0), 0);
  
  // WHAT: Read pie slice colors with accessible multi-slice palette support
  // WHY: Granular style control for 2 to 6 slices, preventing color collision
  const getPieColors = () => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    
    // Check if custom slice colors --pieColor1 through --pieColor6 are provided
    const customColors: string[] = [];
    for (let i = 1; i <= 6; i++) {
      const c = cs.getPropertyValue(`--pieColor${i}`).trim();
      if (c) customColors.push(c);
    }
    if (customColors.length >= 2) {
      return customColors;
    }

    const primary = cs.getPropertyValue('--pieColor1').trim() || 
                    cs.getPropertyValue('--primary').trim() || 
                    cs.getPropertyValue('--mm-color-primary-500').trim() || 
                    CHART_COLOR.blue;
    const secondary = cs.getPropertyValue('--pieColor2').trim() || 
                      cs.getPropertyValue('--secondary').trim() || 
                      cs.getPropertyValue('--mm-color-secondary-500').trim() || 
                      CHART_COLOR.pink;

    // 8-color accessible categorical palette
    return [
      primary,
      secondary,
      CHART_COLOR.green,
      CHART_COLOR.amber,
      CHART_COLOR.purple,
      CHART_COLOR.cyan,
      CHART_COLOR.red,
      CHART_COLOR.grayMuted,
    ];
  };
  
  const pieColors = getPieColors();
  
  // WHAT: Read pie border color from card surface so slices have clean white/surface separation
  const getPieBorderColor = () => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    return (
      cs.getPropertyValue('--chartBackground').trim() ||
      cs.getPropertyValue('--pieBorderColor').trim() ||
      CHART_THEME_COLORS.zeroSeriesBorder
    );
  };
  const pieBorderColor = getPieBorderColor();
  
  // Prepare Chart.js data
  const isZeroTotal = total === 0;
  const chartData = {
    labels: elements.map(el => el.label),
    datasets: [{
      label: result.title,
      data: isZeroTotal ? elements.map(() => 1) : elements.map(el => typeof el.value === 'number' ? el.value : 0),
      backgroundColor: isZeroTotal
        ? elements.map((_, i) => (
            i % 2 === 0
              ? CHART_THEME_COLORS.zeroSeriesBackgroundA
              : CHART_THEME_COLORS.zeroSeriesBackgroundB
          ))
        : elements.map((_, idx) => pieColors[idx % pieColors.length]),
      borderColor: isZeroTotal ? CHART_THEME_COLORS.zeroSeriesBorder : pieBorderColor,
      borderWidth: 2,
      hoverOffset: 6
    }]
  };
  
  // WHAT: Read tooltip colors from CSS variables
  // WHY: Respect custom style tooltip colors
  const getTooltipColors = () => {
    const root = document.documentElement;
    const cs = getComputedStyle(root);
    return {
      bg: cs.getPropertyValue('--chartTooltipBackground').trim() || CHART_THEME_COLORS.tooltipBackground,
      text: cs.getPropertyValue('--chartTooltipText').trim() || CHART_THEME_COLORS.tooltipText
    };
  };
  const tooltipColors = getTooltipColors();

  // Chart.js options
  const options: ChartOptions<'doughnut'> = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '72%',
    animation: false,
    events: [],
    layout: {
      padding: 6
    },
    plugins: {
      legend: {
        display: false
      },
      tooltip: {
        enabled: true,
        backgroundColor: tooltipColors.bg,
        titleColor: tooltipColors.text,
        bodyColor: tooltipColors.text,
        callbacks: {
          label: (context) => {
            const label = context.label || '';
            const value = context.parsed as number;
            const decimals = getDecimalsFromFormatting(result.formatting);
            const percentage = total > 0 ? ((value / total) * 100).toFixed(decimals) : '0';
            return showPercentages 
              ? `${label}: ${value.toLocaleString()} (${percentage}%)`
              : `${label}: ${value.toLocaleString()}`;
          }
        }
      }
    }
  };

  // WHAT: Centre = the first element's share with its label (the metric the title is about), not the biggest slice.
  // WHY: "Merch Penetration Ratio" showed 60% (fans WITHOUT merch) under a 40% KPI (report layout audit, answer 579).
  const center = pieCenter(elements);
  const single = singleSlice(elements);

  // WHAT: One non-zero slice is shown as one number and its label, never as a full ring ("100% Event").
  if (single) {
    return (
      <CellWrapper
        title={showTitle ? result.title : undefined}
        subtitle={result.subtitle}
        className={`${styles.chart} ${styles.pie} report-chart ${className || ''}`}
      >
        <div className={styles.pieSingle}>
          <span className={styles.pieSingleValue}>{single.share}</span>
          <span className={styles.pieSingleLabel}>{single.label}</span>
        </div>
      </CellWrapper>
    );
  }

  if (form === 'split') {
    return (
      <CellWrapper
        title={showTitle ? result.title : undefined}
        subtitle={result.subtitle}
        className={`${styles.chart} ${styles.pie} report-chart ${className || ''}`}
      >
        <div ref={pieGridRef} className={styles.pieSplit}>
          {center && (
            <div className={styles.pieSplitHead}>
              <span className={styles.pieSingleValue}>{center.share}</span>
              <span className={styles.pieSingleLabel}>{center.label}</span>
            </div>
          )}
          <div className={styles.pieSplitBar} role="img" aria-label={elements.map((el) => `${el.label} ${formatShare(total > 0 ? ((typeof el.value === 'number' ? el.value : 0) / total) * 100 : 0)}`).join(', ')}>
            {elements.map((el, idx) => (
              <span
                key={idx}
                className={styles.pieSplitSegment}
                // eslint-disable-next-line react/forbid-dom-props
                style={{
                  '--seg-width': `${total > 0 ? ((typeof el.value === 'number' ? el.value : 0) / total) * 100 : 0}%`,
                  '--seg-color': pieColors[idx % pieColors.length]
                } as React.CSSProperties}
              />
            ))}
          </div>
          <div className={styles.pieSplitLegend}>
            {elements.map((el, idx) => (
              <span
                key={idx}
                className={styles.pieSplitLegendItem}
                // eslint-disable-next-line react/forbid-dom-props
                style={{ '--dot-color': pieColors[idx % pieColors.length] } as React.CSSProperties}
              >
                <span className={styles.pieLegendDot} />
                <span>{el.label}</span>
                <b>{formatShare(total > 0 ? ((typeof el.value === 'number' ? el.value : 0) / total) * 100 : 0)}</b>
              </span>
            ))}
          </div>
        </div>
      </CellWrapper>
    );
  }

  return (
    <CellWrapper
      title={showTitle ? result.title : undefined}
      subtitle={result.subtitle}
      className={`${styles.chart} ${styles.pie} report-chart ${className || ''}`}
    >
      <div
        ref={pieGridRef}
        className={styles.pieBodyLayout}
      >
        <div ref={pieChartContainerRef} className={styles.pieChartContainer} aria-hidden="true">
          <Doughnut ref={chartRef} data={chartData} options={options} />
          {center && (
            <div className={styles.pieCenterLabel} aria-hidden="true">
              <span className={styles.pieCenterValue}>{center.share}</span>
              <span className={styles.pieCenterCaption}>{center.label}</span>
            </div>
          )}
        </div>
        <div ref={pieLegendRef} className={styles.pieLegend}>
          {elements.map((element, idx) => {
            const numValue = typeof element.value === 'number' ? element.value : 0;
            const share = formatShare(total > 0 ? (numValue / total) * 100 : 0);
            const protectedLabel = preventPhraseBreaks(element.label);
            const pieColorVar = pieColors[idx % pieColors.length];
            return (
              <div 
                key={idx} 
                className={styles.pieLegendItem}
                // eslint-disable-next-line react/forbid-dom-props
                style={{
                  '--dot-color': pieColorVar,
                  '--dot-border-color': pieBorderColor
                } as React.CSSProperties}
              >
                <div className={styles.pieLegendLeft}>
                  <div className={styles.pieLegendDot} />
                  <span className={styles.pieLegendText}>{protectedLabel}</span>
                </div>
                <span className={styles.pieLegendMetric}>
                  {showPercentages ? share : formatValue(numValue, element.formatting || result.formatting)}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </CellWrapper>
  );
}

/**
 * Bar Chart - Five-element horizontal bars
 * UPDATED: Uses CellWrapper for Report Layout Spec v2.0
 */
function BarChart({ result, className }: { result: ChartResult; className?: string }) {
  // WHAT: Check if title should be shown (only when showTitle !== false AND non-empty title exists)
  const showTitle = result.showTitle !== false && Boolean(result.title && result.title.trim());
  
  // WHAT: Ref for chart body to calculate body zone height (P1 1.4 Phase 2)
  // WHY: Calculate body zone height explicitly: containerInnerHeight - titleHeight - subtitleHeight
  // HOW: Measure actual heights and set CSS custom property on chart container
  const chartBodyRef = useRef<HTMLDivElement>(null);

  // WHAT: Bars or columns from the cell's shape (owner's idea, report layout audit): 3 to 8 categories in a wide and
  //       short cell are drawn as vertical columns with labels under them; other cells keep horizontal bars. The card
  //       is as tall as its row in both forms, so the choice never depends on the form it gives.
  const barCount = (result.elements ?? []).filter((el) => typeof el.value === 'number' && Number.isFinite(el.value) && el.value > 0).length;
  const [barForm, setBarForm] = useState<'bars' | 'columns'>('bars');
  useEffect(() => {
    const body = chartBodyRef.current;
    if (!body) return;
    // The card's own box: its height is the row's height in both forms. The card is looked up on every call and both
    // the body and the card are observed, because the row can settle its height after this effect ran.
    const decide = () => {
      const card = chartBodyRef.current?.closest('.report-chart') as HTMLElement | null;
      if (card) setBarForm(barFormFor(card.clientWidth, card.clientHeight, barCount));
    };
    decide();
    const observer = new ResizeObserver(decide);
    observer.observe(body);
    const card = body.closest('.report-chart');
    if (card) observer.observe(card);
    return () => observer.disconnect();
  }, [barCount, result.elements]);
  
  // WHAT: Calculate and set body zone height explicitly (P1 1.4 Phase 2)
  // WHY: Replace flex: 1 with explicit height for deterministic behavior without self-inflating loops
  useEffect(() => {
    if (!result.elements || result.elements.length === 0) return;
    if (chartBodyRef.current && typeof window !== 'undefined') {
      const chartContainer = chartBodyRef.current.closest('[class*="cellWrapper"]') as HTMLElement;
      if (!chartContainer) return;
      
      let lastBodyHeight = 0;
      let lastWidth = -1;
      let lastBlockToken = '';
      let isUpdating = false;

      const measureAndSetHeight = (fromResizeObserver = false) => {
        if (isUpdating) return;
        const containerHeight = chartContainer.offsetHeight;
        if (containerHeight === 0) return;

        const currentWidth = chartContainer.clientWidth || chartContainer.offsetWidth;
        const currentBlockToken = readExplicitBlockHeightToken(chartContainer);

        // Ignore vertical-only ResizeObserver callbacks triggered by our own --chart-body-height write
        if (
          fromResizeObserver &&
          lastBodyHeight > 0 &&
          Math.abs(currentWidth - lastWidth) < 1 &&
          currentBlockToken === lastBlockToken
        ) {
          return;
        }

        const titleZone = chartContainer.querySelector('[class*="titleZone"]') as HTMLElement | null;
        const subtitleZone = chartContainer.querySelector('[class*="subtitleZone"]') as HTMLElement | null;
        const bodyHeight = computeInnerBodyHeight(chartContainer, titleZone, subtitleZone);

        lastWidth = currentWidth;
        lastBlockToken = currentBlockToken;

        if (bodyHeight > 0 && Math.abs(bodyHeight - lastBodyHeight) >= 2) {
          lastBodyHeight = bodyHeight;
          isUpdating = true;
          requestAnimationFrame(() => {
            chartContainer.style.setProperty('--chart-body-height', `${bodyHeight}px`);
            isUpdating = false;
          });
        }
      };
      
      measureAndSetHeight(false);
      
      const resizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(() => measureAndSetHeight(true));
      });
      resizeObserver.observe(chartContainer);
      
      return () => {
        resizeObserver.disconnect();
      };
    }
  }, [showTitle, result.title, result.elements]);

  // WHAT: Runtime validation for CSS variables (P1 1.4 Phase 5 + A-05: Runtime Enforcement)
  // WHY: Ensure all height values are explicit and traceable, enforce in production
  // HOW: Check computed styles after CSS variables are applied, enforce in production
  useEffect(() => {
    if (!result.elements || result.elements.length === 0) return;
    if (chartBodyRef.current && typeof window !== 'undefined') {
      const chartContainer = chartBodyRef.current.closest('[class*="cellWrapper"]') as HTMLElement;
      if (!chartContainer) return;
      
      const validateHeight = () => {
        try {
          // WHAT: Skip validation if container height is 0 (not yet rendered)
          // WHY: Validation should only run after container is properly rendered
          // HOW: Check containerHeight before validating
          const containerHeight = chartContainer.offsetHeight;
          if (containerHeight === 0) {
            // WHAT: Container not yet rendered, skip validation
            // WHY: CSS variables won't be set until container has height
            // HOW: Return early, validation will retry on next resize
            return;
          }
          
          // WHAT: Check if --chart-body-height is set before validating
          // WHY: Height calculation useEffect must complete before validation
          // HOW: Read CSS variable and skip if not set yet
          const computedStyle = window.getComputedStyle(chartContainer);
          const chartBodyHeight = computedStyle.getPropertyValue('--chart-body-height').trim();
          if (!chartBodyHeight || chartBodyHeight === '') {
            // WHAT: CSS variable not set yet, skip validation
            // WHY: Height calculation hasn't completed
            // HOW: Return early, validation will retry on next resize
            return;
          }
          
          // WHAT: Validate critical CSS variables with runtime enforcement (A-05)
          // WHY: Log violations for monitoring without crashing the report
          // HOW: Use safeValidate wrapper to ensure errors are caught and logged
          safeValidate(
            () => validateCriticalCSSVariable(
              chartContainer,
              CRITICAL_CSS_VARIABLES.CHART_BODY_HEIGHT,
              { chartId: result.chartId, chartType: 'bar', containerHeight }
            ),
            `[BarChart ${result.chartId}] CSS variable validation failed for --chart-body-height`
            );
          
          safeValidate(
            () => validateCriticalCSSVariable(
              chartContainer,
              CRITICAL_CSS_VARIABLES.BLOCK_HEIGHT,
              { chartId: result.chartId, chartType: 'bar' }
            ),
            `[BarChart ${result.chartId}] CSS variable validation failed for --block-height`
            );
        } catch (error) {
          console.error('[BarChart] Unexpected error during height validation:', error);
        }
      };
      
      // WHAT: Validate after initial render and on resize
      // WHY: Heights may change on resize or content changes
      // HOW: Delay validation to ensure height calculation has completed
      // NOTE: Use setTimeout to delay validation after height calculation useEffect
      // Multiple attempts to handle timing variations
      let timeoutIds: NodeJS.Timeout[] = [];
      
      const attemptValidation = (attempt = 0) => {
        if (attempt < 5) { // Try up to 5 times with increasing delays
          const delay = 50 + (attempt * 50); // 50ms, 100ms, 150ms, 200ms, 250ms
          const timeoutId = setTimeout(() => {
            requestAnimationFrame(() => {
              const containerHeight = chartContainer.offsetHeight;
              const computedStyle = window.getComputedStyle(chartContainer);
              const chartBodyHeight = computedStyle.getPropertyValue('--chart-body-height').trim();
              
              if (containerHeight > 0 && chartBodyHeight) {
                // WHAT: Container is ready and CSS variable is set, validate
      validateHeight();
              } else {
                // WHAT: Not ready yet, try again
                attemptValidation(attempt + 1);
              }
            });
          }, delay);
          
          timeoutIds.push(timeoutId);
        } else {
          // WHAT: Final attempt - validate even if not perfect (for error reporting)
          validateHeight();
        }
      };
      
      attemptValidation(0);
      
      const resizeObserver = new ResizeObserver(() => {
        // WHAT: Debounce resize validation to avoid excessive checks
        // WHY: Resize events can fire rapidly
        // HOW: Use requestAnimationFrame to batch validation
        requestAnimationFrame(validateHeight);
      });
      resizeObserver.observe(chartContainer);
      
      return () => {
        timeoutIds.forEach(id => clearTimeout(id));
        resizeObserver.disconnect();
      };
    }
  }, [result.chartId, showTitle, result.title, result.elements]);
  
  // WHAT: Early return if no data (after hooks)
  if (!result.elements || result.elements.length === 0) {
    return <div className={styles.chart}>No bar data</div>;
  }

  const positiveBarElements = result.elements.filter(
    (el) => typeof el.value === 'number' && Number.isFinite(el.value) && el.value > 0
  );
  // WHAT: Largest first, "Other" last, unless the labels carry an order (age bands, totals) - lib/reportChartRules.ts.
  const displayElements = orderBars(positiveBarElements.length > 0 ? positiveBarElements : result.elements);
  
  // WHAT: Use CSS variable references so bar colors always reflect the current report style
  // WHY: Style is injected asynchronously; passing var(--barColor1) etc. lets the browser resolve when style loads
  const maxValue = Math.max(...displayElements.map(el => typeof el.value === 'number' ? el.value : 0));
  const totalValue = displayElements.reduce((sum, el) => sum + (typeof el.value === 'number' ? el.value : 0), 0);
  // WHAT: One measure, one colour: every bar in the theme's first bar colour, "Other" faded (report layout audit).
  const barColorVar = (label: string) => (isOtherBar(label) ? 'color-mix(in srgb, var(--barColor1) 45%, transparent)' : 'var(--barColor1)');

  return (
    <CellWrapper
      title={showTitle ? result.title : undefined}
      subtitle={result.subtitle}
      className={`${styles.chart} ${styles.bar} report-chart ${className || ''}`}
    >
      {/* WHAT: Chart body ref for height calculation (P1 1.4 Phase 2) */}
      <div ref={chartBodyRef} className={styles.chartBody}>
        <div className={`${styles.barStackList} ${barForm === 'columns' ? styles.barColumns : ''}`} data-bar-form={barForm}>
          {displayElements.map((element, idx) => {
            const numValue = typeof element.value === 'number' ? element.value : 0;
            const widthPercent = maxValue > 0 ? (numValue / maxValue) * 100 : 0;
            const sharePercent = totalValue > 0 ? Math.round((numValue / totalValue) * 100) : 0;
            const protectedLabel = preventPhraseBreaks(element.label);
            const effectiveFormatting = element.formatting || result.formatting;
            const formattedVal = formatValue(element.value, effectiveFormatting);
            // money bars are alternative valuations, not parts of one sum: a share between them means nothing
            const showShare = totalValue > 0 && effectiveFormatting?.suffix !== '%' && !isEuroChart({ formatting: effectiveFormatting });

            return (
              <div key={idx} className={styles.barStackRow}>
                <div className={styles.barStackMeta}>
                  <span className={styles.barLabel}>{protectedLabel}</span>
                  <span className={styles.barValue}>
                    {formattedVal}
                    {showShare && <span className={styles.barShare}> ({sharePercent}%)</span>}
                  </span>
                </div>
                <div
                  className={styles.barTrack}
                  // WHAT: --bar-width is the bar's length in both forms (width of a bar, height of a column).
                  // eslint-disable-next-line react/forbid-dom-props
                  style={{
                    '--bar-width': `${widthPercent}%`,
                    '--bar-color': barColorVar(element.label)
                  } as React.CSSProperties}
                >
                  <div className={styles.barFill} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </CellWrapper>
  );
}

/**
 * Text Chart - Formatted text display
 * REBUILT: Simple table structure to guarantee title above content
 * P1 1.4 Phase 4: Explicit text content height calculation
 */
function TextChart({ result, unifiedTextFontSize, className }: { result: ChartResult; unifiedTextFontSize?: number | null; className?: string }) {
  // WHAT: Render markdown content on report pages only
  // WHY: User requirement: text boxes render markdown only on report pages
  // HOW: Use parseMarkdown to convert supported markdown to HTML (title, bold, italic, lists, links)
  const raw = typeof result.kpiValue === 'string' ? result.kpiValue : '';
  const html = raw ? parseMarkdown(raw) : '';
  
  // WHAT: Check if title should be shown (only when showTitle !== false AND non-empty title exists)
  const showTitle = result.showTitle !== false && Boolean(result.title && result.title.trim());
  
  // WHAT: Refs for height calculation (P1 1.4 Phase 4)
  // WHY: Calculate text content height explicitly: containerHeight - titleHeight
  // HOW: Measure actual heights and set CSS custom property
  const textChartRef = useRef<HTMLDivElement>(null);
  const textContentWrapperRef = useRef<HTMLDivElement>(null);
  const textTitleWrapperRef = useRef<HTMLDivElement>(null);
  
  // WHAT: Calculate and set text content height explicitly (P1 1.4 Phase 4)
  // WHY: Replace implicit height behavior with explicit height for deterministic behavior
  // HOW: Measure container and title heights, calculate content height, set CSS custom property
  // A-03.1: Enhanced to measure actual content height and ensure no clipping
  useEffect(() => {
    if (textChartRef.current && textContentWrapperRef.current && typeof window !== 'undefined') {
      let lastContentHeight = 0;
      let lastWidth = -1;
      let lastBlockToken = '';
      let isUpdating = false;

      const measureAndSetHeight = (fromResizeObserver = false) => {
        if (isUpdating || !textChartRef.current) return;
        const containerEl = textChartRef.current;
        if (containerEl.offsetHeight === 0) return;

        const currentWidth = containerEl.clientWidth || containerEl.offsetWidth;
        const currentBlockToken = readExplicitBlockHeightToken(containerEl);

        if (
          fromResizeObserver &&
          lastContentHeight > 0 &&
          Math.abs(currentWidth - lastWidth) < 1 &&
          currentBlockToken === lastBlockToken
        ) {
          return;
        }

        const titleWrapper = containerEl.querySelector('[class*="textTitleWrapper"]') as HTMLElement | null;
        const contentHeight = computeInnerBodyHeight(containerEl, titleWrapper, null);

        lastWidth = currentWidth;
        lastBlockToken = currentBlockToken;

        if (contentHeight > 0 && Math.abs(contentHeight - lastContentHeight) >= 2) {
          lastContentHeight = contentHeight;
          isUpdating = true;
          requestAnimationFrame(() => {
            if (textChartRef.current) {
              textChartRef.current.style.setProperty('--text-content-height', `${contentHeight}px`);
            }
            isUpdating = false;
          });
        }
      };
      
      measureAndSetHeight(false);
      const timeoutId = setTimeout(() => measureAndSetHeight(false), 0);
      
      const resizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(() => measureAndSetHeight(true));
      });
      
      if (textChartRef.current) {
        resizeObserver.observe(textChartRef.current);
      }
      
      const mutationObserver = new MutationObserver(() => {
        requestAnimationFrame(() => measureAndSetHeight(false));
      });
      
      if (textContentWrapperRef.current) {
        mutationObserver.observe(textContentWrapperRef.current, {
          childList: true,
          subtree: true,
          characterData: true
        });
      }
      
      return () => {
        clearTimeout(timeoutId);
        resizeObserver.disconnect();
        mutationObserver.disconnect();
      };
    }
  }, [showTitle, result.title, result.kpiValue, result.chartId]);

  // WHAT: Runtime validation for CSS variables (P1 1.4 Phase 5)
  // WHY: Ensure all height values are explicit and traceable
  // HOW: Check computed styles after CSS variables are applied
  useEffect(() => {
    if (textChartRef.current && typeof window !== 'undefined') {
      const validateHeight = () => {
        try {
          // WHAT: Find parent row element that sets --block-height
          // WHY: --block-height is set on the row, not the chart element
          // HOW: Traverse up the DOM tree to find the row element
          let rowElement: HTMLElement | null = textChartRef.current?.parentElement || null;
          while (rowElement && !rowElement.classList.contains('report-content')) {
            rowElement = rowElement.parentElement;
          }
          
          // WHAT: Validate critical CSS variables with runtime enforcement (A-05)
          // WHY: Log violations for monitoring without crashing the report
          // HOW: Use safeValidate wrapper to ensure errors are caught and logged
          safeValidate(
            () => validateCriticalCSSVariable(
              textChartRef.current,
              CRITICAL_CSS_VARIABLES.TEXT_CONTENT_HEIGHT,
              { chartId: result.chartId, chartType: 'text', containerHeight: textChartRef.current?.offsetHeight || 0 }
            ),
            `[TextChart ${result.chartId}] CSS variable validation failed for --text-content-height`
          );
          
          // WHAT: Check --block-height on row element (where it's set) instead of chart element
          // WHY: CSS variable is set on row, chart inherits it but getComputedStyle may not return inherited value
          // HOW: Validate on row element if found, otherwise fall back to chart element
          const blockHeightElement = rowElement || textChartRef.current;
          safeValidate(
            () => validateCriticalCSSVariable(
              blockHeightElement,
              CRITICAL_CSS_VARIABLES.BLOCK_HEIGHT,
              { chartId: result.chartId, chartType: 'text', checkedOnRow: !!rowElement }
            ),
            `[TextChart ${result.chartId}] CSS variable validation failed for --block-height`
          );
        } catch (error) {
          // WHAT: Catch any unexpected errors during validation
          // WHY: Prevent validation logic from crashing component rendering
          console.error('[TextChart] Unexpected error during height validation:', error);
        }
      };
      
      // WHAT: Validate after initial render and on resize
      // WHY: Heights may change on resize or content changes
      validateHeight();
      
      const resizeObserver = new ResizeObserver(validateHeight);
      if (textChartRef.current) {
        resizeObserver.observe(textChartRef.current);
      }
      
      return () => {
        resizeObserver.disconnect();
      };
    }
  }, [result.chartId, showTitle, result.title]);
  
  return (
    <div 
      ref={textChartRef}
      className={`${styles.chart} ${styles.text} ${!showTitle ? styles.textNoTitle : ''} report-chart ${className || ''}`}
      data-chart-id={result.chartId}
      // WHAT: blockHeight removed - now centrally managed via --block-height CSS custom property on row
    >
      {showTitle && (
        <div ref={textTitleWrapperRef} className={styles.textTitleWrapper}>
          <h3 className={styles.textTitleText}>{result.title}</h3>
        </div>
      )}
      {/* WHAT: Text content wrapper ref for height calculation (P1 1.4 Phase 4) */}
      <div ref={textContentWrapperRef} className={styles.textContentWrapper}>
        {html ? (
          <div
            className={`${styles.textContent} ${styles.textMarkdown} ${result.preset ? styles[`preset${result.preset.charAt(0).toUpperCase()}${result.preset.slice(1)}`] : ''}`}
            // eslint-disable-next-line react/forbid-dom-props
            // SECURITY: parseMarkdown already sanitizes, but adding explicit sanitization for defense in depth
            dangerouslySetInnerHTML={{ __html: sanitizeHTML(html) }}
          />
        ) : (
          <div className={styles.textContent} />
        )}
      </div>
    </div>
  );
}

/**
 * Table Chart - Markdown table display with styling
 * UPDATED: Uses CellWrapper for Report Layout Spec v2.0
 * P1 1.4 Phase 4: Explicit table content height calculation
 */
function TableChart({ result, className }: { result: ChartResult; className?: string }) {
  // WHAT: Render markdown table content on report pages
  // WHY: User requirement: table charts render markdown tables with styling
  // HOW: Use parseTableMarkdown to convert markdown table to HTML
  const raw = typeof result.kpiValue === 'string' ? result.kpiValue : '';
  const html = raw ? parseTableMarkdown(raw) : '';
  
  // WHAT: Check if title should be shown (only when showTitle !== false AND non-empty title exists)
  const showTitle = result.showTitle !== false && Boolean(result.title && result.title.trim());
  
  // WHAT: Ref for table content to calculate height (P1 1.4 Phase 2 + Phase 4)
  // WHY: Need to calculate body zone height and table content height explicitly
  // HOW: Measure container and header heights, calculate body height, set CSS custom properties
  const tableContentRef = useRef<HTMLDivElement>(null);

  // WHAT: Insert break opportunities after - # @ _ / | \ so words don't break mid-token but can break at these chars
  // WHY: User requirement: allow wrapping at separators (e.g. "AV19#H", "event_name") without breaking normal words
  // HOW: After table HTML is set, walk td/th text nodes and insert U+200B (zero-width space) after each allowed char
  useEffect(() => {
    if (!tableContentRef.current || !html) return;
    const table = tableContentRef.current.querySelector('table');
    if (!table) return;
    const breakAfterChars = /([-#@_/|\\])/g;
    const zeroWidthSpace = '\u200B';
    const process = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE && node.textContent) {
        node.textContent = node.textContent.replace(breakAfterChars, `$1${zeroWidthSpace}`);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        node.childNodes.forEach(process);
      }
    };
    table.querySelectorAll('th, td').forEach((cell) => cell.childNodes.forEach(process));
  }, [html]);

  // WHAT: Content-driven row height - measure table content and set row height so card fits table
  // WHY: User requirement: see all rows (e.g. 10); card height should fit table, not clip it
  // HOW: Measure table scrollHeight + title/subtitle, find row element, set --block-height and --row-height
  useEffect(() => {
    if (!tableContentRef.current || typeof window === 'undefined' || !html) return;
    const chartContainer = tableContentRef.current.closest('[class*="cellWrapper"]') as HTMLElement;
    if (!chartContainer) return;

    let lastHeightPx = 0;
    let isApplying = false;

    const applyContentDrivenHeight = () => {
      if (isApplying) return;
      const tableEl = tableContentRef.current?.querySelector('table');
      if (!tableEl) return;
      const titleZone = chartContainer.querySelector('[class*="titleZone"]') as HTMLElement;
      const subtitleZone = chartContainer.querySelector('[class*="subtitleZone"]') as HTMLElement;
      const titleHeight = titleZone?.offsetHeight ?? 0;
      const subtitleHeight = subtitleZone?.offsetHeight ?? 0;
      const tableFullHeight = tableEl.scrollHeight;
      const tableContentPadding = 0;
      const requiredHeight = titleHeight + subtitleHeight + tableFullHeight + tableContentPadding;
      const minHeight = 200;
      const heightPx = Math.max(minHeight, Math.ceil(requiredHeight));

      if (Math.abs(heightPx - lastHeightPx) < 2) return;
      lastHeightPx = heightPx;

      let rowEl: HTMLElement | null = chartContainer.parentElement;
      while (rowEl) {
        const blockHeight = rowEl.style.getPropertyValue('--block-height');
        if (blockHeight) break;
        rowEl = rowEl.parentElement;
      }
      if (rowEl) {
        isApplying = true;
        requestAnimationFrame(() => {
          if (rowEl) {
            rowEl.style.setProperty('--block-height', `${heightPx}px`);
            rowEl.style.setProperty('--row-height', `${heightPx}px`);
          }
          isApplying = false;
        });
      }
    };

    applyContentDrivenHeight();
    const t1 = setTimeout(applyContentDrivenHeight, 0);
    const t2 = setTimeout(applyContentDrivenHeight, 100);
    const ro = new ResizeObserver(() => requestAnimationFrame(applyContentDrivenHeight));
    ro.observe(chartContainer);
    if (tableContentRef.current) ro.observe(tableContentRef.current);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      ro.disconnect();
    };
  }, [html, showTitle, result.title]);

  // WHAT: Set body zone height from container (after row height may have been updated by content-driven effect)
  useEffect(() => {
    if (tableContentRef.current && typeof window !== 'undefined') {
      const chartContainer = tableContentRef.current.closest('[class*="cellWrapper"]') as HTMLElement;
      if (!chartContainer) return;

      let lastBodyHeight = 0;
      let lastWidth = -1;
      let lastBlockToken = '';
      let isMeasuring = false;

      const measureAndSetHeight = (fromResizeObserver = false) => {
        if (isMeasuring) return;
        const containerHeight = chartContainer.offsetHeight;
        if (containerHeight === 0) return;

        const currentWidth = chartContainer.clientWidth || chartContainer.offsetWidth;
        const currentBlockToken = readExplicitBlockHeightToken(chartContainer);
        if (
          fromResizeObserver &&
          lastBodyHeight > 0 &&
          Math.abs(currentWidth - lastWidth) < 1 &&
          currentBlockToken === lastBlockToken
        ) {
          return;
        }

        const titleZone = chartContainer.querySelector('[class*="titleZone"]') as HTMLElement | null;
        const subtitleZone = chartContainer.querySelector('[class*="subtitleZone"]') as HTMLElement | null;
        const bodyHeight = computeInnerBodyHeight(chartContainer, titleZone, subtitleZone);

        lastWidth = currentWidth;
        lastBlockToken = currentBlockToken;

        if (bodyHeight > 0 && Math.abs(bodyHeight - lastBodyHeight) >= 2) {
          lastBodyHeight = bodyHeight;
          isMeasuring = true;
          requestAnimationFrame(() => {
            chartContainer.style.setProperty('--chart-body-height', `${bodyHeight}px`);
            isMeasuring = false;
          });
        }
      };

      measureAndSetHeight(false);
      const resizeObserver = new ResizeObserver(() => {
        requestAnimationFrame(() => measureAndSetHeight(true));
      });
      resizeObserver.observe(chartContainer);
      return () => resizeObserver.disconnect();
    }
  }, [showTitle, result.title]);
  
  // WHAT: Calculate and set table content height explicitly (P1 1.4 Phase 4)
  // WHY: Replace implicit height behavior with explicit height for deterministic behavior
  // HOW: Use --chart-body-height from chart container (set in Phase 2 above)
  useEffect(() => {
    if (tableContentRef.current && typeof window !== 'undefined') {
      const measureAndSetHeight = () => {
        // WHAT: Find parent CellWrapper container (chart container)
        // WHY: CSS variable --chart-body-height is set on chart container from Phase 2
        const chartContainer = tableContentRef.current?.closest('[class*="cellWrapper"]') as HTMLElement;
        if (!chartContainer) return;
        
        // WHAT: Get body zone height from CSS custom property (set in Phase 2)
        // WHY: Table content is inside body zone, so use body zone height directly
        const computedStyle = getComputedStyle(chartContainer);
        const bodyHeightValue = computedStyle.getPropertyValue('--chart-body-height').trim();
        
        // WHAT: If --chart-body-height is set, use it for table content height
        // WHY: Table content fills the body zone, so height should match body zone height
        if (bodyHeightValue && tableContentRef.current) {
          tableContentRef.current.style.setProperty('--text-content-height', bodyHeightValue);
        } else if (tableContentRef.current) {
          // WHAT: Fallback: calculate from actual container height if CSS variable not set yet
          // WHY: CSS variable might not be set on initial render
          // HOW: Use actual container height minus title/subtitle
          const titleZone = chartContainer.querySelector('[class*="titleZone"]') as HTMLElement | null;
          const subtitleZone = chartContainer.querySelector('[class*="subtitleZone"]') as HTMLElement | null;
          const bodyHeight = computeInnerBodyHeight(chartContainer, titleZone, subtitleZone);
          if (bodyHeight > 0) {
            tableContentRef.current.style.setProperty('--text-content-height', `${bodyHeight}px`);
          }
        }
      };
      
      // WHAT: Measure after initial render and on resize
      // WHY: Heights may change on resize or content changes
      measureAndSetHeight();
      
      // WHAT: Use requestAnimationFrame to ensure DOM is fully rendered before measuring
      // WHY: Heights might not be fully calculated on initial mount
      // HOW: Delay measurement slightly to allow heights to be set
      const timeoutId = setTimeout(measureAndSetHeight, 0);
      
      const resizeObserver = new ResizeObserver(() => {
        // WHAT: Debounce resize measurements to avoid excessive calculations
        // WHY: Resize events can fire rapidly
        // HOW: Use requestAnimationFrame to batch measurements
        requestAnimationFrame(measureAndSetHeight);
      });
      
      if (tableContentRef.current) {
        resizeObserver.observe(tableContentRef.current);
      }
      
      return () => {
        clearTimeout(timeoutId);
        resizeObserver.disconnect();
      };
    }
  }, [showTitle, result.title]);
  
  // WHAT: Reduce table font size when any cell has horizontal overflow (e.g. header overlap)
  // WHY: Many columns or long headers can overlap; no overflow accepted
  // HOW: Clear font-size, then stepwise reduce until no th/td has scrollWidth > clientWidth, min 8px
  useEffect(() => {
    if (!tableContentRef.current || !html || typeof window === 'undefined') return;
    const table = tableContentRef.current.querySelector('table');
    if (!table) return;

    const MIN_FONT_PX = 8;
    const STEP = 0.9;

    const runReduceFontIfHorizontalOverflow = () => {
      table.style.removeProperty('font-size');
      requestAnimationFrame(() => {
        const checkOverflow = (): boolean => {
          const cells = table.querySelectorAll('th, td');
          for (let i = 0; i < cells.length; i++) {
            const el = cells[i] as HTMLElement;
            if (el.scrollWidth > el.clientWidth) return true;
          }
          return false;
        };

        const step = () => {
          const current = parseFloat(getComputedStyle(table).fontSize) || 16;
          if (!checkOverflow()) return;
          if (current <= MIN_FONT_PX) return;
          const next = Math.max(MIN_FONT_PX, current * STEP);
          table.style.setProperty('font-size', `${next}px`, 'important');
          requestAnimationFrame(step);
        };

        step();
      });
    };

    runReduceFontIfHorizontalOverflow();
    const t = setTimeout(runReduceFontIfHorizontalOverflow, 150);
    const ro = new ResizeObserver(() => runReduceFontIfHorizontalOverflow);
    ro.observe(table);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [html]);

  // WHAT: Runtime validation for CSS variables (P1 1.4 Phase 5)
  // WHY: Ensure all height values are explicit and traceable
  // HOW: Check computed styles after CSS variables are applied
  useEffect(() => {
    if (tableContentRef.current && typeof window !== 'undefined') {
      const chartContainer = tableContentRef.current.closest('[class*="cellWrapper"]') as HTMLElement;
      if (!chartContainer) return;
      
      const validateHeight = () => {
        try {
          // WHAT: Find parent row element that sets --block-height
          // WHY: --block-height is set on the row, not the chart element
          // HOW: Traverse up the DOM tree to find the row element
          let rowElement: HTMLElement | null = chartContainer.parentElement;
          while (rowElement && !rowElement.classList.contains('report-content')) {
            // Check if this element has --block-height or --row-height set
            const computedStyle = getComputedStyle(rowElement);
            const blockHeight = computedStyle.getPropertyValue('--block-height').trim();
            const rowHeight = computedStyle.getPropertyValue('--row-height').trim();
            if (blockHeight || rowHeight) {
              break; // Found the row element
            }
            rowElement = rowElement.parentElement;
          }
          
          // WHAT: Validate critical CSS variables with runtime enforcement (A-05)
          // WHY: Log violations for monitoring without crashing the report
          // HOW: Use safeValidate wrapper to ensure errors are caught and logged
          safeValidate(
            () => validateCriticalCSSVariable(
              tableContentRef.current,
              CRITICAL_CSS_VARIABLES.TEXT_CONTENT_HEIGHT,
              { chartId: result.chartId, chartType: 'table' }
            ),
            `[TableChart ${result.chartId}] CSS variable validation failed for --text-content-height`
            );
          
          safeValidate(
            () => validateCriticalCSSVariable(
              chartContainer,
              CRITICAL_CSS_VARIABLES.CHART_BODY_HEIGHT,
              { chartId: result.chartId, chartType: 'table' }
            ),
            `[TableChart ${result.chartId}] CSS variable validation failed for --chart-body-height`
          );
          
          // WHAT: Check --block-height on row element (where it's set) instead of chart element
          // WHY: CSS variable is set on row, chart inherits it but getComputedStyle may not return inherited value
          // HOW: Validate on row element if found, otherwise fall back to chart container
          const blockHeightElement = rowElement || chartContainer;
          safeValidate(
            () => validateCriticalCSSVariable(
              blockHeightElement,
              CRITICAL_CSS_VARIABLES.BLOCK_HEIGHT,
              { chartId: result.chartId, chartType: 'table', checkedOnRow: !!rowElement }
            ),
            `[TableChart ${result.chartId}] CSS variable validation failed for --block-height`
            );
        } catch (error) {
          console.error('[TableChart] Unexpected error during height validation:', error);
        }
      };
      
      // WHAT: Validate after initial render and on resize
      // WHY: Heights may change on resize or content changes
      // NOTE: Delay validation to ensure height calculation has completed first
      const timeoutId = setTimeout(validateHeight, 100); // Delay 100ms to allow height calculation to complete
      
      const resizeObserver = new ResizeObserver(() => {
        // WHAT: Debounce resize validation to avoid excessive checks
        // WHY: Resize events can fire rapidly
        // HOW: Use requestAnimationFrame to batch validation
        requestAnimationFrame(validateHeight);
      });
      
      if (tableContentRef.current) {
        resizeObserver.observe(tableContentRef.current);
      }
      if (chartContainer) {
        resizeObserver.observe(chartContainer);
      }
      
      return () => {
        clearTimeout(timeoutId);
        resizeObserver.disconnect();
      };
    }
  }, [result.chartId, showTitle, result.title]);
  
  return (
    <CellWrapper
      title={showTitle ? result.title : undefined}
      // WHAT: P1 1.5 Phase 3 - Removed titleFontSize and subtitleFontSize props
      // WHY: CSS now uses --block-base-font-size and --block-subtitle-font-size directly (Phase 2)
      className={`${styles.chart} ${styles.table} report-chart ${className || ''}`}
    >
      {/* WHAT: Table content ref for height calculation (P1 1.4 Phase 4) */}
      {html ? (
        <div
          ref={tableContentRef}
          className={`${styles.tableContent} ${styles.tableMarkdown}`}
          // eslint-disable-next-line react/forbid-dom-props
          dangerouslySetInnerHTML={{ __html: sanitizeHTML(html) }}
        />
      ) : (
        <div ref={tableContentRef} className={styles.tableContent} />
      )}
    </CellWrapper>
  );
}

/**
 * Image Chart - Standardized Presentation Engine (Phase 2)
 * WHAT: Full-bleed cover for showcase photos, ambient blur backdrop for screenshots/QR codes
 * WHY: Eliminate letterboxing dead space, redundant inner boxes, and layout shift
 * HOW: Immediate deterministic aspect-ratio, fit-mode switching, and interactive Lightbox modal
 */
function ImageChart({ result, className, isImageOnlyRow = false }: { result: ChartResult; className?: string; isImageOnlyRow?: boolean }) {
  const pictures = (result.elements ?? []).map((element) => String(element.value || '')).filter((url) => url && url !== 'NA');
  if (pictures.length >= 2) return <StackedImageChart pictures={pictures} result={result} className={className} />;
  return <SingleImageChart result={result} className={className} isImageOnlyRow={isImageOnlyRow} />;
}

/**
 * Two pictures one above the other in one cell (an image chart with two elements).
 * WHAT: Each half fills its space (cover); the cell takes the height of the row, set by the photo next to it.
 * WHY: SEYU template (owner, 2026-11-30): one big on-site photo on the left, two selfies stacked on the right.
 * A picture that cannot be shown is hidden (camera CLAUDE.md section 9): a failed half drops out and the other fills the cell.
 */
function StackedImageChart({ pictures, result, className }: { pictures: string[]; result: ChartResult; className?: string }) {
  const [failed, setFailed] = React.useState<string[]>([]);
  const [open, setOpen] = React.useState<string | null>(null);
  const shown = pictures.filter((url) => !failed.includes(url));
  if (shown.length === 0) return null;
  const showTitle = result.showTitle !== false && Boolean(result.title && result.title.trim());

  return (
    <>
      <CellWrapper title={showTitle ? result.title : undefined} className={`${styles.chart} ${styles.image} ${styles.imageStackCard} report-chart ${className || ''}`}>
        <div className={styles.imageStack}>
          {shown.map((url, index) => (
            <button key={url} type="button" className={styles.imageStackItem} onClick={() => setOpen(url)} aria-label={`Open picture ${index + 1} of ${result.title}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className={styles.imageStackPicture} onError={() => setFailed((list) => [...list, url])} />
            </button>
          ))}
        </div>
      </CellWrapper>
      <ImageLightboxModal isOpen={open !== null} onClose={() => setOpen(null)} imageUrl={open ?? ''} altText={result.title} title={result.title} />
    </>
  );
}

function SingleImageChart({ result, className, isImageOnlyRow = false }: { result: ChartResult; className?: string; isImageOnlyRow?: boolean }) {
  const FALLBACK_PLACEHOLDER = 'https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/reports/placeholders/image-missing.svg';
  const formattedValue = formatValue(result.kpiValue, result.formatting);
  const [hasError, setHasError] = React.useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = React.useState(false);

  const showTitle = result.showTitle !== false && Boolean(result.title && result.title.trim());
  const imageSrc = hasError || !formattedValue ? FALLBACK_PLACEHOLDER : formattedValue;

  if (hasError || !formattedValue || formattedValue === 'NA' || formattedValue.includes('/placeholders/image-missing.svg')) {
    return null;
  }

  const handleOpenLightbox = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsLightboxOpen(true);
  };

  return (
    <>
      <CellWrapper
        title={showTitle ? result.title : undefined}
        className={`${styles.chart} ${styles.image} ${isImageOnlyRow ? styles.imageNaturalCard : ''} report-chart ${className || ''}`}
      >
        <div
          className={styles.imageContainer}
          onClick={handleOpenLightbox}
          title="Click to view full image"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsLightboxOpen(true);
            }
          }}
        >
          {isImageOnlyRow ? (
            <div className={styles.imageNaturalWithBackdrop}>
              <div
                className={styles.ambientBackdrop}
                // eslint-disable-next-line react/forbid-dom-props
                style={{ backgroundImage: `url(${imageSrc})` }}
                aria-hidden="true"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={styles.imageNatural}
                src={imageSrc}
                alt={result.title}
                onError={() => {
                  if (!hasError) setHasError(true);
                }}
              />
            </div>
          ) : (
            <div className={styles.imageContainWithBackdrop}>
              <div
                className={styles.ambientBackdrop}
                // WHAT: Dynamic background image for frosted ambient blur effect
                // WHY: Image URL is dynamic and loaded per report chart
                // eslint-disable-next-line react/forbid-dom-props
                style={{ backgroundImage: `url(${imageSrc})` }}
                aria-hidden="true"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className={styles.imageContain}
                src={imageSrc}
                alt={result.title}
                onError={() => {
                  if (!hasError) setHasError(true);
                }}
              />
            </div>
          )}

          <div className={styles.imageZoomBadge}>
            <span>🔍</span>
            <span>Zoom</span>
          </div>
        </div>
      </CellWrapper>

      <ImageLightboxModal
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        imageUrl={imageSrc}
        altText={result.title}
        title={result.title}
      />
    </>
  );
}
