// scripts/sync-evidence-aliases-to-registry.ts
// WHAT: Phase 4 safe writeback of unambiguous human-confirmed OCR aliases from
//     `fanmass_evidence` into `brand_assets.aliases` and `club_assets.aliases`.
// SAFETY: Surgical `$addToSet` only — never overwrites logos, canonical names,
//     or existing aliases. Always pair with preflight-audit.js --snapshot & --verify.
// USAGE:
//   npx tsx scripts/sync-evidence-aliases-to-registry.ts --dry-run
//   npx tsx scripts/sync-evidence-aliases-to-registry.ts --apply

import { MongoClient } from 'mongodb';
import { requireMessmassUri } from './lib/singleClusterConfig';
import { listTrainingRules, type ReviewDb } from '../lib/fanmassEvidenceReview';

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = requireMessmassUri();
  const dbName = process.env.MONGODB_DB || 'messmass';

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);
    const rules = await listTrainingRules(db as unknown as ReviewDb);

    console.log(
      `[alias-writeback ${apply ? 'APPLY' : 'DRY-RUN'}] safeAliases=${rules.alias.length} blockedAmbiguous=${rules.blockedAmbiguous.length} visualPrototypes=${rules.visualPrototypes.length}`
    );

    let matched = 0;
    let updated = 0;

    for (const rule of rules.alias) {
      const colName = rule.kind === 'club' ? 'club_assets' : 'brand_assets';
      const col = db.collection(colName);
      const asset = await col.findOne(
        { name: rule.name },
        { projection: { _id: 1, name: 1, aliases: 1 } }
      );
      if (!asset) continue;
      matched++;
      const existing = Array.isArray(asset.aliases) ? asset.aliases.map((a: unknown) => String(a).toLowerCase()) : [];
      const candidate = rule.readText.trim();
      if (!candidate || existing.includes(candidate.toLowerCase()) || candidate.toLowerCase() === String(asset.name).toLowerCase()) {
        continue;
      }
      updated++;
      console.log(`  + ${colName}[${asset.name}] <= alias "${candidate}"`);
      if (apply) {
        await col.updateOne(
          { _id: asset._id },
          { $addToSet: { aliases: candidate }, $set: { updatedAt: new Date().toISOString() } }
        );
      }
    }

    console.log(`[alias-writeback] matchedAssets=${matched} newAliases=${updated}`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('[alias-writeback] Failed:', err);
  process.exit(1);
});
