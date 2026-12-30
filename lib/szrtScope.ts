// No imports: browser components reach this file through lib/reportPaths.ts, and the aggregator pulls in the database.

/**
 * Every identifier the SZRT / Tippmix campaign answers to. The one alias list for the pages, the catch-all
 * and the feed gate (security-embargo issue 10): a password on any of them protects all of them.
 */
export const SZRT_HASHTAG_ALIASES = [
  'tippmixreport2026',
  'szrt',
  'szerencsejatek',
  'ec9bb989-cb0f-4d5a-b22b-c3a1829cd3fd',
  '694a96990ad78323bea10660',
] as const;

/** True when the identifier names the SZRT / Tippmix campaign scope. */
export function isSzrtScopeIdentifier(identifier: string): boolean {
  const id = (identifier || '').trim().replace(/^#/, '');
  const low = id.toLowerCase();
  return (SZRT_HASHTAG_ALIASES as readonly string[]).some((alias) => alias === id || alias === low);
}
