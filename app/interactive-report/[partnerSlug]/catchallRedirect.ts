// WHAT: The one redirect of the catch-all interactive pages (root, map, territory) to the typed, gated report
//     (messmass issue 582). Kept out of page.tsx because a page file may only export what Next.js expects.
import { notFound, redirect } from 'next/navigation';
import { info as logInfo } from '@/lib/logger';
import { typedReportPath, typedReportType } from '@/lib/reportPaths';

export function redirectCatchall(
  partnerSlug: string | undefined,
  subpage: 'root' | 'map' | 'territory',
  query: { report?: string; variant?: string } = {}
): never {
  let decoded = '';
  try {
    decoded = decodeURIComponent(partnerSlug || '').trim();
  } catch {
    decoded = (partnerSlug || '').trim();
  }
  if (!decoded) notFound();
  const type = typedReportType(decoded);
  logInfo('interactive_report.catchall_redirect', { context: 'interactive-report', type, subpage });
  // The root page always showed the classic dashboard, SZRT aliases only with ?report=classic; the map pages land on
  // the typed report's default view (its Territory tab holds the map).
  const classic = subpage === 'root' && (type !== 'hashtag' || query.report === 'classic');
  redirect(typedReportPath(decoded, { classic, variant: query.variant }));
}
