'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import MaterialIcon from '@/components/MaterialIcon';
import SharePopup from '@/components/SharePopup';
import type { PageType } from '@/lib/pagePassword';
import styles from './EntityReportsLinksCard.module.css';

export interface EntityReportLinkItem {
  key: string;
  label: string;
  description?: string;
  href: string;
  icon?: string;
  external?: boolean;
  copyable?: boolean;
}

export interface EntityReportsLinksCardProps {
  title?: string;
  links: EntityReportLinkItem[];
  shareConfig?: {
    pageId: string;
    pageType: PageType;
    customTitle?: string;
  };
}

export default function EntityReportsLinksCard({
  title = 'Reports & Sharing',
  links,
  shareConfig,
}: EntityReportsLinksCardProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopy = (href: string, key: string) => {
    const fullUrl = href.startsWith('http') ? href : `${origin}${href}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(fullUrl);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  return (
    <section className={styles.card} aria-label={title}>
      <div className={styles.header}>
        <h2 className={styles.title}>
          <MaterialIcon name="share" />
          <span>{title}</span>
        </h2>
        {shareConfig && (
          <button
            type="button"
            className={styles.shareBtn}
            onClick={() => setShareOpen(true)}
          >
            <MaterialIcon name="lock" />
            <span>Password &amp; Share</span>
          </button>
        )}
      </div>

      <div className={styles.list}>
        {links.map((item) => {
          const fullUrl = item.href.startsWith('http') ? item.href : `${origin}${item.href}`;
          return (
            <div key={item.key} className={styles.row}>
              <div className={styles.rowTop}>
                <span className={styles.labelGroup}>
                  {item.icon && <MaterialIcon name={item.icon} />}
                  <span>{item.label}</span>
                </span>
                <div className={styles.actions}>
                  {item.external ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.openLink}
                    >
                      <span>Open ↗</span>
                    </a>
                  ) : (
                    <Link href={item.href} className={styles.openLink}>
                      <span>Open</span>
                    </Link>
                  )}
                  {item.copyable !== false && (
                    <button
                      type="button"
                      onClick={() => handleCopy(item.href, item.key)}
                      className={styles.copyBtn}
                    >
                      {copiedKey === item.key ? '✓ Copied' : 'Copy URL'}
                    </button>
                  )}
                </div>
              </div>
              {item.description && <p className={styles.description}>{item.description}</p>}
              {item.copyable !== false && <span className={styles.urlPreview}>{fullUrl}</span>}
            </div>
          );
        })}
      </div>

      {shareConfig && (
        <SharePopup
          isOpen={shareOpen}
          onClose={() => setShareOpen(false)}
          pageId={shareConfig.pageId}
          pageType={shareConfig.pageType}
          customTitle={shareConfig.customTitle}
        />
      )}
    </section>
  );
}
