'use client';
/* eslint-disable @next/next/no-img-element -- crops are content-addressed R2 files of unknown size */

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ensureCsrfToken } from '@/lib/apiClient';
import type { BrandEvidenceDoc } from '@/lib/fanmassEvidence';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import WorkspaceHeader from '@/components/admin/WorkspaceHeader';
import BaseModal from '@/components/modals/BaseModal';
import styles from './page.module.css';

type Row = BrandEvidenceDoc & { id: string };
type Candidate = { name: string; kind: 'brand' | 'club' };

function foldSearch(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function PredictiveEntityInput({
  inputId,
  value,
  kind,
  candidates,
  onChange,
  onSelect,
  required = false,
}: {
  inputId: string;
  value: string;
  kind: 'brand' | 'club';
  candidates: Candidate[];
  onChange: (nextName: string) => void;
  onSelect: (nextName: string, nextKind: 'brand' | 'club') => void;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const listboxId = `${inputId}-listbox`;

  const matches = useMemo(() => {
    const q = foldSearch(value);
    const list = q
      ? candidates.filter((c) => foldSearch(c.name).includes(q))
      : candidates;
    return [...list]
      .sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === kind ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 30);
  }, [candidates, value, kind]);

  const trimmed = value.trim();
  const hasExactMatch =
    trimmed.length > 0 &&
    candidates.some((c) => c.name.toLowerCase() === trimmed.toLowerCase() && c.kind === kind);
  const showDropdown = open && (matches.length > 0 || (trimmed.length > 0 && !hasExactMatch));

  return (
    <div className={styles.combobox}>
      <input
        id={inputId}
        role="combobox"
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? listboxId : undefined}
        aria-autocomplete="list"
        className={styles.input}
        value={value}
        required={required}
        placeholder="Type to search or add new…"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
      />
      {showDropdown && (
        <div id={listboxId} className={styles.dropdown} role="listbox" aria-label="Matching brands and clubs">
          {trimmed.length > 0 && !hasExactMatch && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              className={`${styles.dropdownItem} ${styles.dropdownAddNew}`}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(trimmed, kind);
                setOpen(false);
              }}
            >
              <span>+ Add new “{trimmed}”</span>
              <span className={styles.dropdownMeta}>{kind}</span>
            </button>
          )}
          {matches.map((item) => (
            <button
              key={`${item.kind}|${item.name}`}
              type="button"
              role="option"
              aria-selected={item.name.toLowerCase() === trimmed.toLowerCase() && item.kind === kind}
              className={styles.dropdownItem}
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(item.name, item.kind);
                setOpen(false);
              }}
            >
              <span>{item.name}</span>
              <span className={styles.dropdownMeta}>{item.kind}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const FILTERS: Array<[string, string]> = [
  ['needs_review', 'Needs review (weakest first)'],
  ['auto_verified', 'Auto-verified (≥90% text, ≥80% overall)'],
  ['unnamed', 'Unnamed (no brand or club yet)'],
  ['needs_investigation', 'Needs investigation'],
  ['confirmed', 'Confirmed'],
  ['corrected', 'Corrected'],
  ['rejected', 'Rejected'],
  ['human', 'Added by a person'],
  ['all', 'All'],
];
const PAGE_SIZES = [25, 50, 100] as const;
const MAX_IMAGE_BYTES = 1_400_000;
const pct = (v: number | null) => (v === null ? 'n/a' : `${Math.round(v * 100)}%`);
const TIER_LABELS: Record<string, string> = { text_read: 'Text read', model_identified: 'Model guess', reference_match: 'Logo match' };

async function call(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: any }> {
  const csrf = await ensureCsrfToken();
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok && data?.success !== false, data };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function getStatusBadgeClass(status?: string): string {
  switch (status) {
    case 'confirmed':
      return `${styles.badge} ${styles.badgeConfirmed}`;
    case 'corrected':
      return `${styles.badge} ${styles.badgeCorrected}`;
    case 'needs_investigation':
      return `${styles.badge} ${styles.badgeWarning}`;
    case 'rejected':
      return `${styles.badge} ${styles.badgeRejected}`;
    default:
      return styles.badge;
  }
}

export default function SzrtEvidenceReviewPage() {
  const baseId = useId();
  const [status, setStatus] = useState('needs_review');
  const [kind, setKind] = useState('');
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('');
  const [pageSize, setPageSize] = useState<number>(100);
  const [offset, setOffset] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const trainingLoadedRef = useRef(false);

  // Hydrate initial origin/eventId filter from URL query params (e.g. from an Event's AI Photo Proof tab)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const initialOrigin = params.get('origin') || params.get('eventId') || '';
    if (initialOrigin) {
      setOrigin(initialOrigin);
    }
  }, []);
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: '', kind: 'brand', note: '' });
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', kind: 'brand', origin: 'szrt', sport: '', readText: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [pendingDeleteRow, setPendingDeleteRow] = useState<Row | null>(null);
  const [trainingSummary, setTrainingSummary] = useState<{
    activeAliases: number;
    denyRules: number;
    visualPrototypes: number;
    negativePrototypes: number;
    blockedAmbiguous: Array<{ text: string; reason: string; targets: string[] }>;
  } | null>(null);

  useEffect(() => {
    fetch('/api/admin/fanmass-evidence/candidates', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.candidates)) {
          setCandidates(data.candidates);
        }
      })
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const q = new URLSearchParams({
      status,
      limit: String(pageSize),
      offset: String(offset),
      ...(!trainingLoadedRef.current ? { includeTraining: '1' } : {}),
    });
    if (kind) q.set('kind', kind);
    if (name.trim()) q.set('name', name.trim());
    if (origin.trim()) q.set('origin', origin.trim().toLowerCase());
    try {
      const response = await fetch(`/api/admin/fanmass-evidence?${q.toString()}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok || data?.success === false) {
        throw new Error(data?.error?.message || data?.error || 'Could not load the samples.');
      }
      setRows(data.rows);
      setTotal(data.total);
      setSelectedIds(new Set());
      if (data.trainingSummary) {
        trainingLoadedRef.current = true;
        setTrainingSummary(data.trainingSummary);
      }
      setMessage('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load the samples.');
    } finally {
      setLoading(false);
    }
  }, [status, kind, name, origin, offset, pageSize]);

  useEffect(() => {
    void load();
  }, [load]);

  const removesFromCurrentFilter = useCallback(
    (action: string) => {
      if (status === 'all') return false;
      if (status === 'needs_review' || status === 'auto_verified' || status === 'unnamed') return true;
      if (status === 'confirmed' && action !== 'confirm') return true;
      if (status === 'rejected' && action !== 'reject') return true;
      if (status === 'corrected' && action !== 'correct') return true;
      if (status === 'needs_investigation' && action !== 'investigate') return true;
      return false;
    },
    [status]
  );

  const act = async (row: Row, body: Record<string, unknown>) => {
    const noteText = (notes[row.id] ?? '').trim();
    if (body.action === 'investigate' && !noteText) {
      setMessage('Add a note explaining what needs investigation before sending it back.');
      return;
    }
    const action = String(body.action || '');
    const shouldRemove = removesFromCurrentFilter(action);
    const prevRows = rows;
    const prevTotal = total;

    // Optimistic in-place update: never reload the full page or jump scroll
    setEditing(null);
    setSelectedIds((prev) => {
      if (!prev.has(row.id)) return prev;
      const next = new Set(prev);
      next.delete(row.id);
      return next;
    });
    if (shouldRemove) {
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      setTotal((prev) => Math.max(0, prev - 1));
    }

    const { ok, data } = await call(`/api/admin/fanmass-evidence/${encodeURIComponent(row.id)}`, 'PATCH', {
      ...body,
      note: noteText,
    });
    if (!ok) {
      // Roll back only on failure
      setRows(prevRows);
      setTotal(prevTotal);
      setMessage(data?.error?.message || 'Could not save.');
      return;
    }

    setMessage(
      action === 'investigate'
        ? `Sent "${row.name || 'sample'}" back for further investigation.`
        : `Saved "${typeof body.name === 'string' && body.name.trim() ? body.name.trim() : row.name || 'sample'}".`
    );

    if (!shouldRemove && data?.row) {
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, ...data.row, id: row.id } : r)));
    }
    if (action === 'correct' && typeof body.name === 'string' && body.name.trim()) {
      const nextName = body.name.trim();
      const nextKind: 'brand' | 'club' = body.kind === 'club' ? 'club' : 'brand';
      setCandidates((prev) =>
        prev.some((c) => c.name.toLowerCase() === nextName.toLowerCase() && c.kind === nextKind)
          ? prev
          : [...prev, { name: nextName, kind: nextKind }].sort((a, b) => a.name.localeCompare(b.name))
      );
    }
  };

  const runBulkAction = async (action: 'confirm' | 'reject') => {
    const targets = rows.filter((r) => {
      if (!selectedIds.has(r.id)) return false;
      if (action === 'confirm' && (r.unnamed || r.source === 'human')) return false;
      return true;
    });
    if (targets.length === 0) return;

    setBulkBusy(true);
    const shouldRemove = removesFromCurrentFilter(action);
    const targetIds = new Set(targets.map((t) => t.id));
    const prevRows = rows;
    const prevTotal = total;

    if (shouldRemove) {
      setRows((prev) => prev.filter((r) => !targetIds.has(r.id)));
      setTotal((prev) => Math.max(0, prev - targets.length));
    }
    setSelectedIds(new Set());

    const results = await Promise.all(
      targets.map(async (row) => {
        const res = await call(`/api/admin/fanmass-evidence/${encodeURIComponent(row.id)}`, 'PATCH', {
          action,
          note: (notes[row.id] ?? '').trim(),
        });
        return { row, ok: res.ok, updated: res.data?.row };
      })
    );

    const failed = results.filter((r) => !r.ok);
    const succeeded = results.filter((r) => r.ok);
    if (failed.length > 0) {
      const failedIds = new Set(failed.map((f) => f.row.id));
      setRows(shouldRemove ? prevRows.filter((r) => !targetIds.has(r.id) || failedIds.has(r.id)) : prevRows);
      setTotal(shouldRemove ? Math.max(0, prevTotal - succeeded.length) : prevTotal);
      setMessage(`Updated ${succeeded.length} of ${targets.length}; ${failed.length} failed.`);
    } else {
      if (!shouldRemove) {
        const byId = new Map(succeeded.filter((s) => s.updated).map((s) => [s.row.id, s.updated]));
        setRows((prev) => prev.map((r) => (byId.has(r.id) ? { ...r, ...byId.get(r.id), id: r.id } : r)));
      }
      setMessage(`${action === 'confirm' ? 'Confirmed' : 'Rejected'} ${succeeded.length} proof sample(s).`);
    }
    setBulkBusy(false);
  };

  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (!r.unnamed && r.name) {
        const k = r.name.toLowerCase();
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return counts;
  }, [rows]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectSameName = (entityName: string) => {
    const target = entityName.toLowerCase();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const r of rows) {
        if (!r.unnamed && r.name.toLowerCase() === target) next.add(r.id);
      }
      return next;
    });
  };

  const confirmRemove = async () => {
    if (!pendingDeleteRow) return;
    const row = pendingDeleteRow;
    setPendingDeleteRow(null);
    const prevRows = rows;
    const prevTotal = total;
    setRows((prev) => prev.filter((r) => r.id !== row.id));
    setTotal((prev) => Math.max(0, prev - 1));
    const { ok, data } = await call(`/api/admin/fanmass-evidence/${encodeURIComponent(row.id)}`, 'DELETE');
    if (!ok) {
      setRows(prevRows);
      setTotal(prevTotal);
      setMessage(data?.error?.message || 'Could not delete.');
      return;
    }
    setMessage('Sample deleted.');
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) return setMessage('Choose the picture that shows it.');
    if (file.size > MAX_IMAGE_BYTES) return setMessage('The picture is too large: at most about 1.4 MB.');
    const { ok, data } = await call('/api/admin/fanmass-evidence', 'POST', {
      ...form,
      crop: await readAsDataUrl(file),
    });
    setMessage(ok ? 'Added. Counts as verified proof from the next publish run.' : data?.error?.message || 'Could not add it.');
    if (ok) {
      setAdding(false);
      setFile(null);
      setForm({ name: '', kind: 'brand', origin: 'szrt', sport: '', readText: '', note: '' });
      setStatus('human');
      setOffset(0);
      await load();
    }
  };

  return (
    <div className={styles.page}>
      <EntityWorkspaceTabs
        ariaLabel="AI Vision & Asset QA navigation"
        tabs={[
          { label: 'AI Event Coverage', href: '/admin/analytics/ai', icon: 'smart_toy' },
          { label: 'Fanmass Proof Review', href: '/admin/fanmass-evidence', icon: 'fact_check' },
          { label: 'Club Logos', href: '/admin/club-logos', icon: 'shield' },
          { label: 'Brand Logos', href: '/admin/brand-assets', icon: 'verified' },
        ]}
      />

      <WorkspaceHeader
        eyebrow="AI Vision Quality Assurance"
        title="Fanmass Proof Review"
        subtitle="Audit, confirm, correct, or reject detected brand and club image crops. Human decisions persist permanently and train subsequent Fanmass runs."
        emoji="🔍"
        primaryAction={
          <button
            type="button"
            className={`${styles.button} ${styles.primary}`}
            onClick={() => setAdding((v) => !v)}
          >
            {adding ? 'Close Sample Form' : '+ Add Sample'}
          </button>
        }
      />

      {trainingSummary && (
        <div role="status" className={styles.message}>
          <strong>Training Loop:</strong> {trainingSummary.activeAliases} conflict-safe text aliases ·{' '}
          {trainingSummary.denyRules} deny rules · {trainingSummary.visualPrototypes} visual crop prototypes
          {trainingSummary.blockedAmbiguous.length > 0 && (
            <>
              {' '}· {trainingSummary.blockedAmbiguous.length} generic/ambiguous token(s) routed to visual matching (
              {trainingSummary.blockedAmbiguous.map((b) => `"${b.text}"`).join(', ')})
            </>
          )}
        </div>
      )}

      <div className={styles.toolbar}>
        <label className={styles.field}>
          Show
          <select
            className={styles.input}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setOffset(0);
            }}
          >
            {FILTERS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          Kind
          <select
            className={styles.input}
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">Brands and clubs</option>
            <option value="brand">Brands</option>
            <option value="club">Clubs</option>
          </select>
        </label>
        <label className={styles.field}>
          Name
          <input
            className={styles.input}
            value={name}
            placeholder="Starts with…"
            onChange={(e) => {
              setName(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        <label className={styles.field}>
          Origin
          <input
            className={styles.input}
            value={origin}
            placeholder="All (e.g. szrt)"
            onChange={(e) => {
              setOrigin(e.target.value);
              setOffset(0);
            }}
          />
        </label>
        <label className={styles.field}>
          Per page
          <select
            className={styles.input}
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setOffset(0);
            }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!loading && rows.length > 0 && (
        <div className={styles.bulkBar}>
          <div className={styles.bulkGroup}>
            <button
              type="button"
              className={styles.button}
              onClick={() =>
                setSelectedIds(
                  selectedIds.size === rows.length ? new Set() : new Set(rows.map((r) => r.id))
                )
              }
            >
              {selectedIds.size === rows.length ? 'Unselect all' : `Select all visible (${rows.length})`}
            </button>
            {selectedIds.size > 0 && (
              <span className={styles.hint}>{selectedIds.size} selected</span>
            )}
          </div>
          {selectedIds.size > 0 && (
            <div className={styles.bulkGroup}>
              <button
                type="button"
                className={`${styles.button} ${styles.primary}`}
                disabled={bulkBusy}
                onClick={() => void runBulkAction('confirm')}
              >
                {bulkBusy ? 'Saving…' : `Confirm selected (${selectedIds.size})`}
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.danger}`}
                disabled={bulkBusy}
                onClick={() => void runBulkAction('reject')}
              >
                Reject selected ({selectedIds.size})
              </button>
              <button
                type="button"
                className={styles.button}
                disabled={bulkBusy}
                onClick={() => setSelectedIds(new Set())}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {adding && (
        <form className={styles.panel} onSubmit={add}>
          <p className={styles.hint}>
            Upload a verified crop showing a brand or club mark. Human-submitted samples count immediately on the next publish run.
          </p>
          <div className={styles.inline}>
            <div className={styles.field}>
              <label htmlFor={`${baseId}-add-name`}>Name</label>
              <PredictiveEntityInput
                inputId={`${baseId}-add-name`}
                value={form.name}
                kind={form.kind === 'club' ? 'club' : 'brand'}
                candidates={candidates}
                required
                onChange={(nextName) => setForm({ ...form, name: nextName })}
                onSelect={(nextName, nextKind) => setForm({ ...form, name: nextName, kind: nextKind })}
              />
            </div>
            <label className={styles.field}>
              Kind
              <select
                className={styles.input}
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
              >
                <option value="brand">Brand</option>
                <option value="club">Club</option>
              </select>
            </label>
            <label className={styles.field}>
              Origin (project or event)
              <input
                className={styles.input}
                required
                value={form.origin}
                placeholder="szrt"
                onChange={(e) => setForm({ ...form, origin: e.target.value.toLowerCase() })}
              />
            </label>
            <label className={styles.field}>
              Sport
              <input
                className={styles.input}
                value={form.sport}
                placeholder="Football, Handball…"
                onChange={(e) => setForm({ ...form, sport: e.target.value })}
              />
            </label>
            <label className={styles.field}>
              Text visible (optional)
              <input
                className={styles.input}
                value={form.readText}
                onChange={(e) => setForm({ ...form, readText: e.target.value })}
              />
            </label>
          </div>
          <div className={styles.inline}>
            <label className={styles.field}>
              Picture (JPEG or PNG, up to 1.4 MB)
              <input
                className={styles.input}
                type="file"
                accept="image/jpeg,image/png"
                required
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className={styles.field}>
              Note (optional)
              <input
                className={styles.input}
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
              />
            </label>
            <button type="submit" className={`${styles.button} ${styles.primary}`}>
              Save Sample
            </button>
          </div>
        </form>
      )}

      {message && (
        <p className={styles.statusBanner} role="status">
          {message}
        </p>
      )}

      {loading ? (
        <p className={styles.status}>Loading proof samples…</p>
      ) : rows.length === 0 ? (
        <p className={styles.status}>No proof samples match the selected filters.</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((row) => {
            const review = row.review;
            const human = row.source === 'human';
            const isSelected = selectedIds.has(row.id);
            const sameNameCount = !row.unnamed && row.name ? nameCounts.get(row.name.toLowerCase()) || 0 : 0;
            return (
              <li key={row.id} className={`${styles.card} ${isSelected ? styles.cardSelected : ''}`}>
                <div className={styles.cropFrame}>
                  <img src={row.cropUrl} alt={row.unnamed ? 'Crop of a find without a name' : `Crop for ${row.name}`} loading="lazy" />
                </div>
                <div className={styles.body}>
                  <h2 className={styles.name}>
                    <input
                      type="checkbox"
                      className={styles.cardCheck}
                      checked={isSelected}
                      aria-label={`Select ${row.unnamed ? 'unnamed sample' : row.name}`}
                      onChange={() => toggleSelect(row.id)}
                    />
                    <span>{row.unnamed ? 'Unnamed' : row.name}</span>
                    <span className={styles.badge}>{row.entityKind}</span>
                    <span className={styles.badge}>{row.origin}</span>
                    {review ? (
                      <span className={getStatusBadgeClass(review.status)}>{review.status}</span>
                    ) : (
                      <span className={styles.badge}>{human ? 'added' : 'not reviewed'}</span>
                    )}
                    {sameNameCount >= 2 && (
                      <button
                        type="button"
                        className={styles.button}
                        onClick={() => selectSameName(row.name)}
                      >
                        Select all “{row.name}” ({sameNameCount})
                      </button>
                    )}
                  </h2>
                  {row.readText && <div className={styles.readText}>“{row.readText}”</div>}
                  <div className={styles.facts}>
                    <span>
                      {human
                        ? 'Added by a person'
                        : `${TIER_LABELS[row.tier] ?? row.tier}${row.match ? ` · ${row.match}` : ''}`}
                    </span>
                    {!human && <span>Text confidence {pct(row.ocrConfidence)}</span>}
                    {!human && <span>Overall {pct(row.confidence)}</span>}
                    <span>{row.sport}</span>
                    <span>{row.fileKey}</span>
                  </div>
                  {review && (
                    <div className={styles.facts}>
                      <span>
                        {review.status} by {review.by}
                      </span>
                      <span>{new Date(review.at).toLocaleString()}</span>
                      {review.note && <span>“{review.note}”</span>}
                      {review.original && (
                        <span>
                          was: {review.original.name || 'unnamed'} ({review.original.entityKind})
                        </span>
                      )}
                    </div>
                  )}
                  {editing === row.id ? (
                    <div className={styles.inline}>
                      <div className={styles.field}>
                        <label htmlFor={`${baseId}-edit-${row.id}`}>{row.unnamed ? 'Name' : 'Correct name'}</label>
                        <PredictiveEntityInput
                          inputId={`${baseId}-edit-${row.id}`}
                          value={draft.name}
                          kind={draft.kind === 'club' ? 'club' : 'brand'}
                          candidates={candidates}
                          onChange={(nextName) => setDraft({ ...draft, name: nextName })}
                          onSelect={(nextName, nextKind) => setDraft({ ...draft, name: nextName, kind: nextKind })}
                        />
                      </div>
                      <label className={styles.field}>
                        Kind
                        <select
                          className={styles.input}
                          value={draft.kind}
                          onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
                        >
                          <option value="brand">Brand</option>
                          <option value="club">Club</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        className={`${styles.button} ${styles.primary}`}
                        onClick={() => void act(row, { action: 'correct', name: draft.name, kind: draft.kind })}
                      >
                        {row.unnamed ? 'Save name' : 'Save correction'}
                      </button>
                      <button type="button" className={styles.button} onClick={() => setEditing(null)}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className={styles.actions}>
                      <input
                        className={styles.input}
                        aria-label={`Review note for ${row.unnamed ? 'this unnamed find' : row.name}`}
                        placeholder="Note (required to send back)"
                        value={notes[row.id] ?? ''}
                        onChange={(e) => setNotes({ ...notes, [row.id]: e.target.value })}
                      />
                      {review?.status !== 'confirmed' && review?.status !== 'corrected' && !human && !row.unnamed && (
                        <button
                          type="button"
                          className={styles.button}
                          onClick={() => void act(row, { action: 'confirm' })}
                        >
                          Confirm
                        </button>
                      )}
                      {review?.status !== 'rejected' && (
                        <button
                          type="button"
                          className={`${styles.button} ${styles.danger}`}
                          onClick={() => void act(row, { action: 'reject' })}
                        >
                          Reject
                        </button>
                      )}
                      <button
                        type="button"
                        className={styles.button}
                        onClick={() => {
                          setEditing(row.id);
                          setDraft({ name: row.name, kind: row.entityKind, note: '' });
                        }}
                      >
                        {row.unnamed ? 'Name it…' : 'Correct…'}
                      </button>
                      {review?.status !== 'needs_investigation' && (
                        <button
                          type="button"
                          className={styles.button}
                          onClick={() => void act(row, { action: 'investigate' })}
                        >
                          Investigate
                        </button>
                      )}
                      {review && !human && (
                        <button
                          type="button"
                          className={styles.button}
                          onClick={() => void act(row, { action: 'restore' })}
                        >
                          Restore to automatic
                        </button>
                      )}
                      {human && review?.status === 'rejected' && (
                        <button
                          type="button"
                          className={styles.button}
                          onClick={() => void act(row, { action: 'confirm' })}
                        >
                          Bring back
                        </button>
                      )}
                      {human && (
                        <button
                          type="button"
                          className={`${styles.button} ${styles.danger}`}
                          onClick={() => setPendingDeleteRow(row)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className={styles.pager}>
        <button
          type="button"
          className={styles.button}
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - pageSize))}
        >
          Previous
        </button>
        <span className={styles.hint}>
          {total === 0 ? '0' : `${offset + 1}–${Math.min(offset + pageSize, total)}`} of {total}
        </span>
        <button
          type="button"
          className={styles.button}
          disabled={offset + pageSize >= total}
          onClick={() => setOffset(offset + pageSize)}
        >
          Next
        </button>
      </div>

      <BaseModal
        isOpen={Boolean(pendingDeleteRow)}
        onClose={() => setPendingDeleteRow(null)}
        ariaLabel="Delete human-added proof sample"
        size="sm"
      >
        <h2 className={styles.name}>Delete Proof Sample</h2>
        <p className={styles.hint}>
          Delete the manually added sample for <strong>{pendingDeleteRow?.name}</strong>? This action cannot be undone.
        </p>
        <div className={styles.modalActions}>
          <button type="button" className={styles.button} onClick={() => setPendingDeleteRow(null)}>
            Cancel
          </button>
          <button type="button" className={`${styles.button} ${styles.danger}`} onClick={() => void confirmRemove()}>
            Delete Sample
          </button>
        </div>
      </BaseModal>
    </div>
  );
}
