/**
 * Create the "SEYU Report Theme" and the "SEYU Report Template" (owner, 2026-11-30; answers 565-576).
 *
 * WHAT it creates (insert only; nothing existing is changed; anything already present by name/chartId is skipped):
 *   - report_styles "SEYU Report Theme": colours, shapes and font of https://seyuselfies.com/en/ (site.min.css), Montserrat throughout.
 *   - chart_configurations, SEYU-only so other templates keep theirs:
 *       seyu-selfie-stack     two selfies one above the other ([reportImage2], [reportImage3])
 *       seyu-involved         "Involved" = [female] + [male] (the former "Total Fans Engaged")
 *       seyu-conversion-rate  Involved / attendance * 100
 *       seyu-marketing-opt-in opt-in % with the opt-in count beside it
 *   - data_blocks: copies of the blocks of template "xxxx" with the client's changes.
 *   - report_templates "SEYU Report Template" (type partner, not default, assigned to nothing).
 * Dry run (default):  npx tsx scripts/create-seyu-report.ts
 * Apply:              npx tsx scripts/create-seyu-report.ts --apply
 */

import { MongoClient, ObjectId, type Db, type Document } from 'mongodb';
import { requireMessmassUri } from './lib/singleClusterConfig';
import { validateStyle } from '../lib/reportStyleTypes';
import { SEYU_NAVY, SEYU_MAGENTA, SEYU_THEME, SEYU_THEME_NAME as THEME_NAME } from '../lib/theme/seyuReportTheme';

const SOURCE_TEMPLATE_ID = '6a8dab6aee5cf8113e4c9b92'; // "xxxx" - Partner-Specific Template
const TEMPLATE_NAME = 'SEYU Report Template';

/** New charts: [chartId, chart to copy icon/order/etc. from, overrides]. */
export const SEYU_CHARTS: [string, string, Document][] = [
  ['seyu-selfie-stack', 'report-image-2', {
    title: 'Selfies',
    elements: [
      { id: 'selfie1', label: 'Selfie 1', formula: '[reportImage2]', color: SEYU_NAVY },
      { id: 'selfie2', label: 'Selfie 2', formula: '[reportImage3]', color: SEYU_NAVY },
    ],
  }],
  ['seyu-involved', 'fans-engaged', {
    title: 'Involved',
    elements: [{ id: 'involved', label: 'Involved', formula: '[female] + [male]', color: SEYU_NAVY }],
  }],
  ['seyu-conversion-rate', 'conversion-rate', {
    title: 'Conversion Rate',
    elements: [{ id: 'conversion', label: 'Involved / attendance %', formula: '([female] + [male]) / [eventAttendees] * 100', color: SEYU_NAVY, formatting: { rounded: true, suffix: '%' } }],
  }],
  ['seyu-marketing-opt-in', 'marketing-opt-in', {
    title: 'Marketing Opt-in',
    elements: [
      { id: 'optinPct', label: 'Marketing opt-in %', formula: '([marketingOptin] / [uniqueUsers]) * 100', color: SEYU_MAGENTA, formatting: { rounded: true, suffix: '%' } },
      { id: 'optinCount', label: 'Marketing opt-ins', formula: '[marketingOptin]', color: SEYU_MAGENTA, formatting: { rounded: true, suffix: ' opt-ins' } },
    ],
  }],
];

type BlockChart = { chartId: string; width: number; order: number };
/** Source block name -> what the SEYU copy holds (null = left out; undefined charts = copied as is). */
export const BLOCK_CHANGES: Record<string, { name?: string; charts?: BlockChart[] } | null> = {
  'SEYU DATA DASHBOARD': { charts: [{ chartId: 'report-image-1', width: 2, order: 0 }, { chartId: 'seyu-selfie-stack', width: 1, order: 1 }] },
  OVERVIEW: {
    charts: [
      { chartId: 'total-images', width: 1, order: 0 },
      { chartId: 'seyu-involved', width: 1, order: 1 },
      { chartId: 'seyu-conversion-rate', width: 1, order: 2 },
      { chartId: 'seyu-marketing-opt-in', width: 1, order: 3 },
    ],
  },
  OVERVIEW2: null,
  'Brand protection for SIHF': { name: 'Brand protection', charts: [{ chartId: 'brand-protection', width: 1, order: 0 }] },
  // Owner 2026-11-30 "Remove all three": repeats of tiles already shown above (applied to the live SEYU records the same day).
  'In-Stadia Communication: QR Code': { charts: [{ chartId: 'qrscan-device', width: 1, order: 0 }, { chartId: 'conversion-qrscan', width: 1, order: 1 }] },
  'Fan Demographics and General Insights': { charts: [{ chartId: 'gender-distribution', width: 1, order: 0 }, { chartId: 'age-groups', width: 2, order: 1 }] },
  'Marketing and Commercial Insights': null,
};
/** Estimated money tiles, not measured figures (issue 555): left out of every SEYU block. */
export const LEFT_OUT_CHARTS = ['marketing-value-kpi', 'database-value-for-sponsors', 'merchandise-sales'];

async function main() {
  const apply = process.argv.includes('--apply');
  const client = await MongoClient.connect(requireMessmassUri());
  try {
    const db = client.db(process.env.MONGODB_DB || 'messmass');
    const now = new Date().toISOString();
    const source = await db.collection('report_templates').findOne({ _id: new ObjectId(SOURCE_TEMPLATE_ID) });
    if (!source) throw new Error('source template "xxxx" not found');
    if (await db.collection('report_templates').findOne({ name: TEMPLATE_NAME })) throw new Error(`"${TEMPLATE_NAME}" already exists; nothing done`);

    const check = validateStyle(SEYU_THEME);
    if (!check.valid) throw new Error(`theme is not valid: ${check.errors.join('; ')}`);
    const existingTheme = await db.collection('report_styles').findOne({ name: THEME_NAME });
    console.log(existingTheme ? `theme: "${THEME_NAME}" exists, reused` : `theme: "${THEME_NAME}" will be created`);

    const chartDocs: Document[] = [];
    for (const [chartId, fromId, overrides] of SEYU_CHARTS) {
      if (await db.collection('chart_configurations').findOne({ chartId })) { console.log(`chart ${chartId}: exists, reused`); continue; }
      const from = await db.collection('chart_configurations').findOne({ chartId: fromId });
      if (!from) throw new Error(`chart ${fromId} not found`);
      const { _id, createdBy, lastModifiedBy, ...base } = from;
      chartDocs.push({ ...base, ...overrides, chartId, isActive: true, createdAt: now, updatedAt: now });
      console.log(`chart ${chartId}: will be created (copied from ${fromId})`);
    }

    const blocks = await planBlocks(db, source.dataBlocks as { blockId: string; order: number }[]);
    for (const b of blocks) console.log(`block "${b.doc.name}": ${b.doc.charts.map((c: BlockChart) => `${c.chartId}(w${c.width})`).join(', ')}`);

    if (!apply) { console.log('\nDRY RUN: nothing was written. Re-run with --apply.'); return; }

    const styleId = existingTheme?._id ?? (await db.collection('report_styles').insertOne({ ...SEYU_THEME, organizationId: source.organizationId, createdAt: now, updatedAt: now })).insertedId;
    if (chartDocs.length) await db.collection('chart_configurations').insertMany(chartDocs);
    const refs: { blockId: string; order: number }[] = [];
    for (const { doc, order } of blocks) {
      const { insertedId } = await db.collection('data_blocks').insertOne({ ...doc, createdAt: now, updatedAt: now });
      refs.push({ blockId: insertedId.toString(), order });
    }
    const { _id, name, isDefault, createdAt, updatedAt, ...templateBase } = source;
    const { insertedId } = await db.collection('report_templates').insertOne({
      ...templateBase,
      name: TEMPLATE_NAME,
      description: 'SEYU partner report: built from the "xxxx" partner template with the client feedback of 2026-11-30.',
      isDefault: false,
      styleId,
      dataBlocks: refs,
      createdAt: now,
      updatedAt: now,
    });
    console.log(`created: theme ${styleId}, ${chartDocs.length} charts, ${refs.length} blocks, template ${insertedId}`);
  } finally {
    await client.close();
  }
}

async function planBlocks(db: Db, sourceRefs: { blockId: string; order: number }[]) {
  const planned: { doc: Document; order: number }[] = [];
  for (const ref of [...sourceRefs].sort((a, b) => a.order - b.order)) {
    const block = await db.collection('data_blocks').findOne({ _id: new ObjectId(ref.blockId) });
    if (!block) throw new Error(`block ${ref.blockId} not found`);
    const change = BLOCK_CHANGES[block.name as string];
    if (change === null) continue;
    const { _id, createdAt, updatedAt, ...base } = block;
    const charts = (change?.charts ?? (base.charts as BlockChart[])).filter((c) => !LEFT_OUT_CHARTS.includes(c.chartId));
    if (!charts.length) continue;
    planned.push({ doc: { ...base, name: change?.name ?? base.name, charts }, order: ref.order });
  }
  return planned;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
