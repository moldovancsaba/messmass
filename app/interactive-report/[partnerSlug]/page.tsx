import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getInteractiveReportData, isSzrtScopeIdentifier } from '@/lib/interactiveReportAggregator';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import styles from '@/components/theme/interactive-report/interactive-report.module.css';
import ServerPageGate from '@/components/ServerPageGate';
import { interactiveScopeGate } from '@/lib/interactiveReportAccess';
import { getDb } from '@/lib/db';
import { info as logInfo } from '@/lib/logger';
import type { PageType } from '@/lib/pagePassword';

// Built from many events on the first request; the host default of 15 seconds is too short for it
export const maxDuration = 60;

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ partnerSlug: string }>;
  searchParams: Promise<{ report?: string }>;
}

// The one SZRT alias list lives next to isSzrtScopeIdentifier (SZRT_HASHTAG_ALIASES, security-embargo issue 10).
const isSzrtSlug = (slug: string) => isSzrtScopeIdentifier(decodeURIComponent(slug));

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { partnerSlug } = await params;
  const isSzrt = isSzrtSlug(partnerSlug);

  const title = isSzrt
    ? 'Szerencsejáték Zrt. — Interactive Analytics Dashboard | Messmass'
    : 'Interactive Partner Report | Messmass';

  return {
    title,
    description: 'Real-time interactive fan engagement and marketing opt-in analytics across national sports activations.',
  };
}

export default async function InteractiveReportPage({ params, searchParams }: PageProps) {
  const { partnerSlug } = await params;
  if (!partnerSlug) {
    notFound();
  }
  // The SZRT campaign's report is the automatic hashtag report (owner 2026-11-14); the previous one, partly typed in
  // by hand, stays at `?report=classic`. Both are served only by the hashtag page, behind the campaign hashtag's
  // password (security-embargo issue 10): this page never renders an SZRT scope itself.
  if (isSzrtSlug(partnerSlug)) {
    const classic = (await searchParams).report === 'classic';
    redirect(`/report/hashtag/tippmixreport2026${classic ? '?report=classic' : ''}`);
  }

  // WHAT: The page password of the report this slug resolves to, before any data is read (messmass issue 582).
  // WHY: This page rendered any scope (event-, hashtag-, filter-, organization-, partner slugs) with no gate, an
  //     ungated copy of every protected interactive report. For one release it is gated like its feed; then it
  //     redirects to the typed /report/... routes.
  const gate = await interactiveScopeGate(await getDb(), decodeURIComponent(partnerSlug));
  if (!gate.allowed) {
    if ('invalid' in gate) notFound();
    return <ServerPageGate pageId={gate.prompt.pageId} pageType={gate.prompt.pageType as PageType} />;
  }
  logInfo('interactive_report.catchall_hit', { context: 'interactive-report', type: gate.scopeType, subpage: 'root' });

  const data = await getInteractiveReportData(partnerSlug);
  if (!data) {
    notFound();
  }

  return (
    <main className={styles.pageMain}>
      <InteractiveReportDashboard initialData={data} />
    </main>
  );
}
