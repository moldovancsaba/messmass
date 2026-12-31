'use client';

import { DIVISION_LABELS, SPORT_LABELS } from '@/components/admin/EventHierarchyPicker';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { apiPut } from '@/lib/apiClient';
import type { CompetitionEdition } from '@/lib/competitionEditions';
import MaterialIcon from '@/components/MaterialIcon';
import { submittedPhotos } from '@/lib/eventTotals';
import { fansCounted } from '@/lib/totalFans';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import WorkspaceHeader from '@/components/admin/WorkspaceHeader';
import StatsStrip from '@/components/admin/StatsStrip';
import EntityReportsLinksCard, {
  type EntityReportLinkItem,
} from '@/components/admin/EntityReportsLinksCard';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';

interface CompetitionDetailData {
  _id: string;
  slug: string;
  name: string;
  sport?: string | null;
  division?: string | null;
  format?: string | null;
  tierLabel?: string | null;
  sponsorTitle?: string | null;
  emoji?: string | null;
  logoUrl?: string | null;
}

interface CompetitionEventItem {
  _id: string;
  eventName: string;
  eventDate?: string | null;
  viewSlug?: string | null;
  edition?: string | null;
}

export default function CompetitionDetailPage() {
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();

  const [competition, setCompetition] = useState<CompetitionDetailData | null>(null);
  const [events, setEvents] = useState<CompetitionEventItem[]>([]);
  const [editions, setEditions] = useState<Array<CompetitionEdition & { eventCount: number }>>([]);
  const [moving, setMoving] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [aggregatedStats, setAggregatedStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCompetition = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [res, detailRes] = await Promise.all([
        fetch(`/api/competitions/report/${encodeURIComponent(id)}`, { cache: 'no-store' }),
        fetch(`/api/admin/competitions/${encodeURIComponent(id)}`, { cache: 'no-store' }),
      ]);
      const [data, detail] = await Promise.all([
        res.json().catch(() => null),
        detailRes.json().catch(() => null),
      ]);
      if (!res.ok || !data?.success || !data?.competition) {
        throw new Error(data?.error || 'Competition not found');
      }
      if (!detailRes.ok || !detail?.success) {
        throw new Error(detail?.error || 'Failed to load the competition events');
      }
      setCompetition(data.competition);
      setEvents(detail.events);
      setEditions(detail.editions);
      setAggregatedStats(data.aggregatedStats || {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load competition');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/admin/login');
      return;
    }
    if (user && id) {
      void loadCompetition();
    }
  }, [authLoading, id, loadCompetition, router, user]);

  const moveEvent = async (eventId: string, season: string) => {
    setMoving(eventId);
    setMoveError(null);
    try {
      const res = await apiPut(`/api/projects/${eventId}`, { competition: { season } });
      if (!res.success) throw new Error(res.error || 'Failed to move the event');
      const detail = await fetch(`/api/admin/competitions/${encodeURIComponent(id)}`, { cache: 'no-store' }).then((r) => r.json());
      if (!detail?.success) throw new Error('The event moved, but the list could not be refreshed. Reload the page.');
      setEvents(detail.events);
      setEditions(detail.editions);
    } catch (e) {
      setMoveError(e instanceof Error ? e.message : 'Failed to move the event');
    } finally {
      setMoving(null);
    }
  };

  if (authLoading || loading) {
    return <div className={formStyles.loadingState}>Loading competition workspace…</div>;
  }

  if (error || !competition) {
    return (
      <div className={formStyles.hubContainer}>
        <div className={formStyles.errorState}>{error || 'Competition not found'}</div>
      </div>
    );
  }

  const publicSlug = competition.slug || competition._id;
  const totalPhotos = submittedPhotos(aggregatedStats);
  const totalFans = fansCounted(aggregatedStats);

  const reportLinks: EntityReportLinkItem[] = [
    {
      key: 'comp-default',
      label: 'Classic Competition Report (All-Time)',
      description: 'Aggregated classic LayoutV2 report across every linked edition and event.',
      href: `/competition-report/${encodeURIComponent(publicSlug)}`,
      icon: 'bar_chart',
    },
    {
      key: 'comp-ai',
      label: 'AI Competition Report (All-Time)',
      description: 'Fanmass AI photo, brand/club exposure, and interactive analytics dashboard.',
      href: `/interactive-report/competition/${encodeURIComponent(publicSlug)}`,
      icon: 'insights',
    },
    ...editions.filter((e) => e.eventCount > 0).flatMap(({ season: edition, name }) => [
      {
        key: `edition-${edition}`,
        label: `Classic Edition Report — ${name || edition}`,
        description: `Season-filtered Classic Report for ${competition.name} (${edition}).`,
        href: `/competition-report/${encodeURIComponent(publicSlug)}?edition=${encodeURIComponent(edition)}`,
        icon: 'calendar_month',
      },
      {
        key: `edition-ai-${edition}`,
        label: `AI Edition Report — ${name || edition}`,
        description: `Season-filtered Fanmass AI Report for ${competition.name} (${edition}).`,
        href: `/interactive-report/competition/${encodeURIComponent(publicSlug)}?edition=${encodeURIComponent(edition)}`,
        icon: 'insights',
      },
    ]),
    {
      key: 'comp-variants',
      label: 'Reports & Variants Workspace',
      description: 'Create custom variants and manage page passwords.',
      href: `/admin/competitions/${competition._id}/reports`,
      icon: 'view_list',
      copyable: false,
    },
  ];

  return (
    <div className={formStyles.hubContainer}>
      <EntityWorkspaceTabs
        ariaLabel="Competition workspace navigation"
        backHref="/admin/competitions"
        backLabel="Competitions"
        tabs={[
          { label: 'Overview', href: `/admin/competitions/${competition._id}`, icon: 'emoji_events' },
          { label: 'Setup & Edit', href: `/admin/competitions/${competition._id}/edit`, icon: 'settings' },
          { label: 'Reports & Variants', href: `/admin/competitions/${competition._id}/reports`, icon: 'view_list' },
          { label: 'Classic Report', href: `/competition-report/${encodeURIComponent(publicSlug)}`, icon: 'bar_chart' },
          { label: 'AI Report', href: `/interactive-report/competition/${encodeURIComponent(publicSlug)}`, icon: 'insights' },
        ]}
      />

      <WorkspaceHeader
        eyebrow={[competition.sport && (SPORT_LABELS[competition.sport] ?? competition.sport), competition.division && (DIVISION_LABELS[competition.division] ?? competition.division)].filter(Boolean).join(' • ') || 'Competition'}
        title={competition.name}
        subtitle={`/competition-report/${publicSlug}`}
        logoUrl={competition.logoUrl || null}
        emoji={competition.emoji || '🏆'}
        status="active"
        secondaryActions={
          <Link
            href={`/competition-report/${encodeURIComponent(publicSlug)}`}
            className={formStyles.actionLinkSecondary}
          >
            <MaterialIcon name="visibility" />
            <span>Open Public Report</span>
          </Link>
        }
        primaryAction={
          <Link href={`/admin/competitions/${competition._id}/reports`} className={formStyles.actionLinkPrimary}>
            <MaterialIcon name="view_list" />
            <span>Reports &amp; Variants</span>
          </Link>
        }
      />

      <StatsStrip
        ariaLabel="Competition KPI summary"
        items={[
          { label: 'Events', value: events.length, icon: 'event' },
          { label: 'Editions', value: editions.length, icon: 'calendar_month' },
          { label: 'Total Photos', value: Number(totalPhotos) || 0, icon: 'photo_library' },
          { label: 'Total Fans', value: Number(totalFans) || 0, icon: 'groups' },
        ]}
      />

      <EntityReportsLinksCard
        title="Competition & Edition Reports"
        shareConfig={{
          pageId: publicSlug,
          pageType: 'competition-report',
          customTitle: `${competition.name} — Competition Report`,
        }}
        links={reportLinks}
      />

      <div className={formStyles.card}>
        <div className={formStyles.cardHeader}>
          <h2 className={formStyles.cardTitle}>
            <MaterialIcon name="event_note" />
            <span>Events in {competition.name} ({events.length})</span>
          </h2>
        </div>

        {moveError && <div role="alert" className={formStyles.errorState}>{moveError}</div>}
        {events.length === 0 ? (
          <div className={formStyles.emptyState}>No events linked to this competition yet.</div>
        ) : (
          <div className={formStyles.tableWrap}>
            <table className={formStyles.table}>
              <thead>
                <tr>
                  <th className={formStyles.th}>Event</th>
                  <th className={formStyles.th}>Date</th>
                  <th className={formStyles.th}>Edition</th>
                  <th className={formStyles.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev._id}>
                    <td className={formStyles.td}>
                      <Link href={`/admin/events/${ev._id}`} className={formStyles.rowLink}>
                        {ev.eventName}
                      </Link>
                    </td>
                    <td className={formStyles.td} data-label="Date">
                      {ev.eventDate ? new Date(ev.eventDate).toLocaleDateString() : '—'}
                    </td>
                    <td className={formStyles.td} data-label="Edition">
                      <select
                        aria-label={`Edition of ${ev.eventName}`}
                        value={ev.edition || ''}
                        disabled={moving !== null}
                        onChange={(e) => void moveEvent(ev._id, e.target.value)}
                        className={formStyles.select}
                      >
                        {!ev.edition && <option value="" disabled>No edition</option>}
                        {editions.map((e) => (
                          <option key={e.season} value={e.season}>{e.season}</option>
                        ))}
                      </select>
                    </td>
                    <td className={formStyles.td}>
                      <div className={formStyles.inlineActions}>
                        <a
                          href={`/report/${ev.viewSlug || ev._id}`}
                          className={formStyles.rowLink}
                        >
                          Report
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
