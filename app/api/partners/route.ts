// WHAT: API endpoint for partners - GET (list partners) and PUT (update partner data)
// WHY: Handle both listing partners for admin and saving partner-level content changes

import { archiveDoc } from '@/lib/archive';
import { getAdminUser } from '@/lib/auth';
import { partnerEventCount } from '@/lib/partnerUsage';
import { NextRequest, NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import config from '@/lib/config';
import { error as logError, info as logInfo, warn as logWarn } from '@/lib/logger';
import { generateUniquePartnerViewSlug } from '@/lib/partnerIdentifier';
import { syncPartnerToV3Entity } from '@/lib/v3/syncEngine';
import { notifyCameraPartnerChanged } from '@/lib/cameraThemeNotify';
import { rehostLogo } from '@/lib/logoStorage';
import {
  loadCentralizedClubRegistry,
  slugifyClub,
  syncClubAssetAcrossEntities,
} from '@/lib/clubLogoResolver';
import { requirePartnerWriteAccess, requireAdmin, pickWritableFields, statsWholeRefused, PARTNER_EDITOR_WRITABLE_FIELDS } from '@/lib/apiGuards';
import {
  parseStatsFieldChanges,
  applyStatsFieldChanges,
  statsUpdateOperators,
  parseEditorSequence,
  editorSequenceGuard,
  wholeStatsAsFieldChanges,
} from '@/lib/statsFieldChanges';

export const dynamic = 'force-dynamic';

// WHAT: Upper bound on one invocation of these handlers, in seconds.
// WHY: The partner editor gives a save 25 seconds before it treats the request
//     as lost and sends it again (SAVE_REQUEST_TIMEOUT_MS, lib/editorSaveQueue.ts).
//     A save the platform let run past that could land after the retry had,
//     so the function must be stopped first. Same limit as PUT /api/projects.
export const maxDuration = 20;

export async function GET(request: NextRequest) {
  // SECURITY (messmass#386): admin-only read; the file-level sweep missed
  // this GET because other handlers here already carried a guard.
  const __denied = await requireAdmin();
  if (__denied) return __denied;

  try {
    const { searchParams } = new URL(request.url);
    const limit = parseInt(searchParams.get('limit') || '20');
    const offset = parseInt(searchParams.get('offset') || '0');
    const sortField = searchParams.get('sortField') || 'name';
    const sortOrder = searchParams.get('sortOrder') || 'asc';
    const search = searchParams.get('search') || '';

    const client = await clientPromise;
const db = client.db(config.dbName);

    // Build query (exclude non-destructively merged/archived duplicate records unless requested)
    const includeMerged = searchParams.get('includeMerged') === 'true';
    const query: any = includeMerged ? {} : { status: { $nin: ['merged', 'archived'] } };
    if (search) {
      // Typed text is matched literally: "(" or "+" in a name must not break the query (admin search, 2026-11-30).
      const literal = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { name: { $regex: literal } },
        { hashtags: { $in: [literal] } }
      ];
    }

    // Build sort
    const sort: any = {};
    if (sortField && sortOrder) {
      sort[sortField] = sortOrder === 'asc' ? 1 : -1;
    }

    // Get total count
    const total = await db.collection('partners').countDocuments(query);

    // Get partners with pagination + centralized club logo registry
    const [partners, clubRegistry] = await Promise.all([
      db.collection('partners')
        .find(query)
        .sort(sort)
        .skip(offset)
        .limit(limit)
        .toArray(),
      loadCentralizedClubRegistry(db as any),
    ]);

    // WHAT: Resolve each partner's bitlyLinkIds to displayable link objects.
    // WHY: bitlyLinkIds (maintained by /api/bitly/partners/associate and now
    // by PUT below) is the real association; the stored `bitlyLinks` field is
    // a vestigial [] written once at creation and never since, so the edit
    // form always showed zero links regardless of actual associations.
    const allLinkIds = partners.flatMap(partner =>
      Array.isArray(partner.bitlyLinkIds) ? partner.bitlyLinkIds : []
    );
    const linkDocs = allLinkIds.length
      ? await db.collection('bitly_links')
          .find({ _id: { $in: allLinkIds } })
          .project({ bitlink: 1, title: 1, long_url: 1 })
          .toArray()
      : [];
    const linksById = new Map(linkDocs.map(link => [link._id.toString(), link]));

    // Transform partners for response
    const transformedPartners = partners.map(partner => ({
      _id: partner._id.toString(),
      name: partner.name,
      emoji: partner.emoji,
      showEmoji: partner.showEmoji ?? true,
      logoUrl:
        clubRegistry.resolveLogo({
          partnerId: partner._id,
          name: partner.name,
          fallbackUrl: partner.logoUrl || null,
        }) || partner.logoUrl,
      hashtags: partner.hashtags || [],
      categorizedHashtags: partner.categorizedHashtags || {},
      bitlyLinks: (Array.isArray(partner.bitlyLinkIds) ? partner.bitlyLinkIds : [])
        .map((id: ObjectId) => {
          const link = linksById.get(id.toString());
          return link
            ? { _id: link._id.toString(), bitlink: link.bitlink || '', title: link.title || 'Untitled', long_url: link.long_url || '' }
            : null;
        })
        .filter(Boolean),
      sportsDb: partner.sportsDb,
      styleId: partner.styleId?.toString(),
      reportTemplateId: partner.reportTemplateId?.toString(),
      clickerSetId: partner.clickerSetId?.toString(),
      googleSheetsUrl: partner.googleSheetsUrl,
      viewSlug: partner.viewSlug,
      showEventsList: partner.showEventsList ?? true, // Default to true for backward compatibility
      showEventsListTitle: partner.showEventsListTitle ?? true, // Default to true for backward compatibility
      showEventsListDetails: partner.showEventsListDetails ?? true, // Default to true for backward compatibility
      showOnlyTeam1Events: partner.showOnlyTeam1Events ?? false,
      createdAt: partner.createdAt,
      updatedAt: partner.updatedAt
    }));

    return NextResponse.json({
      success: true,
      partners: transformedPartners,
      pagination: {
        total,
        offset,
        limit,
        hasMore: offset + limit < total
      }
    });
  } catch (error) {
    logError('Failed to fetch partners', { context: 'partners' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to fetch partners' 
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const { partnerId } = body ?? {};

    if (!partnerId) {
      return NextResponse.json(
        { success: false, error: 'Partner ID is required' },
        { status: 400 }
      );
    }
    if (typeof partnerId !== 'string' || !/^[0-9a-f]{24}$/i.test(partnerId)) {
      return NextResponse.json(
        { success: false, error: 'Invalid partner ID' },
        { status: 400 }
      );
    }

    const client = await clientPromise;
const db = client.db(config.dbName);

    // F-009 straggler: this route shipped with CSRF as its only barrier, and
    // CSRF is not authentication. Admin session OR a partner-edit page
    // grant for this specific partner — the partner editor saves through
    // here and authenticates by page password, not session. Holding the
    // editor's link alone is not enough: it is the public report slug.
    const access = await requirePartnerWriteAccess(db as any, String(partnerId));
    if (!access.allowed) return access.response;

    // WHAT: Anyone but an administrator may change only the partner editor's
    //     fields.
    // WHY: See PARTNER_EDITOR_WRITABLE_FIELDS -- neither a page grant nor a
    //     signed-in account below admin (guest, user; POST and DELETE here
    //     refuse both) may unlock admin settings the partner-edit route itself
    //     never writes. Other fields in the body are ignored rather than
    //     rejected. The partner editor sends only its own fields now, but a tab
    //     opened before that change still runs the old editor, which sends
    //     name, hashtags and categorizedHashtags back unchanged with every
    //     save; rejecting them would fail every save from such a tab.
    if (body.stats !== undefined && !access.isAdmin) {
      logWarn('partners.stats_whole_refused', { context: 'partners', via: access.via, route: 'partners' });
      return statsWholeRefused();
    }
    const writable = access.isAdmin
      ? body
      : pickWritableFields(body, PARTNER_EDITOR_WRITABLE_FIELDS);
    const { name, emoji, showEmoji, logoUrl, hashtags, categorizedHashtags, stats, styleId, reportTemplateId, googleSheetsUrl, clickerSetId, sportsDb, bitlyLinkIds, showEventsList, showEventsListTitle, showEventsListDetails, showOnlyTeam1Events } = writable;

    // WHAT: Report content either whole (`stats`: administrators only, written
    //     value by value with nothing removed) or field-level (`statsChanges` /
    //     `statsRemoved`: the partner editor), never both.
    // WHY: The partner editor sends only the report slots it changed since its
    //     last confirmed save, and only those are written (stats.<key>), so a
    //     slot another tab or an admin saved since this editor loaded is not
    //     put back to this tab's old copy.
    let statsFieldChanges = parseStatsFieldChanges(writable);
    if (!statsFieldChanges.ok) {
      return NextResponse.json({ success: false, error: statsFieldChanges.error }, { status: 400 });
    }
    if (statsFieldChanges.value && stats !== undefined) {
      return NextResponse.json(
        { success: false, error: 'Send either stats or statsChanges/statsRemoved, not both' },
        { status: 400 }
      );
    }
    if (stats !== undefined) {
      statsFieldChanges = wholeStatsAsFieldChanges(stats);
      if (!statsFieldChanges.ok) {
        return NextResponse.json({ success: false, error: statsFieldChanges.error }, { status: 400 });
      }
      logInfo('partners.stats_whole_converted', { context: 'partners', keys: Object.keys(statsFieldChanges.value?.changes ?? {}).length });
    }

    // WHAT: The late-write guard (lib/statsFieldChanges.ts): the partner
    //     editor names its tab and numbers its saves, and the write below is
    //     conditional on no save from that tab with the same or a higher number
    //     having landed first.
    // WHY: A save the editor gave up on (25 s) and sent again could otherwise
    //     land after the newer one and put the older content back. Read from
    //     the body itself: these are not partner fields.
    const sequence = parseEditorSequence(body);
    if (!sequence.ok) {
      return NextResponse.json({ success: false, error: sequence.error }, { status: 400 });
    }

    // WHAT: Build update object with only provided fields
    // WHY: Allow partial updates without overwriting other partner data
    const updateData: any = {
      updatedAt: new Date().toISOString()
    };
    let unsetData: Record<string, ''> = {};
    if (statsFieldChanges.value) {
      const stored = await db.collection('partners').findOne(
        { _id: new ObjectId(partnerId) },
        { projection: { stats: 1 } }
      );
      if (!stored) {
        return NextResponse.json(
          { success: false, error: 'Partner not found' },
          { status: 404 }
        );
      }
      const { set, unset } = statsUpdateOperators(
        'stats',
        stored.stats,
        applyStatsFieldChanges(stored.stats, statsFieldChanges.value),
        statsFieldChanges.value.removed
      );
      Object.assign(updateData, set);
      unsetData = unset;
    }

    if (name !== undefined) updateData.name = name;
    if (emoji !== undefined) updateData.emoji = emoji;
    if (showEmoji !== undefined) updateData.showEmoji = Boolean(showEmoji);
    // A logo from anywhere public is kept in the logo bucket (lib/logoStorage.ts); when it cannot be moved the link stays as it was.
    if (logoUrl !== undefined) updateData.logoUrl = await rehostLogo(logoUrl);
    // sportsDb: an object links/updates the team, explicit null unlinks it.
    // The edit modal always sends this field, so absence means "no change".
    if (sportsDb !== undefined) updateData.sportsDb = sportsDb || null;
    // bitlyLinkIds: wholesale replacement of the association list from the
    // edit form's selector (the same field /api/bitly/partners/associate
    // maintains incrementally). Invalid ids are dropped, not rejected.
    if (bitlyLinkIds !== undefined) {
      updateData.bitlyLinkIds = (Array.isArray(bitlyLinkIds) ? bitlyLinkIds : [])
        .filter((id: unknown): id is string => typeof id === 'string' && ObjectId.isValid(id))
        .map((id: string) => new ObjectId(id));
    }
    if (hashtags !== undefined) updateData.hashtags = hashtags;
    if (categorizedHashtags !== undefined) updateData.categorizedHashtags = categorizedHashtags;
    if (styleId !== undefined) updateData.styleId = styleId ? new ObjectId(styleId) : null;
    if (reportTemplateId !== undefined) updateData.reportTemplateId = reportTemplateId ? new ObjectId(reportTemplateId) : null;
    if (clickerSetId !== undefined) updateData.clickerSetId = clickerSetId ? new ObjectId(clickerSetId) : null;
    if (googleSheetsUrl !== undefined) updateData.googleSheetsUrl = googleSheetsUrl || null;
    if (showEventsList !== undefined) updateData.showEventsList = showEventsList;
    if (showEventsListTitle !== undefined) updateData.showEventsListTitle = showEventsListTitle;
    if (showEventsListDetails !== undefined) updateData.showEventsListDetails = showEventsListDetails;
    if (showOnlyTeam1Events !== undefined) updateData.showOnlyTeam1Events = showOnlyTeam1Events;

    // WHAT: Update partner document
    // WHY: Persist partner-level content changes
    const updateFilter: Record<string, unknown> = { _id: new ObjectId(partnerId) };
    if (sequence.value) {
      const guard = editorSequenceGuard(sequence.value);
      Object.assign(updateFilter, guard.filter);
      Object.assign(updateData, guard.set);
    }
    const result = await db.collection('partners').updateOne(
      updateFilter,
      Object.keys(unsetData).length > 0 ? { $set: updateData, $unset: unsetData } : { $set: updateData }
    );

    if (result.matchedCount === 0) {
      // WHAT: With the guard, nothing matched because a save from the same
      //     tab with the same or a later number is already stored -- unless the
      //     partner was deleted meanwhile.
      // WHY: 200 with `stale: true`: that save carried everything this one
      //     did, so the editor counts it as done (see sendJsonForSave).
      if (sequence.value && (await db.collection('partners').findOne({ _id: new ObjectId(partnerId) }, { projection: { _id: 1 } }))) {
        return NextResponse.json({ success: true, stale: true });
      }
      return NextResponse.json(
        { success: false, error: 'Partner not found' },
        { status: 404 }
      );
    }

    logInfo('Partner updated successfully', { context: 'partners', partnerId });

    // camera follows the logo and look of its events: tell it which events this partner is part of (best-effort, bounded)
    await notifyCameraPartnerChanged(db as any, partnerId, writable);

    // WHAT: Sync to V3 & Centralized Club Assets
    // WHY: Ensure V3 Entity and centralized `club_assets` stay updated when Partner is edited
    try {
      const updatedPartner = await db.collection('partners').findOne({ _id: new ObjectId(partnerId) });
      if (updatedPartner) {
        await syncPartnerToV3Entity(updatedPartner);
        if (updatedPartner.logoUrl && updatedPartner.name && (updatedPartner.sportsDb || updatedPartner.partnerKind === 'club' || updatedPartner.partnerKind === 'federation' || logoUrl !== undefined)) {
          const canonicalSlug = slugifyClub(updatedPartner.name);
          const nowIso = new Date().toISOString();
          await db.collection('club_assets').updateOne(
            { canonicalSlug },
            {
              $set: {
                name: updatedPartner.name,
                canonicalSlug,
                logoUrl: updatedPartner.logoUrl,
                partnerId: updatedPartner._id,
                sport: updatedPartner.sportsDb?.strSport || null,
                country: updatedPartner.sportsDb?.strCountry || null,
                emoji: updatedPartner.emoji || '',
                updatedAt: nowIso,
              },
              $addToSet: { aliases: updatedPartner.name.toLowerCase().trim() },
              $setOnInsert: { entityKind: 'club', createdAt: nowIso },
            },
            { upsert: true }
          );
          await syncClubAssetAcrossEntities(db as any, {
            name: updatedPartner.name,
            canonicalSlug,
            logoUrl: updatedPartner.logoUrl,
            aliases: [updatedPartner.name],
            partnerId: updatedPartner._id,
          });
        }
      }
    } catch (err) {
      logError('V3/ClubAsset Sync failed after partner update', { context: 'partners', partnerId }, err as Error);
    }

    return NextResponse.json({
      success: true,
      message: 'Partner updated successfully'
    });
  } catch (error) {
    logError('Failed to update partner', { context: 'partners' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json(
      { success: false, error: 'Failed to update partner' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const body = await request.json();
    const { name, emoji, hashtags, categorizedHashtags, bitlyLinkIds, styleId, reportTemplateId, sportsDb, logoUrl, googleSheetsUrl, clickerSetId } = body;

    if (!name) {
      return NextResponse.json(
        { success: false, error: 'Name is required' },
        { status: 400 }
      );
    }

    const client = await clientPromise;
const db = client.db(config.dbName);

    const viewSlug = await generateUniquePartnerViewSlug(db as any);

    const clubRegistry = await loadCentralizedClubRegistry(db as any);
    const initialLogoUrl =
      (await rehostLogo(logoUrl)) ||
      clubRegistry.resolveLogo({ name }) ||
      undefined;

    const partnerData: any = {
      name,
      emoji: typeof emoji === 'string' ? emoji.trim() : '',
      hashtags: hashtags || [],
      categorizedHashtags: categorizedHashtags || {},
      bitlyLinkIds: (Array.isArray(bitlyLinkIds) ? bitlyLinkIds : [])
        .filter((id: unknown): id is string => typeof id === 'string' && ObjectId.isValid(id))
        .map((id: string) => new ObjectId(id)),
      sportsDb: sportsDb || undefined,
      logoUrl: initialLogoUrl,
      googleSheetsUrl: googleSheetsUrl || undefined,
      viewSlug,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    if (styleId) partnerData.styleId = new ObjectId(styleId);
    if (reportTemplateId) partnerData.reportTemplateId = new ObjectId(reportTemplateId);
    if (clickerSetId) partnerData.clickerSetId = new ObjectId(clickerSetId);

    const result = await db.collection('partners').insertOne(partnerData);
    if (initialLogoUrl) {
      const canonicalSlug = slugifyClub(name);
      const nowIso = new Date().toISOString();
      await db.collection('club_assets').updateOne(
        { canonicalSlug },
        {
          $set: {
            name,
            canonicalSlug,
            logoUrl: initialLogoUrl,
            partnerId: result.insertedId,
            sport: sportsDb?.strSport || null,
            country: sportsDb?.strCountry || null,
            emoji: emoji || '',
            updatedAt: nowIso,
          },
          $addToSet: { aliases: name.toLowerCase().trim() },
          $setOnInsert: { entityKind: 'club', createdAt: nowIso },
        },
        { upsert: true }
      ).catch(() => null);
    }

    logInfo('Partner created successfully', { context: 'partners', partnerId: result.insertedId.toString(), partnerName: name });

    // WHAT: Sync to V3
    // WHY: Ensure new partner is immediately available in V3
    syncPartnerToV3Entity({ ...partnerData, _id: result.insertedId }).catch(err => {
      logError('V3 Sync failed for new partner', { context: 'partners', partnerId: result.insertedId.toString() }, err);
    });

    return NextResponse.json({
      success: true,
      partner: {
        _id: result.insertedId.toString(),
        ...partnerData
      }
    });
  } catch (error) {
    logError('Failed to create partner', { context: 'partners' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to create partner' 
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);
    const partnerId = searchParams.get('partnerId');

    if (!partnerId || !/^[0-9a-f]{24}$/i.test(partnerId)) {
      return NextResponse.json(
        { success: false, error: 'A valid partner ID is required' },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db(config.dbName);

    // Refused while events use the partner: nothing is deleted, the events are listed by their count (owner answer 785)
    const usedBy = await partnerEventCount(db, partnerId);
    if (usedBy > 0) {
      return NextResponse.json(
        { success: false, error: `This partner is used by ${usedBy} ${usedBy === 1 ? 'event' : 'events'}. Move those events to another partner first; nothing was deleted.`, usedBy },
        { status: 409 }
      );
    }

    // Moves to `partners_deleted`; POST /api/partners/restore brings it back (messmass#583, register 877)
    const result = await archiveDoc(client, db, 'partners', new ObjectId(partnerId), {
      actorId: (await getAdminUser())?.id ?? 'unknown',
      route: 'DELETE /api/partners',
    });
    if (result.outcome !== 'archived') {
      return NextResponse.json(
        { success: false, error: result.outcome === 'already_archived' ? 'This partner is already deleted' : 'Partner not found' },
        { status: 404 }
      );
    }

    logInfo('partner.archive.ok', { context: 'partners', partnerId });

    return NextResponse.json({ success: true, archived: true, archiveId: partnerId });
  } catch (error) {
    logError('Failed to delete partner', { context: 'partners' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json(
      { 
        success: false, 
        error: 'Failed to delete partner' 
      },
      { status: 500 }
    );
  }
}
