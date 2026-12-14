'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import MaterialIcon from '@/components/MaterialIcon';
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
  editSlug?: string | null;
  edition?: string | null;
}

export default function CompetitionDetailPage() {
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();

  const [competition, setCompetition] = useState<CompetitionDetailData | null>(null);
  const [events, setEvents] = useState<CompetitionEventItem[]>([]);
  const [availableEditions, setAvailableEditions] = useState<string[]>([]);
  const [aggregatedStats, setAggregatedStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCompetition = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/competitions/report/${encodeURIComponent(id)}`, {
        cache: 'no-store',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success || !data?.competition) {
        throw new Error(data?.error || 'Competition not found');
      }
      setCompetition(data.competition);
      setEvents(Array.isArray(data.events) ? data.events : []);
      setAvailableEditions(Array.isArray(data.availableEditions) ? data.availableEditions : []);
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
  const totalPhotos = aggregatedStats.images ?? aggregatedStats.allImages ?? 0;
  const totalFans =
    (aggregatedStats.remoteFans ?? 0) + (aggregatedStats.stadium ?? 0) ||
    aggregatedStats.totalFans ||
    0;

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
    ...availableEditions.flatMap((edition) => [
      {
        key: `edition-${edition}`,
        label: `Classic Edition Report — ${edition}`,
        description: `Season-filtered Classic Report for ${competition.name} (${edition}).`,
        href: `/competition-report/${encodeURIComponent(publicSlug)}?edition=${encodeURIComponent(edition)}`,
        icon: 'calendar_month',
      },
      {
        key: `edition-ai-${edition}`,
        label: `AI Edition Report — ${edition}`,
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
        eyebrow={[competition.sport, competition.division].filter(Boolean).join(' • ') || 'COMPETITION'}
        title={competition.name}
        subtitle={`Competition ID: ${competition._id} • /competition-report/${publicSlug}`}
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
          { label: 'Editions', value: availableEditions.length || 1, icon: 'calendar_month' },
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
                    <td className={formStyles.td}>
                      {ev.eventDate ? new Date(ev.eventDate).toLocaleDateString() : '—'}
                    </td>
                    <td className={formStyles.td}>{ev.edition || '—'}</td>
                    <td className={formStyles.td}>
                      <div className={formStyles.inlineActions}>
                        <a
                          href={`/report/${ev.viewSlug || ev._id}`}
                          className={formStyles.rowLink}
                        >
                          Report
                        </a>
                        {ev.editSlug && (
                          <a href={`/edit/${ev.editSlug}`} className={formStyles.rowLink}>
                            Recorder
                          </a>
                        )}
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
