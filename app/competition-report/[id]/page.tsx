import getDb from '@/lib/db';
import { gateScope } from '@/lib/pageAccess';
import { competitionReportAccessIds } from '@/lib/reportAccessIds';
import ServerPageGate from '@/components/ServerPageGate';
import CompetitionReportView from '../CompetitionReportView';

export const dynamic = 'force-dynamic';

export default async function CompetitionReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ variant?: string; edition?: string }>;
}) {
  const { id } = await params;
  const { variant, edition } = await searchParams;

  const { ids } = await competitionReportAccessIds(await getDb(), decodeURIComponent(id));
  const gate = await gateScope({
    targets: [{ pageType: 'competition-report', baseIds: ids }],
    variant,
  });

  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="competition-report" />;
  }

  return <CompetitionReportView id={id} variant={variant || null} edition={edition || null} />;
}
