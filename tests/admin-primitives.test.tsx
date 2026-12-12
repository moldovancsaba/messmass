/**
 * Milestone 16 admin primitives (issue #566): WorkspaceHeader, StatsStrip, FormSection, AdminEditorScaffold.
 * Server-rendered markup only (the suite runs without a DOM); the submit guard is checked by calling the form's handler.
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

jest.mock('@/components/MaterialIcon', () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <i data-icon={name} />,
}));

import WorkspaceHeader from '@/components/admin/WorkspaceHeader';
import StatsStrip from '@/components/admin/StatsStrip';
import FormSection from '@/components/admin/FormSection';
import AdminEditorScaffold from '@/components/admin/AdminEditorScaffold';

describe('WorkspaceHeader', () => {
  it('renders title, eyebrow, subtitle, status and both action slots in one header', () => {
    const html = renderToStaticMarkup(
      <WorkspaceHeader
        eyebrow="Partners"
        title="Ferencváros"
        subtitle="12 matches"
        status="Active"
        emoji="⚽"
        primaryAction={<button type="button">Edit</button>}
        secondaryActions={<button type="button">Add</button>}
      />
    );
    expect(html).toMatch(/^<header/);
    expect(html).toContain('<h1');
    expect(html).toContain('Ferencváros');
    expect(html).toContain('Partners');
    expect(html).toContain('12 matches');
    // no logo: the standard circle with the initial, not the emoji
    expect(html).toContain('data:image/svg+xml');
    expect(html).toContain('%3EF%3C');
    expect(html).not.toContain('⚽');
    expect(html).toContain('>Edit</button>');
    expect(html).toContain('>Add</button>');
  });

  it('marks inactive, archived and migrated statuses differently from active', () => {
    const active = renderToStaticMarkup(<WorkspaceHeader title="A" status="Active" />);
    const archived = renderToStaticMarkup(<WorkspaceHeader title="A" status="archived" />);
    const cls = (h: string) => h.match(/<span class="([^"]+)">(?:Active|archived)</)?.[1];
    expect(cls(active)).toBeTruthy();
    expect(cls(archived)).toBeTruthy();
    expect(cls(active)).not.toEqual(cls(archived));
  });

  it('prefers the logo over the emoji and gives the logo an alt text', () => {
    const html = renderToStaticMarkup(<WorkspaceHeader title="FTC" logoUrl="https://example.com/ftc.png" emoji="⚽" />);
    expect(html).toContain('alt="FTC logo"');
    expect(html).not.toContain('⚽');
  });

  it('renders no action group, and the standard circle where the logo would be, when nothing is given', () => {
    const html = renderToStaticMarkup(<WorkspaceHeader title="Bare" />);
    expect(html).not.toContain('<button');
    expect(html).toContain('data:image/svg+xml');
  });
});

describe('StatsStrip', () => {
  it('renders one tile per item, formats numbers and labels the region', () => {
    const html = renderToStaticMarkup(
      <StatsStrip
        ariaLabel="Partner metrics"
        items={[
          { label: 'Total Events', value: 1234, icon: 'event' },
          { label: 'Status', value: 'Live', subtext: 'since today' },
        ]}
      />
    );
    expect(html).toContain('aria-label="Partner metrics"');
    expect(html).toContain((1234).toLocaleString());
    expect(html).toContain('Live');
    expect(html).toContain('since today');
    expect(html).toContain('data-icon="event"');
    expect(html.match(/Total Events|Status/g)).toHaveLength(2);
  });
});

describe('FormSection', () => {
  it('links the section to its heading and renders description, badge and children', () => {
    const html = renderToStaticMarkup(
      <FormSection title="Hashtags" description="Tags" badge="Optional">
        <input id="x" />
      </FormSection>
    );
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`<h2 id="${labelledBy}"`);
    expect(html).toContain('Tags');
    expect(html).toContain('Optional');
    expect(html).toContain('<input id="x"');
  });
});

describe('AdminEditorScaffold', () => {
  const base = { header: <h1>Edit</h1>, onSave: jest.fn(), onCancel: jest.fn() };

  it('renders the form with cancel and submit buttons and the error and success banners', () => {
    const html = renderToStaticMarkup(
      <AdminEditorScaffold {...base} error="Failed" successMessage="Saved">
        <input />
      </AdminEditorScaffold>
    );
    expect(html).toContain('<form');
    expect(html).toContain('role="alert"');
    expect(html).toContain('Failed');
    expect(html).toContain('role="status"');
    expect(html).toContain('Save Changes');
    expect(html).toContain('type="submit"');
  });

  it('disables both buttons and shows the busy label while saving', () => {
    const html = renderToStaticMarkup(
      <AdminEditorScaffold {...base} isSaving>
        <input />
      </AdminEditorScaffold>
    );
    expect(html).toContain('Saving…');
    expect(html).toContain('aria-busy="true"');
    expect(html.match(/disabled=""/g)).toHaveLength(2);
  });

  it('calls onSave on submit only when not saving and not disabled', () => {
    const submit = (props: Partial<React.ComponentProps<typeof AdminEditorScaffold>>) => {
      const onSave = jest.fn();
      const tree = AdminEditorScaffold({ ...base, ...props, onSave, children: null }) as React.ReactElement<{ children: React.ReactNode[] }>;
      const form = React.Children.toArray(tree.props.children).find(
        (c): c is React.ReactElement<{ onSubmit: (e: { preventDefault: () => void }) => void }> =>
          React.isValidElement(c) && c.type === 'form'
      );
      form!.props.onSubmit({ preventDefault: () => undefined });
      return onSave.mock.calls.length;
    };
    expect(submit({})).toBe(1);
    expect(submit({ isSaving: true })).toBe(0);
    expect(submit({ disableSave: true })).toBe(0);
  });
});
