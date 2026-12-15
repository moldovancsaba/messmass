// app/api/brand-assets/route.ts
// WHAT: Unified Brand Asset & Logo Management API for {messmass}.
// WHY: Single source of truth for original brand logos across all reports.
//      When an official logo is uploaded or updated here, all reports reflect it automatically.

import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { info as logInfo, error as logError } from '@/lib/logger';
import { ObjectId } from 'mongodb';
import { requireSession } from '@/lib/apiGuards';
import { CHART_COLOR } from '@/lib/theme/chartPalette';
import { isSportFranchise, canonicalizeClub, isVenue, isNonBrandNoise } from '@/lib/brandEntityClustering';

export const dynamic = 'force-dynamic';

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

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
        slugify(asset.name || ''),
        String(asset.name || '').toLowerCase().trim(),
      ]);
      if (asset.aliases && Array.isArray(asset.aliases)) {
        for (const alias of asset.aliases) {
          keys.add(slugify(String(alias)));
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
      const slug = slugify(brand);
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
  const authError = await requireSession();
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
                imgbbForm.append('name', `brand-logo-${slugify(name)}`);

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
        const targetBrand = (body.targetBrand || '').trim();
        const sourceBrands: string[] = Array.isArray(body.sourceBrands)
          ? body.sourceBrands.map((s: string) => s.trim()).filter(Boolean)
          : [];

        if (!targetBrand || sourceBrands.length === 0) {
          return NextResponse.json(
            { success: false, error: 'targetBrand and at least one sourceBrand are required' },
            { status: 400 }
          );
        }

        const targetSlug = slugify(targetBrand);

        // 1. Fetch or create target brand asset
        let targetAsset = await db.collection('brand_assets').findOne({ canonicalSlug: targetSlug });
        const existingAliases: string[] = targetAsset?.aliases || [targetBrand.toLowerCase()];

        // 2. Add source brand names and their aliases to target's aliases
        for (const src of sourceBrands) {
          const sLower = src.toLowerCase();
          if (!existingAliases.includes(sLower)) {
            existingAliases.push(sLower);
          }
          // Save persistent alias mapping so Vision worker automatically remaps it
          await db.collection('brand_canonical_mappings').replaceOne(
            { alias: sLower },
            { alias: sLower, canonical: targetBrand, updatedAt: new Date().toISOString() },
            { upsert: true }
          );
        }

        // Upsert target brand asset with combined aliases
        await db.collection('brand_assets').updateOne(
          { canonicalSlug: targetSlug },
          {
            $set: {
              name: targetBrand,
              canonicalSlug: targetSlug,
              aliases: existingAliases,
              updatedAt: new Date().toISOString(),
            },
            $setOnInsert: {
              logoUrl: targetAsset?.logoUrl || '',
              darkLogoUrl: targetAsset?.darkLogoUrl || '',
              category: 'sponsor',
              accentColor: CHART_COLOR.blueDark,
            },
          },
          { upsert: true }
        );

        // 3. Remove standalone brand_assets for merged source brands
        const sourceSlugs = sourceBrands.map((s) => slugify(s));
        await db.collection('brand_assets').deleteMany({
          canonicalSlug: { $in: sourceSlugs.filter((s) => s !== targetSlug) },
        });

        // 4. Update image analyses in szrt_vision_analysis
        for (const src of sourceBrands) {
          if (src === targetBrand) continue;
          await db.collection('szrt_vision_analysis').updateMany(
            { brands: src },
            { $addToSet: { brands: targetBrand } }
          );
          await db.collection('szrt_vision_analysis').updateMany(
            { brands: src },
            { $pull: { brands: src } as any }
          );
        }

        // 5. Update szrt_vision_progress aggregates
        const progressDoc = await db.collection('szrt_vision_progress').findOne({ _id: 'szrt_progress' as any });
        if (progressDoc?.aggregates?.topBrands) {
          const brandMap = new Map<string, number>();
          for (const b of progressDoc.aggregates.topBrands) {
            const bName = sourceBrands.includes(b.brand) ? targetBrand : b.brand;
            brandMap.set(bName, (brandMap.get(bName) || 0) + (b.count || 0));
          }
          const updatedTopBrands = Array.from(brandMap.entries())
            .map(([brand, count]) => ({ brand, count }))
            .sort((a, b) => b.count - a.count);

          await db.collection('szrt_vision_progress').updateOne(
            { _id: 'szrt_progress' as any },
            {
              $set: {
                'aggregates.topBrands': updatedTopBrands,
                lastUpdated: new Date().toISOString(),
              },
            }
          );
        }

        return NextResponse.json({
          success: true,
          message: `Successfully merged ${sourceBrands.length} brand(s) into ${targetBrand}. All past sightings and future vision detections are unified.`,
          targetBrand,
          aliases: existingAliases,
        });
      }

      // ACTION 2: Move a brand entry to Clubs (Sports Club / Jersey Reclassification)
      if (body.action === 'move-to-club') {
        const brandName = (body.brandName || '').trim();
        const clubName = (body.clubName || brandName).trim();

        if (!brandName) {
          return NextResponse.json({ success: false, error: 'brandName is required' }, { status: 400 });
        }

        // 1. Record in reclassified_clubs so vision worker diverts future sightings to clubs
        await db.collection('reclassified_clubs').replaceOne(
          { name: brandName.toLowerCase() },
          {
            name: brandName.toLowerCase(),
            clubName,
            originalBrand: brandName,
            reclassifiedAt: new Date().toISOString(),
          },
          { upsert: true }
        );

        // 2. Reclassify in szrt_vision_analysis: pull from brands and add to clubs
        const updateRes = await db.collection('szrt_vision_analysis').updateMany(
          { brands: brandName },
          {
            $addToSet: { clubs: clubName },
            $pull: { brands: brandName },
          }
        );

        // 3. Update szrt_vision_progress aggregates
        const progressDoc = await db.collection('szrt_vision_progress').findOne({ _id: 'szrt_progress' as any });
        if (progressDoc?.aggregates) {
          let movedCount = 0;
          const updatedBrands = (progressDoc.aggregates.topBrands || []).filter((b: any) => {
            if (b.brand === brandName) {
              movedCount = b.count;
              return false;
            }
            return true;
          });

          const clubsMap = new Map<string, number>();
          for (const c of progressDoc.aggregates.topClubs || []) {
            clubsMap.set(c.club, c.count);
          }
          clubsMap.set(clubName, (clubsMap.get(clubName) || 0) + (movedCount || 1));

          const updatedClubs = Array.from(clubsMap.entries())
            .map(([club, count]) => ({ club, count }))
            .sort((a, b) => b.count - a.count);

          await db.collection('szrt_vision_progress').updateOne(
            { _id: 'szrt_progress' as any },
            {
              $set: {
                'aggregates.topBrands': updatedBrands,
                'aggregates.topClubs': updatedClubs,
                lastUpdated: new Date().toISOString(),
              },
            }
          );
        }

        // 4. Remove from brand_assets if present
        await db.collection('brand_assets').deleteOne({ canonicalSlug: slugify(brandName) });

        return NextResponse.json({
          success: true,
          message: `Successfully reclassified '${brandName}' as a Sports Club ('${clubName}'). Sightings moved from brands to clubs.`,
          brandName,
          clubName,
          modifiedImages: updateRes.modifiedCount,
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

    const canonicalSlug = slugify(name);
    if (!aliases.includes(name.toLowerCase())) {
      aliases.push(name.toLowerCase());
    }

    const existingAsset = await db.collection('brand_assets').findOne({ canonicalSlug });

    // Never silently wipe an existing uploaded/collected logo when saving metadata without a new file/URL
    const resolvedLogoUrl = logoUrl.trim() || existingAsset?.logoUrl || '';
    const resolvedDarkLogoUrl = darkLogoUrl.trim() || existingAsset?.darkLogoUrl || '';

    // Snapshot previous state before modifying an asset that already has a logo
    if (existingAsset && (existingAsset.logoUrl || existingAsset.darkLogoUrl)) {
      const { _id: originalId, ...snapshotFields } = existingAsset;
      await db.collection('brand_assets_backup').insertOne({
        ...snapshotFields,
        originalId,
        backedUpAt: new Date().toISOString(),
        reason: 'pre-update',
      }).catch(() => {});
    }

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
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
