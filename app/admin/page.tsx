'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import AdminDashboard from '@/components/AdminDashboard';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import styles from './page.module.css';
import '../styles/admin.css';

type Hit = { id: string; href: string; reportHref?: string; name: string; detail?: string };
type Hits = {
  events: Hit[];
  partners: Hit[];
  organizations: Hit[];
  competitions: Hit[];
  hashtags: Hit[];
};
const PER_KIND = 8;

/* WHAT: Unified server-side search across events, partners, organizations/sponsors, competitions, and hashtags.
   HOW: Queries GET /api/admin/search so every entity type and its direct report link are searchable in one round-trip. */
async function searchAll(term: string, signal?: AbortSignal): Promise<Hits> {
  const q = encodeURIComponent(term);
  const res = await fetch(`/api/admin/search?q=${q}&limit=${PER_KIND}`, { signal });
  if (!res.ok) {
    throw new Error(`Search failed (${res.status})`);
  }
  const data = await res.json();
  return {
    events: data?.events ?? [],
    partners: data?.partners ?? [],
    organizations: data?.organizations ?? [],
    competitions: data?.competitions ?? [],
    hashtags: data?.hashtags ?? [],
  };
}

/* What: Main admin dashboard page
   Why: Entry point to admin area with navigation cards
   
   Design:
   - Uses centralized AdminHero component for consistent header across all admin pages
   - Uses AdminDashboard component with ColoredCard for navigation grid
   - No custom styling - pure component reuse */

export default function AdminPage() {
  const { user, loading } = useAdminAuth();
  const [term, setTerm] = useState('');
  const [hits, setHits] = useState<Hits | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  useEffect(() => {
    const t = term.trim();
    if (t.length < 2) {
      setHits(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    let current = true;
    setSearching(true);
    setSearchError(null);
    const timer = setTimeout(() => {
      searchAll(t, controller.signal)
        .then((h) => {
          if (current) {
            setHits(h);
            setSearching(false);
          }
        })
        .catch((err) => {
          if (current && err?.name !== 'AbortError') {
            setSearchError('Search is temporarily unavailable. Please try again.');
            setSearching(false);
          }
        });
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  /* What: Loading state
     Why: Show feedback while checking authentication */
  /* WHAT: Loading state without inline styles
     WHY: Use utility classes from globals.css for consistent styling */
  if (loading) {
    return (
      <div className="loading-container">
        <div className="loading-card">
          <div className="text-4xl mb-4">📊</div>
          <div className="text-gray-600">Loading admin dashboard...</div>
        </div>
      </div>
    );
  }

  /* What: Redirect handled by middleware
     Why: Not authenticated users are redirected before reaching this component */
  if (!user) {
    return null;
  }

  /* What: Dashboard with AdminHero + navigation cards
     Why: Consistent with all other admin pages (filter, projects, design, etc.) */
  return (
    <>
      <UnifiedAdminHeroWithSearch
        title="Admin Workspace"
        subtitle={`Welcome back, ${user.name}. Use the operations, entities, reports, data, analytics, and system areas below.`}
        showSearch
        searchValue={term}
        onSearchChange={setTerm}
        searchPlaceholder="Search events, partners, organizations, sponsors, competitions, hashtags..."
      />
      {searching && (
        <p className={styles.status} role="status">
          Searching workspace…
        </p>
      )}
      {searchError && (
        <p className={styles.error} role="alert">
          {searchError}
        </p>
      )}
      {!searching && !searchError && hits && <SearchResults hits={hits} />}
      <AdminDashboard 
        user={user}
        permissions={{
          canManageUsers: true,
          canDelete: true,
          canRead: true,
          canWrite: true
        }}
      />
    </>
  );
}

function SearchResults({ hits }: { hits: Hits }) {
  const groups: [string, Hit[]][] = [
    ['Events', hits.events],
    ['Partners', hits.partners],
    ['Organizations & Sponsors', hits.organizations],
    ['Competitions', hits.competitions],
    ['Hashtags', hits.hashtags],
  ];
  if (groups.every(([, list]) => !list.length)) {
    return <p className={styles.empty} role="status">No matching events, partners, organizations, competitions, or hashtags found.</p>;
  }
  return (
    <div className={styles.results} role="region" aria-label="Search results">
      {groups.filter(([, list]) => list.length).map(([label, list]) => (
        <section key={label} className={styles.group}>
          <h2 className={styles.groupTitle}>{label}</h2>
          <ul className={styles.list}>
            {list.map((hit) => (
              <li key={`${label}-${hit.id}`} className={styles.hitRow}>
                <Link href={hit.href} className={styles.hit}>
                  <span className={styles.hitName}>{hit.name}</span>
                  {hit.detail && <span className={styles.detail}>{hit.detail}</span>}
                </Link>
                {hit.reportHref && (
                  <Link
                    href={hit.reportHref}
                    className={styles.reportLink}
                    title={`Open public report for ${hit.name}`}
                  >
                    Report →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
