'use client';

import { DIVISION_LABELS, SPORT_LABELS } from '@/components/admin/EventHierarchyPicker';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { apiPost } from '@/lib/apiClient';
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
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSport, setNewSport] = useState('handball');
  const [newDivision, setNewDivision] = useState('men');
  const [newFormat, setNewFormat] = useState('league');

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await apiPost('/api/admin/competitions', {
        name: newName.trim(),
        sport: newSport,
        division: newDivision,
        format: newFormat,
      });
      if (!res.success || !res.competition?._id) {
        throw new Error(res.error || 'Failed to create competition');
      }
      router.push(`/admin/competitions/${res.competition._id}/edit`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create competition');
    } finally {
      setCreating(false);
    }
  };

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
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className={formStyles.actionLinkPrimary}
          >
            <MaterialIcon name={showCreate ? 'close' : 'add'} />
            <span>{showCreate ? 'Cancel' : 'New Competition'}</span>
          </button>
        </div>

        {showCreate && (
          <div className={formStyles.gridThree}>
            <div className={formStyles.fieldGroup}>
              <label className={formStyles.label}>Competition Name</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. EHF Champions League Men"
                className={formStyles.input}
              />
            </div>
            <div className={formStyles.fieldGroup}>
              <label className={formStyles.label}>Sport &amp; Division</label>
              <div className={formStyles.inlineActions}>
                <select value={newSport} onChange={(e) => setNewSport(e.target.value)} className={formStyles.select}>
                  <option value="football">Football</option>
                  <option value="handball">Handball</option>
                  <option value="basketball">Basketball</option>
                  <option value="ice_hockey">Ice Hockey</option>
                  <option value="volleyball">Volleyball</option>
                  <option value="aquatics">Aquatics</option>
                  <option value="motorsport">Motorsport</option>
                  <option value="other">Other</option>
                </select>
                <select value={newDivision} onChange={(e) => setNewDivision(e.target.value)} className={formStyles.select}>
                  <option value="men">Men</option>
                  <option value="women">Women</option>
                  <option value="mixed">Mixed</option>
                  <option value="youth_u21">U21</option>
                  <option value="youth_u20">U20</option>
                </select>
                <select value={newFormat} onChange={(e) => setNewFormat(e.target.value)} className={formStyles.select}>
                  <option value="league">League</option>
                  <option value="cup">Cup</option>
                  <option value="tournament">Tournament</option>
                  <option value="qualifier">Qualifier</option>
                </select>
              </div>
            </div>
            <div className={formStyles.fieldGroup}>
              <span className={formStyles.label}>Action</span>
              <button
                type="button"
                disabled={creating || !newName.trim()}
                onClick={handleCreate}
                className={formStyles.actionLinkPrimary}
              >
                {creating ? 'Creating…' : 'Create & Configure'}
              </button>
            </div>
          </div>
        )}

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
                    <td className={formStyles.td} data-label="Sport / Division">
                      {[comp.sport && (SPORT_LABELS[comp.sport] ?? comp.sport), comp.division && (DIVISION_LABELS[comp.division] ?? comp.division)].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className={formStyles.td} data-label="Editions">
                      {comp.availableEditions.length > 0
                        ? comp.availableEditions.join(', ')
                        : 'All-Time'}
                    </td>
                    <td className={formStyles.td} data-label="Events">{comp.eventCount.toLocaleString()}</td>
                    <td className={formStyles.td}>
                      <div className={formStyles.inlineActions}>
                        <Link href={`/admin/competitions/${comp._id}`} className={formStyles.rowLink}>
                          Workspace
                        </Link>
                        <Link href={`/admin/competitions/${comp._id}/edit`} className={formStyles.rowLink}>
                          Edit
                        </Link>
                        <Link href={`/admin/competitions/${comp._id}/reports`} className={formStyles.rowLink}>
                          Reports &amp; Variants
                        </Link>
                        <Link
                          href={`/competition-report/${encodeURIComponent(comp.slug)}`}
                          className={formStyles.rowLink}
                        >
                          Classic Report
                        </Link>
                        <Link
                          href={`/interactive-report/competition/${encodeURIComponent(comp.slug)}`}
                          className={formStyles.rowLink}
                        >
                          AI Report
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
