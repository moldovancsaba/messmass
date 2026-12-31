import { notFound, redirect } from 'next/navigation';
import getDb from '@/lib/db';
import { resolvePartnerIdentifier } from '@/lib/partnerIdentifier';
import { gateScope } from '@/lib/pageAccess';
import { partnerAliasIds } from '@/lib/reportAccessIds';
import { PartnerReportView } from '../PartnerReportView';
import { reportMetadata } from '@/lib/reportMetadata';
import ServerPageGate from '@/components/ServerPageGate';

/**
 * Partner Report Page — public /partner-report/[slug].
 * WHAT: Aggregated reports for partner organizations.
 * WHY: Partners need to see metrics across all their events.
 */
export async function generateMetadata({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<{ variant?: string }> }) {
  return reportMetadata('partner', (await params).slug, (await searchParams)?.variant);
}

export default async function PartnerReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ variant?: string }>;
}) {
  const { slug } = await params;
  const { variant } = await searchParams;
  const db = await getDb();
  const resolved = await resolvePartnerIdentifier(db as any, slug);
  const canonicalSlug = resolved?.canonicalSlug || slug;

  if (resolved?.canonicalSlug && resolved.canonicalSlug !== slug) {
    redirect(`/partner-report/${resolved.canonicalSlug}${variant ? `?variant=${encodeURIComponent(variant)}` : ''}`);
  }

  // WHAT: Enforce the partner report's page password before rendering anything.
  // WHY: F-001 — 63 partner reports have a password configured and none of them
  //     enforced it, in the browser or on the server. This is a server component,
  //     so the check happens before any partner data is fetched or streamed; there
  //     is no client gate to bypass because the data never leaves the server on the
  //     unauthorised path. A partner with no password configured is unaffected.
  //     One gate (security-embargo issue 9) over every alias of the partner and the variant,
  //     the same list its data feed /api/partners/report/[slug] checks.
  const gate = await gateScope({
    targets: [{ pageType: 'partner-report', baseIds: partnerAliasIds(resolved?.partner ?? null, canonicalSlug) }],
    variant: variant || null,
  });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="partner-report" />;
  }

  if (!resolved) notFound();

  return <PartnerReportView slug={canonicalSlug} variant={variant || null} />;
}
