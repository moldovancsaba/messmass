// lib/interactiveReportAccess.ts
// WHAT: Which report a /api/interactive-report/<slug> request reads, and the page gate of
//     that report, applied before any report data is read (security-embargo issue 6).
// WHY: The feed returned the full aggregated data of every interactive report (photos,
//     opt-ins, demographics, brands, matches) with no access check, while the typed pages
//     that poll it are password-gated. Event ids and view slugs are public, so every
//     protected report was public through the feed. The scope is resolved the way
//     getInteractiveReportData resolves it, then the typed page's gate runs over every alias,
//     so a visitor who passed the page keeps polling.

import type { Db } from 'mongodb';
import { NextResponse } from 'next/server';
import { gateScope, type GatePrompt, type GateTarget } from '@/lib/pageAccess';
import { hashtagGateIds, isSzrtScopeIdentifier } from '@/lib/interactiveReportAggregator';
import {
  eventReportAccessIds,
  filterGateTargets,
  organizationReportAccessIds,
  partnerAliasIds,
  partnerReportAccessIds,
  type FilterGate,
} from '@/lib/reportAccessIds';
import { info as logInfo } from '@/lib/logger';

export type InteractiveScopeType = 'event' | 'organization' | 'hashtag' | 'filter' | 'partner';

export type InteractiveScopeResolution =
  | { kind: 'resolved'; scopeType: InteractiveScopeType; groups: GateTarget[][] }
  | { kind: 'invalid'; reason: 'empty' | 'too_many_tags' };

function resolved(scopeType: InteractiveScopeType, groups: GateTarget[][]): InteractiveScopeResolution {
  return { kind: 'resolved', scopeType, groups };
}

// WHAT: The gate groups of the report behind one feed slug. Every group must pass; within a
//     group any password protects and any grant unlocks (gateScope).
export async function resolveInteractiveScopeTargets(db: Db, slug: string): Promise<InteractiveScopeResolution> {
  const raw = (slug || '').trim();
  if (!raw) return { kind: 'invalid', reason: 'empty' };
  const lower = raw.toLowerCase();

  if (isSzrtScopeIdentifier(lower) || lower.startsWith('hashtag-') || lower.startsWith('#')) {
    const tag = raw.replace(/^#/, '').replace(/^hashtag-/i, '');
    return resolved('hashtag', [[{ pageType: 'hashtag', baseIds: hashtagGateIds(tag) }]]);
  }
  if (lower.startsWith('filter-')) {
    const gate: FilterGate = await filterGateTargets(db, raw.slice('filter-'.length));
    if (gate.kind === 'invalid') return { kind: 'invalid', reason: gate.reason };
    return resolved('filter', gate.groups);
  }
  if (lower.startsWith('organization-')) {
    const { ids } = await organizationReportAccessIds(db, raw.slice('organization-'.length));
    return resolved('organization', [[{ pageType: 'organization-report', baseIds: ids }]]);
  }
  if (lower.startsWith('event-')) {
    const { ids } = await eventReportAccessIds(db, raw.slice('event-'.length));
    return resolved('event', [[{ pageType: 'event-report', baseIds: ids }]]);
  }
  const id = raw.replace(/^partner-/i, '');
  const { partner } = await partnerReportAccessIds(db, id);
  return resolved('partner', [[{ pageType: 'partner-report', baseIds: partnerAliasIds(partner, id) }]]);
}

function noStore(response: NextResponse): NextResponse {
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export type InteractiveScopeGate =
  | { allowed: true; scopeType: InteractiveScopeType }
  | { allowed: false; invalid: 'empty' | 'too_many_tags' }
  | { allowed: false; prompt: GatePrompt; response: NextResponse; scopeType: InteractiveScopeType };

// WHAT: The gate of the report behind one catch-all slug, for the feed and for the catch-all pages
//     (security-embargo issue 6, messmass issue 582).
export async function interactiveScopeGate(db: Db, slug: string): Promise<InteractiveScopeGate> {
  const res = await resolveInteractiveScopeTargets(db, slug);
  if (res.kind === 'invalid') return { allowed: false, invalid: res.reason };
  for (const group of res.groups) {
    const decision = await gateScope({ targets: group });
    if (!decision.allowed) {
      logInfo('interactive_report.access_denied', {
        context: 'interactive-report',
        scopeType: res.scopeType,
        pageType: String(decision.prompt.pageType),
        aliasCount: group.reduce((n, t) => n + t.baseIds.length, 0),
      });
      return { allowed: false, prompt: decision.prompt, response: decision.response, scopeType: res.scopeType };
    }
  }
  return { allowed: true, scopeType: res.scopeType };
}

// WHAT: The feed's gate: null to proceed, or the 400/401 to return before any report data is read.
export async function interactiveScopeAccess(db: Db, slug: string): Promise<NextResponse | null> {
  const gate = await interactiveScopeGate(db, slug);
  if (gate.allowed) return null;
  if ('invalid' in gate) {
    return noStore(NextResponse.json(
      { success: false, error: gate.invalid === 'empty' ? 'Slug is required' : 'Too many hashtags' },
      { status: 400 }
    ));
  }
  return noStore(gate.response);
}

// WHAT: May the caller see this partner's own report (security-embargo issue 49)?
// WHY: /api/interactive-report/partner-selfies returned any partner's record (internal _id,
//     view slug) to anyone; it now returns it only when the partner report would open.
export async function partnerReportAccess(partner: Parameters<typeof partnerAliasIds>[0]): Promise<boolean> {
  const decision = await gateScope({ targets: [{ pageType: 'partner-report', baseIds: partnerAliasIds(partner) }] });
  return decision.allowed;
}
