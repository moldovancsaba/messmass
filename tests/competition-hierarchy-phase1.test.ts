import { ObjectId } from 'mongodb';
import { buildProjectUpdate } from '@/lib/projectUpdate';
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(__dirname, '..');

describe('Phase 1 Competition Hierarchy & Event Edit Upgrade', () => {
  it('buildProjectUpdate persists competitionId, roles, and eventKind', () => {
    const compId = new ObjectId();
    const orgId = new ObjectId();
    const ops = buildProjectUpdate(
      {},
      {
        competitionId: compId.toString(),
        organizationId: orgId.toString(),
        roles: [{ organizationId: orgId.toString(), role: 'organiser' }],
        eventKind: 'match',
      }
    );

    expect(ops.$set.competitionId).toEqual(compId);
    expect(ops.$set.organizationId).toEqual(orgId);
    expect(ops.$set.roles).toEqual([{ organizationId: orgId.toString(), role: 'organiser' }]);
    expect(ops.$set.eventKind).toBe('match');
  });

  it('buildProjectUpdate unsets competitionId when cleared', () => {
    const ops = buildProjectUpdate({ competitionId: new ObjectId() }, { competitionId: '' });
    expect(ops.$unset?.competitionId).toBe('');
  });

  it('GET /api/organizations excludes migrated orgs by default and returns orgType', () => {
    const src = fs.readFileSync(path.join(ROOT, 'app/api/organizations/route.ts'), 'utf8');
    expect(src).toContain("status: { $ne: 'migrated' }");
    expect(src).toContain('orgType:');
  });

  it('Event Edit page separates Commercial Sponsors from Co-Organising Federations and supports Competition auto-inheritance', () => {
    const src = fs.readFileSync(path.join(ROOT, 'app/admin/events/[id]/edit/page.tsx'), 'utf8');
    expect(src).toContain('handleSelectCompetition');
    expect(src).toContain('defaultSponsorIds');
    expect(src).toContain('Commercial Sponsors (Shown in Sponsor Reports)');
    expect(src).toContain('Co-Organising Federations / Bodies (Optional)');
  });

  it('Competition CRUD routes enforce requireAdmin()', () => {
    for (const rel of [
      'app/api/admin/competitions/route.ts',
      'app/api/admin/competitions/[id]/route.ts',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(src).toContain('requireAdmin');
    }
  });

  it('Quick Add and Events Create modal both wire EventHierarchyPicker', () => {
    for (const rel of [
      'app/admin/quick-add/page.tsx',
      'app/admin/events/page.tsx',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(src).toContain('EventHierarchyPicker');
      expect(src).toContain('buildEventHierarchyPayload');
    }
  });
});
