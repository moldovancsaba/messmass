// tests/fanmass-photo-opt-in.test.ts
// WHAT: A Fanmass photo result is stored only with a recorded opt-in (no consent text, no identity).
// WHY: Photos are analysed and shown only with an opt-in, so every stored result must say so; a result without one is
//     refused instead of being stored as "opt-in unknown".

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({ collection: () => ({}) }) }) }));
jest.mock('@/lib/fanmassIntegration', () => ({ __esModule: true, getDb: jest.fn(), nowIso: () => '2026-11-13T00:00:00.000Z' }));
jest.mock('@/lib/fanmassMapping', () => ({ __esModule: true, pushEventStats: jest.fn() }));
jest.mock('@/lib/fanmassAnalyticsVariables', () => ({ __esModule: true, ensureFanmassAnalyticsVariables: jest.fn() }));

import { aggregatePhotos, CAMERA_OPT_IN_BASES, OPT_IN_CUTOFF_ISO, parsePhotoOptIn } from '@/lib/fanmassPhotoAnalyses';

const valid = { received: true, basis: 'camera_consent_audit', recordedAt: '2026-11-01T10:00:00.000Z', kinds: ['terms', 'privacy', 'terms'] };

describe('parsePhotoOptIn', () => {
  it('keeps a valid record, de-duplicated and sorted, and nothing else', () => {
    expect(parsePhotoOptIn({ ...valid, checkboxText: 'I agree to everything' })).toEqual({
      received: true,
      basis: 'camera_consent_audit',
      recordedAt: '2026-11-01T10:00:00.000Z',
      kinds: ['privacy', 'terms'],
    });
  });

  it('accepts a record without kinds', () => {
    const { kinds, ...withoutKinds } = valid;
    expect(parsePhotoOptIn(withoutKinds).kinds).toEqual([]);
  });

  it.each([
    ['nothing', undefined, 'MISSING_OPT_IN'],
    ['received false', { ...valid, received: false }, 'MISSING_OPT_IN'],
    ['another basis', { ...valid, basis: 'local_drive_policy' }, 'INVALID_OPT_IN'],
    ['no time', { ...valid, recordedAt: '' }, 'INVALID_OPT_IN'],
    ['a time that is no date', { ...valid, recordedAt: 'yesterday' }, 'INVALID_OPT_IN'],
    ['kinds that are not names', { ...valid, kinds: ['I agree to the terms'] }, 'INVALID_OPT_IN'],
  ])('refuses %s with a 400', (_label, input, code) => {
    expect(() => parsePhotoOptIn(input)).toThrow(expect.objectContaining({ status: 400, code }));
  });

  it('accepts camera_owner_media_use, also after the cutoff, and keeps the basis', () => {
    expect(parsePhotoOptIn({ received: true, basis: 'camera_owner_media_use', recordedAt: '2026-12-01T09:12:00.000Z' }))
      .toEqual({ received: true, basis: 'camera_owner_media_use', recordedAt: '2026-12-01T09:12:00.000Z', kinds: [] });
  });

  it('accepts camera_pre_cutoff_policy before the cutoff', () => {
    expect(parsePhotoOptIn({ received: true, basis: 'camera_pre_cutoff_policy', recordedAt: '2026-11-23T18:40:11.000Z' }).basis)
      .toBe('camera_pre_cutoff_policy');
  });

  it('accepts an offset time that is before the cutoff as an instant', () => {
    expect(parsePhotoOptIn({ received: true, basis: 'camera_pre_cutoff_policy', recordedAt: '2026-12-01T00:30:00+01:00' }).recordedAt)
      .toBe('2026-12-01T00:30:00+01:00');
  });

  it.each([
    ['pre-cutoff at the cutoff', { received: true, basis: 'camera_pre_cutoff_policy', recordedAt: '2026-12-01T00:00:00Z' }],
    ['pre-cutoff after the cutoff', { received: true, basis: 'camera_pre_cutoff_policy', recordedAt: '2026-12-02T10:00:00Z' }],
    ['kinds on the owner basis', { received: true, basis: 'camera_owner_media_use', recordedAt: '2026-12-01T09:12:00Z', kinds: ['marketing'] }],
    ['kinds on the pre-cutoff basis', { received: true, basis: 'camera_pre_cutoff_policy', recordedAt: '2026-11-01T09:12:00Z', kinds: ['terms'] }],
  ])('refuses %s with 400 INVALID_OPT_IN', (_label, input) => {
    expect(() => parsePhotoOptIn(input)).toThrow(expect.objectContaining({ status: 400, code: 'INVALID_OPT_IN' }));
  });

  it('names the three accepted bases when refusing another', () => {
    expect(() => parsePhotoOptIn({ ...valid, basis: 'local_drive_policy' }))
      .toThrow('optIn.basis must be one of camera_consent_audit, camera_owner_media_use, camera_pre_cutoff_policy.');
    expect(CAMERA_OPT_IN_BASES).toHaveLength(3);
    expect(OPT_IN_CUTOFF_ISO).toBe('2026-12-01T00:00:00.000Z');
  });

  it('counts a pre-cutoff result as an opt-in photo, never as a marketing opt-in', () => {
    const photo = { optIn: parsePhotoOptIn({ received: true, basis: 'camera_pre_cutoff_policy', recordedAt: '2026-11-23T18:40:11.000Z' }) };
    const summary = aggregatePhotos('65a000000000000000000011', [photo]) as { optInPhotos: number };
    expect(summary.optInPhotos).toBe(1);
    expect(photo.optIn.kinds).not.toContain('marketing');
  });
});
