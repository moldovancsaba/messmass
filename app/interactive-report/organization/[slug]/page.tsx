import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { ObjectId } from 'mongodb';
import config from '@/lib/config';
import clientPromise from '@/lib/mongodb';
import { getScopedInteractiveReportData, resolveScopeProjectIds } from '@/lib/interactiveReportAggregator';
import { buildProjectsReport } from '@/lib/hashtagReport';
import { placeScopeFor } from '@/lib/hashtagReport/measured';
import type { ReportDb } from '@/lib/hashtagReport/measured';
import { matchesVariantEventFilter, type CompetitionFilter } from '@/lib/sportCompetitions';
import FanmassDashboardPage from '@/components/hashtagReport/FanmassDashboardPage';
import InteractiveReportDashboard from '@/components/theme/interactive-report/InteractiveReportDashboard';
import ServerPageGate from '@/components/ServerPageGate';
import { gateScope } from '@/lib/pageAccess';
import { organizationReportAccessIds } from '@/lib/reportAccessIds';
import styles from '@/components/theme/interactive-report/interactive-report.module.css';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ report?: string; variant?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug);
  return {
    title: `Organization Report (${decoded}) — Interactive Analytics Dashboard | Messmass`,
    description: `Consolidated fan engagement, partner breakdown, and activation metrics for organization ${decoded}.`,
  };
}

export default async function OrganizationInteractiveReportPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  if (!slug) notFound();

  const decoded = decodeURIComponent(slug);
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const dbClient = (await clientPromise).db(config.dbName);

  // If this legacy organization was retired into a canonical Competition, redirect seamlessly
  const orgLookup = ObjectId.isValid(decoded)
    ? { $or: [{ _id: new ObjectId(decoded) }, { slug: decoded }] }
    : { slug: decoded };
  const migratedOrg = await dbClient.collection('organizations').findOne(orgLookup, {
    projection: { status: 1, migratedToCompetitionSlug: 1 },
  });
  if (migratedOrg?.status === 'migrated' && typeof migratedOrg.migratedToCompetitionSlug === 'string' && migratedOrg.migratedToCompetitionSlug) {
    redirect(`/interactive-report/competition/${encodeURIComponent(migratedOrg.migratedToCompetitionSlug)}`);
  }

  // One gate over the organization's _id, slug and URL id, and the variant (security-embargo issue 9).
  const { ids } = await organizationReportAccessIds(dbClient as never, decoded);
  const gate = await gateScope({
    targets: [{ pageType: 'organization-report', baseIds: ids }],
    variant: resolvedSearchParams.variant || null,
  });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="organization-report" />;
  }

  const data = await getScopedInteractiveReportData({
    type: 'organization',
    identifier: decoded,
  });

  if (!data) notFound();

  if (resolvedSearchParams.report === 'classic') {
    return (
      <main className={styles.pageMain}>
        <InteractiveReportDashboard initialData={data} />
      </main>
    );
  }

  const client = await clientPromise;
  const db = client.db(config.dbName);
  const scope = await resolveScopeProjectIds('organization', decoded, undefined, db);

  let targetProjects = scope.campaignProjects;
  let scopedBase = data;
  let variantFiltered = false;
  if (resolvedSearchParams.variant) {
    const variantDoc = await db.collection('report_variants').findOne({
      ownerType: 'organization',
      ownerId: scope.scopeHeader.id,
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
        scope: data.scope
          ? { ...data.scope, name: `${data.scope.name} — ${String(variantDoc.name)}` }
          : undefined,
        matches: data.matches.filter((m) => allowedIds.has(m.id) || allowedNames.has((m.matchName || '').toLowerCase().trim())),
      };
    }
  }

  // The photos placed at the organization's place count here as in the overview, unless a variant picked a subset of events.
  const placeScope = variantFiltered ? undefined : placeScopeFor('organization', { organizationId: scope.scopeHeader.id }, 'all');
  const report = await buildProjectsReport(db as unknown as ReportDb, targetProjects, scopedBase.scope?.name || decoded, placeScope);

  const variantQs = resolvedSearchParams.variant ? `?variant=${encodeURIComponent(resolvedSearchParams.variant)}` : '';
  return (
    <FanmassDashboardPage
      report={report}
      base={scopedBase}
      classicHref={`/organization-report/${encodeURIComponent(decoded)}${variantQs}`}
      aiHref={`/interactive-report/organization/${encodeURIComponent(decoded)}${variantQs}`}
    />
  );
}
