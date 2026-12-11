/**
 * The ad value model's constants and the sentence its euro figures carry. No imports: browser pages use the note.
 */

/**
 * WHAT: Business model constants for advertisement value calculations
 * WHY: Centralize CPM values and multipliers for easy updates
 */
export const AD_MODEL_CONSTANTS = {
  // CPM values (Cost Per Mille - per 1000 impressions)
  EMAIL_OPTIN_CPM: 4.87,                // €4.87 avg market cost per email opt-in in Europe, 2025
  EMAIL_ADDON_CPM: 1.07,                // €1.07 avg CPM email value add per send
  STADIUM_AD_CPM: 6.00,                 // €6.00 per 1,000 attendees per 30s slot
  SOCIAL_ORGANIC_CPM: 14.50,            // €14.50 CPM for social organic impressions
  YOUTH_PREMIUM: 2.14,                  // €2.14 avg value of youth contact vs older groups
  
  // Multipliers and assumptions
  SOCIAL_SHARES_PER_IMAGE: 20,          // 20+ users per image average share rate
  AVG_VIEWS_PER_SHARE: 300,             // 300 avg views per shared image
  EMAIL_OPEN_RATE: 0.35,                // 35% average email open rate
  STADIUM_AD_EXPOSURE_RATIO: 0.2,       // 6s exposure = 0.2 of 30s CPM
} as const;

/** The sentence every euro figure from this model carries when it leaves the screen (e-mail, text file, packet). */
export const MEDIA_VALUE_NOTE =
  `Media value is an estimate, not money paid or received: images x ${AD_MODEL_CONSTANTS.SOCIAL_SHARES_PER_IMAGE} shares x ` +
  `${AD_MODEL_CONSTANTS.AVG_VIEWS_PER_SHARE} views x EUR ${AD_MODEL_CONSTANTS.SOCIAL_ORGANIC_CPM.toFixed(2)} per 1,000 views, plus offer visits x ` +
  `${AD_MODEL_CONSTANTS.EMAIL_OPEN_RATE * 100}% x EUR ${AD_MODEL_CONSTANTS.EMAIL_ADDON_CPM.toFixed(2)}. These rates are assumptions with no recorded source.`;
