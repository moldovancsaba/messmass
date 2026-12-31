// lib/reportMetadata.ts
// WHAT: The browser title of every public report: the name of the event, partner, organisation, competition or filter.
// WHY: All reports had the same title, so tabs, bookmarks and shared links could not be told apart. A report the visitor
//     may not open yet keeps a neutral title: its name is part of what the password protects.

import type { Metadata } from 'next';
import { ObjectId, type Db } from 'mongodb';
import getDb from '@/lib/db';
import { gateScope } from '@/lib/pageAccess';
import {
  competitionReportAccessIds,
  eventReportAccessIds,
  filterAccess,
  organizationReportAccessIds,
  partnerReportAccessIds,
} from '@/lib/reportAccessIds';

export type ReportKind = 'event' | 'partner' | 'organization' | 'competition' | 'filter';

const ROBOTS = { index: false, follow: false };

async function nameAndAccess(db: Db, kind: ReportKind, id: string, variant: string | null) {
  if (kind === 'filter') {
    const allowed = (await filterAccess(db, id, variant)).allowed;
    const saved = await db.collection('filter_slugs').findOne({ slug: id }, { projection: { hashtags: 1 } });
    const tags: string[] = Array.isArray(saved?.hashtags) ? saved.hashtags : id.split(',');
    return { allowed, name: tags.map((t) => `#${t.replace(/^#/, '')}`).join(' + ') };
  }
  if (kind === 'event') {
    const { project, ids } = await eventReportAccessIds(db, id);
    const doc = project && (await db.collection('projects').findOne({ _id: project._id as ObjectId }, { projection: { eventName: 1 } }));
    return { allowed: (await gateScope({ targets: [{ pageType: 'event-report', baseIds: ids }], variant })).allowed, name: doc?.eventName };
  }
  if (kind === 'partner') {
    const { partner, ids } = await partnerReportAccessIds(db, id);
    return { allowed: (await gateScope({ targets: [{ pageType: 'partner-report', baseIds: ids }], variant })).allowed, name: partner?.name };
  }
  if (kind === 'organization') {
    const { organization, ids } = await organizationReportAccessIds(db, id);
    return { allowed: (await gateScope({ targets: [{ pageType: 'organization-report', baseIds: ids }], variant })).allowed, name: organization?.name };
  }
  const { competition, ids } = await competitionReportAccessIds(db, id);
  return { allowed: (await gateScope({ targets: [{ pageType: 'competition-report', baseIds: ids }], variant })).allowed, name: competition?.name };
}

export async function reportMetadata(kind: ReportKind, rawId: string, variant?: string | null): Promise<Metadata> {
  const { allowed, name } = await nameAndAccess(await getDb(), kind, decodeURIComponent(rawId), variant || null);
  return { title: `${allowed && name ? name : 'Report'} | messmass`, description: 'Event report', robots: ROBOTS };
}
