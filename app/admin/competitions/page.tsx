'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import MaterialIcon from '@/components/MaterialIcon';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';

interface CompetitionSummary {
  _id: string;
  slug: string;
  name: string;
  sport?: string | null;
  division?: string | null;
  format?: string | null;
  tierLabel?: string | null;
  sponsorTitle?: string | null;
  emoji?: string | null;
  eventCount: number;
  availableEditions: string[];
}

export default function AdminCompetitionsPage() {
  const { user, loading: authLoading } = useAdminAuth();
  const router = useRouter();
  const [competitions, setCompetitions] = useState<CompetitionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/admin/login');
      return;
    }
    if (!user) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetch('/api/admin/competitions', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (!data?.success) {
          throw new Error(data?.error || 'Failed to load competitions');
        }
        setCompetitions(Array.isArray(data.competitions) ? data.competitions : []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load competitions');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, router, user]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return competitions;
    return competitions.filter((c) =>
      [c.name, c.slug, c.sport, c.division, c.tierLabel, c.sponsorTitle]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [competitions, search]);

  if (authLoading || loading) {
    return <div className={formStyles.loadingState}>Loading competitions…</div>;
  }

  if (!user) return null;

  return (
    <div className={formStyles.hubContainer}>
      <UnifiedAdminHeroWithSearch
        title="Competitions & Editions"
        subtitle="Browse leagues, cups, and tournament series. Open each competition workspace to manage yearly edition reports and page passwords."
        showSearch
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search competitions by name, sport, division, or sponsor title..."
      />

      {error && <div className={formStyles.errorState}>{error}</div>}

      <div className={formStyles.card}>
        <div className={formStyles.cardHeader}>
          <h2 className={formStyles.cardTitle}>
            <MaterialIcon name="emoji_events" />
            <span>Competitions ({filtered.length})</span>
          </h2>
        </div>

        {filtered.length === 0 ? (
          <div className={formStyles.emptyState}>No competitions match your search.</div>
        ) : (
          <div className={formStyles.tableWrap}>
            <table className={formStyles.table}>
              <thead>
                <tr>
                  <th className={formStyles.th}>Competition</th>
                  <th className={formStyles.th}>Sport / Division</th>
                  <th className={formStyles.th}>Editions</th>
                  <th className={formStyles.th}>Events</th>
                  <th className={formStyles.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((comp) => (
                  <tr key={comp._id}>
                    <td className={formStyles.td}>
                      <Link href={`/admin/competitions/${comp._id}`} className={formStyles.rowLink}>
                        {comp.emoji ? `${comp.emoji} ` : ''}
                        {comp.name}
                      </Link>
                    </td>
                    <td className={formStyles.td}>
                      {[comp.sport, comp.division].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className={formStyles.td}>
                      {comp.availableEditions.length > 0
                        ? comp.availableEditions.join(', ')
                        : 'All-Time'}
                    </td>
                    <td className={formStyles.td}>{comp.eventCount.toLocaleString()}</td>
                    <td className={formStyles.td}>
                      <div className={formStyles.inlineActions}>
                        <Link href={`/admin/competitions/${comp._id}`} className={formStyles.rowLink}>
                          Workspace
                        </Link>
                        <Link href={`/admin/competitions/${comp._id}/reports`} className={formStyles.rowLink}>
                          Reports &amp; Variants
                        </Link>
                        <Link
                          href={`/competition-report/${encodeURIComponent(comp.slug)}`}
                          className={formStyles.rowLink}
                        >
                          Public Report
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
