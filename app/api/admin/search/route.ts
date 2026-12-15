// GET /api/admin/search?q=<term>&limit=8
// AUTH: requireAdmin()
// WHAT: Unified server-side search across Events, Partners, Organizations/Sponsors,
//     Competitions, and Hashtags — returning both workspace links and direct report links.
// WHY: EGM Usability Audit (2026-12-14) — /admin search previously missed Competitions,
//     Hashtags, competition.tierLabel/sponsorTitle, and organization orgType/slug, and
//     provided no direct link to open reports.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import { adminSearchPattern, searchResults, type UnifiedSearchHit } from '@/lib/adminSearch';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);
    const rawQ = (searchParams.get('q') || '').trim();
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 8, 1), 20);

    if (rawQ.length < 2) {
      return NextResponse.json({
        success: true,
        query: rawQ,
        results: [],
        events: [],
        partners: [],
        organizations: [],
        competitions: [],
        hashtags: [],
      });
    }

    const db = await getDb();
    const rx = adminSearchPattern(rawQ);

    const [eventDocs, partnerDocs, orgDocs, compDocs, hashtagDocs] = await Promise.all([
      db
        .collection('projects')
        .find(
          {
            status: { $ne: 'merged' },
            $or: [
              { eventName: rx },
              { viewSlug: rx },
              { location: rx },
              { hashtags: rx },
              { 'competition.tierLabel': rx },
              { 'competition.sponsorTitle': rx },
              { 'competition.sport': rx },
            ],
          },
          {
            projection: {
              _id: 1,
              eventName: 1,
              eventDate: 1,
              viewSlug: 1,
              eventKind: 1,
            },
          }
        )
        .sort({ eventDate: -1 })
        .limit(limit)
        .toArray(),

      db
        .collection('partners')
        .find(
          {
            status: { $ne: 'merged' },
            $or: [{ name: rx }, { hashtags: rx }, { viewSlug: rx }],
          },
          { projection: { _id: 1, name: 1, emoji: 1, viewSlug: 1, partnerKind: 1 } }
        )
        .sort({ name: 1 })
        .limit(limit)
        .toArray(),

      db
        .collection('organizations')
        .find(
          {
            $or: [
              { name: rx },
              { slug: rx },
              { 'metadata.orgType': rx },
              { 'metadata.sponsorTag': rx },
            ],
          },
          { projection: { _id: 1, name: 1, slug: 1, 'metadata.orgType': 1 } }
        )
        .sort({ name: 1 })
        .limit(limit)
        .toArray(),

      db
        .collection('competitions')
        .find(
          {
            $or: [
              { name: rx },
              { slug: rx },
              { sponsorTitle: rx },
              { tierLabel: rx },
              { sport: rx },
            ],
          },
          { projection: { _id: 1, name: 1, slug: 1, sport: 1, division: 1 } }
        )
        .sort({ name: 1 })
        .limit(limit)
        .toArray(),

      db
        .collection('hashtags')
        .find(
          { hashtag: rx },
          { projection: { _id: 1, hashtag: 1, count: 1 } }
        )
        .sort({ count: -1 })
        .limit(limit)
        .toArray(),
    ]);

    const events: UnifiedSearchHit[] = eventDocs.map((p) => {
      const id = String(p._id);
      const reportSlug = p.viewSlug ? String(p.viewSlug) : id;
      return {
        id,
        name: String(p.eventName || 'Untitled Event'),
        detail: [p.eventDate, p.eventKind === 'period_report' ? 'Period Report' : null]
          .filter(Boolean)
          .join(' · '),
        href: `/admin/events/${id}`,
        reportHref: `/report/${encodeURIComponent(reportSlug)}`,
      };
    });

    const partners: UnifiedSearchHit[] = partnerDocs.map((p) => {
      const id = String(p._id);
      const slug = p.viewSlug ? String(p.viewSlug) : id;
      return {
        id,
        name: String(p.name || 'Unnamed Partner'),
        detail: p.partnerKind ? String(p.partnerKind) : undefined,
        href: `/admin/partners/${id}`,
        reportHref: `/partner-report/${encodeURIComponent(slug)}`,
      };
    });

    const organizations: UnifiedSearchHit[] = orgDocs.map((o) => {
      const id = String(o._id);
      const slug = o.slug ? String(o.slug) : id;
      const orgType = (o.metadata as { orgType?: string } | undefined)?.orgType;
      return {
        id,
        name: String(o.name || slug),
        detail: orgType ? orgType.charAt(0).toUpperCase() + orgType.slice(1) : 'Organization',
        href: `/admin/organizations/${id}`,
        reportHref: `/organization-report/${encodeURIComponent(slug)}`,
      };
    });

    const competitions: UnifiedSearchHit[] = compDocs.map((c) => {
      const id = String(c._id);
      const slug = c.slug ? String(c.slug) : id;
      return {
        id,
        name: String(c.name || slug),
        detail: [c.sport, c.division].filter(Boolean).join(' · ') || 'Competition',
        href: `/admin/competitions/${id}`,
        reportHref: `/competition-report/${encodeURIComponent(slug)}`,
      };
    });

    const hashtags: UnifiedSearchHit[] = hashtagDocs.map((h) => {
      const tag = String(h.hashtag || '').replace(/^#/, '');
      return {
        id: String(h._id),
        name: `#${tag}`,
        detail: typeof h.count === 'number' ? `${h.count} events` : undefined,
        href: `/admin/hashtags/${encodeURIComponent(tag)}/reports`,
        reportHref: `/filter/${encodeURIComponent(tag)}`,
      };
    });

    return NextResponse.json({
      success: true,
      query: rawQ,
      results: searchResults({ events, partners, organizations, competitions, hashtags }),
      events,
      partners,
      organizations,
      competitions,
      hashtags,
    });
  } catch (error) {
    console.error('Unified admin search failed:', error);
    return NextResponse.json(
      { success: false, error: 'Search failed' },
      { status: 500 }
    );
  }
}
