// components/PhotoUploadsEditor.tsx
// WHAT: "Upload photos (.zip)" for one event: choose a zip, tick the consent box, upload
//     it in parts, and follow what fanmass did with it.
// WHY: Owner request 2026-12-03: photos uploaded on messmass go to fanmass as a zip and
//     the local system analyses them. Owner answer 675: the uploader must tick a consent
//     box (stored with the upload; no tick, no upload). Answer 676: the zip is kept.
//     Contract: /Users/Shared/Projects/_specs/photo-upload-zip.md.
// HOW: POST /api/photo-uploads starts the upload, then each 4,000,000-byte slice goes to
//     PUT /api/photo-uploads/<uploadId>/parts/<index> (Vercel caps a body at 4.5 MB),
//     each retried up to 3 times. Styles reuse the Drive-folder editor's module (same
//     event box, same look) plus a few GDS-token rules of its own.
// USAGE: In the edit-event FormModal of app/admin/events/page.tsx, in the same box as
//     DriveFoldersEditor.

'use client';

import { useState, useEffect, useCallback, useId } from 'react';
import drive from './DriveFoldersEditor.module.css';
import styles from './PhotoUploadsEditor.module.css';
import { apiPost, apiRequest } from '@/lib/apiClient';

interface PhotoUploadsEditorProps {
  projectId: string;
}

interface PhotoUploadRow {
  uploadId: string;
  fileName: string;
  sizeBytes: number;
  partCount: number;
  partsReceived?: number[];
  status: 'uploading' | 'ready' | 'transferred' | 'failed';
  createdAt: string;
  fanmass?: {
    status: 'received' | 'analysing' | 'done' | 'failed';
    photoCount?: number;
    analysedCount?: number;
    skippedCount?: number;
    error?: string;
  };
}

const MAX_RETRIES = 3;
const MAX_ZIP_BYTES = 2_147_483_648;

function formatSize(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

// WHAT: The state of an upload in plain words, per the contract.
export function uploadStatusText(upload: PhotoUploadRow): { text: string; tone: 'pending' | 'analyzing' | 'complete' | 'error' } {
  const fm = upload.fanmass;
  if (upload.status === 'failed' || fm?.status === 'failed') {
    return { text: `Failed: ${fm?.error || 'no reason given'}`, tone: 'error' };
  }
  if (upload.status === 'uploading') return { text: 'Uploading', tone: 'pending' };
  if (upload.status === 'ready' || !fm) return { text: 'Waiting for Fanmass', tone: 'pending' };
  const photos = fm.photoCount ?? 0;
  const analysed = fm.analysedCount ?? 0;
  if (fm.status === 'done') return { text: `Analysed ${analysed} of ${photos}`, tone: 'complete' };
  if (analysed > 0) return { text: `Analysed ${analysed} of ${photos}`, tone: 'analyzing' };
  return { text: `Received ${photos} photos, analysing`, tone: 'analyzing' };
}

async function sendPart(uploadId: string, index: number, blob: Blob): Promise<void> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    try {
      await apiRequest(`/api/photo-uploads/${uploadId}/parts/${index}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: blob,
      });
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Part ${index + 1} could not be sent.`);
}

export default function PhotoUploadsEditor({ projectId }: PhotoUploadsEditorProps) {
  const fileInputId = useId();
  const consentId = useId();
  const [uploads, setUploads] = useState<PhotoUploadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [inputKey, setInputKey] = useState(0);

  const loadUploads = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/photo-uploads?projectId=${encodeURIComponent(projectId)}`);
      const data = await res.json();
      setUploads(data.success && Array.isArray(data.uploads) ? data.uploads : []);
    } catch (err) {
      console.error('Failed to load photo uploads:', err);
      setUploads([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadUploads();
  }, [loadUploads]);

  function chooseFile(next: File | null) {
    setError('');
    setSuccess('');
    if (next && !/\.zip$/i.test(next.name)) {
      setError('Choose a .zip file.');
      setFile(null);
      return;
    }
    if (next && (next.size <= 0 || next.size > MAX_ZIP_BYTES)) {
      setError('The zip must be larger than 0 bytes and at most 2 GB.');
      setFile(null);
      return;
    }
    setFile(next);
  }

  async function handleUpload() {
    if (!file || !consent || busy) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      const started = await apiPost('/api/photo-uploads', {
        projectId,
        fileName: file.name,
        sizeBytes: file.size,
        consent: true,
      });
      if (!started?.success) throw new Error(started?.error || 'The upload could not be started.');
      const { uploadId, partSize, partCount } = started as { uploadId: string; partSize: number; partCount: number };
      for (let index = 0; index < partCount; index++) {
        setProgress(`Uploading part ${index + 1} of ${partCount}`);
        const blob = file.slice(index * partSize, Math.min(file.size, (index + 1) * partSize));
        await sendPart(uploadId, index, blob);
      }
      setSuccess('Upload complete. Fanmass will pick it up within a minute.');
      setFile(null);
      setConsent(false);
      setInputKey((key) => key + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setProgress('');
      setBusy(false);
      loadUploads();
    }
  }

  return (
    <div className={`${drive.container} ${styles.section}`}>
      <div className={drive.header}>
        <h3 className={drive.title}>
          Upload photos (.zip)
          {uploads.length > 0 && <span className={drive.count}>({uploads.length})</span>}
        </h3>
      </div>

      {error && <div className={drive.error} role="alert">{error}</div>}
      {success && <div className={drive.success} role="status">{success}</div>}

      {/* A plain div, not a <form>: this sits inside FormModal's own <form>, and a
          nested form is invalid HTML whose submit can reach the modal's handler. */}
      <div className={styles.uploadForm}>
        <label htmlFor={fileInputId} className={styles.fieldLabel}>
          Photo archive (.zip)
        </label>
        <input
          key={inputKey}
          id={fileInputId}
          type="file"
          accept=".zip,application/zip"
          className={styles.fileInput}
          disabled={busy}
          onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
        />
        {file && (
          <p className={drive.inputHint}>
            {file.name} · {formatSize(file.size)}
          </p>
        )}
        <div className={styles.consentRow}>
          <input
            id={consentId}
            type="checkbox"
            className={styles.checkbox}
            checked={consent}
            required
            disabled={busy}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <label htmlFor={consentId} className={styles.consentLabel}>
            The people in these photos agreed to the analysis.
          </label>
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={drive.submitButton}
            onClick={handleUpload}
            disabled={!file || !consent || busy}
          >
            {busy ? 'Uploading…' : 'Upload'}
          </button>
          <span className={styles.progress} role="status" aria-live="polite">
            {progress}
          </span>
        </div>
      </div>

      {loading ? (
        <div className={drive.loading}>Loading uploads...</div>
      ) : uploads.length === 0 ? (
        <div className={drive.empty}>No photos uploaded for this event yet.</div>
      ) : (
        <ul className={`${drive.linksList} ${styles.list}`} aria-label="Uploaded photo archives">
          {uploads.map((upload) => {
            const state = uploadStatusText(upload);
            return (
              <li key={upload.uploadId} className={drive.linkCard}>
                <div className={drive.linkInfo}>
                  <span className={styles.fileName}>{upload.fileName}</span>
                  <div className={drive.linkMeta}>
                    <span className={`${drive.statusBadge} ${drive[`status_${state.tone}`] || ''}`}>{state.text}</span>
                    <span className={drive.separator} aria-hidden="true">•</span>
                    <span>{formatSize(upload.sizeBytes)}</span>
                    <span className={drive.separator} aria-hidden="true">•</span>
                    <span>{formatDate(upload.createdAt)}</span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
