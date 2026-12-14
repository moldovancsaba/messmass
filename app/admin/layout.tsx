import React from 'react';
import AdminLayout from '@/components/AdminLayout';
import { getAdminUser } from '@/lib/auth';
import { SidebarProvider } from '@/contexts/SidebarContext';
import MaterialIconsPreload from '@/components/MaterialIconsPreload';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AdminLayoutWrapper({ children }: { children: React.ReactNode }) {
  const user = await getAdminUser();

  return (
    <>
      <MaterialIconsPreload />
      <SidebarProvider>
        <AdminLayout user={user ? {
          name: user.name,
          email: user.email,
          role: user.role,
        } : undefined}>
          {children}
        </AdminLayout>
      </SidebarProvider>
    </>
  );
}

