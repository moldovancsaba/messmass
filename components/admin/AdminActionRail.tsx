// components/admin/AdminActionRail.tsx
// WHAT: Shared admin action surface for list rows, cards, and custom mobile stacks
// WHY: Guarantees visible, accessible actions in mobile portrait without per-page button drift

'use client';

import React from 'react';
import { Menu } from '@mantine/core';
import type { ActionBarProps as GdsActionBarContract } from '@sovereignsquad/gds-core';
import type { AdminSurfaceAction } from '@/lib/adminDataAdapters';
import MaterialIcon from '@/components/MaterialIcon';
import styles from './AdminActionRail.module.css';

type AdminActionRailMode = 'card' | 'list-row' | 'header' | 'inline';

interface AdminActionRailProps<T> {
  actions?: AdminSurfaceAction<T>[];
  item: T;
  mode?: AdminActionRailMode;
  maxVisibleActions?: number;
  emptyStateLabel?: string;
  className?: string;
  gdsGap?: GdsActionBarContract['gap'];
}

function resolveValue<T, V>(
  value: V | ((item: T) => V) | undefined,
  item: T
): V | undefined {
  return typeof value === 'function' ? (value as (item: T) => V)(item) : value;
}

function isMaterialIconName(icon: string): boolean {
  return /^[a-z0-9_]+$/.test(icon);
}

// Takes the already-resolved icon string, not the possibly-function field.
function renderIcon(icon: string | undefined) {
  if (!icon) return null;

  return isMaterialIconName(icon) ? (
    <MaterialIcon name={icon} variant="outlined" className={styles.icon} />
  ) : (
    <span className={styles.emojiIcon} aria-hidden="true">
      {icon}
    </span>
  );
}

function getPriority<T>(action: AdminSurfaceAction<T>) {
  if (action.priority) return action.priority;
  if (action.variant === 'danger') return 'danger';
  if (action.variant === 'primary') return 'primary';
  return 'secondary';
}

function orderActions<T>(actions: AdminSurfaceAction<T>[]) {
  const rank = {
    primary: 0,
    secondary: 1,
    overflow: 2,
    danger: 3,
  } as const;

  return [...actions].sort((a, b) => rank[getPriority(a)] - rank[getPriority(b)]);
}

export default function AdminActionRail<T>({
  actions = [],
  item,
  mode = 'inline',
  maxVisibleActions = mode === 'header' ? 3 : 2,
  emptyStateLabel,
  className = '',
}: AdminActionRailProps<T>) {
  const orderedActions = orderActions(actions);
  const preferredVisible = orderedActions.filter((action) => {
    const priority = getPriority(action);
    return priority === 'primary' || priority === 'secondary';
  });

  const visibleActions = preferredVisible.slice(0, maxVisibleActions);
  const overflowActions = orderedActions.filter((action) => !visibleActions.includes(action));
  const fallbackVisibleActions = visibleActions.length > 0
    ? visibleActions
    : orderedActions.slice(0, Math.min(1, maxVisibleActions));
  const fallbackOverflowActions = visibleActions.length > 0
    ? overflowActions
    : orderedActions.slice(fallbackVisibleActions.length);

  if (orderedActions.length === 0) {
    return emptyStateLabel ? (
      <div className={`${styles.emptyState} ${className}`} aria-live="polite">
        {emptyStateLabel}
      </div>
    ) : null;
  }

  const renderButton = (action: AdminSurfaceAction<T>, location: 'visible' | 'overflow') => {
    const disabled = Boolean(resolveValue(action.disabled, item));
    // Every per-row field must be resolved before it reaches the DOM: a raw
    // function renders as nothing, which is what made these buttons look blank.
    const label = resolveValue(action.label, item);
    const mobileLabel = resolveValue(action.mobileLabel, item);
    const title = resolveValue(action.title, item);
    const icon = resolveValue(action.icon, item);
    const variant = resolveValue(action.variant, item) || 'secondary';
    const ariaLabel = resolveValue(action.ariaLabel, item) || title || label;
    const priority = getPriority(action);
    const href = disabled ? undefined : resolveValue(action.href, item);
    const className = `
          ${styles.actionButton}
          ${styles[`variant-${variant}`]}
          ${styles[`priority-${priority}`]}
          ${action.className || ''}
        `;
    const content = (
      <>
        {renderIcon(icon)}
        <span className={styles.label}>{mobileLabel || label}</span>
      </>
    );

    if (href) {
      return (
        <a
          key={`${location}-${label}`}
          href={href}
          className={className}
          title={title || label}
          aria-label={ariaLabel}
          onClick={(event) => {
            event.stopPropagation();
            // A modified or non-primary click is the browser's own (new tab, new window, download).
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            action.handler(item);
          }}
        >
          {content}
        </a>
      );
    }

    return (
      <button
        key={`${location}-${label}`}
        type="button"
        className={className}
        title={title || label}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          if (!disabled) {
            action.handler(item);
          }
        }}
      >
        {content}
      </button>
    );
  };

  return (
    <div
      className={`${styles.rail} ${styles[`mode-${mode}`]} ${className}`}
      data-admin-action-rail={mode}
    >
      <div className={styles.visibleActions}>
        {fallbackVisibleActions.map((action) => renderButton(action, 'visible'))}
      </div>

      {fallbackOverflowActions.length > 0 && (
        <Menu
          withinPortal
          shadow="md"
          position="bottom-end"
          closeOnClickOutside
          closeOnEscape
          closeOnItemClick
          zIndex={1200}
        >
          <Menu.Target>
            <button
              type="button"
              className={styles.overflowSummary}
              aria-label="Show more actions"
              onClick={(event) => event.stopPropagation()}
            >
              <MaterialIcon name="more_horiz" variant="outlined" className={styles.icon} />
              <span>More</span>
            </button>
          </Menu.Target>
          <Menu.Dropdown>
            {fallbackOverflowActions.map((action) => {
              const label = resolveValue(action.label, item) || 'Action';
              const title = resolveValue(action.title, item);
              const disabled = Boolean(resolveValue(action.disabled, item));
              const href = disabled ? undefined : resolveValue(action.href, item);
              const variant = resolveValue(action.variant, item) || 'secondary';
              const isDanger = variant === 'danger';
              const icon = renderIcon(resolveValue(action.icon, item));

              if (href) {
                return (
                  <Menu.Item
                    mih={44}
                    key={`overflow-${label}`}
                    component="a"
                    href={href}
                    leftSection={icon}
                    color={isDanger ? 'red' : undefined}
                    title={title || label}
                    onClick={(event: React.MouseEvent<HTMLAnchorElement>) => {
                      event.stopPropagation();
                      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      action.handler(item);
                    }}
                  >
                    {label}
                  </Menu.Item>
                );
              }

              return (
                <Menu.Item
                  mih={44}
                  key={`overflow-${label}`}
                  leftSection={icon}
                  color={isDanger ? 'red' : undefined}
                  disabled={disabled}
                  title={title || label}
                  onClick={(event: React.MouseEvent) => {
                    event.stopPropagation();
                    // The closing menu gives focus back to "More" 10 ms later. A dialog opened before that loses its focus to the page behind it.
                    if (!disabled) window.setTimeout(() => action.handler(item), 50);
                  }}
                >
                  {label}
                </Menu.Item>
              );
            })}
          </Menu.Dropdown>
        </Menu>
      )}
    </div>
  );
}
