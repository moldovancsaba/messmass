// tests/clicker-delete-all-disabled.test.tsx
// WHAT: "Delete All" in the Clicker Manager is disabled until a clicker set is selected, and its reason reaches
//     screen readers (security-embargo issue 14).
// HOW: The page runs with React's hooks replaced by plain values (no DOM in this test environment) and the hero
//     replaced by a marker, so the action list the page builds is read directly; the hero itself is rendered
//     to markup to check the reason's wiring.

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';

let selectedSetId: string | null = null;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  let calls = 0;
  const fakeState = (init: unknown) => {
    // The 8th useState of ClickerManagerPage is selectedSetId (app/admin/clicker-manager/page.tsx).
    const index = calls++;
    const value = index === 7 && (global as { __pageMode?: boolean }).__pageMode ? selectedSetId : typeof init === 'function' ? (init as () => unknown)() : init;
    return [value, jest.fn()];
  };
  const pageHooks = {
    useState: (init: unknown) => ((global as { __pageMode?: boolean }).__pageMode ? fakeState(init) : actual.useState(init)),
    useEffect: (fn: () => void, deps?: unknown[]) => ((global as { __pageMode?: boolean }).__pageMode ? undefined : actual.useEffect(fn, deps)),
    useCallback: (fn: unknown, deps?: unknown[]) => ((global as { __pageMode?: boolean }).__pageMode ? fn : actual.useCallback(fn, deps)),
    __reset: () => { calls = 0; },
  };
  return { __esModule: true, ...actual, ...pageHooks, default: { ...actual, ...pageHooks } };
});
jest.mock('react-textarea-autosize', () => ({ __esModule: true, default: () => null }));
jest.mock('@sovereignsquad/gds-core/client', () => ({ useGdsConfirm: () => ({ confirm: jest.fn() }) }));
jest.mock('@/components/ReportingWorkspaceNav', () => ({ __esModule: true, default: () => null }));
jest.mock('@/app/admin/clicker-manager/page.module.css', () => ({ __esModule: true, default: {} }), { virtual: true });

import ClickerManagerPage from '@/app/admin/clicker-manager/page';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';

type Action = { label: string; disabled?: boolean; title?: string };
const findHeroActions = (node: unknown): Action[] | null => {
  if (!node || typeof node !== 'object') return null;
  const el = node as { type?: unknown; props?: { actionButtons?: Action[]; children?: unknown } };
  if (el.type === UnifiedAdminHeroWithSearch) return el.props?.actionButtons ?? null;
  const children = el.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = findHeroActions(child);
    if (found) return found;
  }
  return null;
};

const deleteAll = (setId: string | null) => {
  selectedSetId = setId;
  (global as { __pageMode?: boolean }).__pageMode = true;
  (React as unknown as { __reset: () => void }).__reset();
  try {
    return findHeroActions(ClickerManagerPage())?.find((a) => a.label === 'Delete All');
  } finally {
    (global as { __pageMode?: boolean }).__pageMode = false;
  }
};

describe('Clicker Manager "Delete All"', () => {
  it('is disabled with its reason while no clicker set is selected', () => {
    expect(deleteAll(null)).toMatchObject({ disabled: true, title: 'Select a recorder layout first.' });
  });

  it('is enabled once a set is selected', () => {
    const action = deleteAll('65a000000000000000000001');
    expect(action?.disabled).toBe(false);
    expect(action?.title).toBeUndefined();
  });

  it('gives the disabled reason to screen readers', () => {
    const html = renderToStaticMarkup(
      <MantineProvider>
        <UnifiedAdminHeroWithSearch title="Clicker Manager" actionButtons={[{ label: 'Delete All', onClick: () => undefined, disabled: true, title: 'Select a recorder layout first.' }, { label: 'Refresh', onClick: () => undefined }]} />
      </MantineProvider>,
    );
    const describedBy = html.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(describedBy).toBeTruthy();
    expect(html).toContain(`<span id="${describedBy}" class="sr-only">Select a recorder layout first.</span>`);
    expect(html.match(/aria-describedby=/g)).toHaveLength(1); // the enabled button has none
  });
});
