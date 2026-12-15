'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ensureCsrfToken } from '@/lib/apiClient';
import type { EnrichmentCandidate, VenueContextSuggestion } from '@/lib/eventEnrichment';
import styles from './AiCopyModal.module.css';

interface EnrichPreviewResponse {
  success: boolean;
  available: boolean;
  candidates?: EnrichmentCandidate[];
  venueContext?: VenueContextSuggestion | null;
  sourcesChecked?: string[];
  error?: string;
}

interface EventEnrichModalProps {
  projectId: string;
  isOpen: boolean;
  onClose: () => void;
  onFlushAndHold: () => Promise<{ ok: boolean; release?: () => void; error?: string }>;
  onApplyComplete: (appliedCount: number) => Promise<void>;
}

export default function EventEnrichModal({
  projectId,
  isOpen,
  onClose,
  onFlushAndHold,
  onApplyComplete,
}: EventEnrichModalProps) {
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<EnrichPreviewResponse | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/enrich-preview`, { cache: 'no-store' });
      const data: EnrichPreviewResponse = await res.json().catch(() => ({
        success: false,
        available: false,
        error: 'Could not read enrichment response.',
      }));
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not check authoritative event data.');
        setPreview(null);
        return;
      }
      setPreview(data);
      const next: Record<string, boolean> = {};
      for (const c of data.candidates || []) {
        // Default: pre-select empty fields ('ready'), NEVER pre-select non-zero conflicts
        next[c.targetVar] = c.status === 'ready';
      }
      setSelected(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check authoritative event data.');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (isOpen) void load();
  }, [isOpen, load]);

  const actionable = useMemo(
    () => (preview?.candidates || []).filter((c) => c.status !== 'unchanged'),
    [preview],
  );
  const chosen = useMemo(() => actionable.filter((c) => selected[c.targetVar]), [actionable, selected]);

  const handleApply = async () => {
    if (chosen.length === 0 || applying) return;
    setApplying(true);
    setError(null);

    const hold = await onFlushAndHold();
    if (!hold.ok) {
      setError(hold.error || 'Wait for pending saves before applying.');
      setApplying(false);
      return;
    }

    try {
      const payload = JSON.stringify({
        selections: chosen.map((c) => ({
          targetVar: c.targetVar,
          value: c.proposedValue,
          expectedCurrent: c.currentValue,
        })),
      });
      const post = async () => {
        const csrfToken = await ensureCsrfToken();
        return fetch(`/api/projects/${projectId}/enrich-apply`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
          },
          body: payload,
        });
      };
      let res = await post();
      let data = await res.json().catch(() => null);
      if (res.status === 403 && data?.code === 'CSRF_TOKEN_INVALID') {
        document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
        res = await post();
        data = await res.json().catch(() => null);
      }
      if (res.status === 409 && data?.code === 'STALE_DATA') {
        hold.release?.();
        setError(data.error || 'Values changed while open. Reloaded latest figures.');
        await load();
        return;
      }
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Failed to apply enriched values.');
        return;
      }
      await onApplyComplete(Number(data.appliedCount ?? chosen.length));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply enriched values.');
    } finally {
      hold.release?.();
      setApplying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="event-enrich-title">
      <div className={styles.modal}>
        <div className={styles.header}>
          <div>
            <h2 id="event-enrich-title" className={styles.title}>
              Enrich Event Details
            </h2>
            <p className={styles.subtitle}>
              Fill official attendance, stadium capacity, and match score from verified fixture &amp; venue records.
            </p>
          </div>
          <button type="button" className={styles.closeButton} onClick={onClose} disabled={applying} aria-label="Close">
            &times;
          </button>
        </div>

        {error && <div className="alert alert-danger mb-3" role="alert">{error}</div>}
        {loading && <p>Checking official fixture and venue records&hellip;</p>}

        {!loading && preview && !preview.available && (
          <div className="alert alert-info mb-3" role="status">
            No linked official fixture or venue capacity record was found for this event yet.
          </div>
        )}

        {!loading && preview && preview.available && (
          <>
            {preview.venueContext && (
              <div className={styles.metaBar}>
                <strong>Verified Venue:</strong>
                <span>
                  {[preview.venueContext.venueName, preview.venueContext.city, preview.venueContext.country]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span>({preview.venueContext.source})</span>
              </div>
            )}

            {actionable.length === 0 ? (
              <div className="alert alert-success mb-3" role="status">
                All available official fields already match this event&apos;s stored values.
              </div>
            ) : (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Apply</th>
                    <th>Field</th>
                    <th>Current</th>
                    <th>Verified Value</th>
                  </tr>
                </thead>
                <tbody>
                  {actionable.map((c) => (
                    <tr key={c.targetVar}>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(selected[c.targetVar])}
                          disabled={applying}
                          onChange={(e) => setSelected((prev) => ({ ...prev, [c.targetVar]: e.target.checked }))}
                        />
                      </td>
                      <td>
                        <span className={styles.fieldName}>{c.label}</span>
                        <span className={styles.fieldMeta}>{c.evidence}</span>
                        {c.status === 'conflict' && (
                          <span className={styles.zeroWarning}>Existing non-zero value — unchecked by default.</span>
                        )}
                      </td>
                      <td className={styles.numericCell}>{c.currentValue.toLocaleString()}</td>
                      <td className={styles.numericCell}>
                        <strong>{c.proposedValue.toLocaleString()}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div className={styles.safetyNotice}>
              Zero synthetic data: only verified figures from linked sports/venue records are proposed. Clicker stats,
              QR scans, Bitly, and report content are never modified.
            </div>
          </>
        )}

        <div className={styles.footer}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={applying}>
            Cancel
          </button>
          {actionable.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleApply}
              disabled={loading || applying || chosen.length === 0}
            >
              {applying ? 'Applying…' : `Apply ${chosen.length} Field${chosen.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
