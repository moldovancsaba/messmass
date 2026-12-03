/**
 * The typed report route for a catch-all interactive report slug (messmass issue 582, P0-23).
 * WHAT: /interactive-report/<slug>[/map|/territory] answered any scope (event-, organization-, filter-, hashtag-,
 * partner slugs) itself; it now redirects to the typed, gated route /report/<type>/<id>. One prefix table, shared by
 * the three catch-all pages and the tests.
 * - event-<x>, organization-<x>, filter-<x>, partner-<x> or a bare partner slug: the classic dashboard when `classic`
 *   (the view the catch-all page showed), otherwise the typed page's default view.
 * - hashtag-<t> or #<t>: the unified hashtag report (no classic view outside the SZRT campaign).
 * - an SZRT alias: /report/hashtag/tippmixreport2026, the classic view only when `classic` (security-embargo issue 10).
 * `variant` is kept. Identifiers are decoded once and encoded once.
 */
import { isSzrtScopeIdentifier } from './interactiveReportAggregator';

export type TypedReportType = 'event' | 'organization' | 'filter' | 'hashtag' | 'partner';

const PREFIXES: Array<[string, TypedReportType]> = [
  ['event-', 'event'],
  ['organization-', 'organization'],
  ['filter-', 'filter'],
  ['partner-', 'partner'],
];

const decodeOnce = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

export function typedReportType(slug: string): TypedReportType {
  const lower = decodeOnce(slug).trim().toLowerCase();
  if (isSzrtScopeIdentifier(lower) || lower.startsWith('hashtag-') || lower.startsWith('#')) return 'hashtag';
  return PREFIXES.find(([prefix]) => lower.startsWith(prefix))?.[1] ?? 'partner';
}

export function typedReportPath(slug: string, opts: { classic: boolean; variant?: string | null }): string {
  const raw = decodeOnce(slug).trim();
  const lower = raw.toLowerCase();
  const query = new URLSearchParams();
  if (opts.variant) query.set('variant', opts.variant);

  let path: string;
  if (isSzrtScopeIdentifier(lower)) {
    path = '/report/hashtag/tippmixreport2026';
    if (opts.classic) query.set('report', 'classic');
  } else if (lower.startsWith('hashtag-') || lower.startsWith('#')) {
    path = `/report/hashtag/${encodeURIComponent(raw.replace(/^(#|hashtag-)/i, ''))}`;
  } else {
    const [prefix, type] = PREFIXES.find(([p]) => lower.startsWith(p)) ?? ['', 'partner'];
    path = `/report/${type}/${encodeURIComponent(raw.slice(prefix.length))}`;
    if (opts.classic) query.set('report', 'classic');
  }
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}
