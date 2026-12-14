'use client';

import { use } from 'react';
import ReportsWorkspace, { type OwnerConfig } from '@/components/reports/ReportsWorkspace';

const COMPETITION_CONFIG: OwnerConfig = {
  ownerType: 'competition',
  eyebrow: 'Competition & Edition Reports',
  pageType: 'competition-report',
  loadOwner: async (id: string) => {
    const res = await fetch(`/api/competitions/report/${encodeURIComponent(id)}`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.success) return { name: id, publicSlug: id };
    return {
      name: data.competition?.name || id,
      publicSlug: data.competition?.slug || id,
    };
  },
  reportHref: (publicSlug: string, slug?: string) =>
    slug && slug !== 'default'
      ? `/competition-report/${encodeURIComponent(publicSlug)}?variant=${encodeURIComponent(slug)}`
      : `/competition-report/${encodeURIComponent(publicSlug)}`,
  interactiveReportHref: (publicSlug: string, slug?: string) =>
    slug && slug !== 'default'
      ? `/interactive-report/competition/${encodeURIComponent(publicSlug)}?variant=${encodeURIComponent(slug)}`
      : `/interactive-report/competition/${encodeURIComponent(publicSlug)}`,
};

export default function CompetitionReportsWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <ReportsWorkspace id={id} config={COMPETITION_CONFIG} />;
}
