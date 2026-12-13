// lib/sponsorshipScope.ts
// WHAT: Single unified sponsorship coverage model & event-matching rule.
// WHY: Data refactor Step 2 (owner decisions 801, 806, 820):
//     - Sponsors (Szerencsejáték, MOL, and future sponsors) are a vertical level
//       across sports, organisations, and partners.
//     - Both the sponsor's organisation report page (/organization-report/[id])
//       and the Sponsorship Hub (/api/analytics/sponsorship-hub) MUST use the
//       exact same event-selection rule.
//     - Listed event reports open from the sponsor's report page without asking
//       for a password, while keeping their password on direct links (820).

import { ObjectId, type Db, type Filter } from 'mongodb';

export type SponsorshipType =
  | 'sponsorship'
  | 'naming'
  | 'betting_rights'
  | 'ownership'
  | 'donation';

export type SponsorshipTargetType =
  | 'organization'
  | 'competition'
  | 'edition'
  | 'partner'
  | 'event'
  | 'campaign';

export interface SponsorshipRecord {
  _id?: ObjectId;
  sponsorOrganizationId: ObjectId;
  brandName?: string;
  type: SponsorshipType;
  tierLabel?: string;
  targetType: SponsorshipTargetType;
  targetId?: ObjectId | string;
  scope?: string;
  campaignTags?: string[];
  from?: string | null;
  to?: string | null;
  source?: string;
  confirmed: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SponsorOrgLike {
  _id: ObjectId;
  slug?: string;
  name?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Known campaign tags tied to a sponsor tag when no explicit sponsorships
 * contract documents have been seeded yet. Additive: once `sponsorships` rows
 * exist for the sponsor, their `campaignTags` are merged in as well.
 */
const DEFAULT_SPONSOR_CAMPAIGN_TAGS: Record<string, string[]> = {
  tippmix: ['tippmixreport2026'],
};

/**
 * Build the MongoDB `$or` match conditions for every event belonging to a
 * sponsor organisation. Shared by `resolveOrganizationReportScope` and
 * `getSponsorshipHubData` so sponsor report pages and the Sponsorship Hub
 * always agree on which events belong to a sponsor.
 */
export async function buildSponsorProjectMatchConditions(
  db: Db,
  organization: SponsorOrgLike
): Promise<Filter<Record<string, unknown>>[]> {
  const orgId = organization._id;
  const orgIdStr = orgId.toString();
  const metadata = (organization.metadata || {}) as Record<string, unknown>;

  const conditions: Filter<Record<string, unknown>>[] = [
    { organizationId: orgId },
    { organizationId: orgIdStr },
    { organizationIds: orgId },
    { organizationIds: orgIdStr },
    { federationOrganizationId: orgId },
  ];

  // Primary sponsor tag (e.g. "tippmix", "mol")
  const sponsorTag =
    typeof metadata.sponsorTag === 'string' && metadata.sponsorTag.trim()
      ? metadata.sponsorTag.trim()
      : null;

  if (sponsorTag) {
    conditions.push(
      { 'categorizedHashtags.sponsor': sponsorTag },
      { hashtags: sponsorTag }
    );
  }

  // Campaign tags from organization metadata + defaults + sponsorships collection
  const campaignTags = new Set<string>();
  if (Array.isArray(metadata.campaignTags)) {
    for (const tag of metadata.campaignTags) {
      if (typeof tag === 'string' && tag.trim()) {
        campaignTags.add(tag.trim().replace(/^#/, ''));
      }
    }
  }
  if (sponsorTag && DEFAULT_SPONSOR_CAMPAIGN_TAGS[sponsorTag.toLowerCase()]) {
    for (const tag of DEFAULT_SPONSOR_CAMPAIGN_TAGS[sponsorTag.toLowerCase()]) {
      campaignTags.add(tag);
    }
  }

  // Read additive `sponsorships` records if any exist for this sponsor
  const targetOrgIds: (ObjectId | string)[] = [];
  const targetPartnerIds: (ObjectId | string)[] = [];
  const targetEventIds: ObjectId[] = [];

  try {
    const records = await db
      .collection<SponsorshipRecord>('sponsorships')
      .find({
        $or: [{ sponsorOrganizationId: orgId }, { sponsorOrganizationId: orgIdStr as unknown as ObjectId }],
      })
      .toArray();

    for (const rec of records) {
      if (Array.isArray(rec.campaignTags)) {
        for (const tag of rec.campaignTags) {
          if (typeof tag === 'string' && tag.trim()) {
            campaignTags.add(tag.trim().replace(/^#/, ''));
          }
        }
      }
      if (rec.targetId) {
        const raw = String(rec.targetId);
        const asOid = ObjectId.isValid(raw) ? new ObjectId(raw) : null;
        if (rec.targetType === 'organization') {
          if (asOid) targetOrgIds.push(asOid);
          targetOrgIds.push(raw);
        } else if (rec.targetType === 'partner') {
          if (asOid) targetPartnerIds.push(asOid);
          targetPartnerIds.push(raw);
        } else if (rec.targetType === 'event' && asOid) {
          targetEventIds.push(asOid);
        }
      }
    }
  } catch {
    // If the collection is unavailable in a minimal mock DB, degrade gracefully.
  }

  for (const tag of campaignTags) {
    conditions.push(
      { hashtags: tag },
      { 'categorizedHashtags.campaign': tag },
      { 'categorizedHashtags.sponsor': tag }
    );
  }

  if (targetOrgIds.length > 0) {
    conditions.push(
      { organizationId: { $in: targetOrgIds } },
      { organizationIds: { $in: targetOrgIds } }
    );
  }
  if (targetPartnerIds.length > 0) {
    conditions.push(
      { partner1: { $in: targetPartnerIds } },
      { partner2: { $in: targetPartnerIds } },
      { partner1Id: { $in: targetPartnerIds } },
      { partner2Id: { $in: targetPartnerIds } }
    );
  }
  if (targetEventIds.length > 0) {
    conditions.push({ _id: { $in: targetEventIds } });
  }

  return conditions;
}

/**
 * Given a list of projects shown on a sponsor's report page, find the exact
 * `pageId` entries in `page_passwords` (for `pageType: 'event-report'`) that
 * are password-protected.
 *
 * WHY: Owner decision 820 — listed reports open from the sponsor page without
 *     asking for a password, while their direct links keep asking. Minting
 *     page-access grants ONLY for password-protected listed events keeps the
 *     grant cookie tiny (well under MAX_GRANTS=40) and leaves all passwords
 *     untouched in the database.
 */
export async function findPasswordProtectedEventPageIds(
  db: Db,
  projects: Array<{ _id: ObjectId | string; viewSlug?: string | null }>
): Promise<string[]> {
  if (!projects.length) return [];

  const candidateIds = new Set<string>();
  for (const project of projects) {
    if (project._id) candidateIds.add(String(project._id));
    if (typeof project.viewSlug === 'string' && project.viewSlug.trim()) {
      candidateIds.add(project.viewSlug.trim());
    }
  }
  if (candidateIds.size === 0) return [];

  const rows = await db
    .collection('page_passwords')
    .find(
      {
        pageType: 'event-report',
        pageId: { $in: Array.from(candidateIds) },
      },
      { projection: { pageId: 1 } }
    )
    .toArray();

  return Array.from(
    new Set(
      rows
        .map((r) => (typeof r.pageId === 'string' ? r.pageId : ''))
        .filter((id) => id.length > 0)
    )
  );
}
