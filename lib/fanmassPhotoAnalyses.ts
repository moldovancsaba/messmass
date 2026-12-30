// Store one Fanmass result per Camera photo, then build Messmass event reports
// from the live set of photo records. Fanmass never submits event aggregates.

import { fansWithMerch } from './fanMerch';
import { createHash, randomUUID } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { deriveCompleteFanmassReportStats } from './aiDemographicStats';
import {
  computeBrandSafetySummary,
  deriveBrandSafetyReportStats,
  normalizeRejectReasons,
  normalizeVettingStatus,
  type VettingStatus,
} from './brandSafetyAnalytics';
import { ensureFanmassAnalyticsVariables } from './fanmassAnalyticsVariables';
import { getDb, nowIso } from './fanmassIntegration';
import { pushEventStats } from './fanmassMapping';
import { isNoLongerCollected, onlyCollectedFigures } from './figureRegister';
import { eventHashtags, parsePhotoHashtags, withEventHashtags } from './photoHashtags';
import { proveCameraEventLink } from './cameraEventLink';
import { withoutDriveDuplicates } from './hashtagReport/measured';
import { info as logInfo } from './logger';
import { NOT_RESTORED, deletedCollection } from './archive';
import { ageGroupsFromAges } from './peopleBreakdown';
import { eraseCameraEvidence } from './fanmassEvidence';
import { readCameraProof } from './hashtagReport/cameraProof';
import { readCameraProofRows } from './hashtagReport/cameraProofRead';

export const PHOTO_ANALYSIS_CONTRACT = 'fanmass.messmass.photo-analysis.v2';
export const PHOTO_ANALYSIS_COLLECTION = 'fanmass_camera_photo_analyses';
export const MAX_PHOTO_ANALYSIS_BYTES = 2_000_000;
const PROHIBITED_CONTENT_CATEGORIES = [
  'nudity', 'sexualContent', 'middleFinger', 'hateSymbols', 'hateWords',
  'alcohol', 'drugs', 'violence', 'weapons', 'other',
] as const;
// 'unrated': flagged by a yes/no check that does not grade (fanmass#216), so the severities still add up
const MODERATION_SEVERITIES = ['none', 'low', 'medium', 'high', 'unrated'] as const;
const BRAND_APPEARANCE_ITEM_TYPES = ['clothing', 'shoes', 'bag', 'accessory', 'logo', 'other'] as const;
type PhotoAnalysisRecord = Record<string, unknown> & { _id: string };

export function isPhotoAnalysisWriteStale(
  existing: { analysisGeneration?: unknown; sourceRevision?: unknown; tombstone?: unknown } | null,
  incoming: { analysisGeneration: number; sourceRevision: string },
): boolean {
  if (!existing) return false;
  // A deletion is a permanent fence for this exact event/photo key. No
  // delayed or retried analysis generation may recreate erased findings.
  if (existing.tombstone === true) return true;
  return Number(existing.analysisGeneration) > incoming.analysisGeneration
    || (Number(existing.analysisGeneration) === incoming.analysisGeneration && existing.sourceRevision !== incoming.sourceRevision);
}

type PhotoInput = {
  messmassEventId: string;
  cameraPartnerId: string;
  cameraEventId: string;
  cameraPhotoId: string;
  sourceRevision: string;
  analysisGeneration: number;
  analysisStage: 'deep';
  analysisModules: string[];
  analysisModuleStatuses: Record<string, string>;
  analyzedAt?: string;
  status: 'completed';
  summary: Record<string, unknown>;
  boxes: Record<string, unknown>;
  analysis: Record<string, unknown>;
  humanReview: Record<string, unknown> | null;
  optIn: PhotoOptIn;
  /** Fanmass's hashtags of the photo (lib/photoHashtags.ts); the event's are added when stored. */
  hashtags: string[];
  /** Vetting decision from Camera ('approved' by default for legacy rows and non-vetted events). */
  vettingStatus: VettingStatus;
  /** Structured rejection reason keys from Camera's reject_reason vocabulary (only for rejected photos). */
  rejectReasons: string[];
};

/**
 * WHAT: The record that the participant's opt-in was received for one photo, as Fanmass read it from Camera's consent audit.
 * WHY: A photo is analysed and shown only with an opt-in, so the opt-in is stored with every photo result instead of being
 *   implied by the photo being here. It holds no consent text and no identity: only that it was received, on what basis,
 *   when, and which kinds of consent (terms, privacy, marketing, ...) were accepted.
 */
export type PhotoOptIn = { received: true; basis: CameraOptInBasis; recordedAt: string; kinds: string[] };

// WHAT: The owner's opt-in cutoff: every Camera photo taken before this instant counts as opt-in (INV-A4).
export const OPT_IN_CUTOFF_ISO = '2026-12-01T00:00:00.000Z';

// WHAT: The bases a Camera photo result's opt-in may rest on (messmass issue 628).
// WHY: camera_consent_audit is the user's recorded consent; camera_owner_media_use is the event owner's media-use
//   authorization; camera_pre_cutoff_policy is the owner's rule that a photo taken before OPT_IN_CUTOFF_ISO is opt-in.
//   Anything else (local_drive_policy included: drive photos use their own route) is refused, never stored as unknown.
export const CAMERA_OPT_IN_BASES = ['camera_consent_audit', 'camera_owner_media_use', 'camera_pre_cutoff_policy'] as const;
export type CameraOptInBasis = (typeof CAMERA_OPT_IN_BASES)[number];

function isCameraOptInBasis(value: unknown): value is CameraOptInBasis {
  return typeof value === 'string' && (CAMERA_OPT_IN_BASES as readonly string[]).includes(value);
}

function invalid(status: number, code: string, message: string): never {
  throw Object.assign(new Error(message), { status, code });
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function nonEmpty(value: unknown, field: string, max = 160): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', `${field} is required and must be at most ${max} characters.`);
  }
  return value.trim();
}

const REQUIRED_CAMERA_ANALYSIS_MODULES = [
  'scan', 'faces', 'people', 'poster', 'moderation', 'sports_merchandise', 'fashion_brands', 'brand_scan',
] as const;

/** Reads the opt-in record of a photo result; a result without a valid one is refused (400), never stored as opt-in unknown. */
export function parsePhotoOptIn(raw: unknown): PhotoOptIn {
  const optIn = record(raw);
  if (!optIn || optIn.received !== true) {
    invalid(400, 'MISSING_OPT_IN', 'A photo result is stored only with a recorded opt-in (optIn.received must be true).');
  }
  const basis = optIn.basis;
  if (!isCameraOptInBasis(basis)) {
    invalid(400, 'INVALID_OPT_IN', `optIn.basis must be one of ${CAMERA_OPT_IN_BASES.join(', ')}.`);
  }
  const recordedAt = typeof optIn.recordedAt === 'string' ? optIn.recordedAt.trim() : '';
  const at = Date.parse(recordedAt);
  if (!recordedAt || !Number.isFinite(at)) {
    invalid(400, 'INVALID_OPT_IN', 'optIn.recordedAt must be the ISO time the opt-in was given.');
  }
  // Strict: a record at exactly the cutoff is not before it (the same rule fanmass applies).
  if (basis === 'camera_pre_cutoff_policy' && !(at < Date.parse(OPT_IN_CUTOFF_ISO))) {
    invalid(400, 'INVALID_OPT_IN', 'optIn.recordedAt of a pre-cutoff record must be before 2026-12-01T00:00:00Z.');
  }
  const kinds = optIn.kinds === undefined ? [] : optIn.kinds;
  if (!Array.isArray(kinds) || kinds.length > 8 || kinds.some((kind) => typeof kind !== 'string' || !/^[a-z_]{1,32}$/.test(kind))) {
    invalid(400, 'INVALID_OPT_IN', 'optIn.kinds must be a short list of consent kind names.');
  }
  if (basis !== 'camera_consent_audit' && kinds.length > 0) {
    invalid(400, 'INVALID_OPT_IN', 'optIn.kinds is given only with a consent audit.');
  }
  return { received: true, basis, recordedAt, kinds: [...new Set(kinds as string[])].sort() };
}

function parseInput(body: Record<string, unknown>, expectedMessmassEventId: string): PhotoInput {
  if (body.contractVersion !== PHOTO_ANALYSIS_CONTRACT) {
    invalid(409, 'CONTRACT_MISMATCH', `Expected ${PHOTO_ANALYSIS_CONTRACT}.`);
  }
  const messmassEventId = nonEmpty(body.messmassEventId, 'messmassEventId');
  if (messmassEventId !== expectedMessmassEventId) {
    invalid(409, 'MESSMASS_EVENT_ID_MISMATCH', 'The body Messmass event id must match the request path.');
  }
  const cameraPartnerId = nonEmpty(body.cameraPartnerId, 'cameraPartnerId');
  const cameraEventId = nonEmpty(body.cameraEventId, 'cameraEventId');
  const cameraPhotoId = nonEmpty(body.cameraPhotoId, 'cameraPhotoId');
  const sourceRevision = nonEmpty(body.sourceRevision, 'sourceRevision', 64);
  if (!/^[a-f0-9]{64}$/i.test(sourceRevision)) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'sourceRevision must be a SHA-256 digest.');
  }
  const analysisGeneration = Number(body.analysisGeneration);
  if (!Number.isSafeInteger(analysisGeneration) || analysisGeneration < 1) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'analysisGeneration must be a positive integer.');
  }
  if (body.status !== 'completed') {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'Only completed per-photo analyses can be stored.');
  }
  if (body.analysisStage !== 'deep') {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'analysisStage must be deep before a result is delivered.');
  }
  const analysisModules = body.analysisModules;
  if (!Array.isArray(analysisModules) || REQUIRED_CAMERA_ANALYSIS_MODULES.some((module) => !analysisModules.includes(module))) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'analysisModules must include every required Camera photo analysis module.');
  }
  const analysisModuleStatuses = record(body.analysisModuleStatuses);
  if (!analysisModuleStatuses || REQUIRED_CAMERA_ANALYSIS_MODULES.some((module) => analysisModuleStatuses[module] !== 'completed')) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'Every required analysis module must have a completed status before a photo result is accepted.');
  }
  const summary = record(body.summary);
  const boxes = record(body.boxes);
  const analysis = record(body.analysis);
  if (!summary || !boxes || !analysis) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'summary, boxes, and analysis objects are required.');
  }
  if (!Array.isArray(boxes.people) || !Array.isArray(boxes.faces) || !Array.isArray(boxes.brandRegions)) {
    invalid(400, 'INVALID_PHOTO_ANALYSIS', 'boxes.people, boxes.faces, and boxes.brandRegions must be arrays.');
  }

  const rawReview = body.humanReview;
  let humanReview: Record<string, unknown> | null = null;
  if (rawReview !== undefined && rawReview !== null) {
    const review = record(rawReview);
    const reviewStatus = review?.status;
    if (!review || (reviewStatus !== 'corrected' && reviewStatus !== 'confirmed')
      || review.sourceRevision !== sourceRevision || Number(review.analysisGeneration) !== analysisGeneration
      || typeof review.updatedAt !== 'string' || !review.updatedAt.trim()) {
      invalid(400, 'INVALID_PHOTO_REVIEW', 'Human review must match this photo revision and generation and include its update time.');
    }
    let correction: Record<string, unknown> | null = null;
    if (review.correction !== undefined && review.correction !== null) {
      correction = record(review.correction);
      const correctionBoxes = record(correction?.boxes);
      if (!record(correction?.summary) || !record(correction?.analysis) || !correctionBoxes
        || !Array.isArray(correctionBoxes.people) || !Array.isArray(correctionBoxes.faces)
        || !Array.isArray(correctionBoxes.brandRegions)) {
        invalid(400, 'INVALID_PHOTO_REVIEW', 'Human corrections must contain summary, analysis, and all image-relative box arrays.');
      }
    }
    if (reviewStatus === 'corrected' && !correction) {
      invalid(400, 'INVALID_PHOTO_REVIEW', 'A corrected photo review must include the corrected result.');
    }
    humanReview = {
      status: reviewStatus,
      sourceRevision,
      analysisGeneration,
      updatedAt: review.updatedAt.trim(),
      ...(correction ? { correction } : {}),
    };
  }

  const optIn = parsePhotoOptIn(body.optIn);
  const hashtags = parsePhotoHashtags(body.hashtags, (message) => invalid(400, 'INVALID_HASHTAGS', message));
  const vettingStatus = normalizeVettingStatus(body.vettingStatus);
  const rejectReasons = vettingStatus === 'rejected' ? normalizeRejectReasons(body.rejectReasons) : [];

  const size = Buffer.byteLength(JSON.stringify(body), 'utf8');
  if (size > MAX_PHOTO_ANALYSIS_BYTES) {
    invalid(413, 'PHOTO_ANALYSIS_TOO_LARGE', `Photo analysis is ${size} bytes; limit is ${MAX_PHOTO_ANALYSIS_BYTES}.`);
  }
  return {
    messmassEventId,
    cameraPartnerId,
    cameraEventId,
    cameraPhotoId,
    sourceRevision,
    analysisGeneration,
    analysisStage: 'deep',
    analysisModules: analysisModules.map((module) => String(module)),
    analysisModuleStatuses: Object.fromEntries(REQUIRED_CAMERA_ANALYSIS_MODULES.map((module) => [module, 'completed'])),
    analyzedAt: typeof body.analyzedAt === 'string' ? body.analyzedAt : undefined,
    status: 'completed',
    summary,
    boxes,
    analysis,
    humanReview,
    optIn,
    hashtags,
    vettingStatus,
    rejectReasons,
  };
}

function stableRecordId(eventId: string, cameraPhotoId: string): string {
  return createHash('sha256').update(`${eventId}\n${cameraPhotoId}`).digest('hex');
}

async function requireExactCameraEventLink(
  db: Awaited<ReturnType<typeof getDb>>,
  messmassEventId: string,
  cameraEventId: string,
  cameraPartnerId: string,
  options: { orDeleted?: boolean } = {},
): Promise<string[]> {
  if (!ObjectId.isValid(messmassEventId)) invalid(422, 'INVALID_EVENT_ID', 'Invalid Messmass event id.');
  const _id = new ObjectId(messmassEventId);
  const projection = { externalRefs: 1, partnerId: 1, partner1Id: 1, partner2Id: 1, hashtags: 1, categorizedHashtags: 1 };
  const event = await db.collection('projects').findOne({ _id }, { projection })
    ?? (options.orDeleted ? await deletedCollection(db as never, 'projects').findOne({ _id, ...NOT_RESTORED }, { projection }) : null);
  if (!event) invalid(404, 'EVENT_NOT_FOUND', 'Messmass event was not found.');

  const externalRefs = record(event.externalRefs) || {};
  const cameraLink = record(externalRefs.camera) || {};
  // A result is stored only in the event whose own Camera link names the photo's Camera event
  if (cameraLink.eventId !== cameraEventId) {
    invalid(409, 'CAMERA_EVENT_ID_MISMATCH', 'The Camera event id is not linked to this Messmass event.');
  }

  // The event link is the proof (lib/cameraEventLink.ts, owner answer 514): the event's partners may differ from the
  // Camera event's partner (two clubs of a EuroLeague Women match), and that no longer refuses the result
  const proof = await proveCameraEventLink(db, event, { cameraEventId, cameraPartnerId });
  if (!proof.proven) {
    invalid(409, 'CAMERA_PARTNER_ID_MISMATCH', 'The Camera partner id is not linked to this Messmass event.');
  }
  return eventHashtags(event);
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
}

function countMapAdd(target: Record<string, number>, value: unknown): void {
  const source = record(value);
  if (!source) return;
  for (const [key, raw] of Object.entries(source)) {
    const count = typeof raw === 'number' ? raw : number(record(raw)?.count);
    if (Number.isFinite(count) && count > 0) target[key] = (target[key] || 0) + Math.round(count);
  }
}

function namedCountsAdd(target: Map<string, number>, value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const raw of value) {
    const row = record(raw);
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    const count = number(row?.count);
    if (name && count > 0) target.set(name, (target.get(name) || 0) + Math.round(count));
  }
}

function namedCounts(value: Map<string, number>): Array<{ name: string; count: number }> {
  return [...value.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 100);
}

export function generationForAge(rawAge: string, now = new Date()): string {
  if (rawAge === 'unknown') return 'unknown';
  const age = Number(rawAge);
  if (!Number.isInteger(age) || age < 0 || age > 120) return 'unknown';
  const birthYear = now.getFullYear() - age;
  if (birthYear >= 1928 && birthYear <= 1945) return 'silent';
  if (birthYear >= 1946 && birthYear <= 1964) return 'boomer';
  if (birthYear >= 1965 && birthYear <= 1980) return 'genX';
  if (birthYear >= 1981 && birthYear <= 1996) return 'millennial';
  if (birthYear >= 1997 && birthYear <= 2012) return 'genZ';
  if (birthYear >= 2013 && birthYear <= 2024) return 'genAlpha';
  if (birthYear >= 2025 && birthYear <= 2039) return 'genBeta';
  return 'unknown';
}

export function generationsFromAges(ages: Record<string, number>, now = new Date()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [age, raw] of Object.entries(ages || {})) {
    const count = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : 0;
    if (count <= 0) continue;
    const gen = generationForAge(age, now);
    out[gen] = (out[gen] || 0) + count;
  }
  return out;
}

/** The fields of a stored photo result the event rollup reads. */
export const PHOTO_ROLLUP_PROJECTION = { _id: 0, summary: 1, boxes: 1, analyzedAt: 1, sourceRevision: 1, analysisGeneration: 1, humanReview: 1, optIn: 1, vettingStatus: 1, rejectReasons: 1 } as const;

/** One event's rollup from its stored photo results (also rebuilt in memory by lib/hashtagReport/measured.ts). */
export function aggregatePhotos(eventId: string, photos: Array<Record<string, unknown>>) {
  const genders: Record<string, number> = {};
  const generations: Record<string, number> = {};
  const ageHistogramOut: Record<string, number> = {};
  const sceneContext: Record<string, number> = { stadium: 0, outdoor: 0, indoor: 0 };
  const emotions: Record<string, number> = {};
  const accessories: Record<string, number> = {};
  const merchandise: Record<string, number> = {};
  const prohibitedContent: Record<string, number> = Object.fromEntries(PROHIBITED_CONTENT_CATEGORIES.map((key) => [key, 0]));
  const moderationSeverity: Record<string, number> = Object.fromEntries(MODERATION_SEVERITIES.map((key) => [key, 0]));
  const brandAppearanceTypes: Record<string, number> = Object.fromEntries(BRAND_APPEARANCE_ITEM_TYPES.map((key) => [key, 0]));
  const brandRegionTypes: Record<string, number> = { sports: 0, fashion: 0, unknown: 0 };
  const brandRegionItemTypes: Record<string, number> = {};
  const brands = new Map<string, number>();
  const clubs = new Map<string, number>();
  const brandRegionNames = new Map<string, number>();
  const brandWeightAccum = new Map<string, { photos: number; appearances: number; weightedSum: number; soloPhotos: number; coOccurrencePhotos: number }>();
  let measuredPeople = 0;
  let merchFans = 0;
  let personBoxes = 0;
  let faceBoxes = 0;
  let smilingCount = 0;
  let notSmilingCount = 0;
  // photos that say both: how many smiled and how many did not (the others could not be read)
  let smileReadYes = 0;
  let smileReadAll = 0;
  let moderationPhotosReviewed = 0;
  let moderationFlaggedPhotos = 0;
  let humanConfirmedPhotos = 0;
  let humanCorrectedPhotos = 0;
  let latestAnalysisAt = '';

  for (const photo of photos) {
    const aiSummary = record(photo.summary) || {};
    const aiBoxes = record(photo.boxes) || {};
    const humanReview = record(photo.humanReview) || {};
    const reviewMatches = humanReview.status === 'confirmed'
      && humanReview.sourceRevision === photo.sourceRevision
      && Number(humanReview.analysisGeneration) === Number(photo.analysisGeneration);
    const correction = reviewMatches ? record(humanReview.correction) : null;
    const summary = correction ? record(correction.summary) || aiSummary : aiSummary;
    const boxes = correction ? record(correction.boxes) || aiBoxes : aiBoxes;
    if (reviewMatches) humanConfirmedPhotos++;
    if (reviewMatches && correction) humanCorrectedPhotos++;
    const people = record(summary.peopleCounts) || {};
    measuredPeople += number(people.measured);
    personBoxes += Array.isArray(boxes.people) ? boxes.people.length : 0;
    faceBoxes += Array.isArray(boxes.faces) ? boxes.faces.length : 0;
    countMapAdd(genders, summary.genderProjection);
    countMapAdd(emotions, summary.emotionProjection);
    countMapAdd(accessories, record(summary.accessories) ?? summary.accessoryProjection); // never both
    countMapAdd(merchandise, summary.merchandiseCounts);
    merchFans += fansWithMerch(summary.merchandiseCounts, number(people.measured));
    namedCountsAdd(brands, summary.brandMentions);
    namedCountsAdd(clubs, summary.clubMentions);
    const photoBrandCounts = new Map<string, number>();
    const rawRegions = Array.isArray(boxes.brandRegions) ? boxes.brandRegions : [];
    for (const region of rawRegions) {
      const r = record(region);
      const shortName = typeof r?.shortName === 'string' ? r.shortName.trim() : '';
      if (!shortName) continue;
      photoBrandCounts.set(shortName, (photoBrandCounts.get(shortName) ?? 0) + 1);
    }
    if (photoBrandCounts.size === 0 && Array.isArray(summary.brandMentions)) {
      for (const m of summary.brandMentions) {
        const item = record(m);
        const bName = typeof item?.name === 'string' ? item.name.trim() : '';
        const bCount = number(item?.count);
        if (bName && bCount > 0) photoBrandCounts.set(bName, (photoBrandCounts.get(bName) ?? 0) + bCount);
      }
    }
    const totalPhotoBrandSightings = [...photoBrandCounts.values()].reduce((sum, v) => sum + v, 0);
    const distinctPhotoBrands = photoBrandCounts.size;
    if (totalPhotoBrandSightings > 0) {
      for (const [bName, bCount] of photoBrandCounts.entries()) {
        const cur = brandWeightAccum.get(bName) ?? { photos: 0, appearances: 0, weightedSum: 0, soloPhotos: 0, coOccurrencePhotos: 0 };
        cur.photos += 1;
        cur.appearances += bCount;
        cur.weightedSum += bCount / totalPhotoBrandSightings;
        if (distinctPhotoBrands <= 1) cur.soloPhotos += 1;
        else cur.coOccurrencePhotos += 1;
        brandWeightAccum.set(bName, cur);
      }
    }
    for (const [key, value] of Object.entries(record(summary.brandRegionTypes) || {})) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        brandRegionTypes[key] = (brandRegionTypes[key] || 0) + Math.round(value);
      }
    }
    countMapAdd(brandRegionItemTypes, summary.brandRegionItemTypes);
    namedCountsAdd(brandRegionNames, summary.brandRegionMentions);
    const moderation = record(summary.moderation) || {};
    if (moderation.status === 'completed') {
      moderationPhotosReviewed++;
      if (moderation.flagged === true) moderationFlaggedPhotos++;
      const severity = typeof moderation.severity === 'string' ? moderation.severity : '';
      if (Object.prototype.hasOwnProperty.call(moderationSeverity, severity)) moderationSeverity[severity]++;
      const flags = Array.isArray(moderation.flags)
        ? moderation.flags.filter((value): value is string => typeof value === 'string')
        : Object.entries(record(moderation.categories) || {})
          .filter(([, value]) => record(value)?.detected === true)
          .map(([key]) => key);
      for (const flag of new Set(flags)) {
        if (Object.prototype.hasOwnProperty.call(prohibitedContent, flag)) prohibitedContent[flag]++;
      }
    }
    const fashionBrands = record(summary.fashionBrands) || {};
    if (Array.isArray(fashionBrands.items)) {
      for (const rawItem of fashionBrands.items) {
        const item = record(rawItem);
        if (!item) continue;
        const itemType = typeof item.itemType === 'string' ? item.itemType.trim() : '';
        const key = Object.prototype.hasOwnProperty.call(brandAppearanceTypes, itemType) ? itemType : 'other';
        brandAppearanceTypes[key] += Math.max(1, Math.round(number(item.count) || 1));
      }
    }
    // Fanmass sends each photo's age groups (children, teens, adults, seniors) read from the face crops, falling
    // back to estimated years (fanmass 2026-12-05); its local model gives years for only ~2% of people. A photo
    // without them (delivered before) still counts its years by generation; never both, so nobody counts twice.
    const byYear = record(summary.ages);
    const rawAgeHist = byYear ?? record(summary.ageHistogram) ?? {};
    for (const [ageKey, raw] of Object.entries(rawAgeHist)) {
      const count = typeof raw === 'number' ? raw : number(record(raw)?.count);
      if (count > 0) {
        ageHistogramOut[ageKey] = (ageHistogramOut[ageKey] || 0) + Math.round(count);
      }
    }
    const rawScene = typeof summary.sceneContext === 'string' ? summary.sceneContext.trim().toLowerCase() : '';
    if (rawScene === 'stadium' || rawScene === 'outdoor' || rawScene === 'indoor') {
      sceneContext[rawScene] += 1;
    }
    if (byYear && Object.keys(byYear).length > 0) {
      countMapAdd(generations, generationsFromAges(byYear as Record<string, number>));
    } else {
      const ageGroups = record(summary.ageGroups);
      if (ageGroups) {
        countMapAdd(generations, ageGroups);
      } else {
        const ageHistogram = record(summary.ageHistogram) || {};
        for (const [age, raw] of Object.entries(ageHistogram)) {
          const count = typeof raw === 'number' ? raw : number(record(raw)?.count);
          if (count > 0) {
            const generation = generationForAge(age);
            generations[generation] = (generations[generation] || 0) + Math.round(count);
          }
        }
      }
    }
    const smile = record(summary.smiling);
    smilingCount += number(smile?.yes ?? summary.smilingCount);
    notSmilingCount += number(smile?.no);
    if (smile && smile.no !== undefined) {
      smileReadYes += number(smile.yes);
      smileReadAll += number(smile.yes) + number(smile.no);
    }
    const analyzedAt = typeof photo.analyzedAt === 'string' ? photo.analyzedAt : '';
    if (analyzedAt > latestAnalysisAt) latestAnalysisAt = analyzedAt;
  }

  const imageCount = photos.length;
  const demographicSample = Math.max(
    Object.values(genders).reduce((sum, value) => sum + value, 0),
    Object.values(generations).reduce((sum, value) => sum + value, 0),
    Object.values(emotions).reduce((sum, value) => sum + value, 0),
  );
  const smilingPct = smileReadAll > 0
    ? Math.round((smileReadYes / smileReadAll) * 1000) / 10
    : demographicSample > 0 ? Math.round((smilingCount / demographicSample) * 1000) / 10 : null;
  return {
    contractVersion: 'messmass.camera-photo-results.v1',
    messmassEventId: eventId,
    lastAnalyzedAt: latestAnalysisAt || null,
    photoResultsReceived: imageCount,
    // Photos whose result carries a recorded opt-in; a result stored before the opt-in was recorded does not count
    optInPhotos: photos.filter((photo) => record(photo.optIn)?.received === true).length,
    personBoxes,
    faceBoxes,
    peopleCounts: { measured: measuredPeople },
    genderProjection: genders,
    ageProjection: generations,
    ageHistogram: ageHistogramOut,
    sceneContext,
    emotionProjection: emotions,
    accessoryProjection: accessories,
    smilingCount,
    smilingPct,
    smileProjection: Object.fromEntries(Object.entries({ yes: smilingCount, no: notSmilingCount }).filter(([, n]) => n > 0)),
    merchandiseCounts: merchandise,
    fansWithMerch: merchFans,
    brandAppearanceTypes,
    brandRegionCount: photos.reduce((sum, photo) => sum + number(record(photo.summary)?.brandRegionCount), 0),
    brandRegionTypes,
    brandRegionItemTypes,
    brandRegionMentions: namedCounts(brandRegionNames),
    humanConfirmedPhotos,
    humanCorrectedPhotos,
    brandMentions: namedCounts(brands),
    brandPresenceWeights: [...brandWeightAccum.entries()]
      .sort((a, b) => b[1].weightedSum - a[1].weightedSum || a[0].localeCompare(b[0]))
      .map(([name, acc]) => ({
        name,
        photos: acc.photos,
        appearances: acc.appearances,
        weightedCount: Math.round(acc.weightedSum * 100) / 100,
        soloPhotos: acc.soloPhotos,
        coOccurrencePhotos: acc.coOccurrencePhotos,
        avgSharePct: acc.photos > 0 ? Math.round((acc.weightedSum / acc.photos) * 1000) / 10 : 0,
      })),
    clubMentions: namedCounts(clubs),
    demographicPeopleMeasured: demographicSample,
    moderationPhotosReviewed,
    moderationFlaggedPhotos,
    moderationSeverityCounts: moderationSeverity,
    prohibitedContentCounts: prohibitedContent,
  };
}

/** A decision on a Camera review sample changes the event's stored figures right away (owner 782). The reports read the
 * decisions themselves, so a rebuild that fails here is only late: the next delivery repairs the stored figures. */
export async function refreshCameraEventFigures(originOrSampleId: string): Promise<void> {
  const eventId = /^camera-([a-f0-9]{24})(\||$)/.exec(originOrSampleId)?.[1];
  if (!eventId) return;
  try {
    await rebuildFanmassPhotoEventSummary(eventId, { allowMissingProject: true });
  } catch (error) {
    console.error('Camera figures were not rebuilt after a review', error instanceof Error ? error.message : error);
  }
}

/** The Camera photos of one event that were erased, among the ones asked about. */
export async function erasedCameraPhotos(db: Awaited<ReturnType<typeof getDb>>, eventId: string, cameraPhotoIds: string[]): Promise<Set<string>> {
  const rows = await db.collection(PHOTO_ANALYSIS_COLLECTION)
    .find({ eventId, cameraPhotoId: { $in: cameraPhotoIds }, tombstone: true }, { projection: { cameraPhotoId: 1 } }).toArray();
  return new Set(rows.map((row) => String(row.cameraPhotoId)));
}

export async function rebuildFanmassPhotoEventSummary(
  rawEventId: string,
  options: { allowMissingProject?: boolean } = {},
) {
  const eventId = String(rawEventId).trim();
  const db = await getDb();
  // Real Camera results only: the local-library rows duplicate the event's drive photos, which are counted as such
  const photos = await db.collection<PhotoAnalysisRecord>(PHOTO_ANALYSIS_COLLECTION)
    .find(withoutDriveDuplicates({ eventId, tombstone: { $ne: true }, status: 'completed' }), {
      projection: PHOTO_ROLLUP_PROJECTION,
    })
    .toArray() as Array<Record<string, unknown>>;
  const approvedPhotos = photos.filter((photo) => normalizeVettingStatus(photo.vettingStatus) !== 'rejected');
  const rejectedPhotos = photos.filter((photo) => normalizeVettingStatus(photo.vettingStatus) === 'rejected');
  const approvedSummary = aggregatePhotos(eventId, approvedPhotos);
  const rejectedSummary = aggregatePhotos(eventId, rejectedPhotos);
  const allSummary = aggregatePhotos(eventId, photos);
  const brandSafety = computeBrandSafetySummary(photos);
  // Top-level summary stays scoped to `approved` for 100% backward compatibility (INV-002);
  // 3-cohort breakdowns and Brand Safety KPIs sit in additive `cohorts` and `brandSafety` blocks.
  const summary = {
    ...approvedSummary,
    cohorts: {
      approved: approvedSummary,
      rejected: rejectedSummary,
      all: allSummary,
    },
    brandSafety,
  };
  const project = await db.collection('projects').findOne(
    { _id: new ObjectId(eventId) },
    { projection: { stats: 1, slug: 1 } },
  );
  if (!project && !options.allowMissingProject) {
    invalid(404, 'EVENT_NOT_FOUND', 'Messmass event was not found while rebuilding photo analytics.');
  }

  // INV-003: Acquire distributed fencing lease token to prevent concurrent split-brain overwrites
  const summariesCollection = db.collection('ai_analysis_summaries');
  const leaseToken = typeof randomUUID === 'function' ? randomUUID() : new ObjectId().toHexString();
  const leaseExpiresAt = new Date(Date.now() + 60000);

  if (typeof (summariesCollection as any).findOneAndUpdate === 'function') {
    try {
      const leased = await (summariesCollection as any).findOneAndUpdate(
        {
          eventId,
          $or: [
            { calculationStatus: { $ne: 'in_progress' } },
            { leaseExpiresAt: { $lt: new Date() } },
            { calculationStatus: { $exists: false } },
          ],
        },
        {
          $set: {
            eventId,
            calculationStatus: 'in_progress',
            leaseToken,
            leaseExpiresAt,
          },
          $inc: { version: 1 },
        },
        { upsert: false },
      );
      // No document came back: either there is no summary yet (go on and create it) or another rebuild holds an unexpired lease.
      // Writing anyway would put this scan, possibly older, over the other one (audit CS-024); answer "retry" and Fanmass's outbox resends.
      if (!leased && typeof (summariesCollection as any).findOne === 'function') {
        const holder = await (summariesCollection as any).findOne(
          { eventId, calculationStatus: 'in_progress', leaseExpiresAt: { $gt: new Date() } },
          { projection: { _id: 1 } },
        );
        if (holder) invalid(503, 'SUMMARY_REBUILD_BUSY', 'Another rebuild of this event\'s photo summary is running. Retry.');
      }
    } catch (error) {
      // Best-effort leasing on initial acquisition, but a busy answer must reach the caller
      if (record(error)?.code === 'SUMMARY_REBUILD_BUSY') throw error;
    }
  }

  await summariesCollection.updateOne(
    { eventId },
    {
      $set: {
        eventId,
        batchId: 'camera-photo-results',
        sourceType: 'camera_photo_pipeline',
        contractVersion: summary.contractVersion,
        receivedAt: new Date().toISOString(),
        summary,
        calculationStatus: 'completed',
        leaseToken,
        leaseExpiresAt: new Date(),
      },
      $inc: { version: 1 },
    },
    { upsert: true },
  );

  // Event deletion or relinking must not prevent an exact photo tombstone from
  // being acknowledged. The per-photo record and aggregate summary are still
  // rebuilt above, but there is no project report projection to update.
  if (!project) {
    return { eventId, imageCount: photos.length, receivedAt: new Date().toISOString() };
  }

  // Only names read from the picture reach the report figures; the summary's own names are model guesses (owner answer 773).
  const proof = readCameraProof(await readCameraProofRows(db, withoutDriveDuplicates({ eventId, tombstone: { $ne: true }, status: 'completed' }), [eventId]), () => '');
  const named = (kind: 'brand' | 'club') => proof.filter((entry) => entry.kind === kind).map((entry) => ({ name: entry.name, count: entry.appearances ?? entry.photos }));
  const stats = onlyCollectedFigures<unknown>({
    ...deriveCompleteFanmassReportStats({ ...approvedSummary, brandMentions: named('brand'), clubMentions: named('club') }),
    ...deriveBrandSafetyReportStats(brandSafety, { rejected: rejectedSummary, all: allSummary }),
  });
  stats.fanmassPhotoResultsReceived = approvedPhotos.length;
  stats.fanmassOptInPhotos = Number(approvedSummary.optInPhotos || 0);
  const currentStats = record(project?.stats) || {};
  // A retired figure is no longer written, but its stored value stays: it is not obsolete (register 866).
  const obsoleteStats = Object.keys(currentStats).filter(
    (name) => name.startsWith('fanmass') && !isNoLongerCollected(name) && !Object.prototype.hasOwnProperty.call(stats, name),
  );
  // A successful HTTP acknowledgement means both the durable per-photo record
  // and its current report projections landed. If either projection fails, let
  // Fanmass's idempotent outbox retry this same generation.
  await ensureFanmassAnalyticsVariables(db, Object.keys(stats));
  try {
    await pushEventStats(eventId, stats, { cameraPhotoPipeline: true, unset: obsoleteStats });
  } catch (error) {
    // The event can be removed between the existence check and this projection
    // write. A delete is still complete because the per-photo tombstone and
    // rebuilt summary are durable; ordinary result upserts continue to fail.
    if (!options.allowMissingProject || record(error)?.code !== 'EVENT_NOT_FOUND') throw error;
  }
  try {
    const { revalidatePath } = await import('next/cache');
    revalidatePath('/report', 'layout');
    revalidatePath('/partner-report', 'layout');
    const slug = (project as Record<string, unknown>)?.slug;
    if (typeof slug === 'string' && slug) {
      revalidatePath(`/report/${slug}`);
    }
  } catch {
    // Cache revalidation is best-effort when running outside a Next.js request context
  }
  return { eventId, imageCount: photos.length, receivedAt: new Date().toISOString() };
}

export async function storeFanmassPhotoAnalysis(
  eventId: string,
  cameraPhotoIdFromPath: string,
  body: Record<string, unknown>,
): Promise<{ eventId: string; cameraPhotoId: string; status: 'stored' | 'ignored_stale'; receivedAt: string }> {
  if (!ObjectId.isValid(eventId)) invalid(422, 'INVALID_EVENT_ID', 'Invalid Messmass event id.');
  const input = parseInput(body, eventId);
  if (input.cameraPhotoId !== cameraPhotoIdFromPath) {
    invalid(400, 'PHOTO_ID_MISMATCH', 'The path photo id and payload photo id must match.');
  }
  const db = await getDb();
  const tagsOfEvent = await requireExactCameraEventLink(db, eventId, input.cameraEventId, input.cameraPartnerId);
  const collection = db.collection<PhotoAnalysisRecord>(PHOTO_ANALYSIS_COLLECTION);
  await collection.createIndex({ eventId: 1, cameraPhotoId: 1 }, { unique: true, name: 'fanmass_camera_photo_event_unique' });
  await collection.createIndex({ eventId: 1, tombstone: 1, status: 1 }, { name: 'fanmass_camera_photo_report_read' });
  await collection.createIndex({ hashtags: 1 }, { name: 'fanmass_camera_photo_by_hashtag' });

  const receivedAt = new Date().toISOString();
  const id = stableRecordId(eventId, input.cameraPhotoId);
  const update = {
    eventId,
    messmassEventId: input.messmassEventId,
    cameraPartnerId: input.cameraPartnerId,
    cameraEventId: input.cameraEventId,
    cameraPhotoId: input.cameraPhotoId,
    sourceRevision: input.sourceRevision,
    analysisGeneration: input.analysisGeneration,
    analysisStage: input.analysisStage,
    analysisModules: input.analysisModules,
    analysisModuleStatuses: input.analysisModuleStatuses,
    contractVersion: PHOTO_ANALYSIS_CONTRACT,
    status: 'completed',
    tombstone: false,
    analyzedAt: input.analyzedAt || null,
    receivedAt,
    summary: input.summary,
    boxes: input.boxes,
    analysis: input.analysis,
    humanReview: input.humanReview,
    optIn: input.optIn,
    hashtags: withEventHashtags(input.hashtags, tagsOfEvent),
    vettingStatus: input.vettingStatus,
    rejectReasons: input.rejectReasons,
  };
  const filter = {
    _id: id,
    tombstone: { $ne: true },
    $or: [
      { analysisGeneration: { $lt: input.analysisGeneration } },
      { analysisGeneration: input.analysisGeneration, sourceRevision: input.sourceRevision, tombstone: { $ne: true } },
    ],
  };
  let stored = false;
  try {
    const result = await collection.updateOne(filter, { $set: update }, { upsert: true });
    stored = result.matchedCount === 1 || result.upsertedCount === 1;
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }
  if (!stored) {
    const existing = await collection.findOne({ _id: id }, { projection: { analysisGeneration: 1, sourceRevision: 1, tombstone: 1 } });
    const stale = isPhotoAnalysisWriteStale(existing as Record<string, unknown> | null, input);
    if (!stale) invalid(409, 'PHOTO_RESULT_CONFLICT', 'The photo result could not be safely upserted.');
    return {
      eventId,
      cameraPhotoId: input.cameraPhotoId,
      status: 'ignored_stale',
      receivedAt: new Date().toISOString(),
    };
  }

  // Basis only: no ids, times or kinds (messmass issue 628).
  logInfo('fanmass_photo_opt_in_accepted', { context: 'fanmass-integration', basis: input.optIn.basis });
  const aggregate = await rebuildFanmassPhotoEventSummary(eventId);
  return {
    eventId,
    cameraPhotoId: input.cameraPhotoId,
    status: 'stored',
    receivedAt: aggregate.receivedAt,
  };
}

export async function tombstoneFanmassPhotoAnalysis(
  eventId: string,
  cameraPhotoIdFromPath: string,
  body: Record<string, unknown>,
): Promise<{ eventId: string; cameraPhotoId: string; status: 'deleted' | 'ignored_stale'; receivedAt: string }> {
  if (!ObjectId.isValid(eventId)) invalid(422, 'INVALID_EVENT_ID', 'Invalid Messmass event id.');
  if (body.contractVersion !== PHOTO_ANALYSIS_CONTRACT) {
    invalid(409, 'CONTRACT_MISMATCH', `Expected ${PHOTO_ANALYSIS_CONTRACT}.`);
  }
  const messmassEventId = nonEmpty(body.messmassEventId, 'messmassEventId');
  if (messmassEventId !== eventId) {
    invalid(409, 'MESSMASS_EVENT_ID_MISMATCH', 'The body Messmass event id must match the request path.');
  }
  const cameraPartnerId = nonEmpty(body.cameraPartnerId, 'cameraPartnerId');
  const cameraEventId = nonEmpty(body.cameraEventId, 'cameraEventId');
  const cameraPhotoId = nonEmpty(body.cameraPhotoId, 'cameraPhotoId');
  const sourceRevision = nonEmpty(body.sourceRevision, 'sourceRevision', 64);
  const analysisGeneration = Number(body.analysisGeneration);
  if (cameraPhotoId !== cameraPhotoIdFromPath || !/^[a-f0-9]{64}$/i.test(sourceRevision)
    || !Number.isSafeInteger(analysisGeneration) || analysisGeneration < 1) {
    invalid(400, 'INVALID_PHOTO_TOMBSTONE', 'The photo id, revision, and generation are invalid or inconsistent.');
  }

  const db = await getDb();
  const collection = db.collection<PhotoAnalysisRecord>(PHOTO_ANALYSIS_COLLECTION);
  await collection.createIndex({ eventId: 1, cameraPhotoId: 1 }, { unique: true, name: 'fanmass_camera_photo_event_unique' });
  await collection.createIndex({ eventId: 1, tombstone: 1, status: 1 }, { name: 'fanmass_camera_photo_report_read' });
  await collection.createIndex({ hashtags: 1 }, { name: 'fanmass_camera_photo_by_hashtag' });
  const id = stableRecordId(eventId, cameraPhotoId);
  const existingPhoto = await collection.findOne(
    { _id: id },
    { projection: { cameraEventId: 1, cameraPartnerId: 1 } },
  );
  if (existingPhoto) {
    // A delete can arrive after an event was deleted or its Camera route was
    // changed. Bind the tombstone to the original stored source identity so a
    // stale/misrouted delete cannot erase another event's photo record.
    if (existingPhoto.cameraEventId !== cameraEventId || existingPhoto.cameraPartnerId !== cameraPartnerId) {
      invalid(409, 'CAMERA_PHOTO_IDENTITY_MISMATCH', 'The deletion identity does not match the stored Camera photo.');
    }
  } else {
    // For a first-seen tombstone, retain the live route check when the event
    // still exists. If the project itself has already been removed, the exact
    // authenticated (event, photo) key is sufficient to create a no-resurrection
    // tombstone; any later upsert still has to pass the live-link check.
    const event = await db.collection('projects').findOne(
      { _id: new ObjectId(eventId) },
      { projection: { _id: 1 } },
    );
    if (event) await requireExactCameraEventLink(db, eventId, cameraEventId, cameraPartnerId);
  }
  const receivedAt = new Date().toISOString();
  let deleted = false;
  try {
    const result = await collection.updateOne(
      { _id: id },
      {
        $set: {
          eventId,
          messmassEventId,
          cameraPartnerId,
          cameraEventId,
          cameraPhotoId,
          contractVersion: PHOTO_ANALYSIS_CONTRACT,
          status: 'deleted',
          tombstone: true,
          receivedAt,
        },
        $unset: {
          analyzedAt: '',
          analysisStage: '',
          analysisModules: '',
          analysisModuleStatuses: '',
          summary: '',
          boxes: '',
          analysis: '',
          humanReview: '',
          sourceRevision: '',
          analysisGeneration: '',
        },
      },
      { upsert: true },
    );
    deleted = result.matchedCount === 1 || result.upsertedCount === 1;
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
  }
  if (!deleted) {
    // An idempotent tombstone always wins over analysis delivery for this
    // exact event/photo key, even when requests arrive concurrently.
    const existing = await collection.findOne({ _id: id }, { projection: { tombstone: 1 } });
    if (existing?.tombstone !== true) invalid(409, 'PHOTO_TOMBSTONE_CONFLICT', 'The photo tombstone could not be safely stored.');
  }

  await eraseCameraEvidence(db, eventId, cameraPhotoId);

  const aggregate = await rebuildFanmassPhotoEventSummary(eventId, { allowMissingProject: true });
  return {
    eventId,
    cameraPhotoId,
    status: deleted ? 'deleted' : 'ignored_stale',
    receivedAt: aggregate.receivedAt,
  };
}

/**
 * Accept a verified privacy deletion using Camera's event/photo references.
 * The coordinator must not need Fanmass generations or analysis revisions to
 * erase a photo: privacy tombstones always win and remove every saved finding.
 */
export async function tombstoneFanmassPhotoAnalysisForErasure(input: {
  messmassEventId: string;
  cameraPartnerId: string;
  cameraEventId: string;
  cameraPhotoId: string;
  requestId: string;
}, dependencies: {
  getDb?: typeof getDb;
  now?: () => string;
  rebuildSummary?: typeof rebuildFanmassPhotoEventSummary;
} = {}): Promise<{ status: 'deleted'; receivedAt: string }> {
  const messmassEventId = nonEmpty(input.messmassEventId, 'messmassEventId');
  const cameraPartnerId = nonEmpty(input.cameraPartnerId, 'cameraPartnerId');
  const cameraEventId = nonEmpty(input.cameraEventId, 'cameraEventId');
  const cameraPhotoId = nonEmpty(input.cameraPhotoId, 'cameraPhotoId').toLowerCase();
  const requestId = nonEmpty(input.requestId, 'requestId');
  if (!/^[0-9a-f]{24}$/.test(cameraPhotoId)) invalid(400, 'INVALID_PHOTO_ID', 'Invalid Camera photo id.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    invalid(400, 'INVALID_PRIVACY_REQUEST', 'Invalid privacy request id.');
  }

  const db = await (dependencies.getDb || getDb)();
  // A deleted event keeps its photo results for a restore, so an erasure must reach it as well (messmass#583)
  await requireExactCameraEventLink(db, messmassEventId, cameraEventId, cameraPartnerId, { orDeleted: true });
  const collection = db.collection<PhotoAnalysisRecord>('fanmass_camera_photo_analyses');
  await collection.createIndex({ eventId: 1, tombstone: 1, status: 1 }, { name: 'fanmass_camera_photo_report_read' });
  await collection.createIndex({ hashtags: 1 }, { name: 'fanmass_camera_photo_by_hashtag' });
  const receivedAt = (dependencies.now || nowIso)();
  const id = stableRecordId(messmassEventId, cameraPhotoId);
  await collection.updateOne(
    { _id: id },
    {
      $set: {
        eventId: messmassEventId,
        cameraPartnerId,
        cameraEventId,
        cameraPhotoId,
        contractVersion: PHOTO_ANALYSIS_CONTRACT,
        status: 'deleted',
        tombstone: true,
        privacyErasure: { requestId, receivedAt },
        receivedAt,
      },
      $unset: {
        analyzedAt: '',
        analysisStage: '',
        analysisModules: '',
        analysisModuleStatuses: '',
        summary: '',
        boxes: '',
        analysis: '',
        humanReview: '',
        sourceRevision: '',
        analysisGeneration: '',
      },
    },
    { upsert: true },
  );
  await (dependencies.rebuildSummary || rebuildFanmassPhotoEventSummary)(messmassEventId, { allowMissingProject: true });
  return { status: 'deleted', receivedAt };
}

/** Admin read model for the photo-by-photo results and saved detection boxes. */
export async function listFanmassPhotoAnalysisDetails(eventId: string, options: { offset?: number; limit?: number } = {}) {
  if (!ObjectId.isValid(eventId)) invalid(422, 'INVALID_EVENT_ID', 'Invalid Messmass event id.');
  const db = await getDb();
  const collection = db.collection<PhotoAnalysisRecord>(PHOTO_ANALYSIS_COLLECTION);
  const filter = { eventId, status: 'completed', tombstone: { $ne: true } };
  const total = await collection.countDocuments(filter);
  const requestedLimit = Number.isFinite(options.limit) ? Math.trunc(options.limit as number) : 100;
  const requestedOffset = Number.isFinite(options.offset) ? Math.trunc(options.offset as number) : 0;
  const limit = Math.min(Math.max(requestedLimit, 1), 100);
  const offset = Math.max(requestedOffset, 0);
  const rows = await collection
    .find(
      filter,
      { projection: { _id: 0, cameraPhotoId: 1, analyzedAt: 1, summary: 1, boxes: 1 } },
    )
    .sort({ analyzedAt: -1, cameraPhotoId: 1 })
    .skip(offset)
    .limit(limit)
    .toArray();
  return {
    total,
    limit,
    offset,
    photos: rows.map((row) => ({
      cameraPhotoId: String(row.cameraPhotoId || ''),
      analyzedAt: typeof row.analyzedAt === 'string' ? row.analyzedAt : null,
      summary: record(row.summary) || {},
      boxes: record(row.boxes) || { people: [], faces: [] },
    })),
  };
}
