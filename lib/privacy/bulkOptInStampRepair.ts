/**
 * Undo the bulk opt-in stamp of 2026-11-21 17:16:59.984 UTC in the messmass database.
 *
 * WHAT happened: scripts/apply-all-photo-optins.ts (removed with this file) set `optIn` on every Fanmass Camera photo analysis
 * and every SZRT vision analysis, plus `consentStatus`, `gdprConsent`, `marketingConsent` and `rightsGranted` on the SZRT ones,
 * without reading any consent record. Reports count `optIn.received: true` as an opt-in (lib/hashtagReport/measured.ts), so every
 * stamped photo was reported as consented.
 *
 * HOW it is undone (only documents carrying that exact timestamp are touched, field-scoped, nothing deleted):
 *   fanmass_camera_photo_analyses - `optIn` is removed. These analyses arrived 2026-07-30..2026-11-09, before messmass stored the
 *     Camera consent audit; the true record lives in Camera and comes back when Fanmass redelivers the result. Until then the photo
 *     is not counted as an opt-in, which is the honest answer.
 *   szrt_vision_analysis - these are Drive library photos; `optIn` goes back to what Fanmass's own pipeline writes for them
 *     ({ received: true, basis: 'local_drive_policy' }, fanmass scripts/szrt_link_events.py), and the four consent fields that only
 *     the stamp ever wrote are removed.
 */

import type { Document } from 'mongodb';

export const BULK_OPT_IN_STAMP_AT = '2026-11-21T17:16:59.984Z';
export const STAMP_FILTER: Document = { 'optIn.recordedAt': BULK_OPT_IN_STAMP_AT };

export const REPAIRS: { collection: string; update: Document }[] = [
  { collection: 'fanmass_camera_photo_analyses', update: { $unset: { optIn: '' } } },
  {
    collection: 'szrt_vision_analysis',
    update: {
      $set: { optIn: { received: true, basis: 'local_drive_policy' } },
      $unset: { consentStatus: '', gdprConsent: '', marketingConsent: '', rightsGranted: '' },
    },
  },
];
