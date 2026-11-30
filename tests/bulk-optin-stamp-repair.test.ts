import { BULK_OPT_IN_STAMP_AT, REPAIRS, STAMP_FILTER } from '@/lib/privacy/bulkOptInStampRepair';

describe('bulk opt-in stamp repair', () => {
  it('touches only documents with the exact stamp time', () => {
    expect(STAMP_FILTER).toEqual({ 'optIn.recordedAt': '2026-11-21T17:16:59.984Z' });
    expect(BULK_OPT_IN_STAMP_AT).toBe('2026-11-21T17:16:59.984Z');
  });

  it('removes the invented Camera opt-in and restores the Drive policy on SZRT photos, field-scoped only', () => {
    const byName = Object.fromEntries(REPAIRS.map((r) => [r.collection, r.update]));
    expect(byName.fanmass_camera_photo_analyses).toEqual({ $unset: { optIn: '' } });
    expect(byName.szrt_vision_analysis.$set).toEqual({ optIn: { received: true, basis: 'local_drive_policy' } });
    expect(Object.keys(byName.szrt_vision_analysis.$unset).sort()).toEqual(['consentStatus', 'gdprConsent', 'marketingConsent', 'rightsGranted']);
    for (const { update } of REPAIRS) expect(Object.keys(update).every((op) => op === '$set' || op === '$unset')).toBe(true);
  });
});
