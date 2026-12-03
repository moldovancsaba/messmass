// app/interactive-report/[partnerSlug]/map/page.tsx
// WHAT: The catch-all map page redirects (307) to the typed, gated report (messmass issue 582); it reads no data.
// WHY: It rendered any scope's venue map with no gate of its own. The map stays in the typed report's Territory tab.

import { redirectCatchall } from '../catchallRedirect';

export const dynamic = 'force-dynamic';

interface MapPageProps {
  params: Promise<{ partnerSlug: string }>;
  searchParams?: Promise<{ variant?: string }>;
}

// WHAT: Static metadata only (messmass issue 582): no scope name reaches the <title>.
export function generateMetadata() {
  return {
    title: 'Territory & Venues Map • {messmass}',
    description: 'Interactive venue and territory map.',
  };
}

export default async function InteractiveReportMapPage({ params, searchParams }: MapPageProps) {
  const { partnerSlug } = await params;
  redirectCatchall(partnerSlug, 'map', searchParams ? await searchParams : {});
}
