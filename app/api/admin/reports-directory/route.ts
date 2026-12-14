// GET /api/admin/reports-directory?q=&scope=all|event|partner|organization|competition|global&limit=25
// AUTH: requireAdmin()
// WHAT: Unified directory of live Classic Reports and Fanmass AI Reports across
//     Global, Organizations & Sponsors, Competitions, Partners, and Events.
// WHY: /admin/reports previously contained only builder/theme settings and zero live reports.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import { escapeRegex } from '@/lib/regex';
import type { PageType } from '@/lib/pagePassword';

export const dynamic = 'force-dynamic';

export interface ReportDirectoryEntry {
  id: string;
  scope: 'global' | 'organization' | 'competition' | 'partner' | 'event';
  name: string;
  subtitle: string;
  classicHref: string | null;
  aiHref: string | null;
  variantsHref: string | null;
  workspaceHref: string;
  pageId: string;
  pageType: PageType;
}

export async function GET(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);
    const rawQ = (searchParams.get('q') || '').trim();
    const scopeParam = (searchParams.get('scope') || 'all').trim().toLowerCase();
    const limit = Math.min(Math.max(Number(searchParams.get('limit')) || 20, 5), 50);

    const db = await getDb();
    const rx = rawQ.length > 0 ? new RegExp(escapeRegex(rawQ), 'i') : null;
    const includeScope = (s: string) => scopeParam === 'all' || scopeParam === s;

    const entries: ReportDirectoryEntry[] = [];

    if (includeScope('global') && (!rx || rx.test('global report all messmass'))) {
      entries.push({
        id: 'global',
        scope: 'global',
        name: 'Global Report (All Messmass)',
        subtitle: 'All-time portfolio interactive AI report',
        classicHref: null,
        aiHref: '/interactive-report/global',
        variantsHref: '/admin/global/reports',
        workspaceHref: '/admin/global/reports',
        pageId: 'global',
        pageType: 'global-report',
      });
    }

    const [orgs, comps, partners, events] = await Promise.all([
      includeScope('organization')
        ? db
            .collection('organizations')
            .find(
              {
                status: { $ne: 'migrated' },
                ...(rx
                  ? {
                      $or: [
                        { name: rx },
                        { slug: rx },
                        { 'metadata.orgType': rx },
                        { 'metadata.sponsorTag': rx },
                      ],
                    }
                  : {}),
              },
              { projection: { _id: 1, name: 1, slug: 1, 'metadata.orgType': 1 } }
            )
            .sort({ name: 1 })
            .limit(limit)
            .toArray()
        : Promise.resolve([]),

      includeScope('competition')
        ? db
            .collection('competitions')
            .find(
              {
                status: { $ne: 'archived' },
                ...(rx
                  ? {
                      $or: [{ name: rx }, { slug: rx }, { sport: rx }, { division: rx }],
                    }
                  : {}),
              },
              { projection: { _id: 1, name: 1, slug: 1, sport: 1, division: 1 } }
            )
            .sort({ name: 1 })
            .limit(limit)
            .toArray()
        : Promise.resolve([]),

      includeScope('partner')
        ? db
            .collection('partners')
            .find(
              {
                status: { $ne: 'merged' },
                ...(rx ? { $or: [{ name: rx }, { viewSlug: rx }, { hashtags: rx }] } : {}),
              },
              { projection: { _id: 1, name: 1, viewSlug: 1, partnerKind: 1 } }
            )
            .sort({ name: 1 })
            .limit(limit)
            .toArray()
        : Promise.resolve([]),

      includeScope('event')
        ? db
            .collection('projects')
            .find(
              {
                status: { $ne: 'merged' },
                eventKind: { $ne: 'period_report' },
                ...(rx
                  ? {
                      $or: [
                        { eventName: rx },
                        { viewSlug: rx },
                        { 'competition.tierLabel': rx },
                        { hashtags: rx },
                      ],
                    }
                  : {}),
              },
              {
                projection: {
                  _id: 1,
                  eventName: 1,
                  eventDate: 1,
                  viewSlug: 1,
                  'competition.tierLabel': 1,
                  'competition.season': 1,
                },
              }
            )
            .sort({ eventDate: -1 })
            .limit(limit)
            .toArray()
        : Promise.resolve([]),
    ]);

    for (const o of orgs) {
      const id = String(o._id);
      const slug = o.slug ? String(o.slug) : id;
      const orgType = (o.metadata as { orgType?: string } | undefined)?.orgType || 'federation';
      entries.push({
        id,
        scope: 'organization',
        name: String(o.name || slug),
        subtitle: orgType.charAt(0).toUpperCase() + orgType.slice(1),
        classicHref: `/organization-report/${encodeURIComponent(slug)}`,
        aiHref: `/interactive-report/organization/${encodeURIComponent(slug)}`,
        variantsHref: `/admin/organizations/${id}/reports`,
        workspaceHref: `/admin/organizations/${id}`,
        pageId: slug,
        pageType: 'organization-report',
      });
    }

    for (const c of comps) {
      const id = String(c._id);
      const slug = c.slug ? String(c.slug) : id;
      entries.push({
        id,
        scope: 'competition',
        name: String(c.name || slug),
        subtitle: [c.sport, c.division].filter(Boolean).join(' · ') || 'Competition',
        classicHref: `/competition-report/${encodeURIComponent(slug)}`,
        aiHref: `/interactive-report/competition/${encodeURIComponent(slug)}`,
        variantsHref: `/admin/competitions/${id}/reports`,
        workspaceHref: `/admin/competitions/${id}`,
        pageId: slug,
        pageType: 'competition-report',
      });
    }

    for (const p of partners) {
      const id = String(p._id);
      const slug = p.viewSlug ? String(p.viewSlug) : id;
      entries.push({
        id,
        scope: 'partner',
        name: String(p.name || 'Partner'),
        subtitle: p.partnerKind ? String(p.partnerKind) : 'Partner',
        classicHref: `/partner-report/${encodeURIComponent(slug)}`,
        aiHref: `/interactive-report/partner/${encodeURIComponent(slug)}`,
        variantsHref: `/admin/partners/${id}/reports`,
        workspaceHref: `/admin/partners/${id}`,
        pageId: slug,
        pageType: 'partner-report',
      });
    }

    for (const ev of events) {
      const id = String(ev._id);
      const slug = ev.viewSlug ? String(ev.viewSlug) : id;
      const comp = ev.competition as { tierLabel?: string; season?: string } | undefined;
      entries.push({
        id,
        scope: 'event',
        name: String(ev.eventName || 'Untitled Event'),
        subtitle: [ev.eventDate, comp?.tierLabel, comp?.season].filter(Boolean).join(' · ') || 'Event',
        classicHref: `/report/${encodeURIComponent(slug)}`,
        aiHref: `/interactive-report/event/${encodeURIComponent(slug)}`,
        variantsHref: null,
        workspaceHref: `/admin/events/${id}`,
        pageId: slug,
        pageType: 'event-report',
      });
    }

    return NextResponse.json({
      success: true,
      entries,
      total: entries.length,
    });
  } catch (error) {
    console.error('Failed to load reports directory:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load reports directory' },
      { status: 500 }
    );
  }
}
