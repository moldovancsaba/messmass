import fs from 'fs';
import path from 'path';
import { adminNavSections } from '@/lib/adminNavigation';
import { MENU_PERMISSIONS, canAccessMenuItem } from '@/lib/permissions';
import { projectsEntityConfig } from '@/lib/adapters/projectsAdapter';
import { organizationsEntityConfig } from '@/lib/adapters/organizationsAdapter';

const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('EGM Usability Remediation (P0 + P1 + P2a)', () => {
  describe('P0: Event Edit form isolation & no nested forms / bare submit buttons', () => {
    it('AdminEditorScaffold supports afterForm rendered outside the <form> element', () => {
      const src = readRepoFile('components/admin/AdminEditorScaffold.tsx');
      expect(src).toContain('afterForm?: React.ReactNode');
      const formCloseIdx = src.indexOf('</form>');
      const afterFormIdx = src.indexOf('{afterForm}');
      expect(formCloseIdx).toBeGreaterThan(-1);
      expect(afterFormIdx).toBeGreaterThan(formCloseIdx);
    });

    it('Event edit page places PhotoUploadsEditor, DriveFoldersEditor, and BitlyLinksEditor in afterForm', () => {
      const src = readRepoFile('app/admin/events/[id]/edit/page.tsx');
      const afterFormIdx = src.indexOf('afterForm={');
      expect(afterFormIdx).toBeGreaterThan(-1);
      const afterFormSlice = src.slice(afterFormIdx);
      expect(afterFormSlice).toContain('<BitlyLinksEditor');
      expect(afterFormSlice).toContain('<DriveFoldersEditor');
      expect(afterFormSlice).toContain('<PhotoUploadsEditor');
    });

    it('BitlyLinksEditor has no nested <form> in JSX and marks action buttons as type="button"', () => {
      const src = readRepoFile('components/BitlyLinksEditor.tsx');
      const jsxSlice = src.slice(src.indexOf('return ('));
      expect(jsxSlice).not.toMatch(/<form[\s>]/);
      expect(jsxSlice).toContain('type="button"');
    });

    it('ImageUploader marks its action buttons as type="button"', () => {
      const src = readRepoFile('components/ImageUploader.tsx');
      expect(src).toContain('type="button"');
    });
  });

  describe('P1: Unified search, Competitions visibility, and full-page Edit routing', () => {
    it('Competitions nav item is registered in adminNavigation and MENU_PERMISSIONS', () => {
      const entities = adminNavSections.find((s) => s.key === 'entities');
      expect(entities).toBeDefined();
      const compItem = entities?.items.find((i) => i.path === '/admin/competitions');
      expect(compItem).toBeDefined();
      expect(compItem?.label).toBe('Competitions');
      expect(MENU_PERMISSIONS['Competitions']).toBeDefined();
      expect(canAccessMenuItem('admin', 'Competitions')).toBe(true);
      expect(canAccessMenuItem('superadmin', 'Competitions')).toBe(true);
    });

    it('projectsEntityConfig routes Edit directly to full-page /admin/events/[id]/edit', () => {
      const editAction = projectsEntityConfig.actions.find((a) => a.id === 'project-edit');
      expect(editAction).toBeDefined();
      expect(editAction?.execution.kind).toBe('route');
      if (editAction?.execution.kind === 'route') {
        expect(editAction.execution.getHref({ _id: 'abc123' } as never)).toBe('/admin/events/abc123/edit');
      }
    });

    it('organizationsEntityConfig routes Edit and Manage Members to full-page /admin/organizations/[id]/edit', () => {
      const editAction = organizationsEntityConfig.actions.find((a) => a.id === 'organization-edit');
      const membersAction = organizationsEntityConfig.actions.find((a) => a.id === 'organization-manage-members');
      expect(editAction?.execution.kind).toBe('route');
      expect(membersAction?.execution.kind).toBe('route');
      if (editAction?.execution.kind === 'route') {
        expect(editAction.execution.getHref({ _id: 'org1' } as never)).toBe('/admin/organizations/org1/edit');
      }
      if (membersAction?.execution.kind === 'route') {
        expect(membersAction.execution.getHref({ _id: 'org1' } as never)).toBe('/admin/organizations/org1/edit');
      }
    });

    it('organization reports workspace passes organization.slug as publicSlug', () => {
      const src = readRepoFile('app/admin/organizations/[id]/reports/page.tsx');
      expect(src).toContain('publicSlug: data.organization.slug || id');
    });
  });

  describe('P1/P2a: New API routes enforce requireAdmin()', () => {
    it.each([
      'app/api/admin/search/route.ts',
      'app/api/admin/competitions/route.ts',
      'app/api/admin/events/[id]/camera/route.ts',
    ])('%s calls requireAdmin()', (routePath) => {
      const src = readRepoFile(routePath);
      expect(src).toContain('requireAdmin');
    });
  });
});
