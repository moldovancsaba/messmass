// scripts/check-formula-variables.ts
// WHAT: Release check ensuring every variable referenced in active chart formulas
//     exists in variables_metadata or built-in derived metrics.
// WHY: Data refactor Step 1 guard rail (PLAN.md) — prevents silent 0 evaluation
//     from misspelled or retired variable names.
// USAGE:
//   npm run check:formula-variables
//   npm run check:formula-variables -- --strict   (exits 1 if any unknown vars exist)
// RUNS IN: scripts/preflight.sh and the shared publish gate, before every release (register 861).
//     Not in CI, which has no production database. Read-only. Without database settings it says it
//     skipped and passes; with settings, a database it cannot reach fails the release.

import fs from 'fs';
import { MongoClient } from 'mongodb';
import { requireMessmassUri } from './lib/singleClusterConfig';
import { findUnknownFormulaVariables, type ChartFormulaInput } from '../lib/formulaVariableGuard';

async function main() {
  const strict = process.argv.includes('--strict');
  const includeInactive = process.argv.includes('--all');
  if (!process.env.MONGODB_URI && !fs.existsSync('.env.local')) {
    console.log('[check:formula-variables] SKIPPED: no database settings (.env.local) here, chart formulas were NOT checked.');
    return;
  }
  const uri = requireMessmassUri();
  const dbName = process.env.MONGODB_DB || 'messmass';

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);

    const [variables, charts] = await Promise.all([
      db.collection('variables_metadata').find({}, { projection: { name: 1, alias: 1 } }).toArray(),
      db
        .collection('chart_configurations')
        .find({}, { projection: { chartId: 1, title: 1, isActive: 1, formula: 1, elements: 1 } })
        .toArray(),
    ]);

    const knownNames: string[] = [];
    for (const v of variables) {
      if (typeof v.name === 'string') knownNames.push(v.name);
      if (typeof v.alias === 'string') knownNames.push(v.alias);
    }

    const issues = findUnknownFormulaVariables(
      charts as unknown as ChartFormulaInput[],
      knownNames,
      { includeInactive }
    );

    console.log(
      `[check:formula-variables] Checked ${charts.length} charts against ${knownNames.length} known variable names (${issues.length} issue(s)).`
    );

    if (issues.length > 0) {
      for (const issue of issues) {
        console.log(
          `  - ${issue.chartId} (${issue.title})${issue.elementLabel ? ` [${issue.elementLabel}]` : ''}: unknown=[${issue.unknownVariables.join(', ')}] formula="${issue.formula}"`
        );
      }
      if (strict) {
        process.exitCode = 1;
      }
    } else {
      console.log('[check:formula-variables] PASS: every formula variable exists.');
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('[check:formula-variables] Failed:', err);
  process.exit(1);
});
