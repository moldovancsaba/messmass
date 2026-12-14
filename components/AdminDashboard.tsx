'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AdminUser } from '@/lib/auth';
import ColoredCard from './ColoredCard';
import MaterialIcon from './MaterialIcon';
import { getAdminWorkspaceSections } from '@/lib/adminNavigation';
import { canAccessMenuItem } from '@/lib/permissions';
import styles from './AdminDashboard.module.css';

/* What: Admin dashboard navigation component
   Why: Provides quick access to all admin sections
   
   Design:
   - Uses centralized ColoredCard component for consistency
   - All styling controlled via ColoredCard (maintainable in one place)
   - Color-coded accent bars via accentColor prop
   - No custom CSS modules - pure component reuse */

interface AdminDashboardProps {
  user: AdminUser;
  permissions: {
    canManageUsers: boolean;
    canDelete: boolean;
    canRead: boolean;
    canWrite: boolean;
  };
}

interface RecentEventRow {
  _id: string;
  eventName: string;
  eventDate?: string;
  viewSlug?: string;
}

export default function AdminDashboard({ user, permissions }: AdminDashboardProps) {
  const [recentEvents, setRecentEvents] = useState<RecentEventRow[]>([]);
  const [pendingProofCount, setPendingProofCount] = useState<number | null>(null);
  const [workerLabel, setWorkerLabel] = useState<string>('Checking…');

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/projects?limit=5&sortField=eventDate&sortOrder=desc', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/admin/fanmass-evidence?status=needs_review&limit=1', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/api/integrations/fanmass/worker-status', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([projRes, proofRes, workerRes]) => {
      if (!active) return;
      if (Array.isArray(projRes?.projects)) {
        setRecentEvents(projRes.projects.slice(0, 5));
      }
      if (typeof proofRes?.total === 'number') {
        setPendingProofCount(proofRes.total);
      }
      const ws = workerRes?.workerStatus;
      if (ws) {
        const remaining = (Number(ws.uploadsLeft) || 0) + (Number(ws.cameraQueueWaiting) || 0) + (Number(ws.folderLeft) || 0);
        const fresh = ws.updatedAt && Date.now() - Date.parse(ws.updatedAt) < 15 * 60 * 1000;
        setWorkerLabel(fresh ? `${remaining > 0 ? `${remaining} left` : 'Idle'}` : 'Stale');
      } else {
        setWorkerLabel('No heartbeat');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const adminWorkspaceSections = getAdminWorkspaceSections()
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => canAccessMenuItem(user.role, item.label)),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <>
      <section className={styles.commandCenter} aria-label="Operational command center">
        <div className={styles.commandCard}>
          <div className={styles.commandHeader}>
            <h2 className={styles.commandTitle}>Recent Events</h2>
            <Link href="/admin/events" className={styles.pillLink}>
              All Events →
            </Link>
          </div>
          {recentEvents.length === 0 ? (
            <p className={styles.sectionDescription}>Loading recent events…</p>
          ) : (
            <div className={styles.recentList}>
              {recentEvents.map((ev) => (
                <div key={ev._id} className={styles.recentRow}>
                  <Link href={`/admin/events/${ev._id}`} className={styles.recentMain}>
                    <div className={styles.recentName}>{ev.eventName}</div>
                    <div className={styles.recentDate}>{ev.eventDate || 'No date'}</div>
                  </Link>
                  <div className={styles.recentLinks}>
                    <Link href={`/admin/events/${ev._id}`} className={styles.pillLink}>
                      Workspace
                    </Link>
                    <Link href={`/report/${ev.viewSlug || ev._id}`} className={styles.pillLink}>
                      Classic
                    </Link>
                    <Link href={`/interactive-report/event/${ev.viewSlug || ev._id}`} className={styles.pillLink}>
                      AI
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.commandCard}>
          <div className={styles.commandHeader}>
            <h2 className={styles.commandTitle}>Action Queues</h2>
          </div>
          <div className={styles.queueStack}>
            <Link href="/admin/fanmass-evidence" className={styles.queueItem}>
              <span>Brand &amp; Club Proof Review</span>
              <span className={styles.queueBadge}>
                {pendingProofCount === null ? '…' : pendingProofCount}
              </span>
            </Link>
            <Link href="/admin/analytics/ai" className={styles.queueItem}>
              <span>Fanmass Worker &amp; Rescan Queue</span>
              <span className={styles.queueBadge}>{workerLabel}</span>
            </Link>
            <Link href="/admin/quick-add" className={styles.queueItem}>
              <span>+ Quick Add Sports Match / Event</span>
              <span>→</span>
            </Link>
            <Link href="/admin/reports" className={styles.queueItem}>
              <span>Reports Hub (Classic &amp; AI)</span>
              <span>→</span>
            </Link>
            <Link href="/admin/competitions" className={styles.queueItem}>
              <span>Competitions &amp; Leagues</span>
              <span>→</span>
            </Link>
          </div>
        </div>
      </section>

      {adminWorkspaceSections.map((section) => (
        <section key={section.key} className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>{section.title}</h2>
            <p className={styles.sectionDescription}>{section.description}</p>
          </div>
          <div className={styles.grid}>
            {section.items.map((item) => (
              <Link
                key={item.path}
                href={item.path}
                className={styles.cardLink}
              >
                <ColoredCard accentColor={item.accentColor} hoverable={true}>
                  <div className={styles.cardContent}>
                    <div className={styles.iconWrap}>
                      <MaterialIcon
                        name={item.icon}
                        variant={item.iconVariant || 'outlined'}
                        className={styles.icon}
                      />
                    </div>
                    <div className={styles.textContent}>
                      <h3 className={styles.cardTitle}>{item.label}</h3>
                      <p className={styles.cardDescription}>{item.description}</p>
                    </div>
                  </div>
                </ColoredCard>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
