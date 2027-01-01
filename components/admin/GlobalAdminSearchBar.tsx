'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import MaterialIcon from '@/components/MaterialIcon';
import styles from './GlobalAdminSearchBar.module.css';

import type { SearchResultItem } from '@/lib/adminSearch';

export default function GlobalAdminSearchBar() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Cmd+K / Ctrl+K shortcut to focus global admin search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onClick);
    return () => document.removeEventListener('pointerdown', onClick);
  }, []);

  // Debounced search against /api/admin/search
  useEffect(() => {
    const q = query.trim();
    setError('');
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}&limit=5`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (res.ok && data?.success && Array.isArray(data.results)) {
          setResults(data.results);
        } else {
          setError(res.status === 401 ? 'Please sign in again to search.'
            : res.status === 403 ? 'Admin access is required to search.'
            : 'Search failed. Please try again.');
        }
      } catch {
        if (!controller.signal.aborted) setError('Search failed. Please try again.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const showDropdown = open && query.trim().length >= 2;

  return (
    <div className={styles.wrapper} ref={containerRef}>
      <div className={styles.inputWrap}>
        <span className={styles.icon} aria-hidden="true">
          <MaterialIcon name="search" />
        </span>
        <input
          ref={inputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search events, clubs, sponsors, leagues…"
          aria-label="Global admin search"
          className={styles.input}
        />
        <kbd className={styles.kbd} aria-hidden="true">
          ⌘K
        </kbd>
      </div>

      {showDropdown && (
        <div className={styles.dropdown} role="region" aria-label="Search results">
          {loading ? (
            <div className={styles.status}>Searching…</div>
          ) : error ? (
            <div className={styles.status} role="alert">{error}</div>
          ) : results.length === 0 ? (
            <div className={styles.status}>No matches for “{query.trim()}”</div>
          ) : (
            results.map((item) => (
              <div key={`${item.type}:${item.id}`} className={styles.row}>
                <Link
                  href={item.adminHref}
                  className={styles.rowMain}
                  onClick={() => setOpen(false)}
                >
                  <div className={styles.rowTitle}>{item.title}</div>
                  <div className={styles.rowSub}>
                    {item.type.toUpperCase()}
                    {item.subtitle ? ` • ${item.subtitle}` : ''}
                  </div>
                </Link>
                <div className={styles.rowActions}>
                  {item.classicReportHref && (
                    <Link
                      href={item.classicReportHref}
                      className={styles.miniLink}
                      onClick={() => setOpen(false)}
                    >
                      Classic
                    </Link>
                  )}
                  {item.aiReportHref && (
                    <Link
                      href={item.aiReportHref}
                      className={styles.miniLink}
                      onClick={() => setOpen(false)}
                    >
                      AI
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
