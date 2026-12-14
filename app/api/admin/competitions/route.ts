// GET /api/admin/competitions
// AUTH: requireAdmin()
// WHAT: Lists all competitions with live event counts and available editions.
// WHY: EGM Usability Audit (2026-12-14) — competitions existed in MongoDB and had
//     public/admin report routes, but had no admin directory or navigation entry.

import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { requireAdmin } from '@/lib/apiGuards';
import {
  resolveCompetitionReportScope,
  type CompetitionDoc,
} from '@/lib/competitionReport';

export const dynamic = 'force-dynamic';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const db = await getDb();
    const docs = await db
      .collection<CompetitionDoc>('competitions')
      .find({})
      .sort({ name: 1 })
      .toArray();

    const competitions = await Promise.all(
      docs.map(async (comp) => {
        const scope = await resolveCompetitionReportScope(db, comp);
        return {
          _id: String(comp._id),
          slug: comp.slug,
          name: comp.name,
          sport: comp.sport || null,
          division: comp.division || null,
          format: comp.format || null,
          tierLabel: comp.tierLabel || null,
          sponsorTitle: comp.sponsorTitle || null,
          emoji: comp.emoji || null,
          logoUrl: comp.logoUrl || null,
          eventCount: scope.allEvents.length,
          availableEditions: scope.availableEditions,
        };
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
