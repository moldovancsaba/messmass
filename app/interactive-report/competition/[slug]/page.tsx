import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import config from '@/lib/config';
import clientPromise from '@/lib/mongodb';
import {
  findCompetitionByIdentifier,
  resolveCompetitionReportScope,
} from '@/lib/competitionReport';
import { buildProjectsReport } from '@/lib/hashtagReport';
import type { ReportDb } from '@/lib/hashtagReport/measured';
import FanmassDashboardPage from '@/components/hashtagReport/FanmassDashboardPage';
import ServerPageGate from '@/components/ServerPageGate';
import { gateScope } from '@/lib/pageAccess';
import { competitionReportAccessIds } from '@/lib/reportAccessIds';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ edition?: string; variant?: string }>;
}

export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const sp = searchParams ? await searchParams : {};
  const decoded = decodeURIComponent(slug);
  const editionSuffix = sp.edition ? ` (${sp.edition})` : '';
  return {
    title: `Competition AI Report (${decoded}${editionSuffix}) | Messmass`,
    description: `Fanmass AI photo, brand/club exposure, and interactive analytics report for competition ${decoded}${editionSuffix}.`,
  };
}

export default async function CompetitionInteractiveReportPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  if (!slug) notFound();

  const decoded = decodeURIComponent(slug);
  const sp = searchParams ? await searchParams : {};
  const edition = sp.edition || null;
  const variant = sp.variant || null;

  const client = await clientPromise;
  const db = client.db(config.dbName);

  const { ids } = await competitionReportAccessIds(db as never, decoded);
  const gate = await gateScope({
    targets: [{ pageType: 'competition-report', baseIds: ids }],
    variant,
  });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="competition-report" />;
  }

  const competition = await findCompetitionByIdentifier(db, decoded);
  if (!competition) notFound();

  const scope = await resolveCompetitionReportScope(db, competition, edition);
  const label = edition ? `${competition.name} (${edition})` : competition.name;

  // Fetch full project docs for the matched scope IDs so buildProjectsReport has all stats & Fanmass fields
  const projectIds = scope.events.map((e) => e._id);
  const fullProjects = projectIds.length
    ? await db.collection('projects').find({ _id: { $in: projectIds } }).toArray()
    : [];

  const report = await buildProjectsReport(
    db as unknown as ReportDb,
    fullProjects as never,
    label
  );

  const canonicalSlug = competition.slug || String(competition._id);
  const qs = new URLSearchParams();
  if (edition) qs.set('edition', edition);
  if (variant) qs.set('variant', variant);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';

  return (
    <FanmassDashboardPage
      report={report}
      base={null}
      classicHref={`/competition-report/${encodeURIComponent(canonicalSlug)}${suffix}`}
      aiHref={`/interactive-report/competition/${encodeURIComponent(canonicalSlug)}${suffix}`}
    />
  );
}
