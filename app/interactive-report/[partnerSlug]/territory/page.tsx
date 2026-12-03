// app/interactive-report/[partnerSlug]/territory/page.tsx
// Alias of the catch-all map page: redirects (307) to the typed, gated report (messmass issue 582).

import { redirectCatchall } from '../catchallRedirect';
import { generateMetadata } from '../map/page';

export const dynamic = 'force-dynamic';

export { generateMetadata };

export default async function InteractiveReportTerritoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ partnerSlug: string }>;
  searchParams?: Promise<{ variant?: string }>;
}) {
  const { partnerSlug } = await params;
  redirectCatchall(partnerSlug, 'territory', searchParams ? await searchParams : {});
}
