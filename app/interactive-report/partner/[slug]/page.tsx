import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import config from '@/lib/config';
import clientPromise from '@/lib/mongodb';
import { resolvePartnerIdentifier } from '@/lib/partnerIdentifier';
import { gateScope } from '@/lib/pageAccess';
import { partnerAliasIds } from '@/lib/reportAccessIds';
import { matchesVariantEventFilter, type CompetitionFilter } from '@/lib/sportCompetitions';
import ServerPageGate from '@/components/ServerPageGate';
import { getScopedInteractiveReportData, resolveScopeProjectIds } from '@/lib/interactiveReportAggregator';
import { buildProjectsReport } from '@/lib/hashtagReport';
import { placeScopeFor } from '@/lib/hashtagReport/measured';
import type { ReportDb } from '@/lib/hashtagReport/measured';
import FanmassDashboardPage from '@/components/hashtagReport/FanmassDashboardPage';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import styles from '@/components/theme/interactive-report/interactive-report.module.css';

// Built from many events on the first request; the host default of 15 seconds is too short for it
export const maxDuration = 60;

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ report?: string; variant?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  return {
    title: `${slug} — Interactive Partner Analytics | Messmass`,
    description: `Consolidated fan engagement, visual intelligence, and opt-in metrics for ${slug}.`,
  };
}

export default async function PartnerInteractiveReportPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  if (!slug) notFound();

  const resolvedSearchParams = searchParams ? await searchParams : {};
  const client = await clientPromise;
  const db = client.db(config.dbName);
  const resolvedPartner = await resolvePartnerIdentifier(db as any, slug);
  const canonicalSlug = resolvedPartner?.canonicalSlug || slug;
  // One gate over every alias of the partner and the variant (security-embargo issue 9).
  const gate = await gateScope({
    targets: [{ pageType: 'partner-report', baseIds: partnerAliasIds(resolvedPartner?.partner ?? null, slug) }],
    variant: resolvedSearchParams.variant || null,
  });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="partner-report" />;
  }

  const data = await getScopedInteractiveReportData({
    type: 'partner',
    identifier: slug,
  });

  if (!data) notFound();

  if (resolvedSearchParams.report === 'classic') {
    return (
      <main className={styles.pageMain}>
        <InteractiveReportDashboard initialData={data} />
      </main>
    );
  }

  const scope = await resolveScopeProjectIds('partner', slug, undefined, db);

  // A variant link shows the variant's events, as the organization page does (security-embargo issue 9: the
  // variant was gated by its own password but its event filter was never applied here).
  let targetProjects = scope.campaignProjects;
  let scopedBase = data;
  let variantFiltered = false;
  if (resolvedSearchParams.variant && resolvedPartner?.partner?._id) {
    const variantDoc = await db.collection('report_variants').findOne({
      ownerType: 'partner',
      ownerId: String(resolvedPartner.partner._id),
      slug: resolvedSearchParams.variant,
    });
    if (variantDoc?.eventFilter) {
      const evFilter = variantDoc.eventFilter as CompetitionFilter;
      variantFiltered = true;
      targetProjects = scope.campaignProjects.filter((p) => matchesVariantEventFilter(p, evFilter));
      const allowedIds = new Set(targetProjects.map((p) => String(p._id)));
      const allowedNames = new Set(targetProjects.map((p) => String(p.eventName || '').toLowerCase().trim()));
      scopedBase = {
        ...data,
        matches: data.matches.filter((m) => allowedIds.has(m.id) || allowedNames.has((m.matchName || '').toLowerCase().trim())),
      };
    }
  }
  // The photos placed at the partner's place count here as in the overview, unless a variant picked a subset of events.
  const placeScope = variantFiltered ? undefined : placeScopeFor('partner', { partnerId: scope.partner?._id }, 'all');
  const report = await buildProjectsReport(db as unknown as ReportDb, targetProjects, data.partner?.name || slug, placeScope);

  const variantQs = resolvedSearchParams.variant ? `?variant=${encodeURIComponent(resolvedSearchParams.variant)}` : '';
  return (
    <FanmassDashboardPage
      report={report}
      base={scopedBase}
      classicHref={`/partner-report/${encodeURIComponent(slug)}${variantQs}`}
      aiHref={`/interactive-report/partner/${encodeURIComponent(slug)}${variantQs}`}
    />
  );
}
