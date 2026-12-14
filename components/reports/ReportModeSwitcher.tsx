'use client';

import React from 'react';
import Link from 'next/link';
import MaterialIcon from '@/components/MaterialIcon';
import AdminReturnBar from './AdminReturnBar';
import styles from './ReportModeSwitcher.module.css';

interface ReportModeSwitcherProps {
  activeMode: 'classic' | 'ai';
  classicHref?: string | null;
  aiHref?: string | null;
  workspaceHref?: string | null;
  workspaceLabel?: string;
  editHref?: string | null;
}

/**
 * Universal Classic Report <-> AI Report segmented toggle shown on public report pages.
 * Both modes share the same page-password access grant, so switching requires no re-login.
 */
export default function ReportModeSwitcher({
  activeMode,
  classicHref,
  aiHref,
  workspaceHref,
  workspaceLabel,
  editHref,
}: ReportModeSwitcherProps) {
  if (!classicHref && !aiHref) return null;

  return (
    <>
      <AdminReturnBar
        workspaceHref={workspaceHref}
        workspaceLabel={workspaceLabel}
        editHref={editHref}
      />
      <nav className={styles.bar} aria-label="Report view mode" data-print-hide="true">
        <div className={styles.group}>
          {classicHref && (
            <Link
              href={classicHref}
              className={activeMode === 'classic' ? styles.tabActive : styles.tab}
              aria-current={activeMode === 'classic' ? 'page' : undefined}
            >
              <MaterialIcon name="bar_chart" />
              <span>Classic Report</span>
            </Link>
          )}
          {aiHref && (
            <Link
              href={aiHref}
              className={activeMode === 'ai' ? styles.tabActive : styles.tab}
              aria-current={activeMode === 'ai' ? 'page' : undefined}
            >
              <MaterialIcon name="insights" />
              <span>AI Report</span>
            </Link>
          )}
        </div>
      </nav>
    </>
  );
}
