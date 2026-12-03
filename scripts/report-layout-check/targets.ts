// WHAT: Picks one real report per report template in use and writes the list the layout
//     checker opens (.report-layout-check/targets.json, git-ignored).
// WHY: A layout change must be checked on every template clients actually see, not on the
//     one page the change was made for (owner 2026-12-01, register 665).
// READ-ONLY: find and aggregate only; it never writes to the database. The connection comes
//     from MONGODB_URI through scripts/lib/singleClusterConfig.ts (no URI in this file).
// Usage: npm run report-layout:targets
import { MongoClient } from 'mongodb';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { requireMessmassUri } from '../lib/singleClusterConfig';

const OUT_DIR = path.resolve(process.cwd(), '.report-layout-check');
const PARTNER_TEMPLATE_LIMIT = 6;

interface Target {
  kind: 'event' | 'partner';
  template: string;
  uses: number;
  url: string;
  name: string;
}

async function main(): Promise<void> {
  const client = await MongoClient.connect(requireMessmassUri());
  try {
    const db = client.db(process.env.MONGODB_DB || 'messmass');
    const names = new Map(
      (await db.collection('report_templates').find({}, { projection: { name: 1 } }).toArray()).map((t) => [String(t._id), String(t.name)])
    );

    // Events: the newest event of every template in use (events with stats only).
    const used = await db
      .collection('projects')
      .aggregate([
        { $match: { reportTemplateId: { $ne: null }, viewSlug: { $exists: true }, 'stats.remoteImages': { $gte: 0 } } },
        { $sort: { eventDate: -1 } },
        { $group: { _id: { $toString: '$reportTemplateId' }, slug: { $first: '$viewSlug' }, name: { $first: '$eventName' }, n: { $sum: 1 } } },
        { $sort: { n: -1 } },
      ])
      .toArray();
    const targets: Target[] = used
      .filter((u) => names.has(u._id) && u.slug)
      .map((u) => ({ kind: 'event', template: names.get(u._id) as string, uses: u.n, url: `/report/${u.slug}`, name: u.name }));

    // Events without a template render the resolved default template.
    const noTemplateFilter = { reportTemplateId: null, viewSlug: { $exists: true } };
    const noTemplate = await db
      .collection('projects')
      .findOne(noTemplateFilter, { sort: { eventDate: -1 }, projection: { viewSlug: 1, eventName: 1 } });
    if (noTemplate) {
      const uses = await db.collection('projects').countDocuments(noTemplateFilter);
      targets.push({ kind: 'event', template: '(no template: resolved default)', uses, url: `/report/${noTemplate.viewSlug}`, name: noTemplate.eventName });
    }

    // Partner reports: the most used partner templates.
    const partnerTemplates = await db
      .collection('partners')
      .aggregate([
        { $match: { reportTemplateId: { $ne: null }, viewSlug: { $exists: true } } },
        { $group: { _id: { $toString: '$reportTemplateId' }, slug: { $first: '$viewSlug' }, name: { $first: '$name' }, n: { $sum: 1 } } },
        { $sort: { n: -1 } },
        { $limit: PARTNER_TEMPLATE_LIMIT },
      ])
      .toArray();
    for (const p of partnerTemplates) {
      targets.push({ kind: 'partner', template: names.get(p._id) ?? p._id, uses: p.n, url: `/partner-report/${p.slug}`, name: p.name });
    }

    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(path.join(OUT_DIR, 'targets.json'), JSON.stringify(targets, null, 1));
    console.log(targets.map((t) => `${t.kind} ${t.uses}x ${t.template} -> ${t.name}`).join('\n'));
    console.log(`\n${targets.length} targets written to ${path.relative(process.cwd(), OUT_DIR)}/targets.json`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
