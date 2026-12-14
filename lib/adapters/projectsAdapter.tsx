// lib/adapters/projectsAdapter.tsx
// WHAT: Adapter configuration for Projects admin page
// WHY: Defines list/card view structure for event projects data with partner support
// USAGE: Import and pass to UnifiedAdminPage component

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { AdminPageAdapter } from '../adminDataAdapters';
import { ProjectDTO } from '../types/api';
import type { AdminEntityConfig } from '@/lib/adminEntitySystem';
import ColoredHashtagBubble from '@/components/ColoredHashtagBubble';
import { getStoredOrDerivedTotalFans } from '@/lib/totalFans';
import LogoImage from '@/components/LogoImage';
import SportIcon from '@/components/SportIcon';
import { findSportIdentity } from '@/lib/sportIdentity';
import { resolveCompetitionFromProject } from '@/lib/sportCompetitions';

// WHAT: The sport of an event: the stored one, else read from its name and hashtags (the same rule the reports use). null when none is known.
const eventSport = (project: ProjectDTO): string | null => {
  const sport = resolveCompetitionFromProject(project as unknown as Record<string, unknown>).sport;
  return findSportIdentity(sport) ? sport : null;
};

export const projectsEntityConfig: AdminEntityConfig<ProjectDTO> = {
  entityKey: 'project',
  pageName: 'projects',
  displayName: 'Event',
  supportedViews: ['list', 'card'],
  capabilities: ['create', 'edit', 'delete', 'report', 'share', 'edit-content', 'kyc', 'export'],
  search: {
    fields: ['eventName', 'hashtags', 'categorizedHashtags'],
    placeholder: 'Search events...',
  },
  permissionRequirements: ['admin'],
  actions: [
    {
      id: 'project-open-report',
      label: 'Classic Report',
      mobileLabel: 'Classic',
      title: 'Open Public Classic Report (LayoutV2)',
      icon: 'bar_chart',
      variant: 'primary',
      priority: 'primary',
      requiredCapabilities: ['report'],
      requiredPermissions: ['authenticated'],
      execution: {
        kind: 'route',
        getHref: (project) => `/report/${project.viewSlug || project._id}`,
      },
    },
    {
      id: 'project-detail',
      label: 'Workspace',
      mobileLabel: 'Workspace',
      title: 'Open Event Workspace Overview',
      icon: 'open_in_new',
      variant: 'secondary',
      priority: 'secondary',
      requiredPermissions: ['authenticated'],
      execution: {
        kind: 'route',
        getHref: (project) => `/admin/events/${project._id}`,
      },
    },
    {
      id: 'project-camera',
      label: 'Camera Setup',
      mobileLabel: 'Camera',
      title: 'Manage Camera Provisioning, Frame Context & Sync',
      icon: 'photo_camera',
      variant: 'secondary',
      priority: 'overflow',
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (project) => `/admin/events/${project._id}/camera`,
      },
    },
    {
      id: 'project-open-ai-report',
      label: 'AI Report',
      mobileLabel: 'AI Report',
      title: 'Open AI Photo & Brand Exposure Dashboard',
      icon: 'smart_toy',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['report'],
      requiredPermissions: ['authenticated'],
      execution: {
        kind: 'route',
        getHref: (project) => `/interactive-report/event/${project.viewSlug || project._id}`,
      },
    },
    {
      id: 'project-open-editor',
      label: 'Open Editor',
      mobileLabel: 'Editor',
      icon: 'tune',
      variant: 'secondary',
      priority: 'secondary',
      requiredCapabilities: ['edit-content'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (project) => `/edit/${project.editSlug || project._id}`,
      },
    },
    {
      id: 'project-share-report',
      label: 'Share Report',
      mobileLabel: 'Share Report',
      icon: 'ios_share',
      variant: 'secondary',
      priority: 'secondary',
      requiredCapabilities: ['report', 'share'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'share',
        shareKey: 'project-report',
        getResourceId: (project) => project.viewSlug || project._id,
      },
    },
    {
      id: 'project-share-editor',
      label: 'Share Editor',
      mobileLabel: 'Share Editor',
      icon: 'share',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['edit-content', 'share'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'share',
        shareKey: 'project-editor',
        getResourceId: (project) => project.editSlug || project._id,
      },
    },
    {
      id: 'project-edit',
      label: 'Edit',
      mobileLabel: 'Edit',
      title: 'Open Full-Page Event Setup & Edit Workspace',
      icon: 'edit',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['edit'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (project) => `/admin/events/${project._id}/edit`,
      },
    },
    {
      id: 'project-export-csv',
      label: 'Export CSV',
      mobileLabel: 'Export',
      icon: 'download',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['export'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'mutation',
        mutationKey: 'export-project-csv',
      },
    },
    {
      id: 'project-kyc',
      label: 'KYC Data',
      mobileLabel: 'KYC',
      icon: 'table_chart',
      variant: 'secondary',
      priority: 'overflow',
      requiredCapabilities: ['kyc'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'route',
        getHref: (project) => `/admin/events/${project._id}/kyc-data`,
      },
    },
    {
      // The event's own Camera vetting queue; disabled for an event Camera does not know (no externalRefs.camera)
      id: 'project-open-camera',
      label: 'Open in Camera',
      mobileLabel: 'Camera',
      icon: 'photo_camera',
      variant: 'secondary',
      priority: 'overflow',
      requiredPermissions: ['admin'],
      disabled: (project) => !project.externalRefs?.camera?.eventId,
      execution: {
        kind: 'route',
        getHref: (project) =>
          `${(process.env.NEXT_PUBLIC_CAMERA_BASE_URL || 'https://camera.messmass.com').replace(/\/$/, '')}/admin/vetting?eventId=${encodeURIComponent(project.externalRefs?.camera?.eventId ?? '')}`,
        target: '_blank',
      },
    },
    {
      id: 'project-delete',
      label: 'Delete',
      icon: 'delete',
      variant: 'danger',
      priority: 'danger',
      requiredCapabilities: ['delete'],
      requiredPermissions: ['admin'],
      execution: {
        kind: 'mutation',
        mutationKey: 'delete-project',
        confirmMessage: (project) => `Delete event "${project.eventName}"?`,
      },
    },
  ],
};

/**
 * WHAT: Complete adapter configuration for Projects page
 * WHY: Single source of truth for how projects/events are displayed
 * 
 * @example
 * <UnifiedAdminPage
 *   adapter={projectsAdapter}
 *   items={projects}
 *   title="Projects"
 * />
 */
export const projectsAdapter: AdminPageAdapter<ProjectDTO> = {
  pageName: 'projects',
  defaultView: 'list',
  
  listConfig: {
    columns: [
      {
        key: 'eventName',
        label: 'Event Name',
        sortable: true,
        minWidth: '250px',
        mobile: { behavior: 'primary', label: 'Event' },
        render: (project) => {
          return (
            <div>
              <div className="flex items-center gap-2">
                {/* WHY: the sport icon says what sport it is; it replaces the home partner's emoji (owner 2026-12-12). No known sport = no mark, never a made-up one. */}
                {eventSport(project) && <SportIcon sport={eventSport(project)} size={22} />}

                {project.partner1 ? (
                  <LogoImage src={project.partner1.logoUrl} name={project.partner1.name} kind="club" sport={eventSport(project)} width={32} height={32} title={project.partner1.name} />
                ) : null}
                
                <Link href={`/admin/events/${project._id}`} className="adapter-primary-field">
                  {project.eventName}
                </Link>
                
                {project.partner2 ? (
                  <LogoImage src={project.partner2.logoUrl} name={project.partner2.name} kind="club" sport={eventSport(project)} width={32} height={32} title={project.partner2.name} />
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-2">
                {project.organization ? (
                  <span className="badge badge-primary flex items-center gap-1">
                    <LogoImage src={project.organization.logoUrl} name={project.organization.name} width={14} height={14} />
                    {project.organization.name}
                  </span>
                ) : (
                  <span className="badge badge-secondary">
                    Partner Only
                  </span>
                )}
                {project.competitionType && (
                  <span className="badge badge-info">
                    {project.competitionType}
                  </span>
                )}
              </div>
              
              <div className="flex flex-wrap gap-2 mt-2">
                {project.hashtags?.map((hashtag) => (
                  <ColoredHashtagBubble
                    key={`general-${hashtag}`}
                    hashtag={hashtag}
                    small
                    interactive={false}
                    projectCategorizedHashtags={project.categorizedHashtags}
                    autoResolveColor
                  />
                ))}
                {project.categorizedHashtags &&
                  Object.entries(project.categorizedHashtags).map(([category, hashtags]) =>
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
              </div>
            </div>
          );
        },
      },
      {
        key: 'eventDate',
        label: 'Date',
        sortable: true,
        width: '120px',
        mobile: { behavior: 'secondary' },
        render: (project) => (
          <span className="text-sm">
            {new Date(project.eventDate).toLocaleDateString()}
          </span>
        ),
      },
      {
        key: 'images',
        label: 'Images',
        width: '100px',
        sortable: true,
        mobile: { behavior: 'hidden' },
        render: (project) => {
          const total = (project.stats.remoteImages || 0) + 
                       (project.stats.hostessImages || 0) + 
                       (project.stats.selfies || 0);
          return <span>{total.toLocaleString()}</span>;
        },
      },
      {
        key: 'fans',
        label: 'Total Fans',
        width: '100px',
        sortable: true,
        mobile: { behavior: 'secondary', label: 'Fans' },
        render: (project) => {
          const total = getStoredOrDerivedTotalFans(project.stats);
          return <span>{total.toLocaleString()}</span>;
        },
      },
      {
        key: 'attendees',
        label: 'Attendees',
        width: '100px',
        sortable: true,
        mobile: { behavior: 'hidden' },
        render: (project) => (
          <span>{(project.stats.eventAttendees || 0).toLocaleString()}</span>
        ),
      },
    ],
  },

  cardConfig: {
    primaryField: 'eventName',
    secondaryField: (project) => new Date(project.eventDate).toLocaleDateString(),
    metaFields: [
      {
        key: 'organization',
        label: 'Organization',
        icon: '🏆',
        render: (project) => project.organization?.name || 'Standalone Partner Event',
      },
      {
        key: 'stats',
        label: 'Total Images',
        icon: '📷',
        render: (project) => {
          const total = (project.stats.remoteImages || 0) + 
                       (project.stats.hostessImages || 0) + 
                       (project.stats.selfies || 0);
          return total.toLocaleString();
        },
      },
      {
        key: 'stats.stadium',
        label: 'Total Fans',
        icon: '👥',
        render: (project) => {
          const total = getStoredOrDerivedTotalFans(project.stats);
          return total.toLocaleString();
        },
      },
      {
        key: 'stats.merched',
        label: 'Merchandise',
        icon: '🛍️',
        render: (project) => (project.stats.merched || 0).toLocaleString(),
      },
      {
        key: 'stats.eventAttendees',
        label: 'Attendees',
        icon: '🏟️',
        render: (project) => (project.stats.eventAttendees || 0).toLocaleString(),
      },
    ],
  },

  searchFields: ['eventName', 'hashtags', 'categorizedHashtags'],
  emptyStateMessage: 'No projects found. Click "Add New Project" to create your first event.',
  emptyStateIcon: '🍿',
};
