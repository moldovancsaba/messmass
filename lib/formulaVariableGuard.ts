// lib/formulaVariableGuard.ts
// WHAT: Extract and validate every variable token referenced by chart formulas.
// WHY: Data refactor Step 1 guard rail — a misspelled or renamed variable in a
//     chart formula silently evaluates to 0 in lib/formulaEngine.ts. Checking
//     every active chart formula against the known variable register catches
//     typos and drift before release.

/**
 * Prefixes inside `[TOKEN]` that are content slots or parameters rather than
 * numeric/stat variable names.
 */
const NON_STAT_PREFIXES = ['MEDIA:', 'TEXT:', 'PARAM:', 'ASSET:', 'MANUAL:', 'IMAGE:'];

/**
 * Built-in derived or synthetic stat keys computed at runtime by
 * ensureDerivedMetrics / formulaEngine even if absent from variables_metadata.
 */
export const BUILTIN_DERIVED_VARIABLE_NAMES = new Set<string>([
  'allImages',
  'totalFans',
  'totalImages',
  'remoteFans',
  'stadiumFans',
  'merchedFans',
  'totalMerch',
  'fansTotal',
  'engagementRate',
  'optInRate',
  'approvalRate',
  'attendanceRate',
  'merchPenetration',
  'adValue',
  'totalAdValue',
  'bitlyClicks',
  'bitlyUniqueClicks',
]);

/**
 * Extract all stat variable names referenced inside a formula string.
 * Supports both `[varName]` and `[stats.varName]` syntax as well as bare
 * `stats.varName` tokens, while ignoring content slots (`[MEDIA:...]`, etc.).
 */
export function extractFormulaVariableNames(formula: string): string[] {
  if (typeof formula !== 'string' || !formula.trim()) return [];
  const found = new Set<string>();

  // 1. Bracketed tokens: [female], [stats.female], [reportImage1]
  const bracketRe = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = bracketRe.exec(formula)) !== null) {
    const raw = match[1].trim();
    if (!raw) continue;
    if (NON_STAT_PREFIXES.some((prefix) => raw.toUpperCase().startsWith(prefix))) continue;
    // Ignore report content slots (reportImageN / reportTextN / PARAM)
    if (/^(reportImage|reportText)\d+$/i.test(raw)) continue;
    const normalized = raw.startsWith('stats.') ? raw.slice('stats.'.length) : raw;
    if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(normalized)) {
      found.add(normalized);
    }
  }

  // 2. Unbracketed stats.varName references
  const statsRe = /\bstats\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
  while ((match = statsRe.exec(formula)) !== null) {
    const varName = match[1];
    if (/^(reportImage|reportText)\d+$/i.test(varName)) continue;
    found.add(varName);
  }

  return Array.from(found);
}

export interface ChartFormulaInput {
  chartId: string;
  title?: string;
  isActive?: boolean;
  formula?: string;
  elements?: Array<{ label?: string; formula?: string }>;
}

export interface FormulaVariableIssue {
  chartId: string;
  title: string;
  elementLabel?: string;
  formula: string;
  unknownVariables: string[];
}

/**
 * Validate every formula in the given chart configurations against the set of
 * known variable names (from variables_metadata + built-in derived keys).
 * By default checks only active charts (`isActive !== false`).
 */
export function findUnknownFormulaVariables(
  charts: ChartFormulaInput[],
  knownVariables: Iterable<string>,
  options: { includeInactive?: boolean } = {}
): FormulaVariableIssue[] {
  const known = new Set<string>(BUILTIN_DERIVED_VARIABLE_NAMES);
  for (const name of knownVariables) {
    if (!name) continue;
    const trimmed = name.trim();
    known.add(trimmed);
    if (trimmed.startsWith('stats.')) {
      known.add(trimmed.slice('stats.'.length));
    }
  }

  const issues: FormulaVariableIssue[] = [];

  for (const chart of charts) {
    if (!options.includeInactive && chart.isActive === false) continue;

    const formulasToCheck: Array<{ label?: string; formula: string }> = [];
    if (typeof chart.formula === 'string' && chart.formula.trim()) {
      formulasToCheck.push({ label: undefined, formula: chart.formula });
    }
    if (Array.isArray(chart.elements)) {
      for (const el of chart.elements) {
        if (typeof el?.formula === 'string' && el.formula.trim()) {
          formulasToCheck.push({ label: el.label, formula: el.formula });
        }
      }
    }

    const seen = new Set<string>();
    for (const item of formulasToCheck) {
      const dedupeKey = `${item.label || ''}::${item.formula}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      const referenced = extractFormulaVariableNames(item.formula);
      const unknownVariables = referenced.filter((name) => !known.has(name));
      if (unknownVariables.length > 0) {
        issues.push({
          chartId: chart.chartId,
          title: chart.title || chart.chartId,
          elementLabel: item.label,
          formula: item.formula,
          unknownVariables,
        });
      }
    }
  }

  return issues;
}
