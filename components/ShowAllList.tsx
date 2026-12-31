'use client';

import React, { useState } from 'react';
import styles from './ShowAllList.module.css';

/** The first 12 children with one "Show all" button. Print and PDF always hold the full list (CSS). */
export default function ShowAllList({ count, className, children }: { count: number; className: string; children: React.ReactNode }) {
  const [all, setAll] = useState(false);
  const shortened = count > 12 && !all;
  return (
    <>
      <div className={`${className} ${shortened ? styles.short : ''}`}>{children}</div>
      {shortened && (
        <div className={styles.more} data-print-hide="true">
          <button type="button" className="btn btn-secondary" onClick={() => setAll(true)}>
            Show all {count.toLocaleString()}
          </button>
        </div>
      )}
    </>
  );
}
