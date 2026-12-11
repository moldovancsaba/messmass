// lib/googleSheets/pullEvents.ts
// WHAT: Pull events from Google Sheets to {messmass} (v12.0.0)
// WHY: Sync sheet data to database (Sheet → {messmass} direction)
// HOW: Read rows, map to events, create/update in database

import { Db, ObjectId } from 'mongodb';
import { v4 as uuidv4 } from 'uuid';
import { readSheetRows, updateSheetRow, findRowByUuid } from './client';
import { rowsToEvents } from './rowMapper';
import { generateDynamicColumnMap } from './dynamicMapping';
import { visualizeColumnMapping, visualizeRowMapping, analyzeStatsMapping } from './columnMappingVisualizer';
import type { IndexBasedColumnMap } from './dynamicMapping';
import type { GoogleSheetConfig, PullSummary, SyncDbAccess, PullOptions, SheetEventUpdate } from './types';
import { buildSheetEventUpdate, isStatsObject, logPartnerDone, logRowSkippedForeignUuid } from './sheetEventUpdate';

/**
 * WHAT: Pull all events from Google Sheet to {messmass}
 * WHY: Main entry point for partner-level sync (Sheet → {messmass})
 * HOW: Read sheet, map rows to events, create/update in database
 * 
 * @param sheetId - Google Sheet ID
 * @param sheetName - Sheet tab name
 * @param db - Database access abstraction
 * @param options - Pull options
 * @returns Summary of sync operation
 */
export async function pullEventsFromSheet(
  sheetId: string,
  sheetName: string,
  db: SyncDbAccess,
  options: PullOptions
): Promise<PullSummary> {
  const startedAt = Date.now();
  const summary: PullSummary = {
    success: true,
    totalRows: 0,
    eventsCreated: 0,
    eventsUpdated: 0,
    errors: [],
    results: []
  };
  
  try {
    console.log('🚀 Starting pull operation...');
    console.log(`   Sheet ID: ${sheetId}`);
    console.log(`   Sheet Name: ${sheetName}`);
    console.log(`   Partner ID: ${options.partnerId}`);
    
    // WHAT: Generate column mapping from actual sheet headers
    // WHY: Row 1 is the source of truth - headers show exact field names
    // HOW: Read headers and match to field definitions dynamically
    let columnMap: IndexBasedColumnMap = {};
    
    try {
      // Default to row 1 for headers
      const headerRow = options.config?.headerRow ?? 1;
      const headerRowOnly = await readSheetRows(
        sheetId,
        sheetName,
        headerRow
      );
      
      if (headerRowOnly.length > 0 && Array.isArray(headerRowOnly[0])) {
        console.log(`✅ Header row read: ${headerRowOnly[0].length} columns`);
        // WHAT: Generate dynamic mapping from actual sheet headers
        // WHY: Use row 1 as source of truth - it contains exact field names
        // HOW: Match each header (A: googleSheetUuid, B: partner1Name, etc.) to field definitions
        console.log('📋 Generating dynamic column mapping from sheet headers...');
        columnMap = generateDynamicColumnMap(headerRowOnly[0] as string[]);
        console.log(`✅ Dynamic column map generated with ${Object.keys(columnMap).length} columns`);
      } else {
        console.warn('⚠️ Could not read header row, using default column map');
      }
    } catch (headerError) {
      console.warn('⚠️ Failed to read header row, using default column map:', headerError);
    }
    
    // WHAT: Read all data rows from sheet
    // WHY: Get latest sheet data for sync
    const dataStartRow = options.config?.dataStartRow ?? 2; // Default to row 2 (row 1 is headers)
    console.log(`\n📄 Reading data rows starting from row ${dataStartRow}...`);
    let rows: unknown[][] = [];
    try {
      rows = await readSheetRows(
        sheetId,
        sheetName,
        dataStartRow
      );
      console.log(`✅ Successfully read ${rows.length} rows from sheet`);
    } catch (readError) {
      console.error('❌ Failed to read data rows:', readError);
      summary.success = false;
      summary.errors.push({ row: 0, error: `Failed to read sheet: ${readError instanceof Error ? readError.message : 'Unknown error'}` });
      return summary;
    }
    
    summary.totalRows = rows.length;
    
    if (rows.length === 0) {
      console.log('📭 Sheet has no data rows - operation complete');
      return summary;
    }
    
    // WHAT: Convert rows to event objects
    // WHY: Transform sheet format to database format
    // Use dynamically generated column map
    console.log(`\n🔄 Converting ${rows.length} sheet rows to event objects...`);
    const { events, errors, warnings } = rowsToEvents(rows, columnMap);
    summary.errors = errors;
    summary.notes = warnings;
    
    console.log(`✅ Conversion complete:`);
    console.log(`   Valid events: ${events.length}`);
    console.log(`   Conversion errors: ${errors.length}`);
    
    // WHAT: Show the column mapping being used
    // WHY: Debug partial syncs by seeing which columns map to what
    console.log(`\n${visualizeColumnMapping(columnMap)}`);
    
    // WHAT: Show sample row mapping if we have data
    // WHY: See which values from sheet are mapping to which database fields
    if (rows.length > 0) {
      console.log(`${visualizeRowMapping(rows[0], columnMap)}`);
      const statsAnalysis = analyzeStatsMapping(rows[0], columnMap);
      console.log(`📊 Stats Field Population (Sample Row):`);
      console.log(`   Populated: ${statsAnalysis.populated.length} fields`);
      statsAnalysis.populated.slice(0, 10).forEach(item => {
        console.log(`      ${item.col} → ${item.field} = ${item.value}`);
      });
      if (statsAnalysis.populated.length > 10) {
        console.log(`      ... and ${statsAnalysis.populated.length - 10} more`);
      }
      console.log(`   Empty: ${statsAnalysis.empty.length} fields`);
    }
    
    if (errors.length > 0) {
      console.error('⚠️ Conversion errors found:');
      errors.slice(0, 5).forEach(err => {
        console.error(`   Row ${err.row}: ${err.error}`);
      });
      if (errors.length > 5) {
        console.error(`   ... and ${errors.length - 5} more errors`);
      }
    }
    
    if (events.length === 0) {
      console.log('📭 No valid events could be extracted from sheet');
      return summary;
    }
    
    // Event-level pull: only process the row matching eventUuid
    let eventsToProcessSource = events.map((event, i) => ({ event, rowIndex: i + dataStartRow }));
    if (options.eventUuid) {
      eventsToProcessSource = eventsToProcessSource.filter(
        ({ event }) => event.googleSheetUuid === options.eventUuid
      );
      if (eventsToProcessSource.length === 0) {
        summary.errors.push({ row: 0, error: `No sheet row found for event UUID ${options.eventUuid}` });
        return summary;
      }
    }

    // Pre-process events to ensure UUIDs
    const eventsToProcess = [];
    const uuidsToFetch = [];
    
    for (const { event, rowIndex } of eventsToProcessSource) {
      let uuid = event.googleSheetUuid;
      
      if (!uuid) {
        // Generate new UUID
        uuid = uuidv4();
        event.googleSheetUuid = uuid;
        
        // Write back to sheet
        try {
          await db.updateSheetWithUuid(rowIndex, uuid);
        } catch (error) {
          console.warn(`Failed to write UUID to sheet row ${rowIndex}:`, error);
          // Continue anyway, it will be treated as new
        }
      }
      
      uuidsToFetch.push(uuid);
      eventsToProcess.push({ ...event, rowIndex });
    }
    
    // WHAT: Existing events of THIS partner, and UUIDs held by another partner.
    // WHY: messmass#581. A UUID pasted into another partner's sheet used to
    //     overwrite that partner's event; such rows are now skipped and listed.
    const existingEvents = await db.getEventsByUuids(uuidsToFetch);
    const existingByUuid = new Map<string, any[]>();
    for (const e of existingEvents) {
      const list = existingByUuid.get(e.uuid) ?? [];
      list.push(e);
      existingByUuid.set(e.uuid, list);
    }
    const foreign = await db.getForeignUuids(uuidsToFetch);
    const foreignByUuid = new Map(foreign.map((f) => [f.uuid, f]));
    summary.skippedForeignUuid = [];

    const toCreate = [];
    const toUpdate: Array<{ id: string; uuid: string; update: SheetEventUpdate; statsIsObject: boolean }> = [];
    const now = new Date().toISOString();

    for (const event of eventsToProcess) {
      const existing = existingByUuid.get(event.googleSheetUuid) ?? [];

      if (existing.length > 0) {
        // WHAT: Field-scoped update per matched document, by _id.
        // WHY: Only mapped, non-empty columns are written as stats.<key>;
        //     every other stat (camera_*, Fanmass figures, report content) stays.
        for (const e of existing) {
          const update = buildSheetEventUpdate(event, now, e.data);
          const kept = Object.entries(event.stats ?? {})
            .filter(([key, value]) => !(`stats.${key}` in update.$set) && e.data?.stats?.[key] !== value)
            .map(([key]) => key);
          if (kept.length > 0) {
            summary.notes.push({ row: event.rowIndex, note: `Event value kept, the cell did not change since the last sync: ${kept.join(', ')}` });
          }
          toUpdate.push({ id: e.id, uuid: event.googleSheetUuid, update, statsIsObject: isStatsObject(e.data?.stats) });
        }
        summary.eventsUpdated++;
      } else if (foreignByUuid.has(event.googleSheetUuid)) {
        summary.skippedForeignUuid.push({ row: event.rowIndex, uuid: event.googleSheetUuid });
        logRowSkippedForeignUuid(options.partnerId, event.rowIndex, foreignByUuid.get(event.googleSheetUuid)?.ownerPartnerId ?? null);
      } else {
        toCreate.push({
          eventName: event.eventName,
          eventDate: event.eventDate,
          stats: event.stats,
          googleSheetValues: event.stats,
          googleSheetUuid: event.googleSheetUuid,
          isSyncedFromSheet: true,
          googleSheetModifiedAt: event.googleSheetModifiedAt,
          googleSheetSyncedAt: now,
          googleSheetSource: 'sheet',
          partnerId: new ObjectId(options.partnerId),
          createdAt: now,
          updatedAt: now
        });
        summary.eventsCreated++;
      }
    }
    
    // Execute batch operations
    if (toCreate.length > 0) {
      const created = await db.createEvents(toCreate);
      if (summary.results) {
        summary.results.push(...created.map(c => ({ 
          id: c.id, 
          data: c.data, 
          action: 'created' as const 
        })));
      }
    }
    
    if (toUpdate.length > 0) {
      const updated = await db.updateEvents(toUpdate);
      if (summary.results) {
        summary.results.push(...updated.map(u => ({ 
          id: u.id, 
          data: u.data, 
          action: 'updated' as const 
        })));
      }
    }
    
    // Update sync stats
    await db.updatePartnerSyncStats({
      lastPullAt: new Date().toISOString(),
      eventsCreated: summary.eventsCreated,
      eventsUpdated: summary.eventsUpdated,
      totalEvents: summary.eventsCreated + summary.eventsUpdated
    });
    
    logPartnerDone({
      partnerId: options.partnerId,
      mode: options.context?.operation === 'cron-pull' ? 'cron' : 'manual',
      dryRun: options.dryRun === true,
      rows: summary.totalRows,
      updated: summary.eventsUpdated,
      created: summary.eventsCreated,
      skippedForeignUuid: summary.skippedForeignUuid.length,
      errors: summary.errors.length,
      durationMs: Date.now() - startedAt,
    });

    console.log(`\n📊 Pull Summary:`);
    console.log(`   Created: ${summary.eventsCreated}`);
    console.log(`   Updated: ${summary.eventsUpdated}`);
    console.log(`   Errors: ${summary.errors.length}`);
    
    return summary;
    
  } catch (error) {
    console.error('❌ Pull operation failed:', error);
    const errorMsg = error instanceof Error ? error.message : 'Unknown error';
    await db.updatePartnerError(errorMsg);
    
    summary.success = false;
    summary.errors.push({ row: 0, error: errorMsg });
    return summary;
  }
}

/**
 * WHAT: Pull single event by UUID
 * WHY: Support event-level sync (Phase 3)
 * HOW: Find row by UUID, update single event
 * 
 * @param db - MongoDB database instance
 * @param eventId - Event ID (ObjectId or string)
 * @param sheetConfig - Google Sheet configuration
 * @returns True if successful
 */
export async function pullSingleEvent(
  db: Db,
  eventId: string | ObjectId,
  sheetConfig: GoogleSheetConfig
): Promise<boolean> {
  try {
    // WHAT: Find event in database
    // WHY: Get UUID for sheet lookup
    const projectsCollection = db.collection('projects');
    const event = await projectsCollection.findOne({ _id: new ObjectId(eventId) });
    
    if (!event || !event.googleSheetUuid) {
      throw new Error('Event not found or not synced from sheet');
    }
    
    // WHAT: Find row in sheet by UUID
    // WHY: Locate specific event data
    const rowNumber = await findRowByUuid(
      sheetConfig.sheetId,
      sheetConfig.sheetName,
      event.googleSheetUuid
    );
    
    if (!rowNumber) {
      throw new Error('Event UUID not found in sheet');
    }
    
    // WHAT: Read single row data
    // WHY: Get latest data for this event only
    const rows = await readSheetRows(
      sheetConfig.sheetId,
      sheetConfig.sheetName,
      rowNumber
    );
    
    if (rows.length === 0) {
      throw new Error('Failed to read event row from sheet');
    }
    
    // WHAT: Convert row to event
    // WHY: Transform sheet format to database format
    const { events, errors } = rowsToEvents([rows[0]], sheetConfig.columnMap);
    
    if (errors.length > 0) {
      throw new Error(`Invalid row data: ${errors[0].error}`);
    }
    
    if (events.length === 0) {
      throw new Error('No valid event data in row');
    }
    
    // WHAT: Update event in database
    // WHY: Apply latest sheet data
    // WHY: messmass#581: the same field-scoped update as the bulk pull; the
    //     stats object is never replaced as a whole.
    const updated = events[0];
    const _id = new ObjectId(eventId);
    if (!isStatsObject(event.stats)) {
      await projectsCollection.updateOne({ _id, stats: { $not: { $type: 'object' } } }, { $set: { stats: {} } });
    }
    await projectsCollection.updateOne({ _id }, buildSheetEventUpdate(updated, new Date().toISOString(), { stats: event.stats, googleSheetValues: event.googleSheetValues }));
    
    console.log(`✅ Pulled single event: ${updated.eventName}`);
    return true;
  } catch (error) {
    console.error('❌ Failed to pull single event:', error);
    throw error;
  }
}
