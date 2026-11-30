'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import AdminDashboard from '@/components/AdminDashboard';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import styles from './page.module.css';
import '../styles/admin.css';

type Hit = { href: string; name: string; detail?: string };
type Hits = { events: Hit[]; partners: Hit[]; organizations: Hit[] };
const EMPTY: Hits = { events: [], partners: [], organizations: [] };
const PER_KIND = 8;

/* WHAT: One search across events, partners and organizations (client feedback, owner answer 575 B, 2026-11-30).
   HOW: Reuses the existing list APIs (projects ?q, partners ?search); organizations are few (one list call, filtered here).
   Each result opens the entity's own admin page. */
async function searchAll(term: string): Promise<Hits> {
  const q = encodeURIComponent(term);
  const [events, partners, orgs] = await Promise.all([
    fetch(`/api/projects?q=${q}&limit=${PER_KIND}`).then((r) => r.json()).catch(() => null),
    fetch(`/api/partners?search=${q}&limit=${PER_KIND}`).then((r) => r.json()).catch(() => null),
    fetch('/api/organizations').then((r) => r.json()).catch(() => null),
  ]);
  const lower = term.toLowerCase();
  return {
    events: (events?.projects ?? []).map((p: { _id: string; eventName: string; eventDate?: string }) => ({
      href: `/admin/events/${p._id}`, name: p.eventName, detail: p.eventDate?.slice(0, 10),
    })),
    partners: (partners?.partners ?? []).map((p: { _id: string; name: string }) => ({ href: `/admin/partners/${p._id}`, name: p.name })),
    organizations: (orgs?.organizations ?? [])
      .filter((o: { name: string }) => o.name?.toLowerCase().includes(lower))
      .slice(0, PER_KIND)
      .map((o: { _id: string; name: string }) => ({ href: `/admin/organizations/${o._id}`, name: o.name })),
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

  useEffect(() => {
    const t = term.trim();
    if (t.length < 2) { setHits(null); return; }
    let current = true;
    const timer = setTimeout(() => searchAll(t).then((h) => { if (current) setHits(h); }), 250);
    return () => { current = false; clearTimeout(timer); };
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
        subtitle={`Welcome back, ${user.name}. Use the canonical operations, entities, reports, data, analytics, and system areas below.`}
        showSearch
        searchValue={term}
        onSearchChange={setTerm}
        searchPlaceholder="Search events, partners, organizations..."
      />
      {hits && <SearchResults hits={hits} />}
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
  const groups: [string, Hit[]][] = [['Events', hits.events], ['Partners', hits.partners], ['Organizations', hits.organizations]];
  if (groups.every(([, list]) => !list.length)) {
    return <p className={styles.empty} role="status">Nothing found.</p>;
  }
  return (
    <div className={styles.results} role="region" aria-label="Search results">
      {groups.filter(([, list]) => list.length).map(([label, list]) => (
        <section key={label} className={styles.group}>
          <h2 className={styles.groupTitle}>{label}</h2>
          <ul className={styles.list}>
            {list.map((hit) => (
              <li key={hit.href}>
                <Link href={hit.href} className={styles.hit}>
                  <span>{hit.name}</span>
                  {hit.detail && <span className={styles.detail}>{hit.detail}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
