// lib/bitly.ts
// WHAT: Pure helpers for Bitly links already stored in {messmass} (no network calls).
// WHY: Bitly is no longer connected (owner, 2026-11-30: "we use their numbers but not
//      automatically anymore"). The API client, the nightly sync and the pull were
//      removed; stored links, their numbers and the reports built on them stay.

import type { BitlyCampaign } from './bitly.types';

/**
 * WHAT: Normalize bitlink input to consistent format (domain/hash without scheme)
 * WHY: Bitly API expects bitlinks in format "bit.ly/abc123" without https://
 * 
 * EXAMPLES:
 * - "https://bit.ly/3fK8Lm2" → "bit.ly/3fK8Lm2"
 * - "bit.ly/3fK8Lm2" → "bit.ly/3fK8Lm2"
 * - "3fK8Lm2" → "bit.ly/3fK8Lm2" (assumes bit.ly domain)
 */
export function normalizeBitlink(input: string): string {
  // WHAT: Remove protocol and trailing slashes
  let normalized = input.replace(/^https?:\/\//, '').replace(/\/$/, '');
  
  // WHAT: If no domain present, assume bit.ly
  // WHY: Most common case; makes API easier to use
  if (!normalized.includes('/')) {
    normalized = `bit.ly/${normalized}`;
  }
  
  return normalized;
}

/**
 * WHAT: Extract UTM campaign parameters from a URL
 * WHY: Enables campaign attribution and performance tracking in {messmass} analytics
 */
export function extractCampaign(url: string): BitlyCampaign {
  try {
    const urlObj = new URL(url);
    const params = urlObj.searchParams;

    return {
      utm_source: params.get('utm_source') || undefined,
      utm_medium: params.get('utm_medium') || undefined,
      utm_campaign: params.get('utm_campaign') || undefined,
      utm_term: params.get('utm_term') || undefined,
      utm_content: params.get('utm_content') || undefined,
    };
  } catch {
    // WHAT: Return empty campaign if URL parsing fails
    // WHY: Non-critical data; don't fail the entire operation
    return {};
  }
}
