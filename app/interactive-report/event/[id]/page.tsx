import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import config from '@/lib/config';
import clientPromise from '@/lib/mongodb';
import { gateScope } from '@/lib/pageAccess';
import { eventReportAccessIds } from '@/lib/reportAccessIds';
import ServerPageGate from '@/components/ServerPageGate';
import { getScopedInteractiveReportData, resolveScopeProjectIds } from '@/lib/interactiveReportAggregator';
import { buildProjectsReport } from '@/lib/hashtagReport';
import type { ReportDb } from '@/lib/hashtagReport/measured';
import FanmassDashboardPage from '@/components/hashtagReport/FanmassDashboardPage';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import styles from '@/components/theme/interactive-report/interactive-report.module.css';

// Built from many events on the first request; the host default of 15 seconds is too short for it
export const maxDuration = 60;

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ report?: string; variant?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Event ${id} — Interactive Analytics | Messmass`,
    description: `Match-level fan engagement, visual intelligence, and opt-in metrics for event ${id}.`,
  };
}

export default async function EventInteractiveReportPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  if (!id) notFound();

  const resolvedSearchParams = searchParams ? await searchParams : {};
  const client = await clientPromise;
  const db = client.db(config.dbName);
  // One gate over the event's aliases and its variant (security-embargo issue 9).
  const { ids } = await eventReportAccessIds(db as never, id);
  const gate = await gateScope({ targets: [{ pageType: 'event-report', baseIds: ids }], variant: resolvedSearchParams.variant || null });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="event-report" />;
  }

  const data = await getScopedInteractiveReportData({
    type: 'event',
    identifier: id,
  });

  if (!data) notFound();

  if (resolvedSearchParams.report === 'classic') {
    return (
      <main className={styles.pageMain}>
        <InteractiveReportDashboard initialData={data} />
      </main>
    );
  }

  const scope = await resolveScopeProjectIds('event', id, undefined, db);
  const report = await buildProjectsReport(db as unknown as ReportDb, scope.campaignProjects, data.scope?.name || id);

  return (
    <FanmassDashboardPage
      report={report}
      base={data}
      classicHref={`/report/${encodeURIComponent(id)}`}
      aiHref={`/interactive-report/event/${encodeURIComponent(id)}`}
    />
  );
}
