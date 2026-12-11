// lib/rateCard.ts
// WHAT: The euro rates behind the interactive report's estimates, in one place (owner answer 771).
// WHY: Every euro figure is an estimate: counts times a rate. None of these rates has a recorded source; when the owner gives one, write it here.
//     Other models still have their own rates: lib/analyticsCalculator.ts (AD_MODEL_CONSTANTS), lib/interactiveReportEmv.ts and the
//     money charts stored in the database.

export const RATE_CARD_EUR = {
  marketingOptIn: 5,
  /** One person seen in one photo. The same person in ten photos counts ten times: people cannot be told apart. */
  sighting: 3,
  /** A possible sale to someone without merchandise: not media value, never added to it. */
  merchandiseSale: 10,
  linkClick: 15,
  brandingTouchpoint: 1,
} as const;
