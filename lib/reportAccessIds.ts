// lib/reportAccessIds.ts
// WHAT: Every id a report answers to, per report type, and the gate decision for filter
//     reports, shared by the report pages and the feeds behind them.
// WHY: security-embargo issues 6, 7 and 9. Pages and feeds checked the page password on
//     whatever id the URL carried, so a password stored under one alias (an organization's
//     _id, a partner's canonical slug, an event's viewSlug) was bypassed through another, and
//     the feeds behind gated pages checked nothing. One list per type, used by page and feed,
//     so the two cannot drift apart. Variants are added by gateScope (lib/pageAccess.ts).

import { ObjectId, type Db, type Document } from 'mongodb';
import { gateScope, type GateResult, type GateTarget } from '@/lib/pageAccess';
import { getCanonicalPartnerSlug, resolvePartnerIdentifier } from '@/lib/partnerIdentifier';
import { hashtagGateIds } from '@/lib/interactiveReportAggregator';

export const MAX_FILTER_TAGS = 20;

function uniq(values: unknown[]): string[] {
  return Array.from(new Set(values.filter((v) => v !== null && v !== undefined && String(v).trim() !== '').map((v) => String(v))));
}

/** An event report: viewSlug, _id and the identifier as given. */
export async function eventReportAccessIds(db: Db, id: string): Promise<{ project: Document | null; ids: string[] }> {
  const raw = (id || '').trim();
  if (!raw) return { project: null, ids: [] };
  const filter = ObjectId.isValid(raw) ? { $or: [{ _id: new ObjectId(raw) }, { viewSlug: raw }] } : { viewSlug: raw };
  const project = await db.collection('projects').findOne(filter, { projection: { _id: 1, viewSlug: 1 } });
  return { project, ids: uniq([project?.viewSlug, project?._id, raw]) };
}

/** A partner report: canonical slug, _id, viewSlug, legacy view slugs and the identifier as given. */
export async function partnerReportAccessIds(db: Db, slug: string): Promise<{ partner: Document | null; ids: string[] }> {
  const raw = (slug || '').trim();
  if (!raw) return { partner: null, ids: [] };
  const resolved = await resolvePartnerIdentifier(db, raw);
  const partner = (resolved?.partner as Document | undefined) ?? null;
  return { partner, ids: partnerAliasIds(partner, raw) };
}

export function partnerAliasIds(partner: Document | null, raw?: string): string[] {
  if (!partner) return uniq([raw]);
  const legacy = Array.isArray(partner.legacyViewSlugs) ? partner.legacyViewSlugs : [];
  return uniq([getCanonicalPartnerSlug(partner as { _id?: ObjectId; viewSlug?: string | null }), partner._id, partner.viewSlug, ...legacy, raw]);
}

/** An organization report: _id, slug and the identifier as given (passwords are stored under the _id). */
export async function organizationReportAccessIds(db: Db, id: string): Promise<{ organization: Document | null; ids: string[] }> {
  const raw = (id || '').trim();
  if (!raw) return { organization: null, ids: [] };
  const filter = ObjectId.isValid(raw) ? { $or: [{ _id: new ObjectId(raw) }, { slug: raw }] } : { slug: raw };
  const organization = await db.collection('organizations').findOne(filter, { projection: { _id: 1, slug: 1, name: 1 } });
  return { organization, ids: uniq([organization?._id, organization?.slug, raw]) };
}

/** A competition/edition report: _id, slug and the identifier as given. */
export async function competitionReportAccessIds(db: Db, id: string): Promise<{ competition: Document | null; ids: string[] }> {
  const raw = (id || '').trim();
  if (!raw) return { competition: null, ids: [] };
  const filter = ObjectId.isValid(raw) ? { $or: [{ _id: new ObjectId(raw) }, { slug: raw }] } : { slug: raw };
  const competition = await db.collection('competitions').findOne(filter, { projection: { _id: 1, slug: 1, name: 1 } });
  return { competition, ids: uniq([competition?._id, competition?.slug, raw]) };
}

/** A saved filter (filter_slugs) by slug, then by _id. */
async function findSavedFilter(db: Db, id: string): Promise<Document | null> {
  const bySlug = await db.collection('filter_slugs').findOne({ slug: id }, { projection: { _id: 1, slug: 1 } });
  if (bySlug) return bySlug;
  return ObjectId.isValid(id) && /^[0-9a-f]{24}$/i.test(id)
    ? db.collection('filter_slugs').findOne({ _id: new ObjectId(id) }, { projection: { _id: 1, slug: 1 } })
    : null;
}

export type FilterGate =
  | { kind: 'invalid'; reason: 'empty' | 'too_many_tags' }
  | { kind: 'gates'; groups: GateTarget[][] };

// WHAT: The gates a filter report must pass. Each group is one gateScope call (any password
//     in it unlocks the group); every group must pass.
// WHY: A saved filter is one page with its aliases. An unsaved filter is a list of hashtags:
//     with one tag, the filter password saved under that string and the hashtag's own
//     password both protect it (the hashtag workspace stores `hashtag:<tag>` while
//     /filter/<tag> prompted for `filter:<tag>`); with several, every protected hashtag
//     must be unlocked, so a protected hashtag cannot be read by combining it with others.
export async function filterGateTargets(db: Db, slug: string): Promise<FilterGate> {
  const raw = (slug || '').trim();
  if (!raw) return { kind: 'invalid', reason: 'empty' };
  const saved = await findSavedFilter(db, raw);
  if (saved) return { kind: 'gates', groups: [[{ pageType: 'filter', baseIds: uniq([saved.slug, saved._id, raw]) }]] };

  const tags = uniq(raw.split(',').map((t) => t.trim().replace(/^#/, '')));
  if (tags.length > MAX_FILTER_TAGS) return { kind: 'invalid', reason: 'too_many_tags' };
  if (tags.length <= 1) {
    return { kind: 'gates', groups: [[{ pageType: 'filter', baseIds: [raw] }, ...tags.map((t) => ({ pageType: 'hashtag', baseIds: hashtagGateIds(t) }))]] };
  }
  return {
    kind: 'gates',
    groups: [[{ pageType: 'filter', baseIds: [raw] }], ...tags.map((t) => [{ pageType: 'hashtag', baseIds: hashtagGateIds(t) }])],
  };
}

/** Runs every gate group of a filter report; the first refusal is returned. */
export async function filterAccess(db: Db, slug: string, variant?: string | null): Promise<GateResult | { allowed: false; invalid: 'empty' | 'too_many_tags' }> {
  const gate = await filterGateTargets(db, slug);
  if (gate.kind === 'invalid') return { allowed: false, invalid: gate.reason };
  let last: GateResult = { allowed: true, via: 'unprotected' };
  for (const group of gate.groups) {
    last = await gateScope({ targets: group, variant });
    if (!last.allowed) return last;
  }
  return last;
}

// WHAT: The gate of a report's data feed: null to proceed, or the 401 (no-store) to return
//     before any event is read (security-embargo issue 7).
// WHY: /api/partners/report/[slug] and /api/organizations/report/[id] (+ /activities) served
//     every linked event's stats while only their pages asked for the password.
export async function reportApiDenied(
  pageType: 'partner-report' | 'organization-report' | 'competition-report',
  ids: string[],
  variant: string | null
): Promise<import('next/server').NextResponse | null> {
  const decision = await gateScope({ targets: [{ pageType, baseIds: ids }], variant });
  if (decision.allowed) return null;
  const { info } = await import('@/lib/logger');
  info('report_api.access_denied', { context: pageType, variant: Boolean(variant), aliasCount: ids.length });
  return decision.response;
}
