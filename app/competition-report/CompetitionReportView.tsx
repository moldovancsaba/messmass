'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import ReportHero from '@/app/report/[slug]/ReportHero';
import ReportContent from '@/app/report/[slug]/ReportContent';
import OrganizationActivitiesList from '@/app/organization-report/OrganizationActivitiesList';
import entityStyles from '@/app/organization-report/OrganizationEntityList.module.css';
import { useReportStyle } from '@/hooks/useReportStyle';
import { useReportExport } from '@/hooks/useReportExport';
import { ReportCalculator, type Chart } from '@/lib/report-calculator';
import { PublicReportShell, PublicReportState } from '@/components/reports/PublicReportShell';
import ReportModeSwitcher from '@/components/reports/ReportModeSwitcher';

interface CompetitionReportPayload {
  competition: {
    _id: string;
    name: string;
    slug: string;
    emoji?: string;
    logoUrl?: string;
    styleId?: string;
    shareAiReport?: boolean;
    createdAt: string;
    updatedAt: string;
  };
  activeEdition: string | null;
  availableEditions: string[];
  editionNames?: Record<string, string>;
  report: any;
  reportVariant?: { name: string; slug: string; period?: { label?: string } };
  availableVariants?: Array<{ _id: string; name: string; slug: string; isDefault: boolean }>;
  aggregatedStats: Record<string, number | string>;
  totalEvents: number;
  activities: Array<{
    _id: string;
    name: string;
    type: string;
    startDate?: string;
    metadata?: { viewSlug?: string };
  }>;
}

export default function CompetitionReportView({
  id,
  variant,
  edition,
}: {
  id: string;
  variant?: string | null;
  edition?: string | null;
}) {
  const [data, setData] = useState<CompetitionReportPayload | null>(null);
  const [charts, setCharts] = useState<Chart[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams();
        if (variant) qs.set('variant', variant);
        if (edition) qs.set('edition', edition);
        const suffix = qs.toString() ? `?${qs.toString()}` : '';

        const [reportRes, chartsRes] = await Promise.all([
          fetch(`/api/competitions/report/${encodeURIComponent(id)}${suffix}`, { cache: 'no-store' }),
          fetch('/api/chart-config/public', { cache: 'no-store' }),
        ]);
        const reportJson = await reportRes.json();
        if (!reportRes.ok || !reportJson.success) {
          throw new Error(reportJson.error || 'Failed to load competition report');
        }
        const chartsJson = await chartsRes.json().catch(() => ({ configurations: [] }));
        if (!active) return;
        setData(reportJson);
        setCharts(Array.isArray(chartsJson.configurations) ? chartsJson.configurations : []);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load competition report');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [id, variant, edition]);

  const competition = data?.competition || null;
  const reportConfig = data?.report || null;
  const stats = data?.aggregatedStats || null;

  const { report, blocks, gridSettings } = useMemo(() => {
    if (!reportConfig) {
      return { report: null, blocks: [], gridSettings: { desktop: 3, tablet: 2, mobile: 1 } };
    }
    return {
      report: reportConfig,
      blocks: [...(reportConfig.layout?.blocks || [])].sort((a: any, b: any) => a.order - b.order),
      gridSettings: {
        desktop: reportConfig.layout?.gridColumns?.desktop || 3,
        tablet: reportConfig.layout?.gridColumns?.tablet || 2,
        mobile: reportConfig.layout?.gridColumns?.mobile || 1,
      },
    };
  }, [reportConfig]);

  const { loading: styleLoading } = useReportStyle({
    styleId: competition?.styleId || (report?.styleId ? String(report.styleId) : null),
    enabled: !!report,
  });

  const chartResults = useMemo(() => {
    if (!stats || charts.length === 0) return new Map();
    const calculator = new ReportCalculator(charts, stats);
    const results = new Map();
    for (const chart of charts) {
      const result = calculator.calculateChart(chart.chartId);
      if (result) results.set(chart.chartId, result);
    }
    return results;
  }, [charts, stats]);

  const { handleCSVExport, handlePDFExport } = useReportExport({
    entity: competition
      ? {
          _id: competition._id,
          name: competition.name,
          createdAt: competition.createdAt,
          updatedAt: competition.updatedAt,
        }
      : null,
    stats,
    chartResults,
    charts: charts.map((chart: any) => ({ chartId: chart.chartId, order: chart.order })),
    filenamePrefix: `competition_${competition?.slug || 'report'}${data?.activeEdition ? `_${data.activeEdition.replace(/\//g, '-')}` : ''}`,
    reportType: 'Competition Report',
  });

  if (loading || styleLoading) {
    return <PublicReportState title="Loading competition report..." kind="loading" />;
  }

  if (error || !competition || !report) {
    return (
      <PublicReportState
        title="Report Error"
        message={error || 'Competition or report layout not found'}
        kind="error"
      />
    );
  }

  const basePath = `/competition-report/${encodeURIComponent(competition.slug || id)}`;
  const editions = data?.availableEditions || [];
  const subtitle = data?.activeEdition
    ? `${data.editionNames?.[data.activeEdition] || `Edition ${data.activeEdition}`} · ${data.totalEvents} events`
    : `All Editions · ${data?.totalEvents || 0} events`;

  const compSlug = competition.slug || id;
  const editionQs = edition ? `?edition=${encodeURIComponent(edition)}` : '';

  return (
    <PublicReportShell>
      <ReportModeSwitcher
        activeMode="classic"
        classicHref={`/competition-report/${encodeURIComponent(compSlug)}${editionQs}`}
        aiHref={`/interactive-report/competition/${encodeURIComponent(compSlug)}${editionQs}`}
        showModeSwitcher={Boolean(competition.shareAiReport)}
      />
      <div id="report-hero">
        <ReportHero
          project={{
            eventName: competition.name,
            eventDate: new Date().toISOString(),
            _id: competition._id,
          }}
          emoji={competition.emoji}
          partnerLogo={competition.logoUrl}
          showDate={false}
          customSubtitle={subtitle}
          showExport={report?.heroSettings?.showExportOptions ?? true}
          onExportCSV={handleCSVExport}
          onExportPDF={handlePDFExport}
        />
      </div>

      {editions.length > 0 && (
        <nav className={entityStyles.variantBar} aria-label="Competition editions">
          <Link
            href={basePath}
            className={`${entityStyles.variantPill} ${!data?.activeEdition ? entityStyles.variantPillActive : ''}`}
          >
            All Editions
          </Link>
          {editions.map((season) => {
            const isActive = data?.activeEdition === season;
            return (
              <Link
                key={season}
                href={`${basePath}?edition=${encodeURIComponent(season)}`}
                className={`${entityStyles.variantPill} ${isActive ? entityStyles.variantPillActive : ''}`}
              >
                {data?.editionNames?.[season] || season}
              </Link>
            );
          })}
        </nav>
      )}

      <div id="report-content">
        <ReportContent blocks={blocks} chartResults={chartResults} gridSettings={gridSettings} />
      </div>

      {data && data.activities.length > 0 && (
        <OrganizationActivitiesList
          activities={data.activities}
          organizationName={competition.name}
        />
      )}
    </PublicReportShell>
  );
}
