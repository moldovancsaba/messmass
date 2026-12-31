// components/UnifiedListView.tsx
// WHAT: Generic list view component for table-based data display
// WHY: Reusable table component with sorting, actions, and configurable columns
// DESIGN SYSTEM: Uses theme.css tokens, follows existing table patterns from /admin/partners

'use client';

import React from 'react';
import type { AdminTableState as GdsAdminTableState } from '@sovereignsquad/gds-admin';
import { ListColumnConfig, ListViewConfig } from '@/lib/adminDataAdapters';
import AdminActionRail from '@/components/admin/AdminActionRail';
import styles from './UnifiedListView.module.css';

interface UnifiedListViewProps<T> {
  /** Array of items to display */
  items: T[];
  /** List view configuration */
  config: ListViewConfig<T>;
  /** Current sort field */
  sortField?: string | null;
  /** Current sort order */
  sortOrder?: 'asc' | 'desc' | null;
  /** Sort change handler */
  onSortChange?: (field: string) => void;
  /** Loading state */
  isLoading?: boolean;
  /** Empty state message */
  emptyTitle?: string;
  emptyMessage?: string;
  /** Empty state icon */
  emptyIcon?: string;
  /** Optional CSS class */
  className?: string;
  /** Optional governed GDS table state */
  tableState?: GdsAdminTableState;
}

/**
 * WHAT: Generic table-based list view component
 * WHY: Consistent table UI across all admin pages with configurable columns
 * 
 * @example
 * <UnifiedListView
 *   items={partners}
 *   config={partnersAdapter.listConfig}
 *   sortField={sortField}
 *   sortOrder={sortOrder}
 *   onSortChange={handleSort}
 * />
 */
export default function UnifiedListView<T extends { _id: string }>({
  items,
  config,
  sortField,
  sortOrder,
  onSortChange,
  isLoading = false,
  emptyTitle = 'Nothing here yet',
  emptyMessage = 'No items found',
  emptyIcon = '📋',
  className = '',
}: UnifiedListViewProps<T>) {
  
  // WHAT: Handle column header click for sorting
  // WHY: Three-state cycle: null → asc → desc → null
  const handleColumnClick = (column: typeof config.columns[0]) => {
    if (!column.sortable || !onSortChange) return;
    const field = column.sortField || column.key;
    onSortChange(field);
  };

  const getMobileClassName = (column: ListColumnConfig<T>, index: number) => {
    const behavior = column.mobile?.behavior || (index === 0 ? 'primary' : 'secondary');

    if (behavior === 'hidden') return styles.mobileHidden;
    if (behavior === 'primary') return styles.mobilePrimary;
    return styles.mobileSecondary;
  };

  // WHAT: Render empty state
  // WHY: User feedback when no data available
  if (!isLoading && items.length === 0) {
    return (
      <div className={styles.emptyState}>
        <div className={styles.emptyIcon}>{emptyIcon}</div>
        <div className={styles.emptyTitle}>{emptyTitle}</div>
        <div className={styles.emptyMessage}>{emptyMessage}</div>
      </div>
    );
  }

  return (
    <div className={`${styles.listContainer} ${className}`}>
      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              {config.columns.map((column) => {
                const field = column.sortField || column.key;
                const isSorted = sortField === field;
                const isSortable = column.sortable && onSortChange;
                
                return (
                  <th
                    key={column.key}
                    className={`
                      ${column.headerClassName || ''}
                      ${isSortable ? styles.sortable : ''}
                      ${isSorted ? styles.sorted : ''}
                    `}
                    tabIndex={isSortable ? 0 : undefined}
                    aria-sort={
                      isSortable
                        ? isSorted
                          ? sortOrder === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                        : undefined
                    }
                    onClick={() => isSortable && handleColumnClick(column)}
                    onKeyDown={(e) => {
                      if (isSortable && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        handleColumnClick(column);
                      }
                    }}
                    // WHAT: Dynamic column width from adapter configuration
                    // WHY: Each column can specify custom width/minWidth in adapter
                    // eslint-disable-next-line react/forbid-dom-props
                    style={{
                      width: column.width,
                      minWidth: column.minWidth,
                    }}
                  >
                    <div className={styles.headerContent}>
                      <span>{column.label}</span>
                      {isSorted && (
                        <span className={styles.sortIndicator} aria-hidden="true">
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </th>
                );
              })}
              {((config.rowActions && config.rowActions.length > 0) || config.actionEmptyStateLabel) && (
                <th>Actions</th>
              )}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              // WHAT: Loading skeleton rows
              // WHY: Visual feedback during data fetch
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={`skeleton-${i}`} className={styles.skeletonRow}>
                  {config.columns.map((column) => (
                    <td key={column.key}>
                      <div className={styles.skeleton} />
                    </td>
                  ))}
                  {((config.rowActions && config.rowActions.length > 0) || config.actionEmptyStateLabel) && (
                    <td className={styles.actionsCell}><div className={styles.skeleton} /></td>
                  )}
                </tr>
              ))
            ) : (
              items.map((item) => {
                const customRowClass = config.rowClassName ? config.rowClassName(item) : '';
                const isClickable = config.isRowClickable ? config.isRowClickable(item) : false;
                
                return (
                  <tr
                    key={item._id}
                    className={`
                      ${styles.row}
                      ${customRowClass}
                      ${isClickable ? styles.clickable : ''}
                    `}
                    onClick={() => {
                      if (isClickable && config.onRowClick) {
                        config.onRowClick(item);
                      }
                    }}
                  >
                    {config.columns.map((column) => (
                      <td
                        key={column.key}
                        className={`${column.className || ''} ${getMobileClassName(column, config.columns.indexOf(column))}`}
                        data-label={column.mobile?.label || column.label}
                      >
                        {column.render ? column.render(item) : String((item as any)[column.key] || '')}
                      </td>
                    ))}
                    {((config.rowActions && config.rowActions.length > 0) || config.actionEmptyStateLabel) && (
                      <td className={styles.actionsCell} data-label="Actions">
                        <AdminActionRail
                          actions={config.rowActions || []}
                          item={item}
                          mode="list-row"
                          emptyStateLabel={config.actionEmptyStateLabel}
                        />
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
