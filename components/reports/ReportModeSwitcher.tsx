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
  showModeSwitcher?: boolean;
  workspaceHref?: string | null;
  workspaceLabel?: string;
  editHref?: string | null;
}

/**
 * Universal Classic Report <-> AI Report segmented toggle shown on public report pages
 * only when the report editor opts in (`showModeSwitcher === true`).
 * Always renders the print-hidden AdminReturnBar for signed-in admins.
 */
export default function ReportModeSwitcher({
  activeMode,
  classicHref,
  aiHref,
  showModeSwitcher = false,
  workspaceHref,
  workspaceLabel,
  editHref,
}: ReportModeSwitcherProps) {
  return (
    <>
      <AdminReturnBar
        workspaceHref={workspaceHref}
        workspaceLabel={workspaceLabel}
        editHref={editHref}
      />
      {showModeSwitcher && (classicHref || aiHref) && (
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
      )}
    </>
  );
}
