// lib/adapters/partnersAdapter.tsx
// WHAT: Adapter configuration for Partners admin page
// WHY: Defines list/card view structure for partners data
// USAGE: Import and pass to UnifiedAdminPage component

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AdminPageAdapter } from '../adminDataAdapters';
import { PartnerResponse } from '../partner.types';
import type { AdminEntityConfig } from '@/lib/adminEntitySystem';
import ColoredHashtagBubble from '@/components/ColoredHashtagBubble';
import LogoImage from '@/components/LogoImage';

export const partnersEntityConfig: AdminEntityConfig<PartnerResponse> = {
  entityKey: 'partner',
  pageName: 'partners',
  displayName: 'Partner',
  supportedViews: ['list', 'card'],
  capabilities: ['create', 'edit', 'delete', 'report', 'share', 'edit-content', 'analytics', 'kyc', 'report-workspace'],
  search: {
    fields: ['name', 'hashtags', 'categorizedHashtags'],
    placeholder: 'Search partners...',
  },
  permissionRequirements: ['admin'],
  actions: [
    {
      id: 'partner-classic-report',
      label: 'Classic Report',
      mobileLabel: 'Classic',
      title: 'Open Public Classic Partner Report',
      icon: 'bar_chart',
      variant: 'primary',
      priority: 'primary',
      requiredCapabilities: ['report'],
      requiredPermissions: ['authenticated'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/partner-report/${partner.viewSlug || partner._id}`,
      },
    },
    {
      id: 'partner-ai-report',
      label: 'AI Report',
      mobileLabel: 'AI Report',
      title: 'Open Fanmass AI Analytics Report',
      icon: 'insights',
      variant: 'secondary',
      priority: 'secondary',
      requiredCapabilities: ['report'],
      requiredPermissions: ['authenticated'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/interactive-report/partner/${partner.viewSlug || partner._id}`,
      },
    },
    {
      id: 'partner-reports-workspace',
      label: 'Reports & Variants',
      mobileLabel: 'Variants',
      icon: 'view_list',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['report-workspace'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/admin/partners/${partner._id}/reports`,
      },
    },
    {
      id: 'partner-detail',
      label: 'Overview',
      mobileLabel: 'Overview',
      icon: 'open_in_new',
      variant: 'secondary',
      priority: 'overflow',
      requiredPermissions: ['authenticated'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/admin/partners/${partner._id}`,
      },
    },
    /* The 'partner-open-editor' action was removed here (messmass#244 Phase E,
     * "remove Open Editor dependency from list views after parity is proven").
     *
     * Its predecessor comment said /partner-edit had "no parity in the reports
     * workspace". That is no longer true, and was the thing to check rather
     * than inherit: the workspace renders an Edit Report link per variant, and
     * for the default variant it resolves to exactly the URL this action used —
     * /partner-edit/{viewSlug} — while every other variant gets
     * ?variant={slug}, which this action could never reach. The workspace is a
     * strict superset, so the list view now has one primary entry instead of
     * two that disagree about which report you are editing.
     *
     * This does NOT extend to events. /edit/{editSlug} in projectsAdapter stays:
     * events are not a report-variant owner type, there is no events workspace,
     * and that editor is live data capture at events. Removing it there would
     * not be finishing Phase E, it would be deleting the capture workflow.
     */
    {
      id: 'partner-report-share',
      label: 'Share Report',
      mobileLabel: 'Share',
      icon: 'ios_share',
      variant: 'secondary',
      priority: 'secondary',
      requiredCapabilities: ['report', 'share'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'share',
        shareKey: 'partner-report',
        getResourceId: (partner) => partner.viewSlug || partner._id || '',
      },
    },
    {
      id: 'partner-kyc',
      label: 'KYC Data',
      mobileLabel: 'KYC',
      icon: 'table_chart',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['kyc'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/admin/partners/${partner._id}/kyc-data`,
      },
    },
    {
      id: 'partner-analytics',
      label: 'Analytics',
      icon: 'insert_chart',
      variant: 'primary',
      priority: 'secondary',
      requiredCapabilities: ['analytics'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/admin/partners/${partner._id}/analytics`,
      },
    },
    {
      id: 'partner-edit',
      label: 'Edit',
      mobileLabel: 'Edit',
      title: 'Open Full-Page Partner Setup & Edit Workspace',
      icon: 'edit',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['edit'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (partner) => `/admin/partners/${partner._id}/edit`,
      },
    },
    {
      id: 'partner-delete',
      label: 'Delete',
      icon: '🗑️',
      variant: 'danger',
      priority: 'danger',
      requiredCapabilities: ['delete'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'mutation',
        mutationKey: 'delete-partner',
        confirmMessage: (partner) => `Delete partner "${partner.name}"? This action cannot be undone.`,
      },
    },
  ],
};

/**
 * WHAT: Complete adapter configuration for Partners page
 * WHY: Single source of truth for how partners are displayed in list and card views
 * 
 * @example
 * <UnifiedAdminPage
 *   adapter={partnersAdapter}
 *   items={partners}
 *   title="Partners"
 * />
 */
export const partnersAdapter: AdminPageAdapter<PartnerResponse> = {
  // WHAT: Page identifier for localStorage persistence
  pageName: 'partners',
  
  // WHAT: Default view mode (list or card)
  defaultView: 'card',
  
  // WHAT: List view configuration (table layout)
  listConfig: {
    columns: [
      {
        key: 'emoji',
        label: 'Icon',
        width: '60px',
        className: 'text-center',
        mobile: { behavior: 'hidden' },
        render: (partner) => (
          <span className="text-2xl">{partner.showEmoji !== false ? partner.emoji : ''}</span>
        ),
      },
      {
        key: 'logoUrl',
        label: 'Logo',
        width: '80px',
        mobile: { behavior: 'hidden' },
        render: (partner) =>
          <LogoImage src={partner.logoUrl} name={partner.name} width={60} height={60} className="adapter-logo" />,
      },
      {
        key: 'name',
        label: 'Name',
        sortable: true,
        minWidth: '200px',
        mobile: { behavior: 'primary' },
        render: (partner) => (
          <Link href={`/admin/partners/${partner._id}`} className="adapter-primary-field">
            {partner.name}
          </Link>
        ),
      },
      {
        key: 'hashtags',
        label: 'Hashtags',
        minWidth: '250px',
        mobile: { behavior: 'secondary' },
        render: (partner) => (
          <div className="adapter-tag-cloud">
            {/* Traditional hashtags */}
            {partner.hashtags?.map((hashtag) => (
              <ColoredHashtagBubble
                key={`general-${hashtag}`}
                hashtag={hashtag}
                small
                interactive={false}
                projectCategorizedHashtags={partner.categorizedHashtags}
                autoResolveColor
              />
            ))}
            {/* Categorized hashtags */}
            {partner.categorizedHashtags &&
              Object.entries(partner.categorizedHashtags).map(([category, hashtags]) =>
                hashtags.map((hashtag) => (
                  <ColoredHashtagBubble
                    key={`${category}-${hashtag}`}
                    hashtag={`${category}:${hashtag}`}
                    showCategoryPrefix
                    small
                    interactive={false}
                  />
                ))
              )}
            {!partner.hashtags?.length &&
              !Object.keys(partner.categorizedHashtags || {}).length && (
                <span className="adapter-empty-value">No hashtags</span>
              )}
          </div>
        ),
      },
      {
        key: 'bitlyLinks',
        label: 'Bitly Links',
        width: '150px',
        mobile: { behavior: 'hidden' },
        render: (partner) =>
          partner.bitlyLinks && partner.bitlyLinks.length > 0 ? (
            <div className="adapter-link-list">
              {partner.bitlyLinks.map((link) => (
                <a
                  key={link._id}
                  href={`https://${link.bitlink}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="adapter-link"
                  title={link.title}
                >
                  {link.bitlink}
                </a>
              ))}
            </div>
          ) : (
            <span className="adapter-empty-value">No links</span>
          ),
      },
      {
        key: 'updatedAt',
        label: 'Updated',
        sortable: true,
        width: '120px',
        mobile: { behavior: 'secondary' },
        render: (partner) => (
          <span className="adapter-meta-text">
            {new Date(partner.updatedAt).toLocaleDateString()}
          </span>
        ),
      },
    ],
  },

  // WHAT: Card view configuration (grid layout)
  cardConfig: {
    primaryField: 'name',
    iconField: 'emoji',
    imageField: 'logoUrl',
    metaFields: [
      {
        key: 'hashtags',
        label: 'Hashtags',
        icon: '🏷️',
        render: (partner) => {
          const totalHashtags =
            (partner.hashtags?.length || 0) +
            Object.values(partner.categorizedHashtags || {}).reduce(
              (sum, tags) => sum + tags.length,
              0
            );
          return totalHashtags > 0 ? `${totalHashtags} tags` : 'No tags';
        },
      },
      {
        key: 'bitlyLinks',
        label: 'Bitly Links',
        icon: '🔗',
        render: (partner) =>
          partner.bitlyLinks?.length
            ? `${partner.bitlyLinks.length} link${partner.bitlyLinks.length > 1 ? 's' : ''}`
            : 'No links',
      },
      {
        key: 'sportsDb.leagueName',
        label: 'League',
        icon: '🏆',
        render: (partner) =>
          partner.sportsDb?.leagueName || 'Not linked',
      },
      {
        key: 'updatedAt',
        label: 'Last Updated',
        icon: '📅',
        render: (partner) => new Date(partner.updatedAt).toLocaleDateString(),
      },
    ],
  },

  // WHAT: Fields to search (client-side filtering)
  searchFields: ['name', 'hashtags', 'categorizedHashtags'],

  // WHAT: Empty state configuration
  emptyStateMessage: 'No partners found. Click "Add Partner" to create your first partner organization.',
  emptyStateIcon: '🤝',
};
