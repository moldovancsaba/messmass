// tests/ai-analytics-evidence-only.test.ts
// WHAT: The admin AI analytics page never takes an event from a local-library result (its eventId is the retired
//     2026-11-22 placement, owner decision 689); library photos reach events only as Fanmass-placed drive photos.

import { aiPhotoEventMatch } from '@/lib/aiAnalytics';

describe('aiPhotoEventMatch', () => {
  it('leaves the local-library results out of every view', () => {
    expect(aiPhotoEventMatch()).toMatchObject({ status: 'completed', source: { $ne: 'local_storage' } });
    expect(aiPhotoEventMatch('camera')).toMatchObject({ source: { $in: ['camera', null] } });
    expect(aiPhotoEventMatch('local_storage')).toBeNull();
  });
});
