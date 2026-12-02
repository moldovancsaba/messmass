import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import config from '@/lib/config';
import clientPromise from '@/lib/mongodb';
import { gateScope } from '@/lib/pageAccess';
import { info as logInfo } from '@/lib/logger';
import { getScopedInteractiveReportData, hashtagGateIds, isSzrtScopeIdentifier } from '@/lib/interactiveReportAggregator';
import { buildHashtagReport } from '@/lib/hashtagReport';
import type { ReportDb } from '@/lib/hashtagReport/measured';
import FanmassDashboardPage from '@/components/hashtagReport/FanmassDashboardPage';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import ServerPageGate from '@/components/ServerPageGate';
import styles from '@/components/theme/interactive-report/interactive-report.module.css';

// Built from many events on the first request; the host default of 15 seconds is too short for it
export const maxDuration = 60;

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ hashtag: string }>;
  searchParams: Promise<{ report?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { hashtag } = await params;
  return {
    title: `#${hashtag} — Hashtag report | Messmass`,
    description: `What Fanmass and Camera measured across the events of #${hashtag}, and what Messmass calculates from it.`,
  };
}

export default async function HashtagInteractiveReportPage({ params, searchParams }: PageProps) {
  const hashtag = decodeURIComponent((await params).hashtag || '').trim().replace(/^#/, '');
  if (!hashtag) notFound();

  // Public unless the hashtag has a page password, like every other hashtag report: one gate (security-embargo
  // issue 9) over the hashtag's ids (every SZRT alias for the campaign). This page cannot show a variant, so only
  // the base is gated. The gate comes first: the SZRT classic view below used to be served before it
  // (security-embargo issue 10).
  const gate = await gateScope({ targets: [{ pageType: 'hashtag', baseIds: hashtagGateIds(hashtag) }] });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="hashtag" />;
  }

  // Every hashtag, the SZRT campaign included, gets the unified report: Fanmass data and Messmass calculations only
  // (owner 2026-11-14). The previous SZRT report, partly typed in by hand, stays reachable at `?report=classic`
  // behind the same gate, until decision 628 retires it.
  if (isSzrtScopeIdentifier(hashtag) && (await searchParams).report === 'classic') {
    logInfo('szrt_classic.served', { context: 'interactive-report', via: gate.via });
    const data = await getScopedInteractiveReportData({ type: 'hashtag', identifier: hashtag });
    if (!data) notFound();
    return (
      <main className={styles.pageMain}>
        <InteractiveReportDashboard initialData={data} />
      </main>
    );
  }

  const client = await clientPromise;
  // The Fanmass report in the interactive dashboard: the scope's header and published vision, the measured figures
  const [report, base] = await Promise.all([
    buildHashtagReport(client.db(config.dbName) as unknown as ReportDb, hashtag),
    getScopedInteractiveReportData({ type: 'hashtag', identifier: hashtag }).catch(() => null),
  ]);
  return <FanmassDashboardPage report={report} base={base} />;
}
