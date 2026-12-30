// GET & PUT /api/admin/competitions/[id]
// AUTH: requireAdmin()
// WHAT: Read and update a single competition (governing federation, parent series,
//     division/gender, format, default sponsors, aliases, branding, editions).
//     GET also lists the competition's events with the edition each belongs to.

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import { listEditions, parseEditions } from '@/lib/competitionEditions';
import {
  deriveEditionSeason,
  findCompetitionByIdentifier,
  resolveCompetitionReportScope,
} from '@/lib/competitionReport';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const db = await getDb();
    const comp = await findCompetitionByIdentifier(db, id);
    if (!comp) {
      return NextResponse.json({ success: false, error: 'Competition not found' }, { status: 404 });
    }
    const { allEvents } = await resolveCompetitionReportScope(db, comp);
    const events = allEvents.map((ev) => ({
      _id: String(ev._id),
      eventName: String(ev.eventName || ''),
      eventDate: ev.eventDate ? String(ev.eventDate) : null,
      viewSlug: ev.viewSlug ? String(ev.viewSlug) : null,
      edition: deriveEditionSeason(ev as { eventDate?: string | null }),
    }));
    return NextResponse.json({
      success: true,
      events,
      editions: listEditions(comp.editions, events.map((ev) => ev.edition)),
      competition: {
        _id: String(comp._id),
        slug: comp.slug,
        name: comp.name,
        sport: comp.sport || 'other',
        division: comp.division || 'men',
        format: comp.format || 'league',
        tierLabel: comp.tierLabel || null,
        tierLevel: comp.tierLevel ?? null,
        sponsorTitle: comp.sponsorTitle || null,
        governingOrgId: comp.governingOrgId ? String(comp.governingOrgId) : null,
        parentCompetitionId: comp.parentCompetitionId ? String(comp.parentCompetitionId) : null,
        defaultSponsorIds: Array.isArray(comp.defaultSponsorIds)
          ? comp.defaultSponsorIds.map(String)
          : [],
        aliases: Array.isArray(comp.aliases) ? comp.aliases : [],
        status: comp.status || 'active',
        emoji: comp.emoji || null,
        logoUrl: comp.logoUrl || null,
        shareAiReport: Boolean(comp.shareAiReport),
      },
    });
  } catch (error) {
    console.error('Failed to load competition:', error);
    return NextResponse.json({ success: false, error: 'Failed to load competition' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { id } = await context.params;
    const db = await getDb();
    const comp = await findCompetitionByIdentifier(db, id);
    if (!comp) {
      return NextResponse.json({ success: false, error: 'Competition not found' }, { status: 404 });
    }

    const body = await request.json();
    const $set: Record<string, unknown> = { updatedAt: new Date().toISOString() };

    if (typeof body?.name === 'string' && body.name.trim()) $set.name = body.name.trim();
    if (typeof body?.sport === 'string' && body.sport.trim()) $set.sport = body.sport.trim();
    if (typeof body?.division === 'string' && body.division.trim()) $set.division = body.division.trim();
    if (typeof body?.format === 'string' && body.format.trim()) $set.format = body.format.trim();
    if (body?.tierLabel !== undefined) {
      $set.tierLabel = typeof body.tierLabel === 'string' && body.tierLabel.trim() ? body.tierLabel.trim() : null;
    }
    if (body?.sponsorTitle !== undefined) {
      $set.sponsorTitle = typeof body.sponsorTitle === 'string' && body.sponsorTitle.trim() ? body.sponsorTitle.trim() : null;
    }
    if (body?.governingOrgId !== undefined) {
      $set.governingOrgId =
        typeof body.governingOrgId === 'string' && ObjectId.isValid(body.governingOrgId)
          ? new ObjectId(body.governingOrgId)
          : null;
    }
    if (body?.parentCompetitionId !== undefined) {
      $set.parentCompetitionId =
        typeof body.parentCompetitionId === 'string' &&
        ObjectId.isValid(body.parentCompetitionId) &&
        body.parentCompetitionId !== String(comp._id)
          ? new ObjectId(body.parentCompetitionId)
          : null;
    }
    if (Array.isArray(body?.defaultSponsorIds)) {
      $set.defaultSponsorIds = body.defaultSponsorIds
        .filter((v: unknown) => typeof v === 'string' && ObjectId.isValid(v))
        .map((v: string) => new ObjectId(v));
    }
    if (body?.editions !== undefined) {
      const parsed = parseEditions(body.editions);
      if ('error' in parsed) {
        return NextResponse.json({ success: false, error: parsed.error }, { status: 400 });
      }
      $set.editions = parsed.editions;
    }
    if (Array.isArray(body?.aliases)) {
      $set.aliases = body.aliases.map((a: unknown) => String(a).trim()).filter(Boolean);
    }
    if (body?.emoji !== undefined) {
      $set.emoji = typeof body.emoji === 'string' && body.emoji.trim() ? body.emoji.trim() : null;
    }
    if (body?.logoUrl !== undefined) {
      $set.logoUrl = typeof body.logoUrl === 'string' && body.logoUrl.trim() ? body.logoUrl.trim() : null;
    }
    if (body?.status === 'active' || body?.status === 'archived') {
      $set.status = body.status;
    }
    if (typeof body?.shareAiReport === 'boolean') {
      $set.shareAiReport = body.shareAiReport;
    }

    await db.collection('competitions').updateOne({ _id: comp._id }, { $set });
    const updated = await db.collection('competitions').findOne({ _id: comp._id });

    return NextResponse.json({
      success: true,
      competition: updated
        ? {
            ...updated,
            _id: String(updated._id),
            governingOrgId: updated.governingOrgId ? String(updated.governingOrgId) : null,
            parentCompetitionId: updated.parentCompetitionId ? String(updated.parentCompetitionId) : null,
            defaultSponsorIds: Array.isArray(updated.defaultSponsorIds)
              ? updated.defaultSponsorIds.map(String)
              : [],
          }
        : null,
    });
  } catch (error) {
    console.error('Failed to update competition:', error);
    return NextResponse.json({ success: false, error: 'Failed to update competition' }, { status: 500 });
  }
}
