// tests/kyc-groupings-and-enrichment.test.ts
// WHAT: Unit tests for configurable KYC report groupings (Sponsor IAB Age Brackets,
//     Regulated Legal Age, 3-Way Emotion Valence, Merch Value Tiers, Social Group Size,
//     Brand Safety Policy, validation) and official Event Enrichment (Zero Synthetic Data).

import {
  DEFAULT_KYC_GROUPING_PRESETS,
  evaluateKycGroupingPreset,
  validateKycGroupingPreset,
} from '@/lib/kycGroupings';
import { buildEventEnrichmentPreview, isAllowedEnrichmentTarget } from '@/lib/eventEnrichment';

describe('lib/kycGroupings', () => {
  test('evaluates Sponsor / IAB Age Brackets (<18, 18-24, 25-34, 35-44, 45-54, 55+) from raw ageHistogram', () => {
    const iab = DEFAULT_KYC_GROUPING_PRESETS.find((p) => p.id === 'age_sponsor_iab')!;
    const summary = {
      ageHistogram: {
        '12': 5,
        '17': 5,
        '18': 10,
        '24': 10,
        '30': 25,
        '40': 20,
        '50': 15,
        '62': 10,
        unknown: 4,
      },
    };
    const res = evaluateKycGroupingPreset(iab, summary, 2026);
    expect(res.total).toBe(100);
    expect(res.unknownCount).toBe(4);
    expect(res.rows.map((r) => [r.label, r.count, r.sharePct])).toEqual([
      ['<18', 10, 10],
      ['18–24', 20, 20],
      ['25–34', 25, 25],
      ['35–44', 20, 20],
      ['45–54', 15, 15],
      ['55+', 10, 10],
    ]);
  });

  test('evaluates Regulated Legal Age (<18, 18-20, 21+) and 3-Way Emotion Valence', () => {
    const legal = DEFAULT_KYC_GROUPING_PRESETS.find((p) => p.id === 'age_legal_regulated')!;
    const ageRes = evaluateKycGroupingPreset(legal, { ageHistogram: { '16': 4, '19': 6, '25': 30 } }, 2026);
    expect(ageRes.rows.map((r) => [r.key, r.count])).toEqual([
      ['minor', 4],
      ['young_adult_18_20', 6],
      ['adult_21_plus', 30],
    ]);

    const valence = DEFAULT_KYC_GROUPING_PRESETS.find((p) => p.id === 'emotion_valence_3')!;
    const emoRes = evaluateKycGroupingPreset(valence, {
      emotionProjection: { happy: 70, surprised: 10, neutral: 15, angry: 3, sad: 2 },
    });
    expect(emoRes.rows.map((r) => [r.key, r.count, r.sharePct])).toEqual([
      ['positive', 80, 80],
      ['neutral', 15, 15],
      ['negative', 5, 5],
    ]);
  });

  test('rejects overlapping numeric age brackets during validation', () => {
    const bad = validateKycGroupingPreset({
      id: 'bad_overlap',
      dimension: 'age',
      name: 'Overlapping',
      description: '',
      scope: 'global',
      enabled: true,
      buckets: [
        { key: 'a', label: '0-20', min: 0, max: 20 },
        { key: 'b', label: '18-30', min: 18, max: 30 },
      ],
    });
    expect(bad.ok).toBe(false);
  });
});

describe('lib/eventEnrichment', () => {
  test('extracts verified attendance, score, capacity, and venue while flagging non-zero conflicts', () => {
    expect(isAllowedEnrichmentTarget('eventAttendees')).toBe(true);
    expect(isAllowedEnrichmentTarget('stadiumCapacity')).toBe(true);
    expect(isAllowedEnrichmentTarget('visitQrCode')).toBe(false);
    expect(isAllowedEnrichmentTarget('female')).toBe(false);

    const preview = buildEventEnrichmentPreview({
      project: {
        stats: {
          eventAttendees: 0,
          stadiumCapacity: 20000, // conflict vs verified 22000
          eventResultHome: 2, // matches
          eventResultVisitor: 0, // ready
        },
      },
      fixture: {
        attendance: 18450,
        homeScore: 2,
        awayScore: 1,
        venue: 'Groupama Arena',
        city: 'Budapest',
        country: 'Hungary',
      },
      fixtureSource: 'TheSportsDB Fixtures',
      homePartner: {
        name: 'Ferencvaros',
        stadiumCapacity: 22000,
      },
    });

    const byTarget = new Map(preview.candidates.map((c) => [c.targetVar, c]));
    expect(byTarget.get('eventAttendees')?.status).toBe('ready');
    expect(byTarget.get('eventAttendees')?.proposedValue).toBe(18450);
    expect(byTarget.get('stadiumCapacity')?.status).toBe('conflict');
    expect(byTarget.get('eventResultHome')?.status).toBe('unchanged');
    expect(byTarget.get('eventResultVisitor')?.status).toBe('ready');
    expect(preview.venueContext).toEqual({
      venueName: 'Groupama Arena',
      city: 'Budapest',
      country: 'Hungary',
      source: 'TheSportsDB Fixtures',
    });
  });
});
