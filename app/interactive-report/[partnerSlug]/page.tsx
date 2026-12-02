import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { getInteractiveReportData, isSzrtScopeIdentifier } from '@/lib/interactiveReportAggregator';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import styles from '@/components/theme/interactive-report/interactive-report.module.css';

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
