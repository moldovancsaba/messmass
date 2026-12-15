'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ensureCsrfToken } from '@/lib/apiClient';
import type { AiCopyFieldDiff, LastAiCopyRecord } from '@/lib/aiClassicCopy';
import styles from './AiCopyModal.module.css';

interface PreviewSummaryMeta {
  photoResultsReceived: number;
  peopleMeasured: number;
  lastAnalyzedAt: string | null;
  aiSnapshotAt: string | null;
  inProgressCount: number;
}

interface PreviewResponse {
  success: boolean;
  available: boolean;
  message?: string;
  error?: string;
  summaryMeta?: PreviewSummaryMeta;
  conflicts?: AiCopyFieldDiff[];
  readyToFill?: AiCopyFieldDiff[];
  unchanged?: AiCopyFieldDiff[];
  lastAiCopy?: LastAiCopyRecord | null;
}

export interface AiCopyModalProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
  onFlushAndHold: () => Promise<{ ok: boolean; release?: () => void; error?: string }>;
  onApplyComplete: (result: { appliedCount: number; lastAiCopy: LastAiCopyRecord | null }) => Promise<void>;
}

type FieldChoice = 'keep' | 'use_ai';

function formatBreakdown(breakdown: Record<string, number>): string | null {
  const entries = Object.entries(breakdown);
  if (entries.length <= 1) return null;
  return entries.map(([k, v]) => `${k}: ${v.toLocaleString()}`).join(' + ');
}

function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unknown time';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown time';
  return d.toLocaleString();
}

export default function AiCopyModal({
  projectId,
  isOpen,
  onClose,
  onFlushAndHold,
  onApplyComplete,
}: AiCopyModalProps) {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [choices, setChoices] = useState<Record<string, FieldChoice>>({});

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/ai-copy-preview`, { cache: 'no-store' });
      const data: PreviewResponse = await res.json().catch(() => ({
        success: false,
        available: false,
        error: 'Could not read server response.',
      }));
      if (!res.ok || !data.success) {
        setError(data.error || 'Failed to load AI report data.');
        setPreview(null);
        return;
      }
      setPreview(data);

      // Default choices:
      // - Conflicts (existing non-zero data) ALWAYS default to 'keep' so human edits are never overwritten by accident.
      // - Empty fields (current === 0, AI > 0) default to 'use_ai'.
      const nextChoices: Record<string, FieldChoice> = {};
      for (const item of data.conflicts || []) {
        nextChoices[item.targetVar] = 'keep';
      }
      for (const item of data.readyToFill || []) {
        nextChoices[item.targetVar] = 'use_ai';
      }
      setChoices(nextChoices);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI report data.');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (isOpen) {
      void loadPreview();
    }
  }, [isOpen, loadPreview]);

  const conflicts = useMemo(() => preview?.conflicts ?? [], [preview]);
  const readyToFill = useMemo(() => preview?.readyToFill ?? [], [preview]);
  const unchanged = useMemo(() => preview?.unchanged ?? [], [preview]);

  const selectedItems = useMemo(() => {
    const allActionable = [...conflicts, ...readyToFill];
    return allActionable.filter((item) => choices[item.targetVar] === 'use_ai');
  }, [conflicts, readyToFill, choices]);

  const setGroupChoice = (items: AiCopyFieldDiff[], choice: FieldChoice) => {
    setChoices((prev) => {
      const next = { ...prev };
      for (const item of items) next[item.targetVar] = choice;
      return next;
    });
  };

  const handleApply = async () => {
    if (selectedItems.length === 0 || applying) return;
    setApplying(true);
    setError(null);

    const holdResult = await onFlushAndHold();
    if (!holdResult.ok) {
      setError(holdResult.error || 'Unsaved changes on this page must finish saving first.');
      setApplying(false);
      return;
    }

    try {
      const payload = JSON.stringify({
        aiSnapshotAt: preview?.summaryMeta?.aiSnapshotAt ?? null,
        selections: selectedItems.map((item) => ({
          targetVar: item.targetVar,
          value: item.aiValue,
          expectedCurrent: item.currentValue,
        })),
      });
      const postApply = async () => {
        const csrfToken = await ensureCsrfToken();
        return fetch(`/api/projects/${projectId}/ai-copy-apply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
          },
          body: payload,
        });
      };

      let res = await postApply();
      let data = await res.json().catch(() => null);
      if (res.status === 403 && data?.code === 'CSRF_TOKEN_INVALID') {
        document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
        res = await postApply();
        data = await res.json().catch(() => null);
      }

      if (res.status === 409 && data?.code === 'STALE_DATA') {
        holdResult.release?.();
        setError(data.error || 'Some values changed while this dialog was open. Showing updated values.');
        await loadPreview();
        return;
      }

      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to apply AI values.');
        return;
      }

      await onApplyComplete({
        appliedCount: Number(data.appliedCount ?? selectedItems.length),
        lastAiCopy: data.lastAiCopy ?? null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply AI values.');
    } finally {
      holdResult.release?.();
      setApplying(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !applying) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, applying, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-copy-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !applying) onClose();
      }}
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <div>
            <h2 id="ai-copy-modal-title" className={styles.title}>
              Use AI Report Data
            </h2>
            <p className={styles.subtitle}>
              Copy analysed demographics and merchandise counts into this event&apos;s classic report.
            </p>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            disabled={applying}
            aria-label="Close dialog"
          >
            &times;
          </button>
        </div>

        {error && (
          <div className="alert alert-danger mb-3" role="alert">
            {error}
          </div>
        )}

        {loading && <p>Loading AI report results&hellip;</p>}

        {!loading && preview && !preview.available && (
          <div className="alert alert-info mb-3" role="status">
            {preview.message || 'No AI photo analysis results are available for this event yet.'}
          </div>
        )}

        {!loading && preview && preview.available && (
          <>
            {preview.summaryMeta && (
              <div className={styles.metaBar}>
                <span>
                  <strong>{preview.summaryMeta.photoResultsReceived.toLocaleString()}</strong> analysed photos
                </span>
                <span>&middot;</span>
                <span>
                  <strong>{preview.summaryMeta.peopleMeasured.toLocaleString()}</strong> people detected
                </span>
                <span>&middot;</span>
                <span>Last updated: {formatTimestamp(preview.summaryMeta.lastAnalyzedAt)}</span>
              </div>
            )}

            {(preview.summaryMeta?.inProgressCount ?? 0) > 0 && (
              <div className="alert alert-warning mb-3" role="status">
                AI analysis is still running ({preview.summaryMeta?.inProgressCount} photo(s) pending). You can copy
                the current numbers now and run this again once analysis finishes.
              </div>
            )}

            {conflicts.length === 0 && readyToFill.length === 0 && (
              <div className="alert alert-success mb-3" role="status">
                All mapped classic variables already match the latest AI report values. Nothing to update.
              </div>
            )}

            {conflicts.length > 0 && (
              <section className={styles.section} aria-label="Conflicts with existing non-zero data">
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>
                    Existing Non-Zero Data ({conflicts.length}) &mdash; Choose Which Value to Keep
                  </h3>
                  <div className={styles.bulkActions}>
                    <button
                      type="button"
                      className="btn btn-small btn-secondary"
                      onClick={() => setGroupChoice(conflicts, 'keep')}
                      disabled={applying}
                    >
                      Keep all existing
                    </button>
                    <button
                      type="button"
                      className="btn btn-small btn-secondary"
                      onClick={() => setGroupChoice(conflicts, 'use_ai')}
                      disabled={applying}
                    >
                      Use all AI
                    </button>
                  </div>
                </div>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Variable</th>
                      <th>Current</th>
                      <th>AI Report</th>
                      <th>Decision</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conflicts.map((item) => {
                      const breakdown = formatBreakdown(item.breakdown);
                      const choice = choices[item.targetVar] || 'keep';
                      return (
                        <tr key={item.targetVar}>
                          <td>
                            <span className={styles.fieldName}>{item.label}</span>
                            <span className={styles.fieldMeta}>
                              {item.description}
                              {breakdown ? ` (${breakdown})` : ''}
                            </span>
                            {item.aiValue === 0 && (
                              <span className={styles.zeroWarning}>
                                AI detected 0 &mdash; keeping current is recommended.
                              </span>
                            )}
                          </td>
                          <td className={styles.numericCell}>{item.currentValue.toLocaleString()}</td>
                          <td className={styles.numericCell}>{item.aiValue.toLocaleString()}</td>
                          <td>
                            <div className={styles.choiceGroup} role="group" aria-label={`Choice for ${item.label}`}>
                              <button
                                type="button"
                                className={`btn btn-small ${choice === 'keep' ? 'btn-primary' : 'btn-secondary'}`}
                                aria-pressed={choice === 'keep'}
                                onClick={() => setChoices((prev) => ({ ...prev, [item.targetVar]: 'keep' }))}
                                disabled={applying}
                              >
                                Keep ({item.currentValue.toLocaleString()})
                              </button>
                              <button
                                type="button"
                                className={`btn btn-small ${choice === 'use_ai' ? 'btn-primary' : 'btn-secondary'}`}
                                aria-pressed={choice === 'use_ai'}
                                onClick={() => setChoices((prev) => ({ ...prev, [item.targetVar]: 'use_ai' }))}
                                disabled={applying}
                              >
                                Use AI ({item.aiValue.toLocaleString()})
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            )}

            {readyToFill.length > 0 && (
              <section className={styles.section} aria-label="Empty fields ready to fill">
                <div className={styles.sectionHeader}>
                  <h3 className={styles.sectionTitle}>
                    Empty Fields Ready to Fill ({readyToFill.length})
                  </h3>
                  <div className={styles.bulkActions}>
                    <button
                      type="button"
                      className="btn btn-small btn-secondary"
                      onClick={() => setGroupChoice(readyToFill, 'use_ai')}
                      disabled={applying}
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      className="btn btn-small btn-secondary"
                      onClick={() => setGroupChoice(readyToFill, 'keep')}
                      disabled={applying}
                    >
                      Select none
                    </button>
                  </div>
                </div>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Copy</th>
                      <th>Variable</th>
                      <th>Current</th>
                      <th>AI Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readyToFill.map((item) => {
                      const breakdown = formatBreakdown(item.breakdown);
                      const checked = choices[item.targetVar] === 'use_ai';
                      return (
                        <tr key={item.targetVar}>
                          <td>
                            <label className={styles.checkboxLabel}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={applying}
                                onChange={(e) =>
                                  setChoices((prev) => ({
                                    ...prev,
                                    [item.targetVar]: e.target.checked ? 'use_ai' : 'keep',
                                  }))
                                }
                              />
                            </label>
                          </td>
                          <td>
                            <span className={styles.fieldName}>{item.label}</span>
                            <span className={styles.fieldMeta}>
                              {item.description}
                              {breakdown ? ` (${breakdown})` : ''}
                            </span>
                          </td>
                          <td className={styles.numericCell}>0</td>
                          <td className={styles.numericCell}>
                            <strong>{item.aiValue.toLocaleString()}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            )}

            {unchanged.length > 0 && (
              <section className={styles.section}>
                <details>
                  <summary className={styles.detailsSummary}>
                    Already matching ({unchanged.length} field{unchanged.length === 1 ? '' : 's'})
                  </summary>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Variable</th>
                        <th>Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unchanged.map((item) => (
                        <tr key={item.targetVar}>
                          <td>{item.label}</td>
                          <td className={styles.numericCell}>{item.currentValue.toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </section>
            )}

            <div className={styles.safetyNotice}>
              Only the fields selected above will be updated. Unrelated data from other sources &mdash; including QR
              scans, short links, Bitly clicks, social/web visits, attendance, ticket purchases, pricing, and report
              texts or images &mdash; will never be modified.
            </div>
          </>
        )}

        <div className={styles.footer}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={applying}>
            Cancel
          </button>
          {preview?.available && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleApply}
              disabled={loading || applying || selectedItems.length === 0}
            >
              {applying
                ? 'Applying…'
                : `Apply ${selectedItems.length} Change${selectedItems.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
