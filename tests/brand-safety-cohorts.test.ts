// tests/brand-safety-cohorts.test.ts
// WHAT: Unit tests for Brand & Club Reputation Protection metrics, risk-tier
//     classification (critical vs commercial vs quality), and 3-cohort stat
//     derivation in lib/brandSafetyAnalytics.ts.

import {
  classifyPhotoRiskTier,
  computeBrandSafetySummary,
  deriveBrandSafetyReportStats,
} from '@/lib/brandSafetyAnalytics';

describe('lib/brandSafetyAnalytics', () => {
  test('classifies critical reputation, commercial/sponsor, quality, and clean photos accurately', () => {
    expect(
      classifyPhotoRiskTier({ vettingStatus: 'rejected', rejectReasons: ['offensive_gesture'], summary: {} }),
    ).toBe('critical');
    expect(
      classifyPhotoRiskTier({ vettingStatus: 'rejected', rejectReasons: ['competitor_brand'], summary: {} }),
    ).toBe('commercial');
    expect(
      classifyPhotoRiskTier({ vettingStatus: 'rejected', rejectReasons: ['poor_quality'], summary: { moderation: { flagged: false, flags: [] } } }),
    ).toBe('quality');
    expect(
      classifyPhotoRiskTier({ vettingStatus: 'approved', summary: { moderation: { flagged: false, flags: [] } } }),
    ).toBe('clean');
    // AI nudity flag overrides poor_quality reason into critical tier
    expect(
      classifyPhotoRiskTier({ vettingStatus: 'rejected', rejectReasons: ['poor_quality'], summary: { moderation: { flagged: true, flags: ['nudity'] } } }),
    ).toBe('critical');
  });

  test('computes Brand & Club Reputation Protection % and separates quality rejections from reputation threats', () => {
    const photos = [
      // 3 clean approved photos
      {
        vettingStatus: 'approved',
        summary: {
          brandMentions: [{ name: 'Adidas', count: 1 }],
          clubMentions: [{ name: 'Ferencvaros', count: 1 }],
          moderation: { flagged: false, flags: [] },
        },
      },
      {
        vettingStatus: 'approved',
        summary: {
          brandMentions: [{ name: 'Adidas', count: 1 }],
          clubMentions: [{ name: 'Ferencvaros', count: 1 }],
          moderation: { flagged: false, flags: [] },
        },
      },
      {
        vettingStatus: 'approved',
        summary: {
          brandMentions: [{ name: 'Nike', count: 1 }],
          clubMentions: [],
          moderation: { flagged: false, flags: [] },
        },
      },
      // 1 critical rejected photo (offensive gesture) wearing Adidas + Ferencvaros
      {
        vettingStatus: 'rejected',
        rejectReasons: ['offensive_gesture'],
        summary: {
          brandMentions: [{ name: 'Adidas', count: 1 }],
          clubMentions: [{ name: 'Ferencvaros', count: 1 }],
          moderation: { flagged: true, flags: ['middleFinger'] },
        },
      },
      // 1 commercial rejected photo (competitor brand: Pepsi)
      {
        vettingStatus: 'rejected',
        rejectReasons: ['competitor_brand'],
        summary: {
          brandMentions: [{ name: 'Pepsi', count: 1 }],
          clubMentions: [],
          moderation: { flagged: false, flags: [] },
        },
      },
      // 1 quality rejected photo (blurry) wearing Adidas — MUST NOT inflate reputation threats!
      {
        vettingStatus: 'rejected',
        rejectReasons: ['poor_quality'],
        summary: {
          brandMentions: [{ name: 'Adidas', count: 1 }],
          clubMentions: [{ name: 'Ferencvaros', count: 1 }],
          moderation: { flagged: false, flags: [] },
        },
      },
    ];

    const safety = computeBrandSafetySummary(photos);

    expect(safety.totalAnalysed).toBe(6);
    expect(safety.approvedPhotos).toBe(3);
    expect(safety.rejectedPhotos).toBe(3);
    expect(safety.publishedSafePhotos).toBe(3);
    expect(safety.publishedSafetyPct).toBe(100);

    // Only 2 of the 3 rejected photos are reputation/commercial threats (blurry is quality)
    expect(safety.riskTiers).toEqual({ critical: 1, commercial: 1, quality: 1 });
    expect(safety.reputationThreatsIntercepted).toBe(2);
    expect(safety.reputationThreatsTotal).toBe(2);
    expect(safety.threatInterceptionPct).toBe(100);

    // Adidas: 2 approved, 1 unsafe intercepted, 1 quality intercepted -> 1/(2+1) = 33.3%
    const adidas = safety.brandProtection.find((b) => b.name === 'Adidas');
    expect(adidas).toEqual({
      name: 'Adidas',
      approved: 2,
      interceptedUnsafe: 1,
      interceptedQuality: 1,
      protectedPct: 33.3,
    });

    // Ferencvaros: 2 approved, 1 unsafe intercepted, 1 quality intercepted -> 33.3%
    const club = safety.clubProtection.find((c) => c.name === 'Ferencvaros');
    expect(club).toEqual({
      name: 'Ferencvaros',
      approved: 2,
      interceptedUnsafe: 1,
      interceptedQuality: 1,
      protectedPct: 33.3,
    });

    // Competitor ambush blocked: Pepsi
    expect(safety.competitorIntercepts).toEqual({
      photos: 1,
      brands: [{ name: 'Pepsi', count: 1 }],
    });

    // Derived flat stats for variables_metadata / report formulas
    const flat = deriveBrandSafetyReportStats(safety, {
      rejected: { peopleCounts: { measured: 4 } },
      all: { peopleCounts: { measured: 10 } },
    });
    expect(flat.fanmassBrandSafetyPublishedPct).toBe(100);
    expect(flat.fanmassBrandSafetyThreatInterceptionPct).toBe(100);
    expect(flat.fanmassBrandSafetyInterceptedCount).toBe(2);
    expect(flat.fanmassBrandSafetyCriticalCount).toBe(1);
    expect(flat.fanmassBrandSafetyCommercialCount).toBe(1);
    expect(flat.fanmassBrandSafetyQualityRejectedCount).toBe(1);
    expect(flat.fanmassBrandSafetyBrandIncidentsProtected).toBe(2); // Adidas + Pepsi
    expect(flat.fanmassBrandSafetyClubIncidentsProtected).toBe(1); // Ferencvaros
    expect(flat.fanmassBrandSafetyCompetitorBlockedCount).toBe(1);
    expect(flat.fanmassRejectedPhotosCount).toBe(3);
    expect(flat.fanmassRejectedPeopleDetections).toBe(4);
    expect(flat.fanmassAllPhotosCount).toBe(6);
    expect(flat.fanmassAllPeopleDetections).toBe(10);
  });
});
