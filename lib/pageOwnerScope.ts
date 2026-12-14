// lib/pageOwnerScope.ts
// WHAT: Which partner, organization or event owns a password-protected page.
// WHY: Two gates need it: the page-password management routes (lib/pagePasswordAccess.ts)
//     and the read gate (gateScope in lib/pageAccess.ts), which lets a signed-in session
//     skip a page password only when the page's owner is inside the session's
//     organization scope (security-embargo issue 9). It lives in its own module because
//     lib/pagePasswordAccess.ts imports lib/pageAccess.ts; resolving the owner here keeps
//     the import graph free of cycles.

import { ObjectId, type Db } from 'mongodb';
import clientPromise from '@/lib/mongodb';
import config from '@/lib/config';
import { resolvePartnerIdentifier } from '@/lib/partnerIdentifier';
import type { PageType } from '@/lib/pagePassword';

export interface OwnerScope {
  kind: 'organization' | 'partner' | 'project' | 'unresolved';
  organizationId?: string;
  // Every organization the owner belongs to (an event can carry several).
  organizationIds?: string[];
  partnerId?: string;
  projectId?: string;
}

function stripVariant(pageId: string): string {
  return pageId.split('::variant=')[0];
}

async function getDb(): Promise<Db> {
  const client = await clientPromise;
  return client.db(config.dbName) as unknown as Db;
}

function idStrings(values: unknown[]): string[] {
  return Array.from(new Set(values.filter((v) => v !== null && v !== undefined && String(v).length > 0).map((v) => String(v))));
}

// WHAT: Branches on pageType like resolveCanonicalPageId (lib/pagePassword.ts), but resolves
//     to an owning scope rather than a canonical slug.
// WHY: partner pages resolve through resolvePartnerIdentifier; organization pages by _id or
//     slug (the workspace keys passwords by _id, links often use the slug); event pages by a
//     project's _id, viewSlug or editSlug, with the organizations the event belongs to.
//     filter, hashtag and global-report pages have no single owner and resolve unresolved,
//     so no session ever passes them by scope.
export async function resolveOwnerScope(pageId: string, pageType: PageType | string): Promise<OwnerScope> {
  const basePageId = stripVariant(pageId);
  const db = await getDb();

  switch (pageType) {
    case 'partner-report':
    case 'partner-edit': {
      const resolved = await resolvePartnerIdentifier(db, basePageId);
      if (!resolved?.partner) return { kind: 'unresolved' };

      const partner = resolved.partner as { _id: ObjectId; organizationId?: ObjectId };
      const partnerId = partner._id.toString();

      if (partner.organizationId) {
        return { kind: 'organization', organizationId: partner.organizationId.toString(), partnerId };
      }
      return { kind: 'partner', partnerId };
    }

    case 'organization-report':
    case 'organization-edit': {
      const organizations = db.collection('organizations');
      const organization =
        (ObjectId.isValid(basePageId)
          ? await organizations.findOne({ _id: new ObjectId(basePageId) }, { projection: { _id: 1 } })
          : null) ?? (await organizations.findOne({ slug: basePageId }, { projection: { _id: 1 } }));
      if (!organization) return { kind: 'unresolved' };

      return { kind: 'organization', organizationId: organization._id.toString() };
    }

    case 'competition-report': {
      const competitions = db.collection('competitions');
      const competition =
        (ObjectId.isValid(basePageId)
          ? await competitions.findOne({ _id: new ObjectId(basePageId) }, { projection: { _id: 1, governingOrgId: 1 } })
          : null) ?? (await competitions.findOne({ slug: basePageId }, { projection: { _id: 1, governingOrgId: 1 } }));
      if (!competition?.governingOrgId) return { kind: 'unresolved' };

      return { kind: 'organization', organizationId: String(competition.governingOrgId) };
    }

    case 'event-report':
    case 'edit': {
      const slugField = pageType === 'edit' ? 'editSlug' : 'viewSlug';
      const query: Record<string, unknown> = ObjectId.isValid(basePageId)
        ? { $or: [{ _id: new ObjectId(basePageId) }, { [slugField]: basePageId }] }
        : { [slugField]: basePageId };

      const project = await db.collection('projects').findOne(query, {
        projection: { _id: 1, organizationId: 1, organizationIds: 1 },
      });
      if (!project) return { kind: 'unresolved' };

      const organizationIds = idStrings([
        project.organizationId,
        ...(Array.isArray(project.organizationIds) ? project.organizationIds : []),
      ]);
      return {
        kind: 'project',
        projectId: project._id.toString(),
        ...(organizationIds.length ? { organizationId: organizationIds[0], organizationIds } : {}),
      };
    }

    case 'filter':
    case 'hashtag':
    case 'global-report': // everything Messmass holds: no single owner
    default:
      return { kind: 'unresolved' };
  }
}
