// lib/googleSheets/columnMap.ts
// WHAT: Backward compatibility exports for column mapping
// WHY: All mapping is now dynamic and index-based (see dynamicMapping.ts)
// HOW: Re-export from dynamicMapping, provide utility functions

// Re-export FIELD_DEFINITIONS from dynamicMapping
import { FIELD_DEFINITIONS as DEFS } from './dynamicMapping';
import { onlyCollectedFigures } from '../figureRegister';
export const FIELD_DEFINITIONS = DEFS;
export type { IndexBasedColumnMap } from './dynamicMapping';

/**
 * WHAT: Convert 0-based column index to Excel column letter
 * WHY: Utility for backwards compatibility and sheet operations
 * HOW: Base-26 conversion
 * Examples: 0 -> A, 25 -> Z, 26 -> AA
 */
export function columnIndexToLetter(index: number): string {
  let letter = '';
  let num = index;
  while (num >= 0) {
    letter = String.fromCharCode(65 + (num % 26)) + letter;
    num = Math.floor(num / 26) - 1;
  }
  return letter;
}

/**
 * WHAT: Convert Excel column letter to 0-based index
 * WHY: Utility for backwards compatibility
 * HOW: Reverse base-26 conversion
 * Examples: A -> 0, Z -> 25, AA -> 26
 */
export function columnLetterToIndex(letter: string): number {
  let index = 0;
  for (let i = 0; i < letter.length; i++) {
    index = index * 26 + (letter.charCodeAt(i) - 64);
  }
  return index - 1;
}

/**
 * DEPRECATED: SHEET_COLUMN_MAP is no longer used
 * WHY: All mapping is now dynamic based on row 1 headers
 */
export const SHEET_COLUMN_MAP = {};

/**
 * WHAT: Generate sheet header labels from field definitions
 * WHY: Headers must exactly match MongoDB field names
 * HOW: Strip 'stats.' prefix since MongoDB stores as { stats: { remoteImages: 123 } }
 */
export function generateSheetHeaderLabels(): Record<string, string> {
  const headers: Record<string, string> = {};
  Object.entries(DEFS).forEach(([key, def]) => {
    // Remove 'stats.' prefix from header name
    const headerName = def.field.startsWith('stats.') 
      ? def.field.replace('stats.', '')
      : def.field;
    // Use field name as key (for legacy compatibility)
    headers[key] = headerName;
  });
  return headers;
}

/**
 * DEPRECATED: SHEET_HEADER_LABELS is computed at runtime now
 * WHY: Headers are based on FIELD_DEFINITIONS
 * NOTE: Its keys are FIELD_DEFINITIONS keys (`remoteImages`), NOT column
 *     letters. Treating them as letters is what broke partner sheet
 *     provisioning — see getSheetHeaderRow below.
 */
export const SHEET_HEADER_LABELS: Record<string, string> = generateSheetHeaderLabels();

/**
 * WHAT: The sheet's header row, in column order.
 * WHY: partnerSheetOps built this itself by reading SHEET_HEADER_LABELS' keys
 *     and passing each through columnLetterToIndex(), on the assumption that
 *     they were column letters. They are field names, so `remoteImages` was
 *     read as a base-26 number and the computed max index came out at 1.5e41 —
 *     the loop that followed threw `RangeError: Invalid array length`, and
 *     provisioning a partner sheet crashed at "write headers" before it wrote
 *     anything. (messmass#286.)
 * HOW: FIELD_DEFINITIONS' declaration order IS the column order — that is the
 *     same assumption generateDynamicColumnMap makes when it reads a header row
 *     back, so producing the row from that order is what makes the two halves
 *     round-trip. Header text is the field path minus the `stats.` prefix,
 *     which is exactly what that reader normalises against.
 */
export function getSheetHeaderRow(): string[] {
  // a new sheet gets no column for a figure that is no longer collected (register 866)
  return Object.values(onlyCollectedFigures(DEFS)).map((def) =>
    def.field.startsWith('stats.') ? def.field.slice('stats.'.length) : def.field
  );
}

/**
 * WHAT: Get sheet range string for API calls
 * WHY: Utility function for building sheet A1 notation ranges
 * HOW: Google Sheets API requires BOTH row and column bounds in A1:B2 format
 * 
 * Examples:
 *   - getSheetRange('Events', 1) -> 'Events!A1:EK10000' (rows 1-10000)
 *   - getSheetRange('Events', 2) -> 'Events!A2:EK10000' (rows 2-10000)
 *   - getSheetRange('Events', 1, 5) -> 'Events!A1:EK5' (rows 1-5)
 */
export function getSheetRange(
  sheetName: string,
  startRow: number,
  endRow?: number
): string {
  // Google Sheets API REQUIRES both row bounds: A1:EK10000 (not A1:EK)
  const actualEndRow = endRow || 10000;
  return `${sheetName}!A${startRow}:EK${actualEndRow}`;
}
