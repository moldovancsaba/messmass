import { readFileSync } from 'node:fs';

describe('organization editor links', () => {
  it('uses the owner ID for organization edits and preserves public report slugs', () => {
    const workspace = readFileSync('components/reports/ReportsWorkspace.tsx', 'utf8');
    expect(workspace).toContain("config.editorHref(config.ownerType === 'organization' ? id : publicSlug,");
    expect(workspace).toContain('config.reportHref(publicSlug, slug)');
    expect(readFileSync('app/admin/organizations/[id]/page.tsx', 'utf8'))
      .toContain('/organization-edit/${organization._id}');
  });
});
