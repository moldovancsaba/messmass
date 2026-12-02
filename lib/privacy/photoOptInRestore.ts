/**
 * The opt-in a Fanmass photo analysis should carry, for analyses left without one after the bulk stamp was undone (2026-11-30).
 *
 * WHY here and not a Fanmass redelivery: these analyses never went through Fanmass's delivery outbox with an opt-in (the 100 Camera
 * ones are marked as sent, the 10,837 local-storage ones were imported directly by
 * the local photo bridge script, scripts/bridgeLocalStoragePhotosToEvents.ts, removed in messmass issue 627 because it also wrote
 * moderation results and people boxes nobody measured), so `camera_redeliver_opt_in.py` finds none of them.
 * The rules are Fanmass's own (fanmass services/opt_in.py), so the result is the same record a redelivery would carry:
 *   Camera photo  - `cameraOptInRecord`: only Camera's explicit `received` status with a complete, timestamped consent audit gives a
 *                   record (basis `camera_consent_audit`); anything else gives none and the photo stays without an opt-in.
 *   local storage - owner rule 2026-11-13: a photo reaches the local drive only when its opt-in exists, so the drive is the basis
 *                   (`local_drive_policy`), recorded when messmass received the analysis.
 */

import type { Document } from 'mongodb';

const KNOWN_KINDS = new Set(['terms', 'cookies', 'privacy', 'marketing']);

export type PhotoOptIn = { received: true; basis: 'camera_consent_audit' | 'local_drive_policy'; recordedAt: string; kinds?: string[] };

const text = (value: unknown) => String(value ?? '').trim();

/** Port of fanmass `camera_opt_in_record`: the opt-in from Camera's consent audit, or null without a valid one. */
export function cameraOptInRecord(submission: Document): PhotoOptIn | null {
  if (text(submission.consentStatus).toLowerCase() !== 'received') return null;
  const audit = submission.consents;
  if (!Array.isArray(audit) || audit.length === 0) return null;
  let latest: number | null = null;
  const kinds = new Set<string>();
  for (const record of audit) {
    if (!record || typeof record !== 'object') return null;
    const accepted = record.accepted === true || (record.accepted === false && record.required === false);
    const at = Date.parse(text(record.acceptedAt));
    if (!text(record.pageId) || !['accept', 'cta'].includes(text(record.pageType)) || !text(record.checkboxText) || !accepted || Number.isNaN(at)) return null;
    latest = latest === null ? at : Math.max(latest, at);
    const kind = text(record.kind).toLowerCase();
    if (record.accepted === true && KNOWN_KINDS.has(kind)) kinds.add(kind);
  }
  if (latest === null) return null;
  return { received: true, basis: 'camera_consent_audit', recordedAt: new Date(latest).toISOString(), ...(kinds.size ? { kinds: [...kinds].sort() } : {}) };
}

/** The drive-policy opt-in of a local-storage photo, recorded when messmass received it. */
export function localDriveOptInRecord(receivedAt: unknown): PhotoOptIn {
  const at = receivedAt instanceof Date ? receivedAt : new Date(text(receivedAt));
  return { received: true, basis: 'local_drive_policy', recordedAt: Number.isNaN(at.getTime()) ? new Date().toISOString() : at.toISOString() };
}

export const isLocalStorage = (analysis: Document) => text(analysis.source) === 'local_storage' || text(analysis.sourceType).startsWith('local_storage');
