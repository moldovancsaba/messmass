'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { apiPost } from '@/lib/apiClient';
import MaterialIcon from '@/components/MaterialIcon';
import EntityWorkspaceTabs from '@/components/admin/EntityWorkspaceTabs';
import WorkspaceHeader from '@/components/admin/WorkspaceHeader';
import StatsStrip from '@/components/admin/StatsStrip';
import LogoImage from '@/components/LogoImage';
import formStyles from '@/components/admin/WorkspaceFormFields.module.css';
import type { CameraFrameContext } from '@/lib/cameraFrameContext';

interface CameraWorkspacePayload {
  success: boolean;
  cameraConfigured: boolean;
  event: {
    _id: string;
    eventName: string;
    eventDate: string | null;
    viewSlug: string | null;
    editSlug: string | null;
  };
  link: {
    linked: boolean;
    eventId: string | null;
    mongoId: string | null;
    provisionedAt: string | null;
  };
  frameContext: CameraFrameContext | null;
  cameraStats: Record<string, number>;
}

export default function EventCameraWorkspacePage() {
  const params = useParams();
  const id = typeof params?.id === 'string' ? params.id : '';
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();

  const [data, setData] = useState<CameraWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadCameraWorkspace = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${id}/camera`, { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        throw new Error(json?.error || 'Failed to load Camera workspace');
      }
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Camera workspace');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/admin/login');
      return;
    }
    if (user && id) {
      void loadCameraWorkspace();
    }
  }, [authLoading, id, loadCameraWorkspace, router, user]);

  const handleProvisionOrSync = async (action: 'provision' | 'sync') => {
    setSyncing(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await apiPost(`/api/admin/events/${id}/camera`, { action });
      if (!res.success) {
        throw new Error(res.error || `Camera ${action} failed`);
      }
      setStatusMessage(
        action === 'provision'
          ? `Provisioned in Camera (ID: ${res.cameraEventId}).`
          : `Synced latest event metadata and partner links to Camera (${res.cameraEventId}).`
      );
      await loadCameraWorkspace();
    } catch (e) {
      setError(e instanceof Error ? e.message : `Camera ${action} failed`);
    } finally {
      setSyncing(false);
    }
  };

  if (authLoading || loading) {
    return <div className={formStyles.loadingState}>Loading Camera workspace…</div>;
  }

  if (!data) {
    return (
      <div className={formStyles.hubContainer}>
        <div className={formStyles.errorState}>{error || 'Event not found'}</div>
      </div>
    );
  }

  const cameraBase = (
    process.env.NEXT_PUBLIC_CAMERA_BASE_URL || 'https://camera.messmass.com'
  ).replace(/\/$/, '');
  const reportSlug = data.event.viewSlug || data.event._id;
  const editSlug = data.event.editSlug || data.event._id;
  const cameraEventId = data.link.eventId;
  const fc = data.frameContext;

  const statEntries = Object.entries(data.cameraStats);
  const stripItems =
    statEntries.length > 0
      ? statEntries.slice(0, 4).map(([key, val]) => ({
          label: key.replace(/^camera_/, '').replace(/_/g, ' '),
          value: val,
          icon: 'photo_camera',
        }))
      : [
          {
            label: 'Camera Link',
            value: data.link.linked ? 'Connected' : 'Not Linked',
            icon: 'photo_camera',
          },
          {
            label: 'Theme Source',
            value: fc?.style.resolvedFrom || 'system-default',
            icon: 'palette',
          },
          {
            label: 'Template',
            value: fc?.template.name || 'System Default',
            icon: 'view_quilt',
          },
          {
            label: 'Camera Counters',
            value: 0,
            icon: 'analytics',
          },
        ];

  return (
    <div className={formStyles.hubContainer}>
      <EntityWorkspaceTabs
        ariaLabel="Event workspace navigation"
        backHref="/admin/events"
        backLabel="Events"
        tabs={[
          { label: 'Overview', href: `/admin/events/${id}`, icon: 'event' },
          { label: 'Setup & Edit', href: `/admin/events/${id}/edit`, icon: 'settings' },
          { label: 'Camera', href: `/admin/events/${id}/camera`, icon: 'photo_camera' },
          { label: 'Metrics Table', href: `/admin/events/${id}/kyc-data`, icon: 'table_chart' },
          { label: 'AI Photo Proof', href: `/admin/analytics/ai/${id}`, icon: 'smart_toy' },
          { label: 'Stats Recorder', href: `/edit/${editSlug}`, icon: 'edit' },
          { label: 'Classic Report', href: `/report/${reportSlug}`, icon: 'bar_chart' },
          { label: 'AI Dashboard', href: `/interactive-report/event/${reportSlug}`, icon: 'insights' },
        ]}
      />

      <WorkspaceHeader
        eyebrow="Camera Integration & Frame Branding"
        title={data.event.eventName}
        subtitle={
          cameraEventId
            ? `Linked to Camera Event ID: ${cameraEventId}`
            : 'Not yet provisioned in Camera. Messmass is the source of truth for teams, logos, and theme.'
        }
        logoUrl={fc?.event.homeTeam?.logoUrl || fc?.partner?.logoUrl || null}
        emoji="📸"
        status={data.link.linked ? 'active' : 'draft'}
        secondaryActions={
          <Link href={`/admin/events/${id}/edit`} className={formStyles.actionLinkSecondary}>
            <MaterialIcon name="settings" />
            <span>Edit Teams &amp; Theme</span>
          </Link>
        }
        primaryAction={
          <button
            type="button"
            disabled={syncing || !data.cameraConfigured}
            onClick={() => handleProvisionOrSync(data.link.linked ? 'sync' : 'provision')}
            className={formStyles.actionLinkPrimary}
          >
            <MaterialIcon name="sync" />
            <span>
              {syncing
                ? 'Working…'
                : data.link.linked
                  ? 'Sync Event to Camera'
                  : 'Provision in Camera'}
            </span>
          </button>
        }
      />

      {error && <div className={formStyles.errorState}>{error}</div>}
      {statusMessage && <div className={formStyles.hint}>{statusMessage}</div>}

      <StatsStrip ariaLabel="Camera status summary" items={stripItems} />

      <div className={formStyles.gridTwo}>
        <div className={formStyles.card}>
          <div className={formStyles.cardHeader}>
            <h2 className={formStyles.cardTitle}>
              <MaterialIcon name="photo_camera" />
              <span>Camera Connection &amp; Deep Links</span>
            </h2>
          </div>

          <div className={formStyles.kvList}>
            <div className={formStyles.kvRow}>
              <span className={formStyles.kvLabel}>Integration Status</span>
              <span className={formStyles.kvValue}>
                {!data.cameraConfigured
                  ? 'Not configured in environment'
                  : data.link.linked
                    ? 'Provisioned & Linked'
                    : 'Ready to Provision'}
              </span>
            </div>
            <div className={formStyles.kvRow}>
              <span className={formStyles.kvLabel}>Camera Event ID</span>
              <span className={formStyles.kvValue}>{cameraEventId || '—'}</span>
            </div>
            <div className={formStyles.kvRow}>
              <span className={formStyles.kvLabel}>Last Provisioned / Synced</span>
              <span className={formStyles.kvValue}>
                {data.link.provisionedAt
                  ? new Date(data.link.provisionedAt).toLocaleString()
                  : 'Never'}
              </span>
            </div>
          </div>

          {cameraEventId ? (
            <div className={formStyles.inlineActions}>
              <a
                href={`${cameraBase}/admin/events/${encodeURIComponent(cameraEventId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={formStyles.actionLinkSecondary}
              >
                <MaterialIcon name="tune" />
                <span>Camera Event Setup ↗</span>
              </a>
              <a
                href={`${cameraBase}/admin/events/${encodeURIComponent(cameraEventId)}/frames`}
                target="_blank"
                rel="noopener noreferrer"
                className={formStyles.actionLinkSecondary}
              >
                <MaterialIcon name="crop_free" />
                <span>Frame Studio ↗</span>
              </a>
              <a
                href={`${cameraBase}/admin/vetting?eventId=${encodeURIComponent(cameraEventId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={formStyles.actionLinkSecondary}
              >
                <MaterialIcon name="fact_check" />
                <span>Vetting Queue ↗</span>
              </a>
            </div>
          ) : (
            <p className={formStyles.hint}>
              Click <strong>Provision in Camera</strong> above to mirror this event and its partner
              to Camera, then open Frame Studio or the Vetting Queue directly from here.
            </p>
          )}
        </div>

        <div className={formStyles.card}>
          <div className={formStyles.cardHeader}>
            <h2 className={formStyles.cardTitle}>
              <MaterialIcon name="palette" />
              <span>Resolved Frame Context (Messmass → Camera)</span>
            </h2>
            <Link href={`/admin/events/${id}/edit`} className={formStyles.rowLink}>
              Change in Setup
            </Link>
          </div>

          {fc ? (
            <div className={formStyles.kvList}>
              <div className={formStyles.kvRow}>
                <span className={formStyles.kvLabel}>Home Team</span>
                <span className={formStyles.kvValue}>
                  {fc.event.homeTeam ? (
                    <span className={formStyles.clubCell}>
                      <LogoImage
                        src={fc.event.homeTeam.logoUrl}
                        name={fc.event.homeTeam.name}
                        kind="club"
                        width={22}
                        height={22}
                      />
                      <span>{fc.event.homeTeam.name}</span>
                    </span>
                  ) : (
                    'Unassigned'
                  )}
                </span>
              </div>
              <div className={formStyles.kvRow}>
                <span className={formStyles.kvLabel}>Visitor Team</span>
                <span className={formStyles.kvValue}>
                  {fc.event.visitorTeam ? (
                    <span className={formStyles.clubCell}>
                      <LogoImage
                        src={fc.event.visitorTeam.logoUrl}
                        name={fc.event.visitorTeam.name}
                        kind="club"
                        width={22}
                        height={22}
                      />
                      <span>{fc.event.visitorTeam.name}</span>
                    </span>
                  ) : (
                    'Unassigned'
                  )}
                </span>
              </div>
              <div className={formStyles.kvRow}>
                <span className={formStyles.kvLabel}>Report Template</span>
                <span className={formStyles.kvValue}>
                  {fc.template.name} ({fc.template.resolvedFrom})
                </span>
              </div>
              <div className={formStyles.kvRow}>
                <span className={formStyles.kvLabel}>Visual Style &amp; Font</span>
                <span className={formStyles.kvValue}>
                  {fc.style.name} ({fc.style.resolvedFrom}) · {fc.style.fontFamily}
                </span>
              </div>
            </div>
          ) : (
            <p className={formStyles.hint}>Frame context could not be resolved for this event.</p>
          )}
        </div>
      </div>

      {statEntries.length > 0 && (
        <div className={formStyles.card}>
          <div className={formStyles.cardHeader}>
            <h2 className={formStyles.cardTitle}>
              <MaterialIcon name="analytics" />
              <span>Live Camera Stats Counters ({statEntries.length})</span>
            </h2>
          </div>
          <div className={formStyles.kvList}>
            {statEntries.map(([key, val]) => (
              <div key={key} className={formStyles.kvRow}>
                <span className={formStyles.kvLabel}>{key}</span>
                <span className={formStyles.kvValue}>{val.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
