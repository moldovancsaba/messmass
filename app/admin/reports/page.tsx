'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import ColoredCard from '@/components/ColoredCard';
import MaterialIcon from '@/components/MaterialIcon';
import ReportingWorkspaceNav from '@/components/ReportingWorkspaceNav';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import SharePopup from '@/components/SharePopup';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { getReportingWorkspaceItems } from '@/lib/adminNavigation';
import { canAccessMenuItem } from '@/lib/permissions';
import type { ReportDirectoryEntry } from '@/app/api/admin/reports-directory/route';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';
import styles from './page.module.css';

const SCOPE_FILTERS = [
  { key: 'all', label: 'All Scopes' },
  { key: 'organization', label: 'Organizations & Sponsors' },
  { key: 'competition', label: 'Competitions' },
  { key: 'partner', label: 'Partners' },
  { key: 'event', label: 'Events' },
  { key: 'global', label: 'Global' },
] as const;

const SCOPE_LABELS: Record<ReportDirectoryEntry['scope'], string> = {
  global: 'Global',
  organization: 'Organization',
  competition: 'Competition',
  partner: 'Partner',
  event: 'Event',
};

export default function ReportingHomePage() {
  const { user, loading } = useAdminAuth();
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<string>('all');
  const [entries, setEntries] = useState<ReportDirectoryEntry[]>([]);
  const [loadingDir, setLoadingDir] = useState(true);
  const [shareEntry, setShareEntry] = useState<ReportDirectoryEntry | null>(null);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    let active = true;
    setLoadingDir(true);
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ scope, limit: '20' });
      if (search.trim()) qs.set('q', search.trim());
      fetch(`/api/admin/reports-directory?${qs.toString()}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data) => {
          if (active && data?.success) {
            setEntries(Array.isArray(data.entries) ? data.entries : []);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingDir(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [scope, search, user]);

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loading-card">
          <div className="text-4xl mb-4">🧩</div>
          <div className="text-gray-600">Loading reporting hub...</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const reportingItems = getReportingWorkspaceItems().filter((item) =>
    canAccessMenuItem(user.role, item.label)
  );

  return (
    <div className="page-container">
      <UnifiedAdminHeroWithSearch
        title="Reports Hub &amp; Studio"
        subtitle="Open any live Classic Report or Fanmass AI Report in one place, manage passwords and variants, or configure report templates below."
        backLink="/admin"
        showSearch
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search live reports by event, partner, organization, sponsor, or competition..."
      />

      <ReportingWorkspaceNav />

      <div className={formStyles.card}>
        <div className={formStyles.cardHeader}>
          <h2 className={formStyles.cardTitle}>
            <MaterialIcon name="assessment" />
            <span>Live Reports Directory ({entries.length})</span>
          </h2>
          <div className={formStyles.inlineActions}>
            {SCOPE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setScope(f.key)}
                className={scope === f.key ? formStyles.actionLinkPrimary : formStyles.actionLinkSecondary}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loadingDir ? (
          <div className={formStyles.emptyState}>Loading live reports…</div>
        ) : entries.length === 0 ? (
          <div className={formStyles.emptyState}>No reports match your search.</div>
        ) : (
          <div className={formStyles.tableWrap}>
            <table className={formStyles.table}>
              <thead>
                <tr>
                  <th className={formStyles.th}>Entity</th>
                  <th className={formStyles.th}>Scope</th>
                  <th className={formStyles.th}>Details</th>
                  <th className={formStyles.th}>Open Report &amp; Sharing</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={`${entry.scope}-${entry.id}`}>
                    <td className={formStyles.td}>
                      <Link href={entry.workspaceHref} className={formStyles.rowLink}>
                        {entry.name}
                      </Link>
                    </td>
                    <td className={formStyles.td} data-label="Scope">
                      <span className={formStyles.pill}>{SCOPE_LABELS[entry.scope]}</span>
                    </td>
                    <td className={formStyles.td} data-label="Details">{entry.subtitle}</td>
                    <td className={formStyles.td}>
                      <div className={formStyles.inlineActions}>
                        {entry.classicHref && (
                          <Link href={entry.classicHref} className={formStyles.rowLink}>
                            Classic Report
                          </Link>
                        )}
                        {entry.aiHref && (
                          <Link href={entry.aiHref} className={formStyles.rowLink}>
                            AI Report
                          </Link>
                        )}
                        {entry.variantsHref && (
                          <Link href={entry.variantsHref} className={formStyles.rowLink}>
                            Variants
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => setShareEntry(entry)}
                          className={formStyles.rowLink}
                        >
                          Password &amp; Share
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <h2 className={formStyles.cardTitle}>
        <MaterialIcon name="dashboard_customize" />
        <span>Report Studio &amp; Configuration</span>
      </h2>

      <div className={styles.grid}>
        {reportingItems.map((item) => (
          <Link key={item.path} href={item.path} className={styles.cardLink}>
            <ColoredCard accentColor={item.accentColor} hoverable={true}>
              <div className={styles.cardContent}>
                <div className={styles.cardIcon}>
                  <MaterialIcon name={item.icon} variant={item.iconVariant || 'outlined'} style={{ fontSize: '2rem' }} />
                </div>
                <div className={styles.cardBody}>
                  <p className={styles.cardMeta}>Report Studio</p>
                  <h3 className={styles.cardTitle}>{item.label}</h3>
                  <p className={styles.cardDescription}>{item.description}</p>
                </div>
              </div>
            </ColoredCard>
          </Link>
        ))}
      </div>

      {shareEntry && (
        <SharePopup
          isOpen={Boolean(shareEntry)}
          onClose={() => setShareEntry(null)}
          pageId={shareEntry.pageId}
          pageType={shareEntry.pageType}
          customTitle={`${shareEntry.name} — Report Sharing`}
        />
      )}
    </div>
  );
}
