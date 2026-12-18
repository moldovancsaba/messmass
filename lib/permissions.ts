// lib/permissions.ts
// WHAT: Role-based access control (RBAC) permission definitions
// WHY: Centralized permission management for menu visibility and route protection
// HOW: Maps roles to accessible features, used by Sidebar and middleware

import type { UserRole } from './users';

/**
 * WHAT: Role hierarchy definition
 * WHY: Define privilege levels for access control checks
 * HIERARCHY: guest < user | api < admin < superadmin (api treated like user for level)
 */
export const ROLE_HIERARCHY: Record<UserRole, number> = {
  guest: 0,
  user: 1,
  api: 1,
  admin: 2,
  superadmin: 3,
};

/**
 * WHAT: Menu item permission mapping
 * WHY: Control sidebar navigation visibility based on user role
 * FORMAT: { label: [allowed roles] }
 */
export const MENU_PERMISSIONS: Record<string, UserRole[]> = {
  // WHAT: Operations
  'Partners': ['user', 'admin', 'superadmin'],
  'Partner Activation': ['admin', 'superadmin'],
  'Quick Add': ['admin', 'superadmin'],
  'Messages': ['admin', 'superadmin'],

  // WHAT: Entities
  'Organizations': ['superadmin'],
  'Competitions': ['admin', 'superadmin'],
  'Events': ['user', 'admin', 'superadmin'],
  'Project Partners': ['admin', 'superadmin'],
  'Matchup Assignments': ['admin', 'superadmin'],
  'Club Logos': ['admin', 'superadmin'],
  'Brand Logos': ['admin', 'superadmin'],
  'Club Clusters': ['admin', 'superadmin'],
  'Global Report': ['superadmin'],
  'Fanmass Proof Review': ['admin', 'superadmin'],
  
  // WHAT: Reports
  'Reporting Workspace': ['admin', 'superadmin'],
  'Report Builder': ['admin', 'superadmin'],
  'Report Themes': ['admin', 'superadmin'],
  'Report Preview': ['admin', 'superadmin'],
  'Content Library': ['admin', 'superadmin'],
  'Chart Algorithms': ['admin', 'superadmin'],
  'Charts & KPI Formulas': ['admin', 'superadmin'],

  // WHAT: Data
  'KYC Variables': ['admin', 'superadmin'],
  'Metrics & Fields': ['admin', 'superadmin'],
  'Layout Studio': ['admin', 'superadmin'],
  'Clicker Sets': ['admin', 'superadmin'],
  'Live Counter Layouts': ['admin', 'superadmin'],
  'Stats Recorder Layouts': ['admin', 'superadmin'],
  'Bitly Links': ['admin', 'superadmin'],
  'Filters': ['user', 'admin', 'superadmin'],
  'Hashtags': ['superadmin'],
  'Categories': ['superadmin'],

  // WHAT: Analytics
  // NOTE: 'AI Analytics' is open to every role, unlike the dashboards below. Its
  //     audience is report authors deciding which AI variables are populated widely
  //     enough to build into a report, and that is not an admin-only job.
  //     A label missing from this map is hidden from EVERYONE (canAccessMenuItem
  //     returns false for an unknown label), so any new nav item must be registered
  //     here or it silently never appears in the sidebar.
  'AI Analytics': ['user', 'admin', 'superadmin'],
  'Analytics Home': ['admin', 'superadmin'],
  'Sponsorship Hub': ['admin', 'superadmin'],
  'Executive Dashboard': ['admin', 'superadmin'],
  'Marketing Dashboard': ['admin', 'superadmin'],
  'Operations Dashboard': ['admin', 'superadmin'],
  'Combined Insights': ['superadmin'],
  'Automated Insights': ['superadmin'],
  'Fanmass': ['admin', 'superadmin'],

  // WHAT: System
  'Users': ['superadmin'],
  'Main Page': ['admin', 'superadmin'],
  'Cache': ['superadmin'],
  'Help': ['guest', 'user', 'admin', 'superadmin'],
  "What's New": ['guest', 'user', 'admin', 'superadmin'],
};

/**
 * WHAT: Check if user role can access a menu item
 * WHY: Reusable utility for sidebar filtering
 * NOTE: In SSO systems, 'admin' role is treated as highest privilege (equivalent to superadmin)
 */
export function canAccessMenuItem(userRole: UserRole | undefined, menuLabel: string): boolean {
  if (!userRole) return false;
  
  // WHAT: SSO systems use 'admin' as highest privilege (no superadmin)
  // WHY: Treat 'admin' role as equivalent to 'superadmin' for menu access
  // HOW: Map 'admin' to superadmin for permission checks
  const effectiveRole: UserRole = userRole === 'admin' ? 'superadmin' : userRole;
  
  const allowedRoles = MENU_PERMISSIONS[menuLabel];
  if (!allowedRoles) return false;
  return allowedRoles.includes(effectiveRole);
}

/**
 * WHAT: Check if user role has minimum required privilege level
 * WHY: Generic permission check for role hierarchy
 * NOTE: In SSO systems, 'admin' role is treated as highest privilege (equivalent to superadmin)
 */
export function hasMinimumRole(userRole: UserRole | undefined, requiredRole: UserRole): boolean {
  if (!userRole) return false;
  
  // WHAT: SSO systems use 'admin' as highest privilege (no superadmin)
  // WHY: Treat 'admin' role as equivalent to 'superadmin' for access control
  // HOW: Map 'admin' to superadmin level for permission checks
  const effectiveRole: UserRole = userRole === 'admin' ? 'superadmin' : userRole;
  
  const userLevel = ROLE_HIERARCHY[effectiveRole];
  const requiredLevel = ROLE_HIERARCHY[requiredRole];
  return userLevel >= requiredLevel;
}

/**
 * WHAT: Get user-friendly role display name
 * WHY: Consistent role labels across UI
 */
export function getRoleDisplayName(role: UserRole): string {
  const displayNames: Record<UserRole, string> = {
    guest: 'Guest',
    user: 'User',
    admin: 'Admin',
    superadmin: 'Superadmin',
    api: 'API',
  };
  return displayNames[role] || role;
}

/**
 * WHAT: Get role badge color for UI
 * WHY: Visual differentiation of role levels
 */
export function getRoleBadgeColor(role: UserRole): string {
  const colors: Record<UserRole, string> = {
    guest: 'var(--mm-gray-400)',      // Gray - limited access
    user: 'var(--mm-color-primary-500)',       // Blue - standard access
    admin: 'var(--mm-success)',      // Green - elevated access
    superadmin: 'var(--mm-chart-purple)', // Purple - full access
    api: 'var(--mm-warning)',        // Amber - API key access
  };
  return colors[role] || 'var(--mm-gray-500)';
}
