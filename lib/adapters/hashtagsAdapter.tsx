// lib/adapters/hashtagsAdapter.tsx
// WHAT: Adapter configuration for Hashtags admin page
// WHY: Defines list/card view structure for hashtag data
// USAGE: Import and pass to UnifiedAdminPage component

import React from 'react';
import { AdminPageAdapter } from '../adminDataAdapters';
import { HashtagDTO } from '../types/api';
import ColoredHashtagBubble from '@/components/ColoredHashtagBubble';

/**
 * WHAT: Complete adapter configuration for Hashtags page
 * WHY: Single source of truth for how hashtags are displayed
 * 
 * @example
 * <UnifiedAdminPage
 *   adapter={hashtagsAdapter}
 *   items={hashtags}
 *   title="Hashtags"
 * />
 */
export const hashtagsAdapter: AdminPageAdapter<HashtagDTO> = {
  pageName: 'hashtags',
  defaultView: 'card',
  
  listConfig: {
    columns: [
      {
        key: 'hashtag',
        label: 'Hashtag',
        sortable: true,
        minWidth: '200px',
        render: (hashtag) => (
          <ColoredHashtagBubble
            hashtag={hashtag.hashtag}
            interactive={false}
          />
        ),
      },
      {
        key: 'count',
        label: 'Usage Count',
        sortable: true,
        width: '150px',
        render: (hashtag) => (
          <span className="adapter-primary-field">
            {hashtag.count.toLocaleString()} project{hashtag.count !== 1 ? 's' : ''}
          </span>
        ),
      },
      {
        key: 'color',
        label: 'Color',
        width: '100px',
        render: (hashtag) =>
          hashtag.color ? (
            // WHAT: Dynamic color preview from hashtag
            // WHY: Background color is data-driven from database
            <div className="adapter-color-preview" style={{ backgroundColor: hashtag.color }} title={hashtag.color} /> // eslint-disable-line react/forbid-dom-props
          ) : (
            <span className="text-gray-400 text-sm">Default</span>
          ),
      },
    ],
    rowActions: [
      {
        label: 'View Projects',
        icon: '🔍',
        variant: 'primary',
        href: (hashtag) => `/admin/filter?hashtag=${encodeURIComponent(hashtag.hashtag)}`,
        handler: (hashtag) => {
          window.location.href = `/admin/filter?hashtag=${encodeURIComponent(hashtag.hashtag)}`;
        },
        title: 'View all projects with this hashtag',
      },
    ],
  },

  cardConfig: {
    primaryField: (hashtag) => (
      <ColoredHashtagBubble
        hashtag={hashtag.hashtag}
        interactive={false}
      />
    ),
    secondaryField: (hashtag) => 
      `Used in ${hashtag.count} project${hashtag.count !== 1 ? 's' : ''}`,
    metaFields: [
      {
        key: 'color',
        label: 'Color',
        icon: '🎨',
        render: (hashtag) => hashtag.color || 'Default',
      },
      {
        key: 'count',
        label: 'Projects',
        icon: '📊',
        render: (hashtag) => hashtag.count.toLocaleString(),
      },
    ],
    cardActions: [
      {
        label: 'View Projects',
        icon: '🔍',
        variant: 'primary',
        href: (hashtag) => `/admin/filter?hashtag=${encodeURIComponent(hashtag.hashtag)}`,
        handler: (hashtag) => {
          window.location.href = `/admin/filter?hashtag=${encodeURIComponent(hashtag.hashtag)}`;
        },
      },
      {
        // messmass#244 Phase B. The variant backend has always accepted
        // ownerType 'hashtag'; without this link the workspace existed but
        // could not be reached, which is the same as not existing.
        label: 'Reports',
        icon: '📄',
        variant: 'secondary',
        href: (hashtag) => `/admin/hashtags/${encodeURIComponent(hashtag.hashtag)}/reports`,
        handler: (hashtag) => {
          window.location.href = `/admin/hashtags/${encodeURIComponent(hashtag.hashtag)}/reports`;
        },
      },
    ],
  },

  searchFields: ['hashtag'],
  emptyStateMessage: 'No hashtags found. Hashtags are automatically created when you add them to projects.',
  emptyStateIcon: '🏷️',
};
