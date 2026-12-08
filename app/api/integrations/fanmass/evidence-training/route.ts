// What the people's decisions teach the whole Fanmass system, for every project and event: texts that are not a
// name (`deny`) and texts that are one (`alias`). Fanmass applies them to every later analysis and re-judges
// results already made with them (services/evidence_learning.py).
import { fanmassArtworkImage, listFanmassArtwork } from '@/lib/fanmassArtwork';
import { NextRequest } from 'next/server';
import { getDb, handleRouteError, jsonSuccess, requireFanmassIntegrationAuth } from '@/lib/fanmassIntegration';
import { listTrainingRules, type ReviewDb } from '@/lib/fanmassEvidenceReview';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authError = requireFanmassIntegrationAuth(request);
  if (authError) return authError;
  try {
    const db = await getDb();
    const params = request.nextUrl.searchParams;
    if (params.get('catalogue') === 'artwork') {
      const id = params.get('asset');
      if (!id) return jsonSuccess({ artwork: await listFanmassArtwork(db) });
      const png = await fanmassArtworkImage(db, id, params.get('revision'));
      return png ? new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } })
        : new Response(null, { status: 404 });
    }
    if (request.nextUrl.searchParams.get('catalogue') === 'sports') {
      const sports = await db.collection('club_assets').find({ isActive: { $ne: false }, name: { $type: 'string' } },
        { projection: { _id: 0, name: 1, canonicalSlug: 1, aliases: 1, entityKind: 1 } }).sort({ name: 1 }).toArray();
      return jsonSuccess({ sports });
    }
    if (request.nextUrl.searchParams.get('catalogue') === 'brands') {
      const brands = await db.collection('brand_assets').find({ name: { $type: 'string' } },
        { projection: { _id: 0, name: 1, canonicalSlug: 1, aliases: 1 } }).sort({ name: 1 }).toArray();
      return jsonSuccess({ brands });
    }
    return jsonSuccess(await listTrainingRules(db as unknown as ReviewDb));
  } catch (err) {
    return handleRouteError(err);
  }
}
