/* WHAT: Layout for stats pages with strict no-cache policy
 * WHY: Ensure browser always fetches fresh data on reload, never serves stale cached content
 * HOW: Set Cache-Control headers to disable all caching mechanisms */

import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import getDb from '@/lib/db';
import { gateScope } from '@/lib/pageAccess';
import { eventReportAccessIds } from '@/lib/reportAccessIds';
import { reportMetadata } from '@/lib/reportMetadata';
import ServerPageGate from '@/components/ServerPageGate';
import SeyuEventReport from './SeyuEventReport';
import { selectSeyuRevision, seyuReportData, type SeyuReportSource } from './seyuRevision';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function StatsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  // WHAT: Enforce the event report's page password before rendering anything.
  // WHY: /api/projects/stats/[slug] has refused unauthorised callers since the
  //     F-001 fix, but this page never had a prompt, so a guest with the shared
  //     link and the password had nowhere to enter it. Same gate as
  //     app/partner-report/[slug]/page.tsx; admins bypass like the API does.
  //     Every alias of the event (viewSlug, _id, the slug in the URL) is checked through
  //     the one gate, gateScope (security-embargo issue 9).
  const { slug } = await params;
  const db = await getDb();
  const { project, ids } = await eventReportAccessIds(db, decodeURIComponent(slug));
  const gate = await gateScope({ targets: [{ pageType: 'event-report', baseIds: ids }] });
  if (!gate.allowed) {
    return <ServerPageGate pageId={gate.prompt.pageId} pageType="event-report" />;
  }

  if (!project) notFound(); // a real 404, not a page that says so with status 200

  const revision = project && selectSeyuRevision(String(project._id));
  if (project && revision) {
    const record = await db.collection<SeyuReportSource>('projects').findOne({ _id: project._id }, {
      projection: {
        eventName: 1, eventDate: 1, reportTemplateId: 1, unverifiedStats: 1, shareAiReport: 1,
        'stats.approvedImages': 1, 'stats.rejectedImages': 1, 'stats.screenTime': 1,
        'stats.ventQr': 1, 'stats.countriesReached': 1,
      },
    });
    const data = record && seyuReportData(record, revision.template);
    if (data) return (
      <SeyuEventReport
        data={data}
        revision={revision.tag}
        aiHref={record?.shareAiReport === true ? `/interactive-report/event/${encodeURIComponent(slug)}` : undefined}
      />
    );
  }

  /* WHAT: Force Next.js to set no-cache headers on every request
   * WHY: Prevents browser from caching stats pages, ensuring real-time data visibility */
  const headersList = await headers();
  
  return <>{children}</>;
}

/* WHAT: Metadata configuration for stats pages
 * WHY: Set HTTP headers to prevent all forms of caching */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return reportMetadata('event', (await params).slug);
}
