import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// WHAT: ColoredHashtagBubble now renders through GDS's ChoiceChip
// (@sovereignsquad/gds-core/client), which transitively barrel-imports all of
// @mantine/core -- including Textarea/JsonInput, whose react-textarea-autosize
// dependency touches browser-only APIs at module-load time. This suite runs under
// jest-environment-node (no DOM), so merely importing the adapters below (which
// import ColoredHashtagBubble for an unrelated column) crashes before any test
// runs. Stub it out: this suite only asserts AdminActionRail's action-rail
// behavior, never hashtag chip rendering.
jest.mock('@/components/ColoredHashtagBubble', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@mantine/core', () => {
  const actual = jest.requireActual('@mantine/core');
  function MenuTarget({ children }: { children?: React.ReactNode }) {
    return React.createElement(React.Fragment, null, children);
  }
  function MenuDropdown({ children }: { children?: React.ReactNode }) {
    return React.createElement('div', { 'data-menu-dropdown': 'true' }, children);
  }
  function MenuItem({ children, ...rest }: any) {
    return React.createElement('button', { type: 'button', ...rest }, children);
  }
  function MenuComponent({ children }: { children?: React.ReactNode }) {
    return React.createElement('div', { 'data-menu': 'true' }, children);
  }
  MenuComponent.Target = MenuTarget;
  MenuComponent.Dropdown = MenuDropdown;
  MenuComponent.Item = MenuItem;
  return { ...actual, Menu: MenuComponent };
});

import AdminActionRail from '@/components/admin/AdminActionRail';
import { getAdminEntitySurfaceActions } from '@/lib/adminEntitySystem';
import { organizationsEntityConfig } from '@/lib/adapters/organizationsAdapter';
import { partnersEntityConfig } from '@/lib/adapters/partnersAdapter';
import { projectsEntityConfig } from '@/lib/adapters/projectsAdapter';

describe('AdminActionRail', () => {
  const item = { _id: '1', name: 'Test Item' };

  it('renders primary actions and moves lower-priority actions into overflow', () => {
    const html = renderToStaticMarkup(
      <AdminActionRail
        item={item}
        actions={[
          { label: 'Delete', priority: 'danger', variant: 'danger', handler: jest.fn() },
          { label: 'Report', priority: 'primary', variant: 'primary', handler: jest.fn() },
          { label: 'Edit', priority: 'overflow', variant: 'secondary', handler: jest.fn() },
        ]}
      />
    );

    expect(html).toContain('Report');
    expect(html).toContain('More');
    expect(html).toContain('Delete');
    expect(html).toContain('Edit');
  });

  it('uses mobile labels and preserves disabled action state', () => {
    const html = renderToStaticMarkup(
      <AdminActionRail
        item={item}
        actions={[
          {
            label: 'Open Default Report',
            mobileLabel: 'Default Report',
            priority: 'primary',
            variant: 'primary',
            disabled: true,
            handler: jest.fn(),
          },
        ]}
      />
    );

    expect(html).toContain('aria-label="Open Default Report"');
    expect(html).toContain('Default Report');
    expect(html).toContain('disabled=""');
  });

  it('renders a permission-safe empty action state', () => {
    const html = renderToStaticMarkup(
      <AdminActionRail
        item={item}
        actions={[]}
        emptyStateLabel="No actions are available for your role."
      />
    );

    expect(html).toContain('No actions are available for your role.');
  });
});

describe('admin entity mobile action contract', () => {
  it('keeps organization actions role-gated for non-admins and available on cards for admin/superadmin', () => {
    const userActions = getAdminEntitySurfaceActions(
      organizationsEntityConfig,
      { user: { role: 'user' } },
      'card'
    );
    const adminActions = getAdminEntitySurfaceActions(
      organizationsEntityConfig,
      { user: { role: 'admin' } },
      'card'
    );
    const superAdminActions = getAdminEntitySurfaceActions(
      organizationsEntityConfig,
      { user: { role: 'superadmin' } },
      'card'
    );

    expect(userActions).toHaveLength(0);
    expect(adminActions.map((action) => action.label)).toEqual([
      'Classic Report',
      'AI Report',
      'Reports & Variants',
      'Edit',
      'Manage Members',
      'Delete',
    ]);
    expect(superAdminActions.map((action) => action.label)).toEqual([
      'Classic Report',
      'AI Report',
      'Reports & Variants',
      'Edit',
      'Manage Members',
      'Delete',
    ]);
  });

  it('exposes previously list-only partner and project actions on card surfaces', () => {
    const projectCardActions = getAdminEntitySurfaceActions(
      projectsEntityConfig,
      { user: { role: 'admin' } },
      'card'
    );
    const partnerCardActions = getAdminEntitySurfaceActions(
      partnersEntityConfig,
      { user: { role: 'admin' } },
      'card'
    );

    expect(projectCardActions.map((action) => action.label)).toEqual(
      expect.arrayContaining(['Share Report', 'Share Editor', 'Export CSV', 'Metrics Table'])
    );
    expect(partnerCardActions.map((action) => action.label)).toEqual(
      expect.arrayContaining(['Share Report', 'Metrics Table'])
    );
  });
});

// Cmd/Ctrl-click needs a real link: an action with an href is an <a>, a disabled one stays a button.
describe('AdminActionRail actions that open a page', () => {
  const render = (action: Record<string, unknown>) =>
    renderToStaticMarkup(
      React.createElement(AdminActionRail as any, {
        mode: 'list-row',
        item: { id: 'p1' },
        actions: [{ label: 'Open', handler: () => {}, ...action }],
      })
    );

  it('draws an action with an href as a link', () => {
    const html = render({ href: (i: { id: string }) => `/admin/partners/${i.id}` });
    expect(html).toContain('<a ');
    expect(html).toContain('href="/admin/partners/p1"');
    expect(html).not.toContain('<button');
  });

  it('keeps a disabled action a disabled button', () => {
    const html = render({ href: '/x', disabled: true });
    expect(html).toContain('<button');
    expect(html).toContain('disabled');
    expect(html).not.toContain('href="/x"');
  });
});
