// WHAT: "Fanmass analysis" of one event's photos: when Fanmass last worked on them, and "Analyse again".
// WHY: Owner 2026-12-10. Fanmass does the work by itself; this only shows it and asks for it again.
// USAGE: Inside PhotoUploadsEditor, so it is on the same event box as the uploads.

'use client';

import { useState } from 'react';
import drive from './DriveFoldersEditor.module.css';
import styles from './PhotoUploadsEditor.module.css';
import { apiPost } from '@/lib/apiClient';
import type { FanmassActivity as Activity, FanmassSource } from '@/lib/fanmassActivity';

const SOURCE_NAMES: Record<FanmassSource, string> = { upload: 'Uploaded photos', folder: 'Folder photos', camera: 'Camera photos' };

function when(iso: string | null): string {
  const date = new Date(iso ?? '');
  return Number.isNaN(date.getTime()) ? 'not yet' : date.toLocaleString();
}

// WHAT: The state of the last request in plain words; `open` while Fanmass still has work to show for it.
export function requestState(activity: Activity): { text: string; open: boolean } | null {
  const { request } = activity;
  if (!request) return null;
  const asked = `Analysis asked ${when(request.requestedAt)}.`;
  if (!request.accepted || request.photos === null) return { text: `${asked} Waiting for Fanmass.`, open: true };
  const done = activity.sources.reduce((sum, row) => sum + row.sinceRequest, 0);
  if (request.photos === 0) return { text: `${asked} Fanmass holds no photo of this event to analyse again.`, open: false };
  if (done >= request.photos) return { text: `${asked} Done: ${request.photos} photos.`, open: false };
  return { text: `${asked} Fanmass is working: ${done} of ${request.photos} photos done.`, open: true };
}

export default function FanmassActivity({ projectId, activity, onAsked }: { projectId: string; activity: Activity; onAsked: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const state = requestState(activity);

  async function handleAsk() {
    if (busy) return;
    if (!window.confirm('Fanmass will analyse every photo of this event again. It takes about a minute a photo. Continue?')) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiPost('/api/admin/fanmass/commands', { type: 'event.reanalyse', payload: { messmassEventId: projectId } });
      if (!res?.success) throw new Error(res?.error?.message || 'The analysis could not be asked for.');
      onAsked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The analysis could not be asked for.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.section} aria-label="Fanmass analysis">
      <div className={drive.header}>
        <h3 className={drive.title}>Fanmass analysis</h3>
      </div>
      {error && <div className={drive.error} role="alert">{error}</div>}
      {activity.sources.length === 0 ? (
        <div className={drive.empty}>Fanmass has sent no photo results for this event yet.</div>
      ) : (
        <ul className={`${drive.linksList} ${styles.list}`}>
          {activity.sources.map((row) => (
            <li key={row.source} className={drive.linkCard}>
              <div className={drive.linkInfo}>
                <span className={styles.fileName}>{SOURCE_NAMES[row.source]}</span>
                <div className={drive.linkMeta}>
                  <span>{row.analysed} of {row.photos} analysed</span>
                  <span className={drive.separator} aria-hidden="true">•</span>
                  <span>{row.newPeopleCount} with the new people count</span>
                  <span className={drive.separator} aria-hidden="true">•</span>
                  <span>Last: {when(row.lastAnalysedAt)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {state && <p className={drive.inputHint} role="status">{state.text}</p>}
      <div className={styles.actions}>
        <button type="button" className={drive.submitButton} onClick={handleAsk} disabled={busy || activity.request?.accepted === false || activity.sources.length === 0}>
          {busy ? 'Asking…' : 'Analyse again'}
        </button>
      </div>
    </section>
  );
}
