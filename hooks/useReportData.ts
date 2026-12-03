// WHAT: useReportData Hook - Fetch Report Data (v12.0.0)
// WHY: Centralize data fetching logic for report pages
// HOW: Custom React hook with loading, error, and caching states

import { useState, useEffect, useCallback } from 'react';
import type { Report } from '@/lib/report-resolver';
import type { Chart } from '@/lib/report-calculator';
import { mapEntityToV2Partner } from '@/lib/v3/compatAdapter';
import type { KpiReferences } from '@/lib/reportComparison';

/**
 * WHAT: Project data with stats
 * WHY: Type-safe project interface
 */
export interface ProjectData {
  _id: string;
  eventName: string;
  eventDate: string;
  stats: Record<string, number | string | undefined>;
  /** Stat names marked unverified on the event (hand-typed or without a source); never compared. */
  unverifiedStatKeys?: string[];
  hashtags?: string[];
  categorizedHashtags?: Record<string, string[]>;
  partner1?: {
    _id: string;
    name: string;
    emoji: string;
    logoUrl?: string;
  } | null;
  partner2?: {
    _id: string;
    name: string;
    emoji: string;
    logoUrl?: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * WHAT: Report data bundle
 * WHY: Group all data needed for report rendering
 */
export interface ReportData {
  project: ProjectData;
  report: Report;
  charts: Chart[];
  resolvedFrom: 'project' | 'partner' | 'default';
  source: string;
  /** KPI reference values (partner average over earlier public events); null when nothing real to compare. */
  kpiReferences?: KpiReferences | null;
}

/**
 * WHAT: Hook return type
 * WHY: Type-safe return value
 */
export interface UseReportDataResult {
  data: ReportData | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * WHAT: Fetch report data for project slug
 * WHY: Clean separation - data fetching in hook, rendering in component
 * HOW: Fetch project, resolve report, load charts
 * 
 * @param slug - Project view slug or ID
 * @returns Report data with loading/error states
 * 
 * @example
 * ```typescript
 * const { data, loading, error, refresh } = useReportData('my-event');
 * 
 * if (loading) return <Loading />;
 * if (error) return <Error message={error} />;
 * if (!data) return null;
 * 
 * return <Report data={data} />;
 * ```
 */
export function useReportData(slug: string | null): UseReportDataResult {
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  /**
   * WHAT: Fetch all report data
   * WHY: Load project, report config, and charts in parallel
   * HOW: Three API calls with error handling
   */
  const fetchData = useCallback(async () => {
    if (!slug) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {

      // Step 1: Fetch project data
      const projectRes = await fetch(`/api/projects/stats/${slug}`, {
        cache: 'no-store'
      });
      const projectData = await projectRes.json();

      if (!projectData.success) {
        // WHAT: Surface the API's own error (401 "password protected", 404 "not found").
        // WHY: A "fallback" to /api/v3/activities/<slug> used to sit here. That route
        //     never existed, so every non-success answer became an HTML 404 and a JSON
        //     parse error masked the real message on every protected report.
        throw new Error(projectData.error || 'Failed to load project');
      }

      const project: ProjectData = projectData.project;

      // Step 2: Resolve report configuration
      const reportRes = await fetch(`/api/reports/resolve?projectId=${project._id}`, {
        cache: 'no-store'
      });
      const reportData = await reportRes.json();

      if (!reportData.success) {
        throw new Error(reportData.error || 'Failed to load report configuration');
      }

      // Step 3: Load all charts
      const chartsRes = await fetch('/api/chart-config/public', {
        cache: 'no-store'
      });
      const chartsData = await chartsRes.json();

      if (!chartsData.success) {
        throw new Error(chartsData.error || 'Failed to load charts');
      }

      // Bundle all data together
      setData({
        project,
        report: reportData.report,
        charts: chartsData.configurations || chartsData.charts || [],
        resolvedFrom: reportData.resolvedFrom,
        source: reportData.source,
        kpiReferences: projectData.kpiReferences ?? null
      });

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load report data';
      console.error('[useReportData] Error:', errorMessage);
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  // Fetch data on mount and when slug changes
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    data,
    loading,
    error,
    refresh: fetchData
  };
}

/**
 * WHAT: Partner report data structure
 * WHY: Type-safe interface for partner report hook
 */
export interface PartnerReportData {
  partner: {
    _id: string;
    name: string;
    emoji?: string;
    showEmoji?: boolean;
    showEventsList?: boolean; // WHAT: Controls visibility of events list on partner report page
    showEventsListTitle?: boolean; // WHAT: Controls visibility of events list title on partner report page
    showEventsListDetails?: boolean; // WHAT: Controls whether event cards show detailed info or just titles
    showOnlyTeam1Events?: boolean; // WHAT: Controls whether partner reports exclude away/team-2 appearances
    stats?: Record<string, number | string>;
  };
  events: Array<{
    _id: string;
    eventName: string;
    eventDate: string;
    viewSlug?: string;
    hashtags?: string[];
    categorizedHashtags?: Record<string, string[]>;
    stats?: Record<string, number | string>;
    createdAt: string;
    updatedAt: string;
  }>;
  // WHAT: Pre-aggregated stats computed on the server
  // WHY: Eliminates client-side aggregation for better performance
  aggregatedStats: Record<string, number | string>;
  report: Report;
  charts: Chart[];
  resolvedFrom: string;
  source: string;
}

/**
 * WHAT: Fetch report data for partner slug
 * WHY: Partner reports need aggregated data across events
 * HOW: Fetch partner, events, resolve report, load charts
 * 
 * @param slug - Partner view slug or ID
 * @returns Partner report data with loading/error states
 */
export function usePartnerReportData(slug: string | null, variantSlug?: string | null) {
  const [data, setData] = useState<PartnerReportData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!slug) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // Step 1: Fetch partner and events
      const query = variantSlug ? `?variant=${encodeURIComponent(variantSlug)}` : '';
      const partnerRes = await fetch(`/api/partners/report/${slug}${query}`, {
        cache: 'no-store'
      });

      const partnerData = await partnerRes.json();

      // A 401 means this report's password is needed (the grant ran out or the password changed):
      // not a reason to try the V3 entity fallback (security-embargo issue 7).
      if (partnerRes.status === 401) {
        throw new Error('This report is password protected. Reload the page to enter the password.');
      }

      if (!partnerData.success) {
        // WHAT: Fallback to V3 Entity if V2 Partner not found
        // WHY: Support V3-native entities on the partner report page
        const v3EntityRes = await fetch(`/api/v3/entities/${slug}`, { cache: 'no-store' });
        const v3EntityData = await v3EntityRes.json();

        if (v3EntityData._id) {
          const partner = mapEntityToV2Partner(v3EntityData);
          if (!partner) throw new Error('Failed to map V3 entity to partner');

          // Resolve V3 Report for Entity
          const reportRes = await fetch(`/api/v3/reports/resolve?entityId=${v3EntityData._id}`, { cache: 'no-store' });
          const reportData = await reportRes.json();

          if (!reportData.success) throw new Error('Failed to resolve V3 report');

          const chartsRes = await fetch('/api/chart-config/public', { cache: 'no-store' });
          const chartsData = await chartsRes.json();

          setData({
            partner: partner as any,
            events: [], // New V3 entities might not have V2 events
            aggregatedStats: partner.stats || {},
            report: reportData.report,
            charts: chartsData.configurations || [],
            resolvedFrom: reportData.resolvedFrom,
            source: reportData.source
          });
          return;
        }

        throw new Error(partnerData.error || 'Failed to load partner');
      }

      // Step 2: Load all charts from chart_configurations collection
      const chartsRes = await fetch('/api/chart-config/public', {
        cache: 'no-store'
      });
      const chartsData = await chartsRes.json();

      if (!chartsData.success) {
        throw new Error(chartsData.error || 'Failed to load charts');
      }

      // Bundle data
      // WHAT: Extract pre-aggregated stats from API response
      // WHY: Server now computes aggregation, eliminating client-side work
      setData({
        partner: partnerData.partner,
        events: partnerData.events || [],
        aggregatedStats: partnerData.aggregatedStats || {},
        report: partnerData.report,
        reportVariant: partnerData.reportVariant,
        availableVariants: partnerData.availableVariants || [],
        charts: chartsData.configurations || chartsData.charts || [], // WHAT: chart-config/public returns 'configurations', fallback to 'charts' for backward compatibility
        resolvedFrom: partnerData.resolvedFrom,
        source: partnerData.source
      } as any);

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load partner report data';
      console.error('[usePartnerReportData] Error:', errorMessage);
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [slug, variantSlug]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    data,
    loading,
    error,
    refresh: fetchData
  };
}

/**
 * WHAT: Fetch report data for organization reports
 * WHY: Support admin organizations first, while preserving fallback access to older org routes
 */
export function useOrganizationReportData(id: string | null, variantSlug?: string | null) {
  const [data, setData] = useState<any | null>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const fetchOrganizationBundle = async (basePath: string) => {
        const query = variantSlug ? `?variant=${encodeURIComponent(variantSlug)}` : '';
        const [reportRes, activitiesRes] = await Promise.all([
          fetch(`${basePath}/${id}${query}`, { cache: 'no-store' }),
          fetch(`${basePath}/${id}/activities${query}`, { cache: 'no-store' }),
        ]);

        const [reportResult, activitiesResult] = await Promise.all([
          reportRes.json(),
          activitiesRes.json(),
        ]);

        return { reportResult, activitiesResult, passwordRequired: reportRes.status === 401 || activitiesRes.status === 401 };
      };

      let { reportResult, activitiesResult, passwordRequired } = await fetchOrganizationBundle('/api/organizations/report');

      // A 401 means this report's password is needed: not a reason to try the V3 fallback (security-embargo issue 7).
      if (passwordRequired) {
        throw new Error('This report is password protected. Reload the page to enter the password.');
      }

      if (!reportResult.success) {
        ({ reportResult, activitiesResult } = await fetchOrganizationBundle('/api/v3/organizations/report'));
      }

      if (!reportResult.success) {
        throw new Error(reportResult.error || 'Failed to load organization report');
      }

      const chartsRes = await fetch('/api/chart-config/public', {
        cache: 'no-store'
      });
      const chartsData = await chartsRes.json();

      if (!chartsData.success) {
        throw new Error(chartsData.error || 'Failed to load charts');
      }

      setData({
        ...reportResult,
        charts: chartsData.configurations || chartsData.charts || [],
      });
      if (activitiesResult.success) {
        setActivities(activitiesResult.activities);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to load organization report data';
      console.error('[useOrganizationReportData] Error:', errorMessage);
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, [id, variantSlug]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return {
    activities,
    data,
    loading,
    error,
    refresh: fetchData
  };
}
