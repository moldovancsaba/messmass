// tests/layout-studio.test.ts
// WHAT: Unit tests for Unified Metric & Layout Studio (slugifyMetricName,
//     auto-placing unplaced variables sorted by real usage %, and layout validation).

import {
  DEFAULT_EDITOR_LAYOUT,
  DEFAULT_REPORT_LAYOUT,
  mergeUnplacedVariablesIntoLayout,
  slugifyMetricName,
  validateEditorLayoutConfig,
  validateReportLayoutConfig,
} from '@/lib/layoutStudio';

describe('lib/layoutStudio', () => {
  test('slugifyMetricName converts human labels into clean camelCase variable keys', () => {
    expect(slugifyMetricName('VIP Lounge Guests')).toBe('vipLoungeGuests');
    expect(slugifyMetricName('2nd Half Scans!')).toBe('metric2ndHalfScans');
    expect(slugifyMetricName('  Sponsor Booth Visits  ')).toBe('sponsorBoothVisits');
  });

  test('mergeUnplacedVariablesIntoLayout auto-places new editable variables sorted by fill rate and skips external namespaces', () => {
    const merged = mergeUnplacedVariablesIntoLayout(
      DEFAULT_EDITOR_LAYOUT,
      [
        'female', // already placed
        'vipLoungeGuests',
        'boothScans',
        'fanmassPeopleDetections', // external read-only -> excluded
        'camera_gender_female', // external read-only -> excluded
        'reportText1', // editorial -> excluded
      ],
      {
        boothScans: { filledEvents: 8, totalEvents: 10, fillRatePct: 80 },
        vipLoungeGuests: { filledEvents: 2, totalEvents: 10, fillRatePct: 20 },
      },
    );

    const moreSection = merged.sections.find((s) => s.id === 'more_metrics')!;
    const idxBooth = moreSection.variables.indexOf('boothScans');
    const idxVip = moreSection.variables.indexOf('vipLoungeGuests');
    expect(idxBooth).toBeGreaterThan(-1);
    expect(idxVip).toBeGreaterThan(idxBooth); // 80% appears before 20%
    expect(moreSection.variables).not.toContain('fanmassPeopleDetections');
    expect(moreSection.variables).not.toContain('camera_gender_female');
    expect(moreSection.variables).not.toContain('reportText1');
  });

  test('validates default editor and unified report layouts cleanly', () => {
    expect(validateEditorLayoutConfig(DEFAULT_EDITOR_LAYOUT).ok).toBe(true);
    expect(validateReportLayoutConfig(DEFAULT_REPORT_LAYOUT).ok).toBe(true);
    expect(validateEditorLayoutConfig({ sections: [] }).ok).toBe(false);
  });
});
