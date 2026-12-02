import { notFound } from 'next/navigation';
import getDb from '@/lib/db';
import { gateScope } from '@/lib/pageAccess';
import { organizationReportAccessIds } from '@/lib/reportAccessIds';
import ServerPageGate from '@/components/ServerPageGate';
import OrganizationReportView from '../OrganizationReportView';

/**
 * Organization Report Page
 * WHAT: Public or password-protected aggregated report for V3 Organizations
 */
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
  // One gate over the organization's _id, slug and the URL id, and the variant (security-embargo issues 7 and 9):
  // the password is stored under the _id, so a link by slug was open before.
  const { ids } = await organizationReportAccessIds(await getDb(), id);
  const gate = await gateScope({ targets: [{ pageType: 'organization-report', baseIds: ids }], variant });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="organization-report" />;
  }

  return <OrganizationReportView id={id} variant={variant} />;
}
