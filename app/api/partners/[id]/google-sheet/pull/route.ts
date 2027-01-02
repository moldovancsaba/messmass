/**
 * Google Sheets Pull Events API Endpoint
 * 
 * WHAT: Pulls events from Google Sheet and creates/updates projects in {messmass}
 * WHY: Synchronize sheet data with {messmass} database
 * 
 * POST /api/partners/[id]/google-sheet/pull
 * 
 * Query Parameters:
 * - dryRun: boolean (optional) - If true, only preview changes without committing
 * 
 * Returns:
 * - success: boolean
 * - summary: PullSummary with counts and errors
 * - preview: array (if dryRun) - Preview of changes that would be made
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAdminOrEventAccount } from '@/lib/apiGuards';
import { ObjectId } from 'mongodb';
import { getDb } from '@/lib/db';
import { pullEventsFromSheet } from '@/lib/googleSheets/pullEvents';
import { createSheetSyncDbAccess, partnerMatch } from '@/lib/googleSheets/sheetEventUpdate';
import { error as logError } from '@/lib/logger';

interface PullRequest {
  dryRun?: boolean;
  /** When set, pull only this event (by ID); event must have googleSheetUuid and belong to this partner. */
  eventId?: string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let id: string | undefined;
  try {
    const paramsResolved = await params;
    id = paramsResolved.id;

    const body = (await request.json().catch(() => null)) as PullRequest | null;
    const { dryRun = false, eventId } = body ?? {};
    const db = await getDb();

    // The whole partner: administrators. One event: also the accounts that may
    // write that event.
    const denied = await requireAdminOrEventAccount(db as any, eventId);
    if (denied) return denied;
    if (!body) {
      return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
    }

    // Validate partner ID
    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: 'Invalid partner ID' },
        { status: 400 }
      );
    }

    const partnersCollection = db.collection('partners');
    const projectsCollection = db.collection('projects');

    // Fetch partner with Google Sheets configuration
    const partner = await partnersCollection.findOne({
      _id: new ObjectId(id)
    });

    if (!partner) {
      return NextResponse.json(
        { success: false, error: 'Partner not found' },
        { status: 404 }
      );
    }

    const googleSheetConfig = partner.googleSheetConfig;

    // Check if Google Sheets is configured and enabled
    if (!googleSheetConfig || !googleSheetConfig.enabled) {
      return NextResponse.json(
        { success: false, error: 'Google Sheets is not configured for this partner' },
        { status: 400 }
      );
    }

    // Extract configuration details
    const { sheetId, sheetName } = googleSheetConfig;

    if (!sheetId || !sheetName) {
      return NextResponse.json(
        { success: false, error: 'Invalid Google Sheets configuration' },
        { status: 400 }
      );
    }

    // WHAT: Partner-scoped, field-level database access (messmass#581), shared
    //     with the nightly cron.
    const dbAccess = createSheetSyncDbAccess({
      projects: projectsCollection,
      partners: partnersCollection,
      partnerId: new ObjectId(id),
      dryRun,
    });

    // Event-level pull: resolve event's googleSheetUuid when eventId provided
    let eventUuid: string | undefined;
    if (eventId && ObjectId.isValid(eventId)) {
      const eventDoc = await projectsCollection.findOne({
        _id: new ObjectId(eventId),
        ...partnerMatch(new ObjectId(id))
      });
      if (!eventDoc) {
        return NextResponse.json(
          { success: false, error: 'Event not found or not associated with this partner' },
          { status: 404 }
        );
      }
      if (!eventDoc.googleSheetUuid) {
        return NextResponse.json(
          { success: false, error: 'Event is not linked to a sheet row (no googleSheetUuid)' },
          { status: 400 }
        );
      }
      eventUuid = eventDoc.googleSheetUuid;
    }

    // Execute the pull operation
    const result = await pullEventsFromSheet(sheetId, sheetName, dbAccess, {
      dryRun,
      partnerId: id,
      config: googleSheetConfig,
      eventId,
      eventUuid,
      context: {
        timestamp: new Date().toISOString(),
        operation: 'pull',
        userAgent: request.headers.get('user-agent') || 'Unknown'
      }
    });

    if (!result.success) {
      return NextResponse.json(
        { 
          success: false, 
          error: result.error || 'Failed to pull events from Google Sheet',
          summary: result
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: dryRun 
        ? 'Dry run completed. No changes were made.'
        : `Successfully pulled ${result.eventsCreated + result.eventsUpdated} events from Google Sheet`,
      summary: result,
      preview: result.results || null
    });

  } catch (error) {
    logError('Error pulling events from Google Sheet', { context: 'google-sheet-pull', partnerId: id || 'unknown' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json(
      { 
        success: false, 
        error: 'Internal server error'
      },
      { status: 500 }
    );
  }
}