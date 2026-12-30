// lib/competitionReport.ts
// WHAT: Shared query and aggregation logic for Competition and Edition reports.
// WHY: Data refactor Step 7 (PLAN.md) — competition and yearly edition reports
//     live inside the existing report workspace, use the unified calculation
//     module (Step 5), exclude merged duplicates & period reports (Step 6),
//     and support standard page-password protection.

import { ObjectId, type Db, type Document } from 'mongodb';
import { countedOnce } from '@/lib/eventTotals';
import { applyLinkClickTotals } from '@/lib/linkClicks';
import type { CompetitionEdition } from './competitionEditions';
import { inferEventKind } from './sportStructure';
import { aggregateEventStats } from './unifiedCalculations';

export interface CompetitionDoc extends Document {
  _id: ObjectId;
  slug: string;
  name: string;
  sport?: string;
  division?: string;
  format?: string;
  tierLabel?: string | null;
  tierLevel?: number | null;
  sponsorTitle?: string | null;
  governingOrgId?: string | ObjectId | null;
  parentCompetitionId?: string | ObjectId | null;
  defaultSponsorIds?: Array<string | ObjectId>;
  aliases?: string[];
  /** Records a person maintains; see lib/competitionEditions.ts. */
  editions?: CompetitionEdition[];
  status?: 'active' | 'archived';
  emoji?: string;
  logoUrl?: string;
  styleId?: string | ObjectId | null;
  reportTemplateId?: string | ObjectId | null;
  createdAt?: string;
  updatedAt?: string;
}

export async function findCompetitionByIdentifier(
  db: Db,
  idOrSlug: string
): Promise<CompetitionDoc | null> {
  const raw = (idOrSlug || '').trim();
  if (!raw) return null;
  const col = db.collection<CompetitionDoc>('competitions');
  if (ObjectId.isValid(raw)) {
    const byId = await col.findOne({ _id: new ObjectId(raw) });
    if (byId) return byId;
  }
  return col.findOne({ $or: [{ slug: raw }, { aliases: raw }] });
}

/**
 * Derive a season/edition label (e.g. "2025/2026" or "2026") for an event.
 * Prefers explicit `competition.season`, falling back to the event date's sports season.
 */
export function deriveEditionSeason(project: {
  competition?: { season?: string | null } | null;
  eventDate?: string | null;
}): string | null {
  const explicit = project.competition?.season?.trim();
  if (explicit) return explicit;
  const dateStr = String(project.eventDate || '').trim();
  const match = /^(\d{4})[-.](\d{2})/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  // Standard European sports season boundary: August–July
  return month >= 8 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
}

function slugVariants(slug: string): string[] {
  const clean = slug.trim().toLowerCase();
  if (!clean) return [];
  return Array.from(
    new Set([
      clean,
      clean.replace(/-/g, '_'),
      clean.replace(/_/g, '-'),
    ])
  );
}

/**
 * Resolve every real, non-merged event belonging to a competition, plus the
 * list of distinct editions (seasons) found across those events.
 */
export async function resolveCompetitionReportScope(
  db: Db,
  competition: CompetitionDoc,
  editionSeason?: string | null
): Promise<{
  allEvents: Document[];
  events: Document[];
  availableEditions: string[];
  aggregatedStats: Record<string, number>;
}> {
  const matchConditions: Record<string, unknown>[] = [
    { competitionId: competition._id },
    { competitionId: competition._id.toString() },
  ];

  // If this competition is a parent series (e.g. "EHF Champions League"),
  // include events linked to any of its gender/sub-series child competitions.
  const compCol = db.collection<CompetitionDoc>('competitions');
  const childCursor =
    typeof compCol?.find === 'function'
      ? compCol.find(
          {
            $or: [
              { parentCompetitionId: competition._id },
              { parentCompetitionId: competition._id.toString() },
            ],
          },
          { projection: { _id: 1 } }
        )
      : null;
  const childComps =
    childCursor && typeof childCursor.toArray === 'function'
      ? await childCursor.toArray()
      : [];
  for (const child of childComps) {
    matchConditions.push(
      { competitionId: child._id },
      { competitionId: child._id.toString() }
    );
  }

  const tags = slugVariants(competition.slug || '');
  if (tags.length > 0) {
    matchConditions.push(
      { 'categorizedHashtags.league': { $in: tags } },
      { hashtags: { $in: tags } }
    );
  }

  if (competition.tierLabel && competition.sport) {
    matchConditions.push({
      'competition.sport': competition.sport,
      'competition.tierLabel': competition.tierLabel,
      ...(competition.division ? { 'competition.division': competition.division } : {}),
    });
  }

  // Also check legacy league organization with matching slug
  const legacyLeagueOrg = await db
    .collection('organizations')
    .findOne({ slug: competition.slug }, { projection: { _id: 1, 'metadata.leagueTag': 1 } });
  if (legacyLeagueOrg?._id) {
    matchConditions.push(
      { organizationId: legacyLeagueOrg._id },
      { organizationIds: legacyLeagueOrg._id },
      { organizationIds: legacyLeagueOrg._id.toString() }
    );
    const leagueTag = (legacyLeagueOrg.metadata as { leagueTag?: string } | undefined)?.leagueTag;
    if (typeof leagueTag === 'string' && leagueTag.trim()) {
      matchConditions.push(
        { 'categorizedHashtags.league': leagueTag.trim() },
        { hashtags: leagueTag.trim() }
      );
    }
  }

  const raw = await db
    .collection('projects')
    .find({ $or: matchConditions, status: { $ne: 'merged' } })
    .sort({ eventDate: -1 })
    .project({
      _id: 1,
      eventName: 1,
      eventDate: 1,
      viewSlug: 1,
      eventKind: 1,
      isSyntheticRollup: 1,
      competitionType: 1,
      competition: 1,
      stats: 1,
      createdAt: 1,
      updatedAt: 1,
    })
    .toArray();

  const allEvents = raw.filter((p) => inferEventKind(p as any) !== 'period_report');

  const editionSet = new Set<string>();
  for (const ev of allEvents) {
    const season = deriveEditionSeason(ev as any);
    if (season) editionSet.add(season);
  }
  const availableEditions = Array.from(editionSet).sort((a, b) => b.localeCompare(a));

  const trimmedEdition = editionSeason?.trim() || null;
  const events = trimmedEdition
    ? allEvents.filter((ev) => deriveEditionSeason(ev as any) === trimmedEdition)
    : allEvents;

  const aggregatedStats = aggregateEventStats(
    events as Array<{ eventName?: string; stats?: Record<string, unknown> | null }>
  );
  await applyLinkClickTotals(db, countedOnce(events), aggregatedStats);

  return {
    allEvents,
    events,
    availableEditions,
    aggregatedStats,
  };
}
