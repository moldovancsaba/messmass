'use client';

/**
 * Report preview: any template in any theme, filled with sample values.
 * WHAT: Pick a template and a theme; the page renders the real report components (ReportHero, ReportContent) with the
 * template's real layout and charts, and sample stats from lib/reportSampleStats.ts.
 * WHY: The owner presents themes to clients (2026-11-30) and chose this over a demo event: a stored demo event would enter
 * every total and is test data in production. Nothing on this page is written anywhere.
 */

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import ReportHero from '@/app/report/[slug]/ReportHero';
import ReportContent from '@/app/report/[slug]/ReportContent';
import ReportingWorkspaceNav from '@/components/ReportingWorkspaceNav';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { useReportStyle } from '@/hooks/useReportStyle';
import { ReportCalculator, type Chart, type ChartResult } from '@/lib/report-calculator';
import { sampleStatsFor } from '@/lib/reportSampleStats';
import type { ReportBlock } from '@/hooks/useReportLayout';
import reportStyles from '@/app/styles/report-page.module.css';
import styles from './page.module.css';

type Option = { _id: string; name: string; styleId?: string | null };

/** A theme has no logo field (the live header shows the event's partner logo); the preview shows the brand's own logo. */
const THEME_LOGOS: Record<string, string> = {
  'SEYU Report Theme': 'https://seyuselfies.com/assets/img/brand/logo-blue.webp',
};

export default function ReportPreviewRoute() {
  // useSearchParams needs a Suspense boundary for the static build
  return <Suspense fallback={null}><ReportPreviewPage /></Suspense>;
}

function ReportPreviewPage() {
  const { user, loading } = useAdminAuth();
  const params = useSearchParams();
  const [templates, setTemplates] = useState<Option[]>([]);
  const [themes, setThemes] = useState<Option[]>([]);
  const [templateId, setTemplateId] = useState('');
  const [styleId, setStyleId] = useState('');
  const [blocks, setBlocks] = useState<ReportBlock[]>([]);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    fetch('/api/admin/report-preview').then((r) => r.json()).then((data) => {
      if (!data.success) return setError(data.error || 'Could not load templates');
      setTemplates(data.templates);
      setThemes(data.styles);
      const wanted = params.get('template');
      const first = data.templates.find((t: Option) => t._id === wanted || t.name === wanted) ?? data.templates[0];
      if (first) { setTemplateId(first._id); setStyleId(params.get('theme') ?? first.styleId ?? ''); }
    }).catch(() => setError('Could not load templates'));
  }, [user, params]);

  useEffect(() => {
    if (!templateId) return;
    setError('');
    Promise.all([
      fetch(`/api/admin/report-preview?templateId=${encodeURIComponent(templateId)}`).then((r) => r.json()),
      fetch('/api/chart-config/public', { cache: 'no-store' }).then((r) => r.json()),
    ]).then(([layout, chartData]) => {
      if (!layout.success) return setError(layout.error || 'Could not load the template');
      const ordered: ReportBlock[] = [...(layout.report.layout?.blocks ?? [])].sort((a, b) => a.order - b.order);
      const ids = new Set(ordered.flatMap((b) => b.charts.map((c) => c.chartId)));
      setBlocks(ordered);
      setCharts((chartData.configurations ?? []).filter((c: Chart) => ids.has(c.chartId)));
    }).catch(() => setError('Could not load the template'));
  }, [templateId]);

  useReportStyle({ styleId: styleId || null, enabled: !!styleId, previewOnly: true });

  const chartResults = useMemo(() => {
    const results = new Map<string, ChartResult>();
    if (!charts.length) return results;
    const formulas = charts.flatMap((c) => [c.formula ?? '', ...(c.elements ?? []).map((e) => e.formula ?? '')]);
    const calculator = new ReportCalculator(charts, sampleStatsFor(formulas) as never);
    for (const chart of charts) {
      const result = calculator.calculateChart(chart.chartId);
      if (result) results.set(chart.chartId, result);
    }
    return results;
  }, [charts]);

  if (loading || !user) return null;
  const themeName = themes.find((t) => t._id === styleId)?.name ?? '';

  return (
    <div className="page-container">
      <UnifiedAdminHeroWithSearch
        title="Report preview"
        subtitle="Any template in any theme, filled with sample values. Nothing here is saved or counted."
        backLink="/admin/reports"
      />
      <ReportingWorkspaceNav />

      <div className={styles.pickers}>
        <label className={styles.picker}>
          <span>Template</span>
          <select className="form-input" value={templateId} onChange={(e) => {
            setTemplateId(e.target.value);
            const own = templates.find((t) => t._id === e.target.value)?.styleId;
            if (own) setStyleId(own);
          }}>
            {templates.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </label>
        <label className={styles.picker}>
          <span>Theme</span>
          <select className="form-input" value={styleId} onChange={(e) => setStyleId(e.target.value)}>
            <option value="">Default</option>
            {themes.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
          </select>
        </label>
      </div>

      <p className={styles.sampleNotice} role="note">Sample values, not real data. Pictures and texts are placeholders.</p>
      {error && <p className={styles.error} role="alert">{error}</p>}

      <div className={styles.frame}>
        <div className={reportStyles.page}>
          <div className={reportStyles.container}>
            <ReportHero
              project={{ _id: 'sample', eventName: 'Sample event', eventDate: new Date().toISOString() }}
              showDate
              showExport={false}
              partnerLogo={THEME_LOGOS[themeName]}
            />
            <ReportContent blocks={blocks} chartResults={chartResults} charts={new Map(charts.map((c) => [c.chartId, c]))} gridSettings={{ desktop: 3, tablet: 2, mobile: 1 }} />
          </div>
        </div>
      </div>
    </div>
  );
}
