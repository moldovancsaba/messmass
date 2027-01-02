// lib/brands/mergeBrands.ts
// WHAT: Merge duplicate brands into one, undo such a merge, and the backup every
//     change or removal of a stored brand takes first.
// WHY: A merge removes brand records, and a removed record holds a logo nobody
//     may be able to find again. So every record is copied before it is touched,
//     and the whole merge is one transaction: a failure at any point, the backup
//     included, leaves everything as it was.
// HOW: `brand_assets_backup` holds the removed records (`mergeId`),
//     `brand_merges` what else the merge changed, and each photo analysis keeps
//     its earlier brand list in `brandMergeHistory`. undoBrandMerge reads those
//     three. Reports count a merged name under the target through its aliases, so
//     no stored figure is rewritten.

import { ObjectId, type ClientSession, type Db, type Document, type MongoClient } from 'mongodb';

const TRANSACTION = { writeConcern: { w: 'majority' as const }, maxCommitTimeMS: 10_000 };
export const MAX_MERGE_SOURCES = 50;
const MAX_NAME_LENGTH = 120;

export function brandSlug(name: string): string {
  return name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Run one unit of work that is stored completely or not at all. */
export function inTransaction<T>(client: MongoClient, work: (session: ClientSession) => Promise<T>): Promise<T> {
  return client.withSession((session) => session.withTransaction(() => work(session), TRANSACTION));
}

export class BrandBackupError extends Error {
  constructor() {
    super('backup_failed');
  }
}

/** Copy a brand record before it is changed or removed. Throws when the copy was not stored. */
export async function backupBrandAsset(
  db: Db,
  asset: Document,
  reason: 'merge' | 'pre-update' | 'pre-delete' | 'move-to-club',
  options: { session?: ClientSession; mergeId?: string } = {}
): Promise<void> {
  const { _id: originalId, ...fields } = asset;
  const copy = {
    ...fields,
    originalId,
    reason,
    ...(options.mergeId ? { mergeId: options.mergeId } : {}),
    backedUpAt: new Date().toISOString(),
  };
  let stored: unknown;
  try {
    stored = (await db.collection('brand_assets_backup').insertOne(copy, { session: options.session }))?.insertedId;
  } catch (error) {
    // Inside a transaction the driver must see its own error: it retries the temporary ones.
    if ((error as { hasErrorLabel?: (label: string) => boolean }).hasErrorLabel?.('TransientTransactionError')) throw error;
    throw new BrandBackupError();
  }
  if (!stored) throw new BrandBackupError();
}

export interface MergeInput {
  targetBrand: string;
  sourceBrands: string[];
}

/** The names to merge, or null when the request does not hold usable ones. */
export function parseMergeInput(body: { targetBrand?: unknown; sourceBrands?: unknown }): MergeInput | null {
  if (typeof body.targetBrand !== 'string' || !Array.isArray(body.sourceBrands)) return null;
  if (!body.sourceBrands.every((name): name is string => typeof name === 'string')) return null;
  const targetBrand = body.targetBrand.trim();
  // The target listed among its own duplicates is not a duplicate.
  const sourceBrands = Array.from(new Set(body.sourceBrands.map((name) => name.trim()))).filter(
    (name) => name && name !== targetBrand
  );
  if (!brandSlug(targetBrand) || sourceBrands.length === 0 || sourceBrands.length > MAX_MERGE_SOURCES) return null;
  if ([targetBrand, ...sourceBrands].some((name) => name.length > MAX_NAME_LENGTH)) return null;
  return { targetBrand, sourceBrands };
}

export interface MergeResult {
  mergeId: string;
  sourcesRemoved: number;
  logosInherited: number;
  analysesUpdated: number;
}

export async function mergeBrands(
  client: MongoClient,
  db: Db,
  input: MergeInput,
  options: { actorId: string; accentColor: string }
): Promise<MergeResult> {
  const { targetBrand, sourceBrands } = input;
  const targetSlug = brandSlug(targetBrand);
  const targetName = targetBrand.toLowerCase();
  const sourceNames = Array.from(new Set(sourceBrands.map((name) => name.toLowerCase()))).filter((name) => name !== targetName);
  const sourceSlugs = Array.from(new Set(sourceBrands.map(brandSlug))).filter((slug) => slug && slug !== targetSlug);

  return inTransaction(client, async (session) => {
    const assets = db.collection('brand_assets');
    const mappings = db.collection('brand_canonical_mappings');
    const now = new Date().toISOString();
    const merge = new ObjectId();
    const mergeId = merge.toString();

    const found = await assets.find({ canonicalSlug: { $in: sourceSlugs } }, { session }).toArray();
    // In the order they were asked for: the first one with a logo passes it on.
    const sources = [...found].sort((a, b) => sourceSlugs.indexOf(a.canonicalSlug) - sourceSlugs.indexOf(b.canonicalSlug));
    for (const source of sources) await backupBrandAsset(db, source, 'merge', { session, mergeId });

    const target = await assets.findOne({ canonicalSlug: targetSlug }, { session });
    const before: string[] = target?.aliases ?? [targetName];
    const aliases = Array.from(new Set([...before, ...sourceNames, ...sources.flatMap((source) => source.aliases ?? [])]));
    const logoUrl = target?.logoUrl ? undefined : sources.find((source) => source.logoUrl)?.logoUrl;
    const darkLogoUrl = target?.darkLogoUrl ? undefined : sources.find((source) => source.darkLogoUrl)?.darkLogoUrl;

    const previousMappings = await mappings.find({ alias: { $in: sourceNames } }, { session }).toArray();
    for (const alias of sourceNames) {
      await mappings.updateOne({ alias }, { $set: { canonical: targetBrand, updatedAt: now } }, { upsert: true, session });
    }

    await assets.updateOne(
      { canonicalSlug: targetSlug },
      {
        $set: {
          name: targetBrand,
          aliases,
          updatedAt: now,
          ...(logoUrl ? { logoUrl } : {}),
          ...(darkLogoUrl ? { darkLogoUrl } : {}),
        },
        $setOnInsert: {
          ...(logoUrl ? {} : { logoUrl: '' }),
          ...(darkLogoUrl ? {} : { darkLogoUrl: '' }),
          category: 'sponsor',
          accentColor: options.accentColor,
        },
      },
      { upsert: true, session }
    );
    for (const source of sources) await assets.deleteOne({ _id: source._id }, { session });

    // One update per analysis: both expressions read the list as it was.
    const analyses = await db.collection('szrt_vision_analysis').updateMany(
      { brands: { $in: sourceBrands } },
      [
        {
          $set: {
            brandMergeHistory: {
              $concatArrays: [{ $ifNull: ['$brandMergeHistory', []] }, [{ mergeId, brands: '$brands' }]],
            },
            brands: { $setUnion: [{ $setDifference: ['$brands', sourceBrands] }, [targetBrand]] },
          },
        },
      ],
      { session }
    );

    const logosInherited = (logoUrl ? 1 : 0) + (darkLogoUrl ? 1 : 0);
    await db.collection('brand_merges').insertOne(
      {
        _id: merge,
        targetSlug,
        targetBrand,
        previousName: target?.name ?? null,
        addedAliases: aliases.filter((alias) => !before.includes(alias)),
        inheritedLogoUrl: logoUrl ?? null,
        inheritedDarkLogoUrl: darkLogoUrl ?? null,
        mergedAliases: sourceNames,
        previousMappings: previousMappings.map(({ alias, canonical }) => ({ alias, canonical })),
        mergedBy: options.actorId,
        mergedAt: now,
        counts: { sourcesRemoved: sources.length, logosInherited, analysesUpdated: analyses.modifiedCount },
      },
      { session }
    );

    return { mergeId, sourcesRemoved: sources.length, logosInherited, analysesUpdated: analyses.modifiedCount };
  });
}

export interface UndoResult {
  targetBrand: string;
  /** Brands put back. */
  restored: string[];
  /** Brands registered again since the merge: left as they are now. */
  skipped: string[];
  analysesRestored: number;
  /** Analyses a later merge changed again: undo that merge first. */
  analysesSkipped: number;
}

/** Undo one merge, all or nothing. With `apply: false` it only reports what it would do. */
export async function undoBrandMerge(
  client: MongoClient,
  db: Db,
  mergeId: string,
  options: { apply: boolean }
): Promise<UndoResult> {
  if (!/^[0-9a-f]{24}$/.test(mergeId)) throw new Error('Not a merge id');
  return inTransaction(client, async (session) => {
    const merges = db.collection('brand_merges');
    const assets = db.collection('brand_assets');
    const analyses = db.collection('szrt_vision_analysis');
    const mappings = db.collection('brand_canonical_mappings');

    const merge = await merges.findOne({ _id: new ObjectId(mergeId) }, { session });
    if (!merge) throw new Error('Merge not found');
    if (merge.undoneAt) throw new Error('This merge is already undone');

    const restored: string[] = [];
    const skipped: string[] = [];
    const backups = await db.collection('brand_assets_backup').find({ mergeId, reason: 'merge' }, { session }).toArray();
    for (const { _id, originalId, reason: _reason, mergeId: _mergeId, backedUpAt: _at, ...fields } of backups) {
      const taken = await assets.findOne({ canonicalSlug: fields.canonicalSlug }, { session, projection: { _id: 1 } });
      (taken ? skipped : restored).push(fields.name);
      if (!taken && options.apply) await assets.insertOne({ ...fields, _id: originalId }, { session });
    }

    const mine = { $expr: { $eq: [{ $arrayElemAt: ['$brandMergeHistory.mergeId', -1] }, mergeId] } };
    const analysesRestored = await analyses.countDocuments(mine, { session });
    const analysesSkipped = (await analyses.countDocuments({ 'brandMergeHistory.mergeId': mergeId }, { session })) - analysesRestored;
    const result = { targetBrand: merge.targetBrand, restored, skipped, analysesRestored, analysesSkipped };
    if (!options.apply) return result;

    const target = await assets.findOne({ canonicalSlug: merge.targetSlug }, { session });
    if (target) {
      // Only what the merge itself set, and only while it is still that.
      await assets.updateOne(
        { _id: target._id },
        {
          $set: {
            aliases: (target.aliases ?? []).filter((alias: string) => !merge.addedAliases.includes(alias)),
            ...(merge.previousName && target.name === merge.targetBrand ? { name: merge.previousName } : {}),
            ...(merge.inheritedLogoUrl && target.logoUrl === merge.inheritedLogoUrl ? { logoUrl: '' } : {}),
            ...(merge.inheritedDarkLogoUrl && target.darkLogoUrl === merge.inheritedDarkLogoUrl ? { darkLogoUrl: '' } : {}),
            updatedAt: new Date().toISOString(),
          },
        },
        { session }
      );
    }

    for (const alias of merge.mergedAliases as string[]) {
      const filter = { alias, canonical: merge.targetBrand };
      const previous = merge.previousMappings.find((mapping: { alias: string }) => mapping.alias === alias);
      if (previous) await mappings.updateOne(filter, { $set: { canonical: previous.canonical } }, { session });
      else await mappings.deleteOne(filter, { session });
    }

    await analyses.updateMany(
      mine,
      [
        {
          $set: {
            brands: { $arrayElemAt: ['$brandMergeHistory.brands', -1] },
            brandMergeHistory: {
              $filter: { input: '$brandMergeHistory', as: 'entry', cond: { $ne: ['$$entry.mergeId', mergeId] } },
            },
          },
        },
      ],
      { session }
    );
    await merges.updateOne({ _id: merge._id }, { $set: { undoneAt: new Date().toISOString() } }, { session });
    return result;
  });
}
