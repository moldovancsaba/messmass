import { ObjectId } from 'mongodb';
import {
  inferEventKind,
  extractOrganiserIdsFromRoles,
  type OrganizationRoleAssignment,
} from '@/lib/sportStructure';

describe('Step 4: Sport structure, multi-organiser roles, and event kinds', () => {
  it('supports multiple organiser roles on the same event (e.g. FIBA owner + MKOSZ local host) while excluding sponsors', () => {
    const fibaId = new ObjectId();
    const mkoszId = new ObjectId();
    const sponsorId = new ObjectId();

    const roles: Array<OrganizationRoleAssignment | { organizationId: ObjectId; role: string }> = [
      { organizationId: fibaId, role: 'owner' },
      { organizationId: mkoszId, role: 'co_organiser', officialLabel: 'Host' },
      // Even if a caller accidentally passed 'sponsor', it must never be treated as an organiser
      { organizationId: sponsorId, role: 'sponsor' },
    ];

    const organiserIds = extractOrganiserIdsFromRoles(roles);
    expect(organiserIds).toContain(fibaId.toString());
    expect(organiserIds).toContain(mkoszId.toString());
    expect(organiserIds).not.toContain(sponsorId.toString());
  });

  it('classifies owner-confirmed report rows and statistics rows as period_report (802, 807)', () => {
    expect(inferEventKind({ eventName: 'MLSZ x SEYU 2023-2025' })).toBe('period_report');
    expect(inferEventKind({ eventName: 'Zenga Kampány 2026 március' })).toBe('period_report');
    expect(inferEventKind({ eventName: 'JANUÁR Statisztika' })).toBe('period_report');
    expect(inferEventKind({ eventName: 'Some Rollup', isSyntheticRollup: true })).toBe('period_report');
  });

  it('classifies matches and tournament days accurately and honours explicit eventKind', () => {
    expect(inferEventKind({ eventName: 'Debreceni VSC x Diósgyőri VTK' })).toBe('match');
    expect(inferEventKind({ eventName: 'FIBA 3x3 World Tour Debrecen' })).toBe('tournament_day');
    expect(inferEventKind({ eventName: 'Custom Activation', eventKind: 'brand_stand' })).toBe('brand_stand');
  });
});
