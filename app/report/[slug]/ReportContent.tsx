// WHAT: Report Content Grid Renderer (v12.0.0)
// WHY: Renders report blocks with charts in responsive grid layout
// HOW: Uses ReportChart components with CSS Grid for layout

'use client';

import React, { useMemo, useRef, useState, useEffect } from 'react';
import type { ReportBlock, GridSettings } from '@/hooks/useReportLayout';
import type { ChartResult, Chart } from '@/lib/report-calculator';
import ReportChart from './ReportChart';
import styles from './ReportContent.module.css';
import { rowHeightNeeded } from '@/lib/reportChartRules';
import { packRow } from '@/lib/reportRowPacking';
import { calculateSyncedFontSizes } from '@/lib/fontSyncCalculator';
import type { CellConfiguration } from '@/lib/layoutGrammar';
import { useUnifiedTextFontSize } from '@/hooks/useUnifiedTextFontSize';
import { calculateBlockFontSizeForBarCharts } from '@/lib/barChartFontSizeCalculator';
import { safeValidate, validateCriticalCSSVariable, CRITICAL_CSS_VARIABLES } from '@/lib/layoutGrammarRuntimeEnforcement';
import { 
  calculateLayoutV2BlockHeight, 
  validateLayoutV2BlockCapacity,
  calculateLayoutV2GridColumns,
  calculateLayoutV2BlockDimensions,
  coalesceReportBlocks,
  type CoalescedReportBlock,
  type LayoutV2BlockRow
} from '@/lib/layoutV2BlockCalculator';

function isPositiveKpiValue(kpiValue: unknown): boolean {
  if (kpiValue === undefined || kpiValue === null || kpiValue === 'NA') {
    return false;
  }
  if (typeof kpiValue === 'number') {
    return Number.isFinite(kpiValue) && kpiValue > 0;
  }
  if (typeof kpiValue === 'string') {
    const trimmed = kpiValue.trim();
    if (!trimmed || trimmed === 'NA' || trimmed === 'N/A') {
      return false;
    }
    const numericCleaned = trimmed.replace(/^[$€£¥+\s]+|[%\s,]+$/g, '').replace(/,/g, '');
    if (numericCleaned.length > 0 && /^-?\d+(\.\d+)?$/.test(numericCleaned)) {
      return Number(numericCleaned) > 0;
    }
    return true;
  }
  return false;
}

/**
 * WHAT: Check if a chart result has valid displayable data (v11.48.0)
 * WHY: Filter out empty or 0 charts before grid calculations
 * HOW: Type-specific validation matching ReportChart.hasData logic
 */
function hasValidChartData(result: ChartResult | undefined): boolean {
  // A-R-11: Check both error (legacy) and chartError (new structured error)
  if (!result || result.chartError || result.error) return false;
  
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
    
    case 'kpi':
      return isPositiveKpiValue(result.kpiValue);
    
    case 'pie':
    case 'bar':
    case 'value':
      // Valid if it has elements defined and at least one positive value
      return (
        Array.isArray(result.elements) &&
        result.elements.length > 0 &&
        result.elements.some((el) => typeof el.value === 'number' && Number.isFinite(el.value) && el.value > 0)
      );
    
    case 'valuechain':
      // Show valuechain only when at least one element has non-empty, non-zero content
      return !!(
        result.elements &&
        result.elements.length >= 2 &&
        result.elements.some(
          (el) =>
            el.value !== undefined &&
            el.value !== null &&
            String(el.value).trim().length > 0 &&
            String(el.value).trim() !== 'NA' &&
            String(el.value).trim() !== '0'
        )
      );
    
    default:
      return false;
  }
}

/**
 * Props for ReportContent component
 */
interface ReportContentProps {
  /** Report blocks with chart references */
  blocks: ReportBlock[];
  
  /** Calculated chart results from ReportCalculator */
  chartResults: Map<string, ChartResult>;
  
  /** Chart configurations map (chartId -> Chart) - optional for A-R-13 validation */
  charts?: Map<string, Chart> | null;
  
  /** Grid settings for responsive layout */
  gridSettings: GridSettings;
  
  /** Optional CSS class for container */
  className?: string;
  /** When true (e.g. static landing), show charts even with NA/empty data so structure is visible */
  allowNA?: boolean;
  /** When true (default), block titles follow each block's showTitle from the report template; when false, all block titles are hidden. Landing omits this prop so default applies and report setup is respected. */
  showBlockTitles?: boolean;
}

/**
 * ReportContent
 * 
 * WHAT: Renders report content as blocks containing charts
 * WHY: Clean separation of layout logic from chart rendering
 * 
 * Architecture:
 * - Each block contains multiple charts
 * - Charts are laid out in CSS Grid based on their width
 * - Grid adjusts responsively based on gridSettings
 * - Block titles are optional
 */
export default function ReportContent({ 
  blocks, 
  chartResults, 
  charts, // A-R-13: Chart configs for validation
  gridSettings,
  className,
  allowNA = false,
  showBlockTitles = true,
}: ReportContentProps) {
  
  // WHAT: Debug logging for chartResults
  // WHY: Need to verify chartResults Map has data when component renders
  console.log('[ReportContent] Rendering with:', {
    blocksCount: blocks.length,
    chartResultsSize: chartResults.size,
    chartResultIds: Array.from(chartResults.keys()).slice(0, 10),
    sampleResult: chartResults.size > 0 ? {
      chartId: Array.from(chartResults.keys())[0],
      type: chartResults.get(Array.from(chartResults.keys())[0])?.type,
      kpiValue: chartResults.get(Array.from(chartResults.keys())[0])?.kpiValue,
      hasElements: !!chartResults.get(Array.from(chartResults.keys())[0])?.elements
    } : null
  });
  
  // WHAT: Pre-filter invalid/empty charts BEFORE coalescing blocks into structured multi-row sections
  // WHY: Prevents post-pack filtering from leaving 1-card orphans and eliminates disjointed vertical gaps
  const coalescedBlocks = useMemo(() => {
    const filteredBlocks = blocks
      .map((block) => ({
        ...block,
        charts: (block.charts || []).filter((chart) => {
          const result = chartResults.get(String(chart.chartId));
          return allowNA ? !!(result && !result.chartError) : hasValidChartData(result);
        }),
      }))
      .filter((block) => block.charts.length > 0);
    return coalesceReportBlocks(filteredBlocks, 6);
  }, [blocks, chartResults, allowNA]);

  if (blocks.length === 0) {
    return (
      <div className={styles.emptyState}>
        <span className={styles.emptyIcon}>📊</span>
        <h3 className={styles.emptyTitle}>No Report Content</h3>
        <p className={styles.emptyText}>
          This report template has no blocks configured.
        </p>
      </div>
    );
  }

  return (
    <div className={`${styles.content} report-content ${className || ''}`} data-report-section="content">
      {coalescedBlocks.map((block) => (
        <ReportBlock 
          key={block.id}
          block={block}
          chartResults={chartResults}
          charts={charts} // A-R-13: Pass chart configs for validation
          allowNA={allowNA}
          showBlockTitles={showBlockTitles}
        />
      ))}
    </div>
  );
}

/**
 * Single Report Block with charts (row-based layout)
 */
interface ReportBlockProps {
  block: CoalescedReportBlock;
  chartResults: Map<string, ChartResult>;
  charts?: Map<string, Chart> | null; // A-R-13: Chart configs for validation
  allowNA?: boolean;
  showBlockTitles?: boolean;
}

// Row wrapping: ReportBlock packs each template row into display rows by width (lib/reportRowPacking.ts, report
// layout audit phase 2, owner answer 578). It replaced the old "a block never breaks" rule (#365).

/**
 * WHAT: Calculate grid-template-columns from chart widths
 * WHY: Rows must fill 100% width proportionally
 * HOW: Convert widths to fr units (e.g., [1,2,1] → "1fr 2fr 1fr")
 */
function calculateGridColumns(charts: Array<{ width: number }>): string {
  if (charts.length === 0) return '1fr';
  
  // Use chart widths as weights for fr units
  const weights = charts.map(c => c.width || 1);
  return weights.map(w => `${w}fr`).join(' ');
}

/**
 * WHAT: Responsive row with width measurement and height calculation
 * WHY: Each row must calculate its own height based on actual width
 */
interface ResponsiveRowProps {
  rowCharts: Array<{ chartId: string; width: number }>;
  chartResults: Map<string, ChartResult>;
  charts?: Map<string, Chart> | null; // A-R-13: Chart configs for validation
  rowIndex: number;
  unifiedTextFontSize: number | null;
  blockAspectRatio?: string; // R-LAYOUT-02.1: Optional block aspect ratio override (e.g., "4:6")
  mobileAspectRatio?: string; // #358: Optional mobile-only aspect ratio override, used instead of blockAspectRatio on mobile
  tableHeightMultiplier?: number; // Table height control: height = blockWidth × multiplier (0.1 to 5.0)
  allowNA?: boolean; // When true (e.g. static landing), show charts even with NA/empty data
}

function ResponsiveRow({ rowCharts, chartResults, charts, rowIndex, unifiedTextFontSize, blockAspectRatio, mobileAspectRatio, tableHeightMultiplier, allowNA = false }: ResponsiveRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  // WHAT: Initialize state with design tokens instead of hardcoded values
  // WHY: No hardcoded sizes - all values must come from design system
  // HOW: Read from CSS custom properties on mount
  const getDefaultValue = (cssVar: string, fallback: number): number => {
    if (typeof window !== 'undefined') {
      const root = document.documentElement;
      const cs = getComputedStyle(root);
      const value = cs.getPropertyValue(cssVar).trim();
      if (value) {
        return parseInt(value, 10);
      }
    }
    return fallback; // WHAT: Server-side fallback (only used during SSR)
  };
  
  const [rowWidth, setRowWidth] = useState(() => getDefaultValue('--mm-row-width-default', 1200));
  const [rowHeight, setRowHeight] = useState(() => getDefaultValue('--mm-row-height-default', 400));
  // WHAT: P1 1.5 Phase 3 - Removed titleFontSize and subtitleFontSize state
  // WHY: CSS now uses --block-base-font-size and --block-subtitle-font-size directly (Phase 2)
  
  // WHAT: Measure actual row width and recalculate height on resize
  // WHY: Height calculation needs actual width for all cell types
  useEffect(() => {
    const measureAndCalculate = () => {
      if (rowRef.current) {
        const width = rowRef.current.offsetWidth;
        console.log(`[ResponsiveRow ${rowIndex}] Width changed:`, width, 'Charts:', rowCharts.length);
        setRowWidth(width || 1200);
        
        // WHAT: R-LAYOUT-02.1 - Use LayoutV2 block dimensions calculation with optional aspect ratio override
        // WHY: Support variable block aspect ratios (4:1 to 4:10) for TEXT-AREA/TABLE blocks
        // HOW: Use calculateLayoutV2BlockDimensions which handles validation and aspect ratio override
        
        // WHAT: Build charts array with type information for validation
        // WHY: R-LAYOUT-02.1 - Need chart types to validate aspect ratio override is allowed
        const chartsWithTypes = rowCharts.map(chart => {
          const result = chartResults.get(String(chart.chartId));
          return {
            width: chart.width,
            type: result?.type
          };
        });
        
        // WHAT: Calculate LayoutV2 block dimensions with optional aspect ratio override or table height multiplier
        // WHY: R-LAYOUT-02.1 - Support variable aspect ratios, or table height multiplier for TABLE-only blocks
        // HOW: #358 - on mobile, prefer mobileAspectRatio over blockAspectRatio (the calculator
        //      falls back to blockAspectRatio/default on its own if mobileAspectRatio is unset
        //      or invalid). The 768px threshold matches the CSS mobile breakpoint
        //      (ReportContent.module.css / ReportChart.module.css @media (max-width: 768px)).
        const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 768;
        const dimensions = calculateLayoutV2BlockDimensions(chartsWithTypes, width, blockAspectRatio, tableHeightMultiplier, mobileAspectRatio, isMobileViewport);
        
        // WHAT: The row is at least as tall as its donut and bar charts need (title lines + bars, or donut + legend),
        //       on the valid and the over-capacity path alike.
        // WHY: width / 4 alone gave ~165-250px rows where five bars or a donut with a long legend spilled out of the
        //      card or shrank to a dot (report layout audit, owner screenshots 2026-11-30).
        const unitsInRow = rowCharts.reduce((sum, c) => sum + (c.width || 1), 0) || 1;
        const contentHeight = rowHeightNeeded(rowCharts.map((chart) => {
          const result = chartResults.get(String(chart.chartId));
          return { type: result?.type, title: result?.title, subtitle: result?.subtitle, comparison: result?.comparison?.text, elements: result?.elements, cellWidth: (width * (chart.width || 1)) / unitsInRow };
        }));

        if (!dimensions.valid) {
          console.error(`[LayoutV2 ResponsiveRow ${rowIndex}] ${dimensions.error}`);
          const isFallbackCompact =
            !blockAspectRatio &&
            !tableHeightMultiplier &&
            chartsWithTypes.length > 0 &&
            chartsWithTypes.every((c) => c.type === 'kpi' || c.type === 'valuechain');
          setRowHeight(Math.max(isFallbackCompact ? Math.min(dimensions.blockHeight, 136) : dimensions.blockHeight, contentHeight));
          return;
        }
        
        const isCompactMetricRow =
          !blockAspectRatio &&
          !tableHeightMultiplier &&
          chartsWithTypes.length > 0 &&
          chartsWithTypes.every((c) => c.type === 'kpi' || c.type === 'valuechain');

        const baseHeight = isCompactMetricRow ? Math.min(dimensions.blockHeight, 136) : dimensions.blockHeight;
        const height = Math.max(baseHeight, contentHeight);
        const aspectRatioUsed = blockAspectRatio || (isCompactMetricRow ? 'compact-kpi' : '4:1');
        console.log(`[LayoutV2 ResponsiveRow ${rowIndex}] Height calculated:`, height, 'from width:', width, 'aspect ratio:', aspectRatioUsed);
        
        setRowHeight(height);
        
        // WHAT: P1 1.5 Phase 3 - Removed font size state update logic
        // WHY: CSS now uses --block-base-font-size and --block-subtitle-font-size directly (Phase 2)
      }
    };
    
    measureAndCalculate(); // Initial measurement
    
    // WHAT: Use ResizeObserver for row dimension changes
    const resizeObserver = new ResizeObserver(measureAndCalculate);
    if (rowRef.current) {
      resizeObserver.observe(rowRef.current);
    }
    
    // WHAT: Also listen to window resize as fallback
    // WHY: Single full-width cells may not trigger ResizeObserver
    window.addEventListener('resize', measureAndCalculate);
    
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', measureAndCalculate);
    };
  }, [rowCharts, chartResults, rowIndex, blockAspectRatio, mobileAspectRatio, tableHeightMultiplier]); // Re-run if charts change
  
  // WHAT: Runtime validation for CSS variables (A-05: Runtime Enforcement)
  // WHY: Log violations for monitoring without crashing the report
  // HOW: Use safeValidate wrapper to catch any errors, log violations with context
  useEffect(() => {
    if (rowRef.current && typeof window !== 'undefined') {
      // WHAT: Validate critical CSS variables with runtime enforcement (A-05)
      // WHY: Log violations for monitoring but don't crash the report
      // HOW: Use safeValidate wrapper to ensure errors are caught and logged
      safeValidate(
        () => validateCriticalCSSVariable(
        rowRef.current,
        CRITICAL_CSS_VARIABLES.ROW_HEIGHT,
        { rowIndex, calculatedHeight: rowHeight, type: 'row' }
        ),
        `[ResponsiveRow ${rowIndex}] CSS variable validation failed for --row-height`
      );
      safeValidate(
        () => validateCriticalCSSVariable(
        rowRef.current,
        CRITICAL_CSS_VARIABLES.BLOCK_HEIGHT,
        { rowIndex, calculatedHeight: rowHeight, type: 'row' }
        ),
        `[ResponsiveRow ${rowIndex}] CSS variable validation failed for --block-height`
      );
    }
  }, [rowHeight, rowIndex]);
  
  // WHAT: R-LAYOUT-01.2 - Use LayoutV2 grid column calculation
  // WHY: LayoutV2 contract requires unit-based width allocation for deterministic packing
  // HOW: Convert chart widths to fr units (e.g., [2,1,1] → "2fr 1fr 1fr")
  const gridColumns = calculateLayoutV2GridColumns(rowCharts);
  
  const isMetricGridRow = rowCharts.length >= 1 && rowCharts.every(chart => {
    const t = chartResults.get(String(chart.chartId))?.type;
    return t === 'kpi' || t === 'valuechain';
  });

  const isImageOnlyRow = rowCharts.length >= 1 && rowCharts.every(chart => {
    return chartResults.get(String(chart.chartId))?.type === 'image';
  });

  const isTextOnlyRow = rowCharts.length >= 1 && rowCharts.every(chart => {
    return chartResults.get(String(chart.chartId))?.type === 'text';
  });

  const isAutoHeightRow = !blockAspectRatio && !tableHeightMultiplier && (isMetricGridRow || isImageOnlyRow || isTextOnlyRow);

  return (
    <div 
      ref={rowRef}
      key={`row-${rowIndex}`}
      className={`${styles.row} ${isMetricGridRow ? styles.metricRow : ''} ${isAutoHeightRow ? styles.autoHeightRow : ''} report-content`}
      data-report-section="content"
      // WHAT: Set CSS custom properties for dynamic values (centrally managed)
      // WHY: CSS variables are meant to be set dynamically, eliminates direct property inline styles
      // HOW: CSS modules reference these custom properties - block-height is centrally managed at row level
      // P1 1.4 Phase 1: Explicit height cascade - CSS variables must be set, no implicit fallbacks
      // eslint-disable-next-line react/forbid-dom-props
      style={{
        '--row-height': `${rowHeight}px`,
        '--block-height': `${rowHeight}px`, // WHAT: Centrally managed block height for all charts in row
        '--grid-columns': gridColumns
      } as React.CSSProperties}
    >
      {rowCharts.map(chart => {
        const result = chartResults.get(String(chart.chartId));
        // WHAT: Skip charts with no valid data (v11.48.0); when allowNA (static landing), show if result exists and no error
        const skip = allowNA
          ? !result || !!result.chartError
          : !hasValidChartData(result) || !result;
        if (skip) {
          if (!allowNA || !result) {
            console.log(`[ResponsiveRow ${rowIndex}] Filtering out chart ${chart.chartId}:`, {
              hasResult: !!result,
              isValid: result ? hasValidChartData(result) : false,
              type: result?.type,
              kpiValue: result?.kpiValue,
              elementsCount: result?.elements?.length
            });
          }
          return null;
        }
        
        if (!result) return null;

        return (
          <div 
            key={chart.chartId}
            className={styles.rowItem}
          >
            <ReportChart 
              result={result} 
              chart={charts?.get(chart.chartId) || null} // A-R-13: Pass chart config for validation
              width={chart.width}
              // WHAT: blockHeight prop removed - now centrally managed via --block-height CSS custom property on row
              // WHY: Eliminates per-chart inline styles, better maintainability
              // WHAT: P1 1.5 Phase 3 - Removed titleFontSize and subtitleFontSize props
              // WHY: CSS now uses --block-base-font-size and --block-subtitle-font-size directly (Phase 2)
              unifiedTextFontSize={unifiedTextFontSize}
              allowNA={allowNA}
              isImageOnlyRow={isImageOnlyRow}
              isMixedRow={!isAutoHeightRow}
            />
          </div>
        );
      })}
    </div>
  );
}

function ReportBlock({ block, chartResults, charts, allowNA = false, showBlockTitles = true }: ReportBlockProps) {
  // WHAT: Calculate unified font-size for all text charts in this block
  // WHY: All text charts should use the same font-size, fitting the largest content
  // HOW: Use hook to measure containers and calculate optimal size
  // IMPORTANT: Hooks must be called before any early returns (React Rules of Hooks)
  const blockRef = useRef<HTMLDivElement>(null!);

  // WHAT: The block's width decides where its rows wrap (report layout audit phase 2, answer 578: blocks may wrap).
  //       On phones .block is display: contents, so its parent is measured.
  const [blockWidth, setBlockWidth] = useState(0);
  useEffect(() => {
    const el = blockRef.current;
    if (!el) return;
    const measure = () => setBlockWidth(el.offsetWidth || el.parentElement?.offsetWidth || window.innerWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el.parentElement ?? el);
    return () => observer.disconnect();
  }, []);
  
  // Flatten charts across all rows in the block and sort by order
  const allCharts = block.rows.flatMap(r => r.charts);
  const sortedCharts = [...allCharts].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  
  // WHAT: Filter out charts with no data (v11.48.0); when allowNA (static landing), show any result without error
  // WHY: Hide empty cells in live reports; on static landing show structure even if values are NA
  const validCharts = sortedCharts.filter(chart => {
    const result = chartResults.get(String(chart.chartId));
    const isValid = allowNA
      ? !!(result && !result.chartError)
      : hasValidChartData(result);
    if (!isValid && result) {
      // WHAT: Detailed logging for invalid chart data
      // WHY: Need to see full chart result to diagnose why charts are filtered
      const details: any = {
        chartId: chart.chartId,
        type: result.type,
        hasError: !!result.chartError,
        error: result.chartError?.message,
        kpiValue: result.kpiValue,
        elementsCount: result.elements?.length || 0,
        elementsTotal: result.elements?.reduce((sum, el) => sum + (typeof el.value === 'number' ? el.value : 0), 0) || 0
      };
      
      // Add element details for pie/bar charts
      if (result.elements && result.elements.length > 0) {
        details.elements = result.elements.map((el: any) => ({
          label: el.label,
          value: el.value,
          valueType: typeof el.value,
          isNA: el.value === 'NA' || el.value === undefined
        }));
      }
      
      console.warn(`[ReportBlock] Invalid chart data for ${chart.chartId}:`, details);
    } else if (!result) {
      console.warn(`[ReportBlock] Missing chart result for ${chart.chartId} in block "${block.title || 'Untitled'}"`);
    }
    return isValid;
  });
  
  // Calculate chartIds for hook (before early return)
  const chartIds = validCharts.map(c => c.chartId);
  const unifiedTextFontSize = useUnifiedTextFontSize(chartResults, chartIds, blockRef);
  
  // WHAT: Block-level typography calculation (P1 1.5 Phase 1)
  // WHY: All typography elements in a block should use unified font size
  // HOW: Collect all cells from all rows, calculate once per block, set CSS custom property
  // When allowNA (static landing), cap from first paint; titles/icon use wrapper vars (32px on main page), block cap is fallback
  const MAX_BLOCK_FONT_PX = 32;
  const MAX_SUBTITLE_FONT_PX = 13;
  const [blockBaseFontSize, setBlockBaseFontSize] = useState<number | null>(allowNA ? MAX_BLOCK_FONT_PX : null);
  const [blockSubtitleFontSize, setBlockSubtitleFontSize] = useState<number | null>(allowNA ? MAX_SUBTITLE_FONT_PX : null);
  const [blockBarFontSize, setBlockBarFontSize] = useState<number | null>(null);
  
  // WHAT: Calculate block-level typography when block width is known
  // WHY: Font size calculation needs block width (not row width)
  // HOW: Use ResizeObserver to measure block width, then calculate unified font sizes
  useEffect(() => {
    if (!blockRef.current || typeof window === 'undefined') return;
    
    const measureAndCalculate = () => {
      if (!blockRef.current) return;
      
      const blockWidth = blockRef.current.offsetWidth;
      if (blockWidth === 0) return; // Not yet rendered
      
      // WHAT: Collect all cells from all rows in the block
      // WHY: Need all titles and subtitles to calculate unified font size
      // HOW: Iterate through validCharts and create CellConfiguration for each
      const allCells: CellConfiguration[] = validCharts
        .map(chart => {
          const result = chartResults.get(String(chart.chartId));
          const includeForTypography = allowNA
            ? result && !result.chartError
            : result && hasValidChartData(result);
          if (!includeForTypography || !result) return null;

          return {
            chartId: chart.chartId,
            cellWidth: (chart.width || 1) as 1 | 2,
            bodyType: result.type as any,
            aspectRatio: result.aspectRatio,
            title: result.title,
            subtitle: undefined // WHAT: ChartResult doesn't have subtitle property, use undefined
          } as CellConfiguration;
        })
        .filter((cell): cell is CellConfiguration => cell !== null);
      
      if (allCells.length === 0) return;
      
      // WHAT: Calculate unified font sizes for entire block
      // WHY: P1 1.5 Phase 1 - block-level typography unification
      // HOW: Use fontSyncCalculator with block width (not row width)
      const syncedFonts = calculateSyncedFontSizes(allCells, blockWidth, {
        maxTitleLines: 2,
        maxSubtitleLines: 2,
        enableKPISync: false // KPI values are exempt
      });
      
      // WHAT: Calculate font size for BAR charts considering 2-line label wrapping
      // WHY: Layout Grammar requires content to fit - font size must account for label wrapping
      // HOW: Calculate max font size where 2-line labels fit in available row height
      const barCharts = validCharts
        .map(chart => {
          const result = chartResults.get(String(chart.chartId));
          if (!result || result.type !== 'bar' || !result.elements) return null;
          const positiveElements = result.elements.filter(
            (el) => typeof el.value === 'number' && Number.isFinite(el.value) && el.value > 0
          );
          const displayElements = positiveElements.length > 0 ? positiveElements : result.elements;
          return {
            chartId: chart.chartId,
            labels: displayElements.map(el => el.label)
          };
        })
        .filter((chart): chart is { chartId: string; labels: string[] } => chart !== null);
      
      // WHAT: Get block height from first row (all rows in block share same height)
      // WHY: Need block height to calculate available row height for BAR charts
      // HOW: Find first row element and get its calculated height from CSS variable or actual height
      // NOTE: Row height is calculated in ResponsiveRow, so we need to wait for it to be set
      let blockHeight = 400; // Default fallback
      const firstRow = blockRef.current?.querySelector('[class*="row"]') as HTMLElement;
      if (firstRow) {
        const computedStyle = getComputedStyle(firstRow);
        const rowHeightValue = computedStyle.getPropertyValue('--row-height').trim();
        if (rowHeightValue) {
          blockHeight = parseInt(rowHeightValue, 10);
        } else if (firstRow.offsetHeight > 0) {
          // WHAT: Use actual rendered height if CSS variable not set yet
          // WHY: Row might be rendered but CSS variable not yet applied
          blockHeight = firstRow.offsetHeight;
        }
      }
      
      // WHAT: If no row found or height is 0, skip BAR chart font calculation
      // WHY: Need valid block height to calculate font size
      // HOW: Only calculate if we have a valid height
      if (blockHeight <= 0 || !firstRow) {
        console.warn(`[ReportBlock] Cannot calculate BAR chart font size: blockHeight=${blockHeight}, firstRow=${!!firstRow}`);
      }
      
      // WHAT: Calculate BAR chart font size if BAR charts exist
      // WHY: BAR chart labels can wrap to 2 lines - need to ensure they fit
      // HOW: Use calculateBlockFontSizeForBarCharts with block dimensions
      let barChartFontSize: number | null = null;
      if (barCharts.length > 0) {
        barChartFontSize = calculateBlockFontSizeForBarCharts(
          barCharts,
          blockHeight,
          blockWidth
        );
      }
      
      setBlockBarFontSize(allowNA ? barChartFontSize : 13);
      let finalFontSize = syncedFonts.titlePx;
      // WHAT: When allowNA (static landing), force title to 32px so wrapper's large title isn't overridden by calculation
      // WHY: Block sets --block-base-font-size; a smaller calculated value would override the wrapper's 32px
      if (allowNA) {
        finalFontSize = MAX_BLOCK_FONT_PX;
      } else {
        // Editorial standard: locked 15px card titles across the entire report
        finalFontSize = 15;
      }
      const subtitlePx = allowNA
        ? Math.min(syncedFonts.subtitlePx, MAX_SUBTITLE_FONT_PX)
        : 12;
      
      console.log(`[ReportBlock] Block-level typography calculated:`, {
        blockTitle: block.title || 'Untitled',
        blockWidth,
        blockHeight,
        titlePx: syncedFonts.titlePx,
        barChartFontSize,
        finalFontSize,
        subtitlePx,
        cellsCount: allCells.length,
        barChartsCount: barCharts.length
      });
      
      setBlockBaseFontSize(finalFontSize);
      setBlockSubtitleFontSize(subtitlePx);
    };
    
    measureAndCalculate(); // Initial calculation
    
    const resizeObserver = new ResizeObserver(measureAndCalculate);
    if (blockRef.current) {
      resizeObserver.observe(blockRef.current);
    }
    
    // WHAT: Also listen to window resize as fallback
    // WHY: Block width may change on window resize
    window.addEventListener('resize', measureAndCalculate);
    
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', measureAndCalculate);
    };
  }, [validCharts, chartResults, block.title, allowNA]);
  
  // DEBUG: Log filtering
  if (sortedCharts.length !== validCharts.length) {
    console.log(`⚠️ [ReportBlock] Block "${block.title || 'Untitled'}":`, {
      totalCharts: sortedCharts.length,
      validCharts: validCharts.length,
      missingCharts: sortedCharts
        .filter(c => !chartResults.has(String(c.chartId)))
        .map(c => c.chartId),
      invalidCharts: sortedCharts
        .filter(c => {
          const result = chartResults.get(String(c.chartId));
          return result && !hasValidChartData(result);
        })
        .map(c => {
          const result = chartResults.get(String(c.chartId));
          return {
            chartId: c.chartId,
            type: result?.type,
            error: result?.chartError?.message,
            hasData: result ? hasValidChartData(result) : false
          };
        })
    });
  }

  if (validCharts.length === 0) {
    return null; // Skip empty blocks
  }

  // Pre-filter rows to ensure each has valid displayable charts
  const activeRows = block.rows
    .map((row) => ({
      ...row,
      charts: row.charts.filter(c => {
        const result = chartResults.get(String(c.chartId));
        return allowNA ? !!(result && !result.chartError) : (result && hasValidChartData(result));
      })
    }))
    .filter(row => row.charts.length > 0);

  if (activeRows.length === 0) {
    return null;
  }

  // WHAT: Each template row becomes as many display rows as this width needs (lib/reportRowPacking.ts).
  const rowWidth = blockWidth || 1100;
  // On phones everything stacks anyway, so the block packs as one run: no lone KPI between two pairs.
  const sourceRows = rowWidth < 520 && activeRows.length > 1
    ? [{ ...activeRows[0], charts: activeRows.flatMap((row) => row.charts) }]
    : activeRows;
  const displayRows = sourceRows.flatMap((row) =>
    packRow(
      row.charts.map((c) => {
        const result = chartResults.get(String(c.chartId));
        return { ...c, type: result?.type, title: result?.title };
      }),
      rowWidth
    ).map((charts) => ({ ...row, charts }))
  );
  
  // DEBUG: Log rendering for specific blocks
  if (block.title && (block.title.includes('OVERVIEW') || block.title.includes('Overview'))) {
    console.log(`🔍 [ReportBlock] Rendering "${block.title}":`, {
      validCharts: validCharts.length,
      chartIds: validCharts.map(c => c.chartId),
      rows: activeRows.length,
      rowSizes: activeRows.map(r => r.charts.length),
      gridColumns: activeRows.map(r => calculateGridColumns(r.charts))
    });
  }

  return (
    <div 
      ref={blockRef}
      className={allowNA ? `${styles.block} ${styles.blockLanding}` : styles.block}
      data-pdf-block="true"
      // WHAT: Apply unified typography as CSS custom properties (P1 1.5 Phase 1)
      // WHY: Block-level typography unification - all elements inherit from block
      // HOW: CSS custom properties are acceptable inline styles (standard pattern)
      // eslint-disable-next-line react/forbid-dom-props
      style={{
        ...(unifiedTextFontSize ? { '--unified-text-font-size': `${unifiedTextFontSize}rem` } : {}),
        ...(blockBaseFontSize ? { '--block-base-font-size': `${blockBaseFontSize}px` } : {}),
        ...(blockSubtitleFontSize ? { '--block-subtitle-font-size': `${blockSubtitleFontSize}px` } : {}),
        ...(blockBarFontSize ? { '--bar-label-font-size': `${blockBarFontSize}px` } : {})
      } as React.CSSProperties}
    >
      {showBlockTitles && block.showTitle && block.title && (
        <h2 className={styles.blockTitle}>{block.title}</h2>
      )}
      
      {/* Render each active row with responsive height calculation */}
      {displayRows.map((row, rowIndex) => (
        <ResponsiveRow
          key={`row-${rowIndex}`}
          rowCharts={row.charts}
          chartResults={chartResults}
          charts={charts} // A-R-13: Pass chart configs for validation
          rowIndex={rowIndex}
          unifiedTextFontSize={unifiedTextFontSize}
          blockAspectRatio={row.blockAspectRatio || block.blockAspectRatio}
          mobileAspectRatio={row.mobileAspectRatio || block.mobileAspectRatio}
          tableHeightMultiplier={row.tableHeightMultiplier || block.tableHeightMultiplier}
          allowNA={allowNA}
        />
      ))}
    </div>
  );
}
