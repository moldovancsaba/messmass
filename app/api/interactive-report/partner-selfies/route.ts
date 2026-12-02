import { NextRequest, NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import config from '@/lib/config';
import { ObjectId } from 'mongodb';
import { SZRT_ORGANIZATION_ID } from '@/lib/interactiveReportAggregator';
import { partnerReportAccess } from '@/lib/interactiveReportAccess';
import { info as logInfo, error as logError } from '@/lib/logger';

export const dynamic = 'force-dynamic';

// This endpoint no longer serves any analysed selfie. It used to read `szrt_vision_analysis`, the per-image
// documents of the retired SZRT vision worker: brand and club lists the model recalled from its own prompt, and
// free-text scene descriptions, served to anyone with no publication check. That data is not shown anywhere.
// The deep rerun sends Messmass only counts and proof crops (`/api/interactive-report/brand-evidence`), never a
// per-image description, so there is nothing per selfie to serve. The partner details below are the partner
// record's own data and stay.
const MAX_FILTER_LENGTH = 100;

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Case-insensitive whole-name matcher for user-supplied text (never a raw pattern, never a substring). */
function exactText(text: string) {
  return { $regex: `^${escapeRegex(text.trim())}$`, $options: 'i' };
}

const PARTNER_PROJECTION = {
  name: 1, emoji: 1, logoUrl: 1, logo: 1, viewSlug: 1, legacyViewSlugs: 1, sportsDb: 1, categorizedHashtags: 1,
};

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const club = (searchParams.get('club') || '').trim().slice(0, MAX_FILTER_LENGTH);
    const partnerId = searchParams.get('partnerId') || '';
    const partnerSlug = searchParams.get('partnerSlug') || '';
    const organizationId = searchParams.get('organizationId') || '';

    if (!club && !partnerId && !partnerSlug) {
      return NextResponse.json(
        { success: false, error: 'club, partnerId, or partnerSlug parameter is required' },
        { status: 400, headers: NO_STORE }
      );
    }

    if (organizationId && organizationId !== SZRT_ORGANIZATION_ID) {
      return NextResponse.json(
        { success: false, error: 'No selfies are accessible in this tenant partition' },
        { status: 403, headers: NO_STORE }
      );
    }

    const client = await clientPromise;
    const db = client.db(config.dbName);

    // Resolve the partner record, if there is one
    let found: any = null;
    let lookup: 'id' | 'slug' | 'name' = 'name';
    if (partnerId && ObjectId.isValid(partnerId)) {
      lookup = 'id';
      found = await db.collection('partners').findOne({ _id: new ObjectId(partnerId) }, { projection: PARTNER_PROJECTION });
    } else if (partnerSlug) {
      lookup = 'slug';
      found = await db.collection('partners').findOne(
        { $or: [{ viewSlug: partnerSlug }, { legacyViewSlugs: partnerSlug }] },
        { projection: PARTNER_PROJECTION }
      );
    } else if (club) {
      found = await db.collection('partners').findOne(
        { $or: [{ name: exactText(club) }, { 'sportsDb.strTeam': exactText(club) }] },
        { projection: PARTNER_PROJECTION }
      );
    }

    // WHAT: The partner record only for a caller who may open that partner's own report
    //     (security-embargo issue 49). Denied and not found answer the same `partner: null`.
    // WHY: The route was an anonymous partner directory and alias oracle (internal _id and
    //     view slug of password-protected partner reports, one name fragment at a time).
    const visible = found && (await partnerReportAccess(found));
    if (found && !visible) logInfo('partner_selfies.partner_withheld', { context: 'interactive-report', lookup });
    const partnerDoc: any = visible ? found : null;

    return NextResponse.json({
      success: true,
      club: club || partnerDoc?.name || '',
      partner: partnerDoc
        ? {
            id: String(partnerDoc._id),
            name: partnerDoc.name,
            emoji: partnerDoc.emoji || '🏆',
            logoUrl:
              partnerDoc.logoUrl ||
              partnerDoc.logo ||
              partnerDoc.sportsDb?.strTeamBadge ||
              partnerDoc.sportsDb?.badge ||
              null,
            viewSlug: partnerDoc.viewSlug || null,
            sport:
              partnerDoc.sportsDb?.strSport ||
              partnerDoc.categorizedHashtags?.sport?.[0] ||
              null,
            venue: partnerDoc.sportsDb?.strStadium || null,
            venueCapacity: partnerDoc.sportsDb?.intStadiumCapacity || null,
            website: partnerDoc.sportsDb?.strWebsite || partnerDoc.sportsDb?.website || null,
          }
        : null,
      // No analysed selfie is served: nothing measured per picture is available here
      totalSelfies: 0,
      totalPeople: 0,
      demographics: {
        malePct: null,
        femalePct: null,
        maleCount: 0,
        femaleCount: 0,
        ageGroups: { children: 0, teens: 0, adults: 0, seniors: 0 },
      },
      topEmotions: [],
      topBrands: [],
      fanGroups: [],
      selfies: [],
    }, { headers: NO_STORE });
  } catch (err: unknown) {
    logError('Partner selfies API error', { context: 'interactive-report' }, err instanceof Error ? err : new Error(String(err)));
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500, headers: NO_STORE }
    );
  }
}
