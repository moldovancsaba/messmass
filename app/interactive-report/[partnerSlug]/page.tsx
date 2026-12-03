import { Metadata } from 'next';
import { redirectCatchall } from './catchallRedirect';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ partnerSlug: string }>;
  searchParams: Promise<{ report?: string; variant?: string }>;
}

// WHAT: Static metadata only: this page reads no data (messmass issue 582).
export function generateMetadata(): Metadata {
  return {
    title: 'Interactive Report | Messmass',
    description: 'Real-time interactive fan engagement and marketing opt-in analytics across national sports activations.',
  };
}

/**
 * WHAT: The catch-all /interactive-report/<slug> redirects (307) to the typed, gated route (messmass issue 582).
 * WHY: It rendered any scope itself, a second entrance beside the typed routes; for one release (v12.8.3) it was
 *     gated, now it only redirects and the typed page applies the page password. Event, organization, filter and
 *     partner links keep the classic dashboard; hashtag links open the unified hashtag report; SZRT aliases go to the
 *     campaign hashtag (classic only when asked, security-embargo issue 10). The feed API stays (gated) for
 *     dashboards that still poll it. Mapping: lib/reportPaths.ts.
 */
export default async function InteractiveReportPage({ params, searchParams }: PageProps) {
  const { partnerSlug } = await params;
  redirectCatchall(partnerSlug, 'root', await searchParams);
}
