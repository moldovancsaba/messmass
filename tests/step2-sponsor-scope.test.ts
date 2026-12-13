import { ObjectId } from 'mongodb';
import {
  buildSponsorProjectMatchConditions,
  findPasswordProtectedEventPageIds,
} from '@/lib/sponsorshipScope';

function makeMockDb(collections: Record<string, any[]>) {
  return {
    collection: (name: string) => ({
      find: (query: any = {}) => ({
        toArray: async () => {
          const rows = collections[name] || [];
          if (name === 'page_passwords' && query.pageId?.$in) {
            const set = new Set<string>(query.pageId.$in);
            return rows.filter((r) => r.pageType === query.pageType && set.has(r.pageId));
          }
          return rows;
        },
      }),
    }),
  } as any;
}

describe('Step 2: Unified sponsor scope and pass-through grants (801, 806, 820)', () => {
  it('matches organizationId, organizationIds (ObjectId & string), sponsorTag, default campaign tags, and sponsorship records', async () => {
    const sponsorId = new ObjectId();
    const targetOrgId = new ObjectId();
    const targetPartnerId = new ObjectId();
    const targetEventId = new ObjectId();

    const db = makeMockDb({
      sponsorships: [
        {
          sponsorOrganizationId: sponsorId,
          type: 'sponsorship',
          targetType: 'organization',
          targetId: targetOrgId,
          campaignTags: ['#custom_campaign_2026'],
          confirmed: true,
        },
        {
          sponsorOrganizationId: sponsorId,
          type: 'naming',
          targetType: 'partner',
          targetId: targetPartnerId,
          confirmed: true,
        },
        {
          sponsorOrganizationId: sponsorId,
          type: 'sponsorship',
          targetType: 'event',
          targetId: targetEventId,
          confirmed: false,
        },
      ],
    });

    const conditions = await buildSponsorProjectMatchConditions(db, {
      _id: sponsorId,
      slug: 'tippmix',
      metadata: { orgType: 'sponsor', sponsorTag: 'tippmix' },
    });

    // Core orgId + organizationIds (fixes MOL's missing events)
    expect(conditions).toContainEqual({ organizationId: sponsorId });
    expect(conditions).toContainEqual({ organizationIds: sponsorId });
    expect(conditions).toContainEqual({ organizationIds: sponsorId.toString() });
    // Sponsor tag + default campaign tag (fixes Szerencsejáték's missing Debrecen x Diósgyőr event)
    expect(conditions).toContainEqual({ 'categorizedHashtags.sponsor': 'tippmix' });
    expect(conditions).toContainEqual({ hashtags: 'tippmixreport2026' });
    // Explicit sponsorship record targets
    expect(conditions).toContainEqual({ hashtags: 'custom_campaign_2026' });
    expect(conditions).toContainEqual({ organizationIds: { $in: [targetOrgId, targetOrgId.toString()] } });
    expect(conditions).toContainEqual({ partner1: { $in: [targetPartnerId, targetPartnerId.toString()] } });
    expect(conditions).toContainEqual({ _id: { $in: [targetEventId] } });
  });

  it('finds only password-protected listed event pageIds without touching unprotected events (820)', async () => {
    const protectedId = new ObjectId();
    const openId = new ObjectId();
    const db = makeMockDb({
      page_passwords: [
        { pageType: 'event-report', pageId: 'slug-protected-1' },
        { pageType: 'event-report', pageId: 'unrelated-slug' },
        { pageType: 'partner-report', pageId: String(openId) },
      ],
    });

    const ids = await findPasswordProtectedEventPageIds(db, [
      { _id: protectedId, viewSlug: 'slug-protected-1' },
      { _id: openId, viewSlug: 'slug-open-2' },
    ]);

    expect(ids).toEqual(['slug-protected-1']);
  });
});
