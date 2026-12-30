'use client';

// app/admin/organizations/page.tsx
// WHAT: Organization Management UI
// WHY: Create organizations and route editing/membership to the canonical /admin/organizations/[id]/edit workspace

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import UnifiedAdminPage from '@/components/UnifiedAdminPage';
import ColoredCard from '@/components/ColoredCard';
import EntityFormModal from '@/components/admin/EntityFormModal';
import { apiDelete, apiPost } from '@/lib/apiClient';
import { useGdsConfirm } from '@sovereignsquad/gds-core/client';
import ArchivedItems, { type JustDeleted } from '@/components/ArchivedItems';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { organizationsAdapter, organizationsEntityConfig } from '@/lib/adapters';
import { withAdminEntityActions } from '@/lib/adminEntitySystem';
import { hasMinimumRole } from '@/lib/permissions';

type Organization = {
  _id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  status?: 'active' | 'inactive';
  metadata?: {
    emoji?: string;
    logoUrl?: string;
    [key: string]: unknown;
  };
  createdAt?: string;
  updatedAt?: string;
};

export default function OrganizationsAdminPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAdminAuth();
  const { confirm } = useGdsConfirm();
  const [justDeleted, setJustDeleted] = useState<JustDeleted | null>(null);

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', logoUrl: '' });

  const loadOrganizations = useCallback(async () => {
    // Only the first load shows the loader: a reload after a delete or restore keeps the page and its message
    setError(null);
    try {
      const res = await fetch('/api/admin/organizations', { cache: 'no-store' });
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to load organizations');
      }
      setOrganizations(data.organizations || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load organizations');
    } finally {
      setLoading(false);
    }
  }, []);

  const deleteOrganization = useCallback(async (org: Organization) => {
    const ok = await confirm({
      title: 'Delete organization',
      targetName: org.name,
      message: 'The organization leaves every list and its report stops opening. An organization that still has members cannot be deleted.',
      consequence: 'Nothing is lost: you can restore it under Deleted organizations at the bottom of this page.',
      danger: true,
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/admin/organizations/${org._id}`);
      setJustDeleted({ id: org._id, name: org.name, partial: false });
      await loadOrganizations();
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed to delete organization');
    }
  }, [confirm, loadOrganizations]);

  const createOrganization = useCallback(async () => {
    const name = createForm.name.trim();
    if (!name) return;
    setCreating(true);
    setError(null);
    try {
      const data = await apiPost('/api/admin/organizations', {
        name,
        ...(createForm.logoUrl.trim() ? { logoUrl: createForm.logoUrl.trim() } : {}),
      });
      if (!data.success) {
        throw new Error(data.error || 'Failed to create organization');
      }
      setCreateOpen(false);
      setCreateForm({ name: '', logoUrl: '' });
      await loadOrganizations();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create organization');
    } finally {
      setCreating(false);
    }
  }, [createForm.logoUrl, createForm.name, loadOrganizations]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/admin/login');
      return;
    }
    if (user) {
      loadOrganizations();
    }
  }, [authLoading, loadOrganizations, router, user]);

  const organizationsAdapterWithHandlers = useMemo(() => withAdminEntityActions(
    organizationsAdapter,
    organizationsEntityConfig,
    {
      user,
      openModal: (modalKey, org) => {
        if (modalKey === 'edit-organization' || modalKey === 'manage-members') {
          router.push(`/admin/organizations/${org._id}/edit`);
        }
      },
      runMutation: (mutationKey, org) => {
        if (mutationKey === 'delete-organization') {
          void deleteOrganization(org);
        }
      },
    }
  ), [deleteOrganization, router, user]);

  const createOrganizationSchema = organizationsEntityConfig.forms?.find((form) => form.id === 'create-organization');

  if (authLoading || loading) {
    return (
      <div className="loading-container">
        <div className="loading-card">Loading organizations…</div>
      </div>
    );
  }

  if (!user) return null;

  const canCreateOrganization = hasMinimumRole(user.role as any, 'superadmin');

  return (
    <>
      <UnifiedAdminPage
        adapter={organizationsAdapterWithHandlers}
        items={organizations}
        isLoading={loading}
        title="🏢 Organization Management"
        subtitle="Create organizations, assign partner members, and open report/editor tools"
        backLink="/admin"
        actionButtons={[
          {
            label: 'Club Logos',
            onClick: () => router.push('/admin/club-logos'),
            variant: 'secondary',
            icon: '🛡️',
            title: 'Manage official logos in Centralized Club Logos',
          },
          ...(canCreateOrganization
            ? [
                {
                  label: 'Add Organization',
                  onClick: () => setCreateOpen(true),
                  variant: 'primary' as const,
                  icon: '+',
                  title: 'Create a new organization',
                },
              ]
            : []),
        ]}
        enableSearch
        enableSort
      />

      {error && (
        <ColoredCard accentColor="var(--mm-error)" hoverable={false} className="mb-4">
          <div className="text-sm">{error}</div>
        </ColoredCard>
      )}

      {canCreateOrganization && (
        <ArchivedItems kind="organizations" justDeleted={justDeleted} onRestored={() => void loadOrganizations()} />
      )}

      {createOrganizationSchema && (
        <EntityFormModal
          isOpen={createOpen}
          onClose={() => setCreateOpen(false)}
          onSubmit={createOrganization}
          schema={createOrganizationSchema}
          values={createForm}
          onChange={(key, value) => setCreateForm((prev) => ({ ...prev, [key]: value }))}
          isSubmitting={creating}
          disableSubmit={!createForm.name.trim()}
        />
      )}
    </>
  );
}
