import fs from 'fs';
import path from 'path';
import { partnersEntityConfig } from '@/lib/adapters/partnersAdapter';
import { organizationsEntityConfig } from '@/lib/adapters/organizationsAdapter';
import { projectsEntityConfig } from '@/lib/adapters/projectsAdapter';

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Reporting Unification (Waves A, B & C)', () => {
  it('mounts universal ReportModeSwitcher across Classic and AI public report views and removes hardcoded SZRT link', () => {
    for (const rel of [
      'app/report/[slug]/page.tsx',
      'app/partner-report/PartnerReportView.tsx',
      'app/organization-report/OrganizationReportView.tsx',
      'app/competition-report/CompetitionReportView.tsx',
      'components/hashtagReport/FanmassDashboardPage.tsx',
    ]) {
      expect(readRepoFile(rel)).toContain('ReportModeSwitcher');
    }
    expect(readRepoFile('app/partner-report/PartnerReportView.tsx')).not.toContain('/interactive-report/szrt');
  });

  it('standardizes Classic Report and AI Report actions across Event, Partner, and Organization adapters', () => {
    expect(projectsEntityConfig.actions.find((a) => a.id === 'project-open-report')?.label).toBe('Classic Report');
    expect(partnersEntityConfig.actions.find((a) => a.id === 'partner-classic-report')?.label).toBe('Classic Report');
    expect(partnersEntityConfig.actions.find((a) => a.id === 'partner-ai-report')?.label).toBe('AI Report');
    expect(organizationsEntityConfig.actions.find((a) => a.id === 'organization-report')?.label).toBe('Classic Report');
    expect(organizationsEntityConfig.actions.find((a) => a.id === 'organization-ai-report')?.label).toBe('AI Report');

    const orgClassic = organizationsEntityConfig.actions.find((a) => a.id === 'organization-report');
    if (orgClassic?.execution.kind === 'route') {
      expect(orgClassic.execution.getHref({ _id: '123', slug: 'mol' } as never)).toBe('/organization-report/mol');
    }

    const partnerEdit = partnersEntityConfig.actions.find((a) => a.id === 'partner-edit');
    expect(partnerEdit?.execution.kind).toBe('route');
  });

  it('provides /api/admin/reports-directory behind requireAdmin() and wires it into /admin/reports', () => {
    expect(readRepoFile('app/api/admin/reports-directory/route.ts')).toContain('requireAdmin');
    expect(readRepoFile('app/admin/reports/page.tsx')).toContain('/api/admin/reports-directory');
  });

  it('implements Competition AI Report at /interactive-report/competition/[slug] gated by competitionReportAccessIds', () => {
    const src = readRepoFile('app/interactive-report/competition/[slug]/page.tsx');
    expect(src).toContain('competitionReportAccessIds');
    expect(src).toContain('resolveCompetitionReportScope');
    expect(src).toContain('FanmassDashboardPage');
  });

  it('resolveOrganizationReportScope matches multi-org organizationIds and excludes merged docs', () => {
    const src = readRepoFile('lib/reportVariants.ts');
    expect(src).toContain('organizationIds: { $in: relatedOrgIdValues }');
    expect(src).toContain("status: { $ne: 'merged' }");
  });

  it('AI resolveScopeProjectIds delegates organization scope to resolveOrganizationReportScope and excludes merged/period_report', () => {
    const src = readRepoFile('lib/interactiveReportAggregator.ts');
    expect(src).toContain('resolveOrganizationReportScope(db, orgDoc');
    expect(src).toContain('inferEventKind(p) !== "period_report"');
    expect(src).toContain('partner.showOnlyTeam1Events === true');
  });
});
