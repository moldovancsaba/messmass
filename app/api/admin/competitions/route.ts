// GET & POST /api/admin/competitions
// AUTH: requireAdmin()
// WHAT: Lists all competitions (with optional event counts/editions) and creates
//     new lasting competitions with governing federation, parent series, gender/division,
//     and default commercial sponsors.

import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import {
  resolveCompetitionReportScope,
  type CompetitionDoc,
} from '@/lib/competitionReport';

export const dynamic = 'force-dynamic';

function slugifyCompetition(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function serializeCompetition(comp: CompetitionDoc, extra?: { eventCount?: number; availableEditions?: string[] }) {
  return {
    _id: String(comp._id),
    slug: comp.slug,
    name: comp.name,
    sport: comp.sport || null,
    division: comp.division || null,
    format: comp.format || null,
    tierLabel: comp.tierLabel || null,
    tierLevel: comp.tierLevel ?? null,
    sponsorTitle: comp.sponsorTitle || null,
    governingOrgId: comp.governingOrgId ? String(comp.governingOrgId) : null,
    parentCompetitionId: comp.parentCompetitionId ? String(comp.parentCompetitionId) : null,
    defaultSponsorIds: Array.isArray(comp.defaultSponsorIds)
      ? comp.defaultSponsorIds.map(String)
      : [],
    aliases: Array.isArray(comp.aliases) ? comp.aliases : [],
    editions: Array.isArray(comp.editions) ? comp.editions : [],
    status: comp.status || 'active',
    emoji: comp.emoji || null,
    logoUrl: comp.logoUrl || null,
    ...(extra || {}),
  };
}

export async function GET(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const includeCounts =
      new URL(request.url).searchParams.get('includeCounts') !== '0';
    const db = await getDb();
    const docs = await db
      .collection<CompetitionDoc>('competitions')
      .find({ status: { $ne: 'archived' } })
      .sort({ name: 1 })
      .toArray();

    if (!includeCounts) {
      return NextResponse.json({
        success: true,
        competitions: docs.map((comp) => serializeCompetition(comp)),
        total: docs.length,
      });
    }

    const competitions = await Promise.all(
      docs.map(async (comp) => {
        const scope = await resolveCompetitionReportScope(db, comp);
        return serializeCompetition(comp, {
          eventCount: scope.allEvents.length,
          availableEditions: scope.availableEditions,
        });
      })
    );

    return NextResponse.json({
      success: true,
      competitions,
      total: competitions.length,
    });
  } catch (error) {
    console.error('Failed to list competitions:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load competitions' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) {
      return NextResponse.json(
        { success: false, error: 'Competition name is required' },
        { status: 400 }
      );
    }

    const slug =
      typeof body?.slug === 'string' && body.slug.trim()
        ? slugifyCompetition(body.slug.trim())
        : slugifyCompetition(name);
    if (!slug) {
      return NextResponse.json(
        { success: false, error: 'Valid competition slug is required' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const existing = await db.collection('competitions').findOne({ slug });
    if (existing) {
      return NextResponse.json(
        { success: false, error: `Competition with slug "${slug}" already exists` },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const doc: Record<string, unknown> = {
      name,
      slug,
      sport: typeof body?.sport === 'string' && body.sport.trim() ? body.sport.trim() : 'other',
      division: typeof body?.division === 'string' && body.division.trim() ? body.division.trim() : 'men',
      format: typeof body?.format === 'string' && body.format.trim() ? body.format.trim() : 'league',
      tierLabel: typeof body?.tierLabel === 'string' && body.tierLabel.trim() ? body.tierLabel.trim() : name,
      tierLevel: typeof body?.tierLevel === 'number' ? body.tierLevel : null,
      sponsorTitle: typeof body?.sponsorTitle === 'string' && body.sponsorTitle.trim() ? body.sponsorTitle.trim() : null,
      governingOrgId:
        typeof body?.governingOrgId === 'string' && ObjectId.isValid(body.governingOrgId)
          ? new ObjectId(body.governingOrgId)
          : null,
      parentCompetitionId:
        typeof body?.parentCompetitionId === 'string' && ObjectId.isValid(body.parentCompetitionId)
          ? new ObjectId(body.parentCompetitionId)
          : null,
      defaultSponsorIds: Array.isArray(body?.defaultSponsorIds)
        ? body.defaultSponsorIds
            .filter((v: unknown) => typeof v === 'string' && ObjectId.isValid(v))
            .map((v: string) => new ObjectId(v))
        : [],
      aliases: Array.isArray(body?.aliases)
        ? body.aliases.map((a: unknown) => String(a).trim()).filter(Boolean)
        : [],
      emoji: typeof body?.emoji === 'string' && body.emoji.trim() ? body.emoji.trim() : null,
      logoUrl: typeof body?.logoUrl === 'string' && body.logoUrl.trim() ? body.logoUrl.trim() : null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    };

    const insertRes = await db.collection('competitions').insertOne(doc);
    return NextResponse.json(
      {
        success: true,
        competition: serializeCompetition({
          ...(doc as CompetitionDoc),
          _id: insertRes.insertedId,
        }),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Failed to create competition:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to create competition' },
      { status: 500 }
    );
  }
}
