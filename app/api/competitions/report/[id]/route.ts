// GET /api/competitions/report/[id]
// AUTH: reportApiDenied('competition-report', ids, variantSlug) — enforces page password when set.
// WHAT: Aggregated competition & yearly edition report payload.
// WHY: Data refactor Step 7 (PLAN.md) — competition and edition reports share the
//     report variant system, unified calculations, and page-password gates.

import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import {
  findCompetitionByIdentifier,
  resolveCompetitionReportScope,
} from '@/lib/competitionReport';
import { resolveReportVariant } from '@/lib/reportVariants';
import { isEventDateInPeriod } from '@/lib/reportPeriods';
import { reportApiDenied } from '@/lib/reportAccessIds';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const variantSlug = searchParams.get('variant');
    const editionParam = searchParams.get('edition');

    const db = await getDb();
    const competition = await findCompetitionByIdentifier(db, id);
    if (!competition) {
      return NextResponse.json(
        { success: false, error: 'Competition not found' },
        { status: 404 }
      );
    }

    const denied = await reportApiDenied(
      'competition-report',
      Array.from(new Set([competition._id.toString(), competition.slug, id].filter(Boolean))),
      variantSlug
    );
    if (denied) return denied;

    const compIdStr = competition._id.toString();
    const resolvedVariant = await resolveReportVariant(db, 'competition', compIdStr, variantSlug);
    if (!resolvedVariant.runtimeReport.report) {
      throw new Error('Failed to resolve competition report');
    }

    const variantSeason = resolvedVariant.variant.eventFilter?.seasons?.[0] ?? null;
    const activeEdition = editionParam || variantSeason;
    const scope = await resolveCompetitionReportScope(db, competition, activeEdition);

    const periodEvents = scope.events.filter((ev) =>
      isEventDateInPeriod(String(ev.eventDate || ''), resolvedVariant.period)
    );

    return NextResponse.json({
      success: true,
      competition: {
        _id: compIdStr,
        name: competition.name,
        slug: competition.slug,
        sport: competition.sport || null,
        division: competition.division || null,
        format: competition.format || null,
        tierLabel: competition.tierLabel || null,
        sponsorTitle: competition.sponsorTitle || null,
        emoji: resolvedVariant.variant.emoji ?? competition.emoji,
        logoUrl: resolvedVariant.variant.logoUrl ?? competition.logoUrl,
        styleId: resolvedVariant.variant.styleId ?? (competition.styleId ? String(competition.styleId) : undefined),
        shareAiReport: Boolean(competition.shareAiReport),
        createdAt: competition.createdAt || new Date().toISOString(),
        updatedAt: competition.updatedAt || new Date().toISOString(),
      },
      activeEdition: activeEdition || null,
      availableEditions: scope.availableEditions,
      editionNames: Object.fromEntries(
        (competition.editions || []).filter((e) => e.name).map((e) => [e.season, e.name])
      ),
      report: resolvedVariant.runtimeReport.report,
      resolvedFrom: resolvedVariant.runtimeReport.resolvedFrom,
      source: resolvedVariant.runtimeReport.source,
      reportVariant: {
        ...resolvedVariant.variant,
        period: resolvedVariant.period,
      },
      availableVariants: (resolvedVariant.availableVariants || []).map((v) => ({
        _id: v._id,
        name: v.name,
        slug: v.slug,
        isDefault: v.isDefault,
      })),
      aggregatedStats: {
        ...scope.aggregatedStats,
        ...(competition.stats && typeof competition.stats === 'object' ? competition.stats : {}),
        ...(resolvedVariant.variant.statsOverrides || {}),
      },
      totalEvents: periodEvents.length,
      activities: periodEvents.map((ev) => ({
        _id: String(ev._id),
        name: String(ev.eventName || ''),
        type: 'event',
        startDate: ev.eventDate ? String(ev.eventDate) : undefined,
        metadata: {
          viewSlug: ev.viewSlug ? String(ev.viewSlug) : undefined,
        },
      })),
    });
  } catch (error) {
    const status = (error as { status?: number })?.status ?? 500;
    if (status >= 500) {
      console.error('Failed to fetch competition report:', error);
    }
    return NextResponse.json(
      {
        success: false,
        error:
          status < 500 && error instanceof Error
            ? error.message
            : 'Failed to fetch competition report',
      },
      { status }
    );
  }
}
