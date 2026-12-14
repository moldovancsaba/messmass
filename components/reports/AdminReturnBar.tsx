'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import MaterialIcon from '@/components/MaterialIcon';
import styles from './AdminReturnBar.module.css';

interface AdminReturnBarProps {
  workspaceHref?: string | null;
  workspaceLabel?: string;
  editHref?: string | null;
  editLabel?: string;
}

let cachedAdminAuth: boolean | null = null;
let pendingAuthCheck: Promise<boolean> | null = null;

async function checkAdminSession(): Promise<boolean> {
  if (cachedAdminAuth !== null) return cachedAdminAuth;
  if (!pendingAuthCheck) {
    pendingAuthCheck = fetch('/api/admin/auth', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const ok = Boolean(data?.authenticated && data?.user);
        cachedAdminAuth = ok;
        return ok;
      })
      .catch(() => {
        cachedAdminAuth = false;
        return false;
      })
      .finally(() => {
        pendingAuthCheck = null;
      });
  }
  return pendingAuthCheck;
}

/**
 * Slim, print-hidden return bar rendered on public reports and live stat editors
 * only when an authenticated admin session is active — preventing same-window cliff drops.
 */
export default function AdminReturnBar({
  workspaceHref,
  workspaceLabel = 'Back to Workspace',
  editHref,
  editLabel = 'Edit Setup',
}: AdminReturnBarProps) {
  const [isAdmin, setIsAdmin] = useState<boolean>(cachedAdminAuth === true);

  useEffect(() => {
    let active = true;
    checkAdminSession().then((ok) => {
      if (active) setIsAdmin(ok);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!isAdmin) return null;

  return (
    <div className={styles.bar} role="region" aria-label="Admin navigation bar">
      <div className={styles.left}>
        <span className={styles.badge}>Admin</span>
        {workspaceHref ? (
          <Link href={workspaceHref} className={styles.linkPrimary}>
            <MaterialIcon name="arrow_back" />
            <span>{workspaceLabel}</span>
          </Link>
        ) : (
          <Link href="/admin" className={styles.linkPrimary}>
            <MaterialIcon name="arrow_back" />
            <span>Admin Overview</span>
          </Link>
        )}
        <Link href="/admin/reports" className={styles.link}>
          <MaterialIcon name="summarize" />
          <span>Reports Hub</span>
        </Link>
        <Link href="/admin/events" className={styles.link}>
          <MaterialIcon name="event" />
          <span>Events</span>
        </Link>
      </div>
      <div className={styles.right}>
        {editHref && (
          <Link href={editHref} className={styles.link}>
            <MaterialIcon name="edit" />
            <span>{editLabel}</span>
          </Link>
        )}
      </div>
    </div>
  );
}
