'use client';

import { useAdminAuth } from '@/hooks/useAdminAuth';
import AdminDashboard from '@/components/AdminDashboard';
import UnifiedAdminHeroWithSearch from '@/components/UnifiedAdminHeroWithSearch';
import '../styles/admin.css';

/* What: Main admin dashboard page
   Why: Entry point to admin area; global search lives once in TopHeader (GlobalAdminSearchBar). */

export default function AdminPage() {
  const { user, loading } = useAdminAuth();

  if (loading) {
    return (
      <div className="loading-container">
        <div className="loading-card">
          <div className="text-4xl mb-4">📊</div>
          <div className="text-gray-600">Loading admin dashboard...</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <>
      <UnifiedAdminHeroWithSearch
        title="Admin Workspace"
        subtitle={`Welcome back, ${user.name}. Use the top search bar (⌘K) or the operations, entities, reports, data, analytics, and system areas below.`}
      />
      <AdminDashboard
        user={user}
        permissions={{
          canManageUsers: true,
          canDelete: true,
          canRead: true,
          canWrite: true
        }}
      />
    </>
  );
}
