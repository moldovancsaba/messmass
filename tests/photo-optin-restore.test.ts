import { cameraOptInRecord, isLocalStorage, localDriveOptInRecord } from '@/lib/privacy/photoOptInRestore';

const row = (extra: Record<string, unknown> = {}) => ({
  pageId: 'p1', pageType: 'accept', checkboxText: 'I accept', accepted: true, acceptedAt: '2026-10-01T10:00:00Z', kind: 'terms', ...extra,
});

describe('photo opt-in restore (same rules as fanmass services/opt_in.py)', () => {
  it('gives a Camera record only for received with a complete audit', () => {
    expect(cameraOptInRecord({ consentStatus: 'received', consents: [row(), row({ kind: 'privacy', acceptedAt: '2026-10-01T10:05:00Z' })] }))
      .toEqual({ received: true, basis: 'camera_consent_audit', recordedAt: '2026-10-01T10:05:00.000Z', kinds: ['privacy', 'terms'] });
    expect(cameraOptInRecord({ consentStatus: 'expired', consents: [row()] })).toBeNull();
    expect(cameraOptInRecord({ consentStatus: 'received', consents: [] })).toBeNull();
    expect(cameraOptInRecord({ consentStatus: 'received', consents: [row({ acceptedAt: '' })] })).toBeNull();
    expect(cameraOptInRecord({ consentStatus: 'received', consents: [row({ accepted: false, required: true })] })).toBeNull();
  });

  it('an optional box left unticked does not void the record and is not a kind', () => {
    expect(cameraOptInRecord({ consentStatus: 'received', consents: [row(), row({ kind: 'marketing', accepted: false, required: false })] })?.kinds).toEqual(['terms']);
  });

  it('local storage photos rest on the drive policy, recorded when messmass received them', () => {
    expect(localDriveOptInRecord('2026-08-01T12:59:16.000Z')).toEqual({ received: true, basis: 'local_drive_policy', recordedAt: '2026-08-01T12:59:16.000Z' });
    expect(isLocalStorage({ source: 'local_storage', sourceType: 'local_storage_pipeline' })).toBe(true);
    expect(isLocalStorage({ source: 'camera', sourceType: 'camera_photo_pipeline' })).toBe(false);
  });
});
