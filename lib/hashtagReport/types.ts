// lib/hashtagReport/types.ts
// WHAT: The contract of the unified hashtag report: what is measured, what is calculated from it, and how much of the
//     hashtag's events the measurement covers.
// WHY: One report must work for EVERY hashtag, and it must contain no manually entered number. So it is built in
//     three strictly separated layers (see lib/hashtagReport/index.ts): the measured layer holds only what machines
//     wrote (Fanmass photo results and the counters Camera writes), the calculated layer holds only Messmass
//     calculations over the measured layer, and nothing typed by a person (clicker stats, sheet imports, typed
//     tables) can enter either of them.

import type { CameraProofEntry } from './cameraProof';

/** The sums of the per-photo Fanmass results over all events of the hashtag. Every figure is a sum over photos. */
export interface MeasuredPhotos {
  /** Photo results stored by Messmass (one per analysed photo). */
  analysed: number;
  /** Analysed photos whose stored result carries a recorded PP/GTC/image-rights opt-in (counted from the per-photo results). */
  withOptIn: number | null;
  /** Analysed photos whose stored result carries a marketing communication opt-in (`marketing` in `optIn.kinds` or `optIn.marketingOptIn === true`). */
  withMarketingOptIn?: number | null;
  /** Analysed photos whose stored result carries an in-flow pop-up CTA click (`optIn.ctaClicked === true`). */
  withCtaClicks?: number | null;
  /** Camera photo results that carry the hashtag themselves (lib/photoHashtags.ts), in any event. */
  tagged: number;
  /** Names Fanmass read from the Camera photos (text-read proof only), counted once per photo. */
  brands: NamedCount[];
  clubs: NamedCount[];
  humanConfirmed: number;
  humanCorrected: number;
  people: { measured: number; boxes: number; faceBoxes: number };
  genders: Record<string, number>;
  ageGroups: Record<string, number>;
  /** Exact age-in-years histogram from v2 photos (used to derive birth-year generations accurately). */
  ages?: Record<string, number>;
  /** Coarse ageGroups only from legacy photos that lack exact `analysis.ages`. */
  legacyAgeGroups?: Record<string, number>;
  emotions: Record<string, number>;
  accessories: Record<string, number>;
  merchandise: Record<string, number>;
  /** People with a jersey, kit, scarf, cap or flag, counted per photo (lib/fanMerch.ts): an estimate. */
  fansWithMerch?: number;
  smiling: number;
  /** People whose smile was read and who did not smile. */
  notSmiling?: number;
  /** People with a gender, age or emotion observation: the denominator of the demographic shares. */
  demographicPeople: number;
  moderation: { reviewed: number; flagged: number };
}

/** The sums of the counters Camera writes onto the events (names start with camera_). Absent when no event has it. */
export type MeasuredCounters = Record<string, number>;

export interface HashtagEvent {
  id: string;
  name: string;
  date: string | null;
  /** The event has at least one machine-written counter. */
  hasCounters: boolean;
  /** The event has at least one stored Fanmass photo result. */
  hasPhotoResults: boolean;
  /** Drive photos Fanmass placed in the event. */
  drivePhotos: number;
  /** Camera photo results Fanmass stored for the event (its photo rollup). */
  cameraPhotos: number;
  /** People seen in the event's analysed photos (sightings, not unique people). */
  people?: number;
  /** Why the event is in the report: it carries the hashtag, or Fanmass placed photos of the hashtag in it. */
  joinedBy: 'hashtag' | 'photos';
}

/** A brand or club read from the pictures, with photo counts and multi-brand weighting metadata. */
export interface NamedCount {
  name: string;
  count: number;
  appearances?: number;
  weightedCount?: number;
  soloPhotos?: number;
  coOccurrencePhotos?: number;
  avgSharePct?: number;
}

/**
 * Drive photos Fanmass tagged with the hashtag or placed in the hashtag's events (the SZRT drive library carries no event of its own; every photo was
 * placed by the photo order, the clubs read in it and the fixture dates, with a confidence). Kept apart from the Camera
 * photo results: a different source with a different opt-in basis.
 */
export interface MeasuredDrivePhotos {
  /** Every drive photo found: tagged with the hashtag or placed in its events. */
  photos: number;
  /** Placed in a Messmass event. */
  placed: number;
  /** Placed with a confidence above one half. */
  placedOverHalf: number;
  analysed: number;
  withOptIn: number;
  people: number;
  genders: Record<string, number>;
  ageGroups: Record<string, number>;
  /** Exact age-in-years histogram from v2 photos (used to derive birth-year generations accurately). */
  ages?: Record<string, number>;
  /** Coarse ageGroups only from legacy photos that lack exact `analysis.ages`. */
  legacyAgeGroups?: Record<string, number>;
  emotions: Record<string, number>;
  smiling?: Record<string, number>;
  accessories?: Record<string, number>;
  safety?: Record<string, number>;
  referenceMarks?: Record<string, number>;
  countryMarks?: Record<string, number>;
  merchandiseCounts?: Record<string, number>;
  fansWithMerch?: number;
  brandAppearanceTypes?: Record<string, number>;
  /** Names read from the pictures, counted once per photo. */
  brands: NamedCount[];
  clubs: NamedCount[];
  /** The events the photos sit in, with their photo counts. */
  events: NamedCount[];
}

/** One calendar month of the report's events (by event date): the photos Fanmass measured in them, from each source. */
export interface MeasuredMonth {
  /** `YYYY-MM`. */
  month: string;
  events: number;
  drivePhotos: number;
  cameraPhotos: number;
}

export interface MeasuredLayer {
  events: HashtagEvent[];
  photos: MeasuredPhotos;
  counters: MeasuredCounters;
  drive: MeasuredDrivePhotos;
  /** Brands and clubs Fanmass read from Camera photos (text-read proof only), with their proof. */
  cameraProof: CameraProofEntry[];
  /** The months of the events with measured photos, drive and Camera together, oldest first. Events without a date
   * are not in it. */
  months: MeasuredMonth[];
}

/** One calculation: the value and the two counts it was calculated from, or nothing when it cannot be calculated. */
export interface Calculation {
  /** A percentage with one decimal, or null when the counts cannot give a real share. */
  value: number | null;
  numerator: number | null;
  denominator: number | null;
  /** What the denominator counts, in words a reader can check ("photos analysed"). */
  basis: string;
  /** What the numerator counts ("photos with a recorded opt-in"). */
  part: string;
}

export interface CalculatedLayer {
  /** Drive photos placed in a Messmass event. */
  drivePlacedShare: Calculation;
  /** Drive photos placed with a confidence above one half. */
  driveConfidentShare: Calculation;
  /** Placed drive photos Fanmass has analysed. */
  driveAnalysedShare: Calculation;
  /** Placed drive photos with a recorded opt-in. */
  driveOptInShare: Calculation;
  /** Photos analysed out of photos taken. */
  analysedShare: Calculation;
  /** Photos approved out of photos decided (approved plus rejected) in vetting. */
  approvalRate: Calculation;
  /** Analysed photos with a recorded opt-in. */
  optInShare: Calculation;
  /** Every photo of the report (drive photos and Camera photo results) with a stored opt-in record: the headline. */
  photoOptInShare: Calculation;
  /** Photos taken whose participant accepted at least one consent. */
  consentShare: Calculation;
  /** Men among the people with a measured gender. */
  maleShare: Calculation;
  /** People detected smiling among the people with an observation. */
  smilingShare: Calculation;
  /** Journeys completed out of journeys opened. */
  journeyCompletionRate: Calculation;
}

export interface HashtagReport {
  success: true;
  /** One hashtag, several hashtags together (`filter`), or every event (`all`, the global report). */
  scope: { type: 'hashtag' | 'filter' | 'all'; id: string; tags: string[] };
  generatedAt: string;
  measured: MeasuredLayer;
  calculated: CalculatedLayer;
  /** How much of the hashtag the measurement covers, so a missing figure is read as "not measured", not as zero. */
  coverage: { events: number; eventsWithCounters: number; eventsWithPhotoResults: number; eventsWithDrivePhotos: number };
}
