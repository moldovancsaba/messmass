// app/interactive-report/[partnerSlug]/map/page.tsx
// Dedicated venue and territory map page for one report scope

import { notFound } from 'next/navigation';
import { getInteractiveReportData } from '@/lib/interactiveReportAggregator';
import ServerPageGate from '@/components/ServerPageGate';
import { interactiveScopeGate } from '@/lib/interactiveReportAccess';
import { getDb } from '@/lib/db';
import { info as logInfo } from '@/lib/logger';
import type { PageType } from '@/lib/pagePassword';
import TerritoryMapCanvas from '@/components/theme/interactive-report/TerritoryMapCanvas';
import { getReportSlug } from '@/components/theme/interactive-report/reportSlug';

// Built from many events on the first request; the host default of 15 seconds is too short for it
export const maxDuration = 60;

export const dynamic = 'force-dynamic';

interface MapPageProps {
  params: Promise<{ partnerSlug: string }>;
}

// WHAT: Static metadata only (messmass issue 582).
// WHY: generateMetadata loaded the report to put its scope name in the title, before and without any page gate, so
//     the name of a protected report reached anyone through the <title>.
export function generateMetadata() {
  return {
    title: 'Territory & Venues Map • {messmass}',
    description: 'Interactive venue and territory map.',
  };
}

export default async function InteractiveReportMapPage({ params }: MapPageProps) {
  const { partnerSlug } = await params;

  if (!partnerSlug) {
    notFound();
  }

  // The page password of the report this slug resolves to, before any data is read (messmass issue 582).
  const gate = await interactiveScopeGate(await getDb(), decodeURIComponent(partnerSlug));
  if (!gate.allowed) {
    if ('invalid' in gate) notFound();
    return <ServerPageGate pageId={gate.prompt.pageId} pageType={gate.prompt.pageType as PageType} />;
  }
  logInfo('interactive_report.catchall_hit', { context: 'interactive-report', type: gate.scopeType, subpage: 'map' });

  const data = await getInteractiveReportData(partnerSlug);
  if (!data) {
    notFound();
  }

  return (
    <TerritoryMapCanvas
      matches={data.matches || []}
      vision={data.vision}
      // Links built from this slug must address the scope the report was resolved for
      // (hashtag scopes need their hashtag- prefix; a bare hashtag reads as a partner)
      partnerSlug={getReportSlug(data) ?? undefined}
      partnerName={data.partner?.name || data.scope?.name || undefined}
      scope={data.scope}
    />
  );
}
