'use client';

import React from 'react';
import styles from './WorkspaceHeader.module.css';
import LogoImage from '@/components/LogoImage';

export interface WorkspaceHeaderProps {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  logoUrl?: string | null;
  /** Kept so callers still compile; a missing logo is shown as the standard circle with the initial, not an emoji. */
  emoji?: string;
  status?: string;
  primaryAction?: React.ReactNode;
  secondaryActions?: React.ReactNode;
}

export default function WorkspaceHeader({
  eyebrow,
  title,
  subtitle,
  logoUrl,
  status,
  primaryAction,
  secondaryActions,
}: WorkspaceHeaderProps) {
  const normalizedStatus = status?.toLowerCase();
  const isInactive = normalizedStatus === 'inactive' || normalizedStatus === 'archived' || normalizedStatus === 'migrated';

  return (
    <header className={styles.header}>
      <div className={styles.identityGroup}>
        <div className={styles.mediaSlot}>
          <LogoImage src={logoUrl} name={title} width={44} height={44} className={styles.logoImg} />
        </div>

        <div className={styles.titleStack}>
          {(eyebrow || status) && (
            <div className={styles.eyebrowRow}>
              {eyebrow && <span className={styles.eyebrow}>{eyebrow}</span>}
              {status && (
                <span
                  className={`${styles.statusBadge} ${isInactive ? styles.statusInactive : styles.statusActive}`}
                >
                  {status}
                </span>
              )}
            </div>
          )}
          <h1 className={styles.title}>{title}</h1>
          {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
        </div>
      </div>

      {(secondaryActions || primaryAction) && (
        <div className={styles.actionsGroup}>
          {secondaryActions}
          {primaryAction}
        </div>
      )}
    </header>
  );
}
