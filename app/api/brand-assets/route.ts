// app/api/brand-assets/route.ts
// WHAT: Unified Brand Asset & Logo Management API for {messmass}.
// WHY: Single source of truth for original brand logos across all reports.
//      When an official logo is uploaded or updated here, all reports reflect it automatically.

import { NextRequest, NextResponse } from 'next/server';
import { getClient, getDb } from '@/lib/db';
import { info as logInfo, error as logError } from '@/lib/logger';
import { getAdminUser } from '@/lib/auth';
import { BrandBackupError, backupBrandAsset, brandSlug, inTransaction, mergeBrands, parseMergeInput } from '@/lib/brands/mergeBrands';
import { requireAdmin, requireSession } from '@/lib/apiGuards';
import { CHART_COLOR } from '@/lib/theme/chartPalette';
import { isSportFranchise, canonicalizeClub, isVenue, isNonBrandNoise } from '@/lib/brandEntityClustering';

export const dynamic = 'force-dynamic';

function isSvgUrl(url: string): boolean {
  const low = String(url || '').toLowerCase();
  return low.endsWith('.svg') || low.includes('.svg?') || low.startsWith('data:image/svg+xml');
}

/**
 * GET /api/brand-assets
 * Returns all registered brand assets, augmented with all brands discovered across
 * Fanmass evidence, AI event summaries, and Vision progress.
 */
export async function GET() {
  const authError = await requireSession();
  if (authError) return authError;

  try {
    // WHY: messmass issue 621: one configured database only (getDb), never a second hardcoded one.
    const db = await getDb();

    // 1. Fetch all registered brand assets, mappings, reclassified clubs, and all discovery sources
    const evidenceCol = db.collection('fanmass_evidence');
    const [registeredAssets, canonicalMappings, reclassifiedClubs, visionDoc, evidenceBrands, summaries] = await Promise.all([
      db.collection('brand_assets').find({}).sort({ name: 1 }).toArray(),
      db.collection('brand_canonical_mappings').find({}).toArray(),
      db.collection('reclassified_clubs').find({}).toArray(),
      db.collection('szrt_vision_progress').findOne({ _id: 'szrt_progress' as any }),
      typeof evidenceCol.aggregate === 'function'
        ? evidenceCol
            .aggregate([
              { $match: { entityKind: 'brand', 'review.status': { $ne: 'rejected' } } },
              { $group: { _id: '$name', count: { $sum: 1 } } },
              { $sort: { count: -1 } },
            ])
            .toArray()
        : Promise.resolve([]),
      db
        .collection('ai_analysis_summaries')
        .find({}, { projection: { brandMentions: 1, 'summary.brandMentions': 1 } })
        .toArray(),
    ]);

    const mappedAliases = new Set<string>();
    for (const m of canonicalMappings) {
      if (m.alias) mappedAliases.add(m.alias.toLowerCase().trim());
    }

    const reclassifiedSet = new Set<string>();
    for (const r of reclassifiedClubs) {
      if (r.name) reclassifiedSet.add(r.name.toLowerCase().trim());
    }

    // 2. Discover brands and sighting counts across all Fanmass sources
    const sightingsByKey = new Map<string, number>();
    const discoveredByKey = new Map<string, string>();

    const recordBrand = (rawName: unknown, count = 1) => {
      const name = String(rawName || '').trim();
      if (!name || name.length < 2) return;
      const key = name.toLowerCase();
      if (!discoveredByKey.has(key)) discoveredByKey.set(key, name);
      sightingsByKey.set(key, (sightingsByKey.get(key) || 0) + (Number(count) || 1));
    };

    for (const ev of evidenceBrands) {
      if (ev?._id) recordBrand(ev._id, ev.count || 1);
    }

    if (visionDoc?.aggregates?.topBrands) {
      for (const b of visionDoc.aggregates.topBrands) {
        if (b?.brand) recordBrand(b.brand, b.count || 1);
      }
    }

    for (const s of summaries) {
      const list = s.brandMentions || s.summary?.brandMentions || [];
      for (const item of list) {
        const bName = item?.name || item?.brand;
        if (bName) recordBrand(bName, item.count || 1);
      }
    }

    // Map registered by slug and alias
    const registeredSlugMap = new Map<string, any>();
    const enrichedAssets = registeredAssets.map((asset) => {
      const keys = new Set<string>([
        String(asset.canonicalSlug || '').toLowerCase().trim(),
        brandSlug(asset.name || ''),
        String(asset.name || '').toLowerCase().trim(),
      ]);
      if (asset.aliases && Array.isArray(asset.aliases)) {
        for (const alias of asset.aliases) {
          keys.add(brandSlug(String(alias)));
          keys.add(String(alias).toLowerCase().trim());
        }
      }
      let sightings = 0;
      for (const k of keys) {
        if (!k) continue;
        registeredSlugMap.set(k, asset);
        sightings += sightingsByKey.get(k) || 0;
      }
      const logoUrl = asset.logoUrl || '';
      return {
        ...asset,
        logoUrl,
        isVectorSvg: Boolean(logoUrl && isSvgUrl(logoUrl)),
        sightings,
      };
    });

    // Merge discovered brands that don't have an asset yet (and aren't clubs/venues/noise)
    const unconfigured: any[] = [];
    for (const [bLow, brand] of discoveredByKey.entries()) {
      const slug = brandSlug(brand);
      if (
        !slug ||
        registeredSlugMap.has(slug) ||
        registeredSlugMap.has(bLow) ||
        mappedAliases.has(bLow) ||
        reclassifiedSet.has(bLow) ||
        isNonBrandNoise(brand) ||
        isSportFranchise(brand) ||
        isVenue(brand) ||
        canonicalizeClub(brand)
      ) {
        continue;
      }

      unconfigured.push({
        name: brand,
        canonicalSlug: slug,
        aliases: [bLow],
        logoUrl: '',
        darkLogoUrl: '',
        isVectorSvg: false,
        sightings: sightingsByKey.get(bLow) || 0,
        isDiscovered: true,
      });
    }

    unconfigured.sort((a, b) => (b.sightings || 0) - (a.sightings || 0) || a.name.localeCompare(b.name));

    const svgCount = enrichedAssets.filter((a) => a.isVectorSvg).length;
    const rasterCount = enrichedAssets.filter((a) => Boolean(a.logoUrl) && !a.isVectorSvg).length;
    const missingRegisteredCount = enrichedAssets.filter((a) => !a.logoUrl).length;
    const missingTotal = missingRegisteredCount + unconfigured.length;

    return NextResponse.json({
      success: true,
      assets: enrichedAssets,
      unconfigured,
      totalRegistered: enrichedAssets.length,
      totalDiscovered: discoveredByKey.size,
      stats: {
        total: enrichedAssets.length + unconfigured.length,
        registered: enrichedAssets.length,
        svg: svgCount,
        raster: rasterCount,
        missing: missingTotal,
      },
    });
  } catch (err: any) {
    logError('Failed to fetch brand assets', { context: 'brand-assets' }, err instanceof Error ? err : new Error(String(err)));
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/brand-assets
 * Create or update a brand asset with its official logo URL.
 */
export async function POST(request: NextRequest) {
  const authError = await requireAdmin();
  if (authError) return authError;

  try {
    // WHY: messmass issue 621: one configured database only (getDb), never a second hardcoded one.
    const db = await getDb();

    const contentType = request.headers.get('content-type') || '';
    let name = '';
    let logoUrl = '';
    let darkLogoUrl = '';
    let category = '';
    let accentColor = '';
    let aliases: string[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      name = (formData.get('name') as string) || '';
      logoUrl = (formData.get('logoUrl') as string) || '';
      darkLogoUrl = (formData.get('darkLogoUrl') as string) || '';
      category = (formData.get('category') as string) || '';
      accentColor = (formData.get('accentColor') as string) || '';
      const rawAliases = (formData.get('aliases') as string) || '';
      aliases = rawAliases ? rawAliases.split(',').map((s) => s.trim().toLowerCase()) : [];

      const file = formData.get('file') as File | null;
      if (file && file.size > 0) {
        const bytes = await file.arrayBuffer();
        const buffer = Buffer.from(bytes);
        const fileName = (file.name || '').toLowerCase();
        const isSvg =
          fileName.endsWith('.svg') ||
          (file.type && file.type.includes('svg')) ||
          buffer.subarray(0, 500).toString('utf8').includes('<svg');

        // 1. Try Cloudflare R2 storage (standard CDN storage for {messmass})
        try {
          const { storeMedia } = await import('@/lib/mediaStorage');
          const stored = await storeMedia(buffer, { folder: 'brand-logos' });
          if (stored?.url) {
            logoUrl = stored.url;
          }
        } catch (r2Err) {
          console.warn('R2 storage attempt skipped/failed:', r2Err);
        }

        // 2. If R2 didn't yield a URL:
        if (!logoUrl) {
          if (isSvg) {
            // Official SVG vector: embed as clean base64 data URI so it remains 100% self-contained, razor-sharp, and permanent
            logoUrl = `data:image/svg+xml;base64,${buffer.toString('base64')}`;
          } else {
            // Raster image (PNG, WEBP, JPG): mirror to ImgBB if key configured
            const apiKey = process.env.IMGBB_API_KEY || process.env.NEXT_PUBLIC_IMGBB_API_KEY;
            if (apiKey) {
              try {
                const imgbbForm = new URLSearchParams();
                imgbbForm.append('key', apiKey);
                imgbbForm.append('image', buffer.toString('base64'));
                imgbbForm.append('name', `brand-logo-${brandSlug(name)}`);

                const uploadRes = await fetch('https://api.imgbb.com/1/upload', {
                  method: 'POST',
                  body: imgbbForm,
                  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                });
                const uploadJson = await uploadRes.json();
                if (uploadJson.success && uploadJson.data?.url) {
                  logoUrl = uploadJson.data.url;
                }
              } catch (imgbbErr) {
                console.warn('ImgBB upload skipped/failed:', imgbbErr);
              }
            }

            if (!logoUrl) {
              const mime = file.type || 'image/png';
              logoUrl = `data:${mime};base64,${buffer.toString('base64')}`;
            }
          }
        }
      }
    } else {
      const body = await request.json();

      // ACTION 1: Merge duplicate brands into a canonical target brand
      if (body.action === 'merge') {
        const input = parseMergeInput(body);
        if (!input) {
          return NextResponse.json(
            {
              success: false,
              code: 'invalid_merge_input',
              error: 'Choose the brand to keep and 1 to 50 other brands to merge into it.',
            },
            { status: 400 }
          );
        }
        const result = await mergeBrands(await getClient(), db, input, {
          actorId: String((await getAdminUser())?.id ?? ''),
          accentColor: CHART_COLOR.blueDark,
        });
        logInfo('brand_assets.merged', { context: 'brand-assets', ...result });
        return NextResponse.json({ success: true, targetBrand: input.targetBrand, ...result });
      }

      // ACTION 2: Move a brand entry to Clubs (Sports Club / Jersey Reclassification)
      if (body.action === 'move-to-club') {
        const brandName = typeof body.brandName === 'string' ? body.brandName.trim() : '';
        const clubName = (typeof body.clubName === 'string' && body.clubName.trim()) || brandName;

        if (!brandName) {
          return NextResponse.json({ success: false, error: 'brandName is required' }, { status: 400 });
        }

        // All or nothing, and the brand's record is copied before it is removed.
        const modifiedImages = await inTransaction(await getClient(), async (session) => {
          const assets = db.collection('brand_assets');
          const now = new Date().toISOString();
          const asset = await assets.findOne({ canonicalSlug: brandSlug(brandName) }, { session });
          if (asset) await backupBrandAsset(db, asset, 'move-to-club', { session });

          // 1. Later sightings of this name count as the club
          await db.collection('reclassified_clubs').updateOne(
            { name: brandName.toLowerCase() },
            { $set: { clubName, originalBrand: brandName, reclassifiedAt: now } },
            { upsert: true, session }
          );

          // 2. Photo analyses: out of the brands, into the clubs
          const analyses = await db.collection('szrt_vision_analysis').updateMany(
            { brands: brandName },
            { $addToSet: { clubs: clubName }, $pull: { brands: brandName } as any },
            { session }
          );

          // 3. The report's brand and club lists: the brand's own sightings move to the club
          const progress = db.collection('szrt_vision_progress');
          const aggregates = (await progress.findOne({ _id: 'szrt_progress' as any }, { session }))?.aggregates;
          const moved = (aggregates?.topBrands || []).find((b: any) => b.brand === brandName);
          if (moved) {
            const clubs: any[] = aggregates.topClubs || [];
            const known = clubs.some((c) => c.club === clubName);
            await progress.updateOne(
              { _id: 'szrt_progress' as any },
              {
                $set: {
                  'aggregates.topBrands': aggregates.topBrands.filter((b: any) => b.brand !== brandName),
                  'aggregates.topClubs': (known
                    ? clubs.map((c) => (c.club === clubName ? { ...c, count: (c.count || 0) + (moved.count || 0) } : c))
                    : [...clubs, { club: clubName, count: moved.count || 0 }]
                  ).sort((a, b) => b.count - a.count),
                  lastUpdated: now,
                },
              },
              { session }
            );
          }

          // 4. Out of the brand registry
          if (asset) await assets.deleteOne({ _id: asset._id }, { session });
          return analyses.modifiedCount;
        });

        return NextResponse.json({
          success: true,
          message: `"${brandName}" is now the sports club "${clubName}". Its sightings moved from brands to clubs.`,
          brandName,
          clubName,
          modifiedImages,
        });
      }

      name = body.name || '';
      logoUrl = body.logoUrl || '';
      darkLogoUrl = body.darkLogoUrl || '';
      category = body.category || 'sponsor';
      accentColor = body.accentColor || '';
      aliases = body.aliases || [];
    }

    if (!name.trim()) {
      return NextResponse.json({ success: false, error: 'Brand name is required' }, { status: 400 });
    }

    const canonicalSlug = brandSlug(name);
    if (!aliases.includes(name.toLowerCase())) {
      aliases.push(name.toLowerCase());
    }

    const existingAsset = await db.collection('brand_assets').findOne({ canonicalSlug });

    // Never silently wipe an existing uploaded/collected logo when saving metadata without a new file/URL
    const resolvedLogoUrl = logoUrl.trim() || existingAsset?.logoUrl || '';
    const resolvedDarkLogoUrl = darkLogoUrl.trim() || existingAsset?.darkLogoUrl || '';

    // The record as it was, before it changes. Without the copy nothing is saved.
    if (existingAsset) await backupBrandAsset(db, existingAsset, 'pre-update');

    const doc = {
      name: name.trim(),
      canonicalSlug,
      aliases: Array.from(new Set([...(existingAsset?.aliases || []), ...aliases])),
      logoUrl: resolvedLogoUrl,
      darkLogoUrl: resolvedDarkLogoUrl,
      category: category || existingAsset?.category || 'sponsor',
      accentColor: accentColor.trim() || existingAsset?.accentColor || '',
      updatedAt: new Date().toISOString(),
    };

    // Upsert via $set so existing fields (like logoSource) are never stripped
    const result = await db.collection('brand_assets').updateOne(
      { canonicalSlug },
      { $set: doc },
      { upsert: true }
    );

    logInfo('brand_assets.saved', { context: 'brand-assets', canonicalSlug, upserted: Boolean(result.upsertedId) });

    return NextResponse.json({
      success: true,
      asset: { ...doc, _id: result.upsertedId || canonicalSlug },
    });
  } catch (err: unknown) {
    logError('Failed to save brand asset', { context: 'brand-assets' }, err instanceof Error ? err : new Error(String(err)));
    if (err instanceof BrandBackupError) {
      return NextResponse.json(
        { success: false, code: 'backup_failed', error: 'Nothing was changed: the backup could not be written. Please try again.' },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
