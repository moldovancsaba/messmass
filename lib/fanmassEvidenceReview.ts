// Human-in-the-loop review of the global evidence library: the proof behind every brand and club figure Fanmass
// produces, for any project or event. Optional to use, always possible: a person can read every sample (including
// weak ones and rejected ones), confirm it, reject it, correct the name or kind it was matched to (via predictive
// entity selection or adding a new name), name a find Fanmass could not name, send it back for further investigation with a note, add a sample of
// their own, or delete one they added. Every decision is also training data for the whole system:
// `listTrainingRules` turns them into rules Fanmass applies to every later analysis, whatever the project.
//
// A person's decision wins over the machine. A reviewed sample is never overwritten or removed by a later
// delivery (lib/fanmassEvidence.ts), a rejected one is never shown as proof, and Fanmass reads the decisions
// back (`listReviewOverrides`) so the report figures follow them too. An automatic sample is rejected, not deleted:
// the rejection stays on record, otherwise the next delivery of the same region would bring it back.

import { randomUUID } from 'node:crypto';
import { escapeRegex } from './regex';
import {
  EVIDENCE_MEDIA_FOLDER,
  ORIGIN,
  PLACEHOLDERS,
  FANMASS_EVIDENCE_COLLECTION,
  decodeImage,
  evidenceNameKey,
  invalid,
  parseBox,
  record,
  text,
  type BrandEvidenceDoc,
  type EvidenceKind,
  type EvidenceReview,
  type MediaUploader,
} from './fanmassEvidence';
import { storeMedia } from './mediaStorage';

export const REVIEW_PAGE_LIMIT = 100;
export const MAX_OVERRIDES = 5000;

export type ReviewFilter = 'needs_review' | 'auto_verified' | 'unnamed' | 'needs_investigation' | 'confirmed' | 'rejected' | 'corrected' | 'human' | 'all';
export type ReviewAction = 'confirm' | 'reject' | 'correct' | 'investigate' | 'restore';

type Cursor = { sort: (s: unknown) => Cursor; skip: (n: number) => Cursor; limit: (n: number) => Cursor; toArray: () => Promise<unknown[]> };
type ReviewCollection = {
  find: (filter: unknown, options?: unknown) => Cursor;
  findOne: (filter: unknown) => Promise<unknown>;
  countDocuments: (filter: unknown) => Promise<number>;
  updateOne: (filter: unknown, update: unknown) => Promise<unknown>;
  insertOne: (doc: unknown) => Promise<unknown>;
  deleteOne: (filter: unknown) => Promise<unknown>;
};
export type ReviewDb = { collection: (name: string) => ReviewCollection };

const KINDS = new Set(['brand', 'club']);
const REVIEW_FILTERS = new Set(['needs_review', 'auto_verified', 'unnamed', 'needs_investigation', 'confirmed', 'rejected', 'corrected', 'human', 'all']);
const ACTIONS = new Set(['confirm', 'reject', 'correct', 'investigate', 'restore']);


function cleanName(value: unknown): string {
  const name = text(value, 100);
  if (!name || PLACEHOLDERS.has(name.toLowerCase())) invalid(400, 'INVALID_EVIDENCE_REVIEW', 'A real brand or club name is required.');
  return name;
}

function cleanKind(value: unknown): EvidenceKind {
  if (typeof value !== 'string' || !KINDS.has(value)) invalid(400, 'INVALID_EVIDENCE_REVIEW', 'kind must be brand or club.');
  return value as EvidenceKind;
}

/** What the review page lists. Needs-review shows the weakest proof first: that is where a person is most useful. */
export async function listEvidenceForReview(
  db: ReviewDb,
  input: { status?: string; kind?: string; name?: string; origin?: string; limit?: number; offset?: number },
): Promise<{ total: number; limit: number; offset: number; rows: Array<BrandEvidenceDoc & { id: string }> }> {
  const status = (REVIEW_FILTERS.has(input.status ?? '') ? input.status : 'needs_review') as ReviewFilter;
  const filter: Record<string, unknown> = {};
  // Unnamed finds have their own list: there is nothing to confirm in them, and they would bury the named ones.
  // High-confidence text reads (100% OCR text confidence AND >= 80% overall confidence) are auto-verified and
  // skipped from `needs_review` so reviewers only spend time on uncertain crops (still visible under `auto_verified` and `all`).
  if (status === 'needs_review') {
    Object.assign(filter, {
      review: { $exists: false },
      source: { $ne: 'human' },
      unnamed: { $ne: true },
      $or: [
        { tier: { $ne: 'text_read' } },
        { ocrConfidence: { $lt: 0.999 } },
        { ocrConfidence: null },
        { confidence: { $lt: 0.8 } },
      ],
    });
  } else if (status === 'auto_verified') {
    Object.assign(filter, {
      review: { $exists: false },
      source: { $ne: 'human' },
      unnamed: { $ne: true },
      tier: 'text_read',
      ocrConfidence: { $gte: 0.999 },
      confidence: { $gte: 0.8 },
    });
  } else if (status === 'unnamed') Object.assign(filter, { review: { $exists: false }, unnamed: true });
  else if (status === 'human') filter.source = 'human';
  else if (status !== 'all') filter['review.status'] = status;
  if (input.kind && KINDS.has(input.kind)) filter.entityKind = input.kind;
  if (input.origin && ORIGIN.test(input.origin)) filter.origin = input.origin;
  const key = evidenceNameKey(input.name ?? '');
  if (key) filter.nameKey = { $regex: `^${escapeRegex(key)}` };
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 50), 1), REVIEW_PAGE_LIMIT);
  const offset = Math.max(Math.trunc(input.offset ?? 0), 0);
  const collection = db.collection(FANMASS_EVIDENCE_COLLECTION);
  const sort = status === 'needs_review' ? { score: 1, _id: 1 } : { 'review.at': -1, receivedAt: -1, _id: 1 };
  const [total, rows] = await Promise.all([
    collection.countDocuments(filter),
    collection.find(filter).sort(sort).skip(offset).limit(limit).toArray() as Promise<BrandEvidenceDoc[]>,
  ]);
  return { total, limit, offset, rows: rows.map((row) => ({ ...row, id: row._id })) };
}

/** Confirm, reject, correct or restore one sample. `by` is the signed-in person; it is stored with the decision. */
export async function reviewEvidence(
  db: ReviewDb,
  id: string,
  input: unknown,
  by: string,
  now: () => string = () => new Date().toISOString(),
): Promise<BrandEvidenceDoc> {
  const body = record(input) ?? invalid(400, 'INVALID_EVIDENCE_REVIEW', 'A JSON object is required.');
  const action = typeof body.action === 'string' && ACTIONS.has(body.action) ? (body.action as ReviewAction) : invalid(400, 'INVALID_EVIDENCE_REVIEW', 'action must be confirm, reject, correct, investigate or restore.');
  const collection = db.collection(FANMASS_EVIDENCE_COLLECTION);
  const doc = (await collection.findOne({ _id: id })) as BrandEvidenceDoc | null;
  if (!doc) invalid(404, 'EVIDENCE_NOT_FOUND', 'No such sample.');
  const note = text(body.note, 300);
  if (action === 'investigate' && !note) {
    invalid(400, 'INVALID_EVIDENCE_REVIEW', 'A note explaining what to investigate is required.');
  }
  const stamp = { by, at: now(), note };

  let update: Record<string, unknown>;
  if (action === 'restore') {
    const original = doc.review?.original;
    update = { $unset: { review: '' }, ...(original ? { $set: { name: original.name, nameKey: original.nameKey, entityKind: original.entityKind, unnamed: !original.name } } : {}) };
  } else if (action === 'correct') {
    const name = cleanName(body.name);
    const entityKind = cleanKind(body.kind ?? doc.entityKind);
    const original = doc.review?.original ?? { name: doc.name, nameKey: doc.nameKey, entityKind: doc.entityKind };
    const review: EvidenceReview = { status: 'corrected', ...stamp, original };
    update = { $set: { name, nameKey: evidenceNameKey(name), entityKind, unnamed: false, review } };
  } else {
    if (action === 'confirm' && doc.unnamed) invalid(409, 'EVIDENCE_UNNAMED', 'This find has no name yet. Name it, or reject it.');
    const status = action === 'confirm' ? 'confirmed' : action === 'investigate' ? 'needs_investigation' : 'rejected';
    const review: EvidenceReview = { status, ...stamp, ...(doc.review?.original ? { original: doc.review.original } : {}) };
    update = { $set: { review } };
  }
  await collection.updateOne({ _id: id }, update);
  return (await collection.findOne({ _id: id })) as BrandEvidenceDoc;
}

const defaultUploader: MediaUploader = async (bytes, folder) => (await storeMedia(bytes, { folder }))?.url ?? null;

/** A person adds a proof of their own: a picture (crop) and the name and kind it shows. It counts as proof. */
export async function createHumanEvidence(
  db: ReviewDb,
  input: unknown,
  by: string,
  options: { upload?: MediaUploader; now?: () => string; id?: () => string } = {},
): Promise<BrandEvidenceDoc> {
  const body = record(input) ?? invalid(400, 'INVALID_EVIDENCE', 'A JSON object is required.');
  const name = cleanName(body.name);
  const entityKind = cleanKind(body.kind);
  const origin = text(body.origin, 40) || 'manual';
  if (!ORIGIN.test(origin)) invalid(400, 'INVALID_EVIDENCE', 'origin must be a short lowercase name (letters, digits, - and _).');
  const crop = decodeImage(body.crop) ?? invalid(400, 'INVALID_EVIDENCE', 'crop must be a JPEG or PNG image (base64) of at most 1.5 MB.');
  const box = body.box === undefined || body.box === null ? { x: 0, y: 0, w: 1, h: 1 } : (parseBox(body.box) ?? invalid(400, 'INVALID_EVIDENCE', 'box must be fractions of the picture.'));
  const at = (options.now ?? (() => new Date().toISOString()))();
  const uuid = (options.id ?? randomUUID)();
  const cropUrl = await (options.upload ?? defaultUploader)(crop, EVIDENCE_MEDIA_FOLDER);
  if (!cropUrl) invalid(503, 'MEDIA_STORAGE_FAILED', 'The picture could not be stored.');
  const doc: BrandEvidenceDoc = {
    _id: `human:${uuid}`,
    origin,
    fileKey: `human/${uuid}`,
    sport: text(body.sport, 40) || 'Other',
    entityKind,
    name,
    nameKey: evidenceNameKey(name),
    tier: 'human',
    method: 'human',
    match: null,
    readText: text(body.readText, 160),
    ocrConfidence: null,
    confidence: 1,
    itemType: 'other',
    onPerson: false,
    box,
    area: Math.round(box.w * box.h * 1e6) / 1e6,
    score: 1,
    cropUrl,
    analyzedAt: at,
    pipeline: 'human',
    receivedAt: at,
    source: 'human',
    review: { status: 'confirmed', by, at, note: text(body.note, 300) },
  };
  await db.collection(FANMASS_EVIDENCE_COLLECTION).insertOne(doc);
  return doc;
}

/** Delete a sample the person added. An automatic one is rejected instead, so a delivery cannot bring it back. */
export async function deleteHumanEvidence(db: ReviewDb, id: string): Promise<void> {
  const collection = db.collection(FANMASS_EVIDENCE_COLLECTION);
  const doc = (await collection.findOne({ _id: id })) as BrandEvidenceDoc | null;
  if (!doc) invalid(404, 'EVIDENCE_NOT_FOUND', 'No such sample.');
  if (doc.source !== 'human') {
    invalid(409, 'AUTOMATIC_EVIDENCE_CANNOT_BE_DELETED', 'Reject it instead: a rejected proof stays on record so it is not delivered again.');
  }
  await collection.deleteOne({ _id: id });
}

export interface ReviewOverride {
  id: string;
  origin: string;
  fileKey: string;
  /** The Fanmass region the decision is about; empty for a sample a person added. */
  regionId: string;
  source: 'fanmass' | 'human';
  status: 'confirmed' | 'rejected' | 'corrected' | 'needs_investigation';
  name: string;
  kind: EvidenceKind;
}

/** Every decision a person made, for Fanmass to apply when it counts the figures. */
export async function listReviewOverrides(db: ReviewDb, input: { origin?: string } = {}): Promise<ReviewOverride[]> {
  const rows = (await db
    .collection(FANMASS_EVIDENCE_COLLECTION)
    .find({ $or: [{ review: { $exists: true } }, { source: 'human' }], ...(input.origin && ORIGIN.test(input.origin) ? { origin: input.origin } : {}) })
    .sort({ _id: 1 })
    .limit(MAX_OVERRIDES)
    .toArray()) as BrandEvidenceDoc[];
  return rows.map((row) => ({
    id: row._id,
    origin: row.origin,
    fileKey: row.fileKey,
    regionId: row.source === 'human' ? '' : row._id.split('#')[1] ?? '',
    source: row.source === 'human' ? 'human' : 'fanmass',
    status: row.review?.status ?? 'confirmed',
    name: row.name,
    kind: row.entityKind,
  }));
}

export interface TrainingRule {
  /** The text that was read, folded to lowercase letters and digits (the key Fanmass compares against). */
  text: string;
  /** The text as it was read, for people. */
  readText: string;
  name: string;
  kind: EvidenceKind;
}

export interface BlockedTrainingToken {
  text: string;
  readText: string;
  reason: 'generic_token' | 'multi_target_conflict';
  targets: string[];
}

export interface VisualPrototypeEntry {
  id: string;
  cropUrl: string;
  name: string;
  kind: EvidenceKind;
  status: 'confirmed' | 'corrected' | 'rejected' | 'human';
  readText: string;
  updatedAt: string;
}

export interface TrainingRulesPayload {
  deny: TrainingRule[];
  alias: TrainingRule[];
  blockedAmbiguous: BlockedTrainingToken[];
  visualPrototypes: VisualPrototypeEntry[];
  negativePrototypes: VisualPrototypeEntry[];
}

/**
 * Generic sports/common OCR tokens that must NEVER become global text aliases
 * because they appear on dozens of unrelated brands and clubs (e.g. "sport"
 * appearing on Sport Szelet, Kappa Sport, Tipsport Liga, Sportakadémia).
 * Crops carrying these tokens are disambiguated visually instead (Phase 2).
 */
export const GENERIC_TRAINING_STOPWORDS = new Set<string>([
  'sport',
  'sports',
  'liga',
  'league',
  'club',
  'klub',
  'team',
  'hungary',
  'magyar',
  'live',
  'official',
  'cup',
  'kupa',
  'arena',
  'stadium',
  'stadion',
  'fan',
  'fans',
  'photo',
  'photos',
  'shop',
  'store',
  'group',
  'world',
  'tour',
  'women',
  'men',
  'youth',
  'pro',
  'vip',
  'news',
  'media',
  'com',
  'www',
  'http',
  'https',
  'kft',
  'zrt',
  'inc',
  'ltd',
]);

export function isGenericTrainingToken(foldedText: string): boolean {
  if (!foldedText || foldedText.length < 3) return true;
  if (/^\d+$/.test(foldedText)) return true;
  return GENERIC_TRAINING_STOPWORDS.has(foldedText);
}

/** The text in the key form Fanmass uses: lowercase, accent-free, letters and digits only. */
export function trainingTextKey(value: string): string {
  return evidenceNameKey(value).replace(/-/g, '');
}

/**
 * What the people's decisions teach the whole system, for every project and event.
 * - `deny`: this exact text is not that name (a rejected sample, and the original of a corrected one).
 * - `alias`: this exact text is unambiguously that name (stopword-filtered and conflict-free).
 * - `blockedAmbiguous`: generic tokens or multi-target OCR collisions routed to visual matching instead.
 * - `visualPrototypes` / `negativePrototypes`: crop URLs for neural visual prototype indexing in Fanmass.
 * Fanmass applies both to every later analysis and to results already made (`services/evidence_learning.py`).
 */
export async function listTrainingRules(db: ReviewDb): Promise<TrainingRulesPayload> {
  const rows = (await db
    .collection(FANMASS_EVIDENCE_COLLECTION)
    .find({ $or: [{ review: { $exists: true } }, { source: 'human' }] })
    .sort({ _id: 1 })
    .limit(MAX_OVERRIDES * 4)
    .toArray()) as BrandEvidenceDoc[];

  const deny = new Map<string, TrainingRule>();
  const aliasCandidates = new Map<string, Map<string, TrainingRule>>();
  const blockedMap = new Map<string, BlockedTrainingToken>();
  const visualPrototypes: VisualPrototypeEntry[] = [];
  const negativePrototypes: VisualPrototypeEntry[] = [];

  const putDeny = (row: BrandEvidenceDoc, name: string, kind: EvidenceKind) => {
    const folded = trainingTextKey(row.readText || '');
    if (folded.length >= 3 && name) {
      deny.set(`${folded}|${evidenceNameKey(name)}|${kind}`, { text: folded, readText: row.readText || '', name, kind });
    }
  };

  const putAliasCandidate = (row: BrandEvidenceDoc, name: string, kind: EvidenceKind) => {
    const folded = trainingTextKey(row.readText || '');
    if (folded.length < 3 || !name) return;
    if (isGenericTrainingToken(folded)) {
      const existing = blockedMap.get(folded);
      if (existing) {
        if (!existing.targets.includes(name)) existing.targets.push(name);
      } else {
        blockedMap.set(folded, { text: folded, readText: row.readText || '', reason: 'generic_token', targets: [name] });
      }
      return;
    }
    let byName = aliasCandidates.get(folded);
    if (!byName) {
      byName = new Map<string, TrainingRule>();
      aliasCandidates.set(folded, byName);
    }
    const nameKey = evidenceNameKey(name);
    if (!byName.has(nameKey)) {
      byName.set(nameKey, { text: folded, readText: row.readText || '', name, kind });
    }
  };

  for (const row of rows) {
    const status = row.review?.status;
    const updatedAt = row.review?.at || row.receivedAt || '';
    const hasCrop = typeof row.cropUrl === 'string' && row.cropUrl.trim().length > 0;

    if (status === 'rejected') {
      putDeny(row, row.name, row.entityKind);
      if (hasCrop && row.name) {
        negativePrototypes.push({
          id: row._id,
          cropUrl: row.cropUrl,
          name: row.name,
          kind: row.entityKind,
          status: 'rejected',
          readText: row.readText || '',
          updatedAt,
        });
      }
    } else if (status === 'corrected') {
      putAliasCandidate(row, row.name, row.entityKind);
      if (row.review?.original) putDeny(row, row.review.original.name, row.review.original.entityKind);
      if (hasCrop && row.name) {
        visualPrototypes.push({
          id: row._id,
          cropUrl: row.cropUrl,
          name: row.name,
          kind: row.entityKind,
          status: 'corrected',
          readText: row.readText || '',
          updatedAt,
        });
      }
    } else if (status === 'confirmed' || row.source === 'human') {
      putAliasCandidate(row, row.name, row.entityKind);
      if (hasCrop && row.name) {
        visualPrototypes.push({
          id: row._id,
          cropUrl: row.cropUrl,
          name: row.name,
          kind: row.entityKind,
          status: row.source === 'human' ? 'human' : 'confirmed',
          readText: row.readText || '',
          updatedAt,
        });
      }
    }
  }

  const alias: TrainingRule[] = [];
  for (const [folded, targets] of aliasCandidates.entries()) {
    if (targets.size === 1) {
      const only = targets.values().next().value;
      if (only) alias.push(only);
    } else if (targets.size > 1) {
      const list = [...targets.values()];
      blockedMap.set(folded, {
        text: folded,
        readText: list[0].readText,
        reason: 'multi_target_conflict',
        targets: list.map((t) => t.name),
      });
    }
  }

  return {
    deny: [...deny.values()],
    alias,
    blockedAmbiguous: [...blockedMap.values()],
    visualPrototypes,
    negativePrototypes,
  };
}
