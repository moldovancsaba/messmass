// lib/regex.ts
// WHAT: Escape user-supplied text before it is placed inside a regular expression.
// WHY: security-embargo issue 8: GET /api/hashtags/[hashtag] built a RegExp from the raw URL
//     segment, so `.*` matched every event of every client and `(a+)+$` could tie up the
//     database. One shared helper instead of private copies.
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
