// lib/rateCard.ts
// WHAT: The euro rates behind the estimates, in one place (owner answers 771 and 873).
// WHY: Every euro figure is an estimate: counts times a rate. None of these rates has a recorded source; when the owner gives one, write it here.
//     Still elsewhere: lib/interactiveReportEmv.ts and the money charts stored in the database (their formulas hold the rate).

export const RATE_CARD_EUR = {
  marketingOptIn: 5,
  /** One person seen in one photo. The same person in ten photos counts ten times: people cannot be told apart. */
  sighting: 3,
  /** A possible sale to someone without merchandise: not media value, never added to it. */
  merchandiseSale: 10,
  linkClick: 15,
  brandingTouchpoint: 1,
  /** The client report's "Estimated Marketing Value" (chart marketing-value-kpi). Admin analytics and recaps use the same rule (873). */
  man: 6,
  woman: 5,
} as const;

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** The one media value of an event outside the AI report: men x 6 + women x 5, as on the client's own report. */
export const mediaValueEur = (stats: { male?: unknown; female?: unknown }): number =>
  count(stats.male) * RATE_CARD_EUR.man + count(stats.female) * RATE_CARD_EUR.woman;

/** The sentence the media value carries when it leaves the screen (e-mail, text file, packet). */
export const MEDIA_VALUE_NOTE =
  `Media value is an estimate, not money paid or received: men x EUR ${RATE_CARD_EUR.man} + women x EUR ${RATE_CARD_EUR.woman}, ` +
  'the same rule as the event report. These rates are assumptions with no recorded source.';
