// lib/auth/analyticsScope.ts
// WHAT: Which events and partners a signed-in person may see in the analytics, used by every route under app/api/analytics.
// WHY: One route checked the person's organisations and the others did not, so the same person got different answers.
// HOW: superadmin, and admin without organisations: everything. Anyone with organisations: the partners and events of those
//     organisations (a sponsor's events by the same rule as its report, lib/sponsorshipScope.ts). Anyone else: nothing.

import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getAdminUser, type AdminUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { warn } from '@/lib/logger';
import { buildSponsorProjectMatchConditions, type SponsorOrgLike } from '@/lib/sponsorshipScope';

export type AnalyticsScope =
  | { kind: 'all' }
  | { kind: 'some'; organizationIds: string[]; partnerIds: string[]; projectIds: ObjectId[] };

type MongoFilter = Record<string, unknown>;

const NOTHING: AnalyticsScope = { kind: 'some', organizationIds: [], partnerIds: [], projectIds: [] };

const bothForms = (ids: string[]): (string | ObjectId)[] =>
  ids.flatMap((id) => (ObjectId.isValid(id) ? [id, new ObjectId(id)] : [id]));

export async function resolveAnalyticsScope(user: Pick<AdminUser, 'role' | 'organizationIds'>): Promise<AnalyticsScope> {
  const organizationIds = (user.organizationIds ?? []).map(String).filter(Boolean);
  if (user.role === 'superadmin' || (user.role === 'admin' && organizationIds.length === 0)) return { kind: 'all' };
  if (organizationIds.length === 0) return NOTHING;

  const db = await getDb();
  const organizations = { $in: bothForms(organizationIds) };
  const [partners, sponsors] = await Promise.all([
    db.collection('partners').find({ organizationId: organizations }, { projection: { _id: 1 } }).toArray(),
    db.collection('organizations').find({ _id: organizations as never, 'metadata.orgType': 'sponsor' }).toArray(),
  ]);
  const partnerIds = partners.map((partner) => String(partner._id));
  const ofPartners = { $in: bothForms(partnerIds) };
  const sponsored = await Promise.all(sponsors.map((sponsor) => buildSponsorProjectMatchConditions(db, sponsor as unknown as SponsorOrgLike)));
  const projects = await db.collection('projects').find({
    $or: [
      { organizationId: organizations },
      { organizationIds: organizations },
      ...['partner1', 'partner1Id', 'partner2', 'partner2Id', 'partnerId'].map((field) => ({ [field]: ofPartners })),
      ...sponsored.flat(),
    ],
  }, { projection: { _id: 1 } }).toArray();
  return { kind: 'some', organizationIds, partnerIds, projectIds: projects.map((project) => project._id) };
}

/** For routes that need nothing else of the person: their scope, or the 401 to return. */
export async function requireAnalyticsScope(): Promise<AnalyticsScope | NextResponse> {
  const user = await getAdminUser();
  if (!user) return NextResponse.json({ success: false, error: 'Sign in to perform this action.', code: 'UNAUTHENTICATED' }, { status: 401 });
  return resolveAnalyticsScope(user);
}

/** Filters for the three collections; empty for someone who sees everything, so their queries do not change. */
export const aggregatesFilter = (scope: AnalyticsScope): MongoFilter => (scope.kind === 'all' ? {} : { projectId: { $in: scope.projectIds } });
export const projectsFilter = (scope: AnalyticsScope): MongoFilter => (scope.kind === 'all' ? {} : { _id: { $in: scope.projectIds } });
export const partnerAnalyticsFilter = (scope: AnalyticsScope): MongoFilter => (scope.kind === 'all' ? {} : { partnerId: { $in: bothForms(scope.partnerIds) } });

/** The 403 to return when the scope does not hold one of these, else null. */
export function outsideScope(
  scope: AnalyticsScope,
  asked: { events?: (string | null | undefined)[]; partners?: (string | null | undefined)[]; organizations?: (string | null | undefined)[] }
): NextResponse | null {
  if (scope.kind === 'all') return null;
  const inside = (ids: (string | null | undefined)[] | undefined, held: string[]) =>
    (ids ?? []).every((id) => !id || held.includes(id.toLowerCase()));
  if (
    inside(asked.events, scope.projectIds.map(String)) &&
    inside(asked.partners, scope.partnerIds) &&
    inside(asked.organizations, scope.organizationIds)
  ) return null;
  warn('analytics.cross_tenant_denied', { context: 'analytics-scope', asked: Object.keys(asked).join() });
  return NextResponse.json(
    { success: false, error: 'You do not have access to this data.', code: 'CROSS_TENANT_ACCESS_DENIED' },
    { status: 403 }
  );
}
