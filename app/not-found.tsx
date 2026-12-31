/**
 * not-found.tsx
 * 
 * Next.js 13+ App Directory Not Found page
 * Handles 404 errors and provides user-friendly messaging
 * 
 * This file is required by Next.js app directory structure
 * to prevent ENOENT errors on missing routes
 */

import { Metadata } from 'next';
import Link from 'next/link';
import { getAdminUser } from '@/lib/auth';
import styles from './not-found.module.css';

export const metadata: Metadata = {
  title: 'Page not found | messmass',
  description: 'The page you are looking for could not be found.',
};

export default async function NotFound() {
  const signedIn = Boolean(await getAdminUser());
  return (
    <div className="error-container">
      <div className={`card card-lg ${styles.card}`}>
        <div className="card-body">
          <div className={styles.icon}>
            🔍
          </div>
          <h1 className={styles.title}>
            Page Not Found
          </h1>
          <p className={styles.description}>
            This page or report does not exist or was moved. Check the link, or ask your Messmass contact person for a new one.
          </p>
          <div className={styles.actions}>
            <Link
              href="/"
              className="btn btn-primary"
            >
              Go to the start page
            </Link>
            {signedIn && (
              <Link href="/admin" className="btn btn-secondary">
                Open the admin
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
