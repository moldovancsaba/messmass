import { notFound, redirect } from 'next/navigation';
import { ObjectId } from 'mongodb';
import getDb from '@/lib/db';
import { gateScope } from '@/lib/pageAccess';
import { organizationReportAccessIds } from '@/lib/reportAccessIds';
import { reportMetadata } from '@/lib/reportMetadata';
import ServerPageGate from '@/components/ServerPageGate';
import OrganizationReportView from '../OrganizationReportView';

/**
 * Organization Report Page
 * WHAT: Public or password-protected aggregated report for V3 Organizations
 */
export async function generateMetadata({ params, searchParams }: { params: Promise<{ id: string }>; searchParams?: Promise<{ variant?: string }> }) {
  return reportMetadata('organization', (await params).id, (await searchParams)?.variant);
}

export default async function OrganizationReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ variant?: string }>;
}) {
  const { id } = await params;
  if (!id) notFound();

  const resolvedSearchParams = searchParams ? await searchParams : {};
  const variant = resolvedSearchParams.variant || null;
  const db = await getDb();

  // If this legacy organization was retired into a canonical Competition, redirect seamlessly
  const orgLookup = ObjectId.isValid(id)
    ? { $or: [{ _id: new ObjectId(id) }, { slug: id }] }
    : { slug: id };
  const orgDoc = await db.collection('organizations').findOne(orgLookup, {
    projection: { status: 1, migratedToCompetitionSlug: 1 },
  });
  if (orgDoc?.status === 'migrated' && typeof orgDoc.migratedToCompetitionSlug === 'string' && orgDoc.migratedToCompetitionSlug) {
    redirect(`/competition-report/${encodeURIComponent(orgDoc.migratedToCompetitionSlug)}`);
  }

  // One gate over the organization's _id, slug and the URL id, and the variant (security-embargo issues 7 and 9):
  // the password is stored under the _id, so a link by slug was open before.
  const { organization, ids } = await organizationReportAccessIds(db, id);
  const gate = await gateScope({ targets: [{ pageType: 'organization-report', baseIds: ids }], variant });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="organization-report" />;
  }

  if (!organization) notFound();

  return <OrganizationReportView id={id} variant={variant} />;
}
