/**
 * Repair the bulk opt-in stamp of 2026-11-21 in the messmass database (rules and reasons: lib/privacy/bulkOptInStampRepair.ts).
 *
 * Dry run (default, writes nothing):
 *   npx tsx scripts/repair-bulk-optin-stamp.ts
 * Apply (backs up every document it changes first, to a local JSON file and a `<collection>_backup_optin_<UTC>` collection):
 *   npx tsx scripts/repair-bulk-optin-stamp.ts --apply --backup-dir <dir>
 * Prints counts only.
 */

import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import { requireMessmassUri } from './lib/singleClusterConfig';
import { REPAIRS, STAMP_FILTER } from '../lib/privacy/bulkOptInStampRepair';

async function main() {
  const argv = process.argv.slice(2);
  const apply = argv.includes('--apply');
  const backupDir = argv[argv.indexOf('--backup-dir') + 1];
  if (apply && (!argv.includes('--backup-dir') || !backupDir)) throw new Error('--apply needs --backup-dir <dir>');

  const client = await MongoClient.connect(requireMessmassUri());
  try {
    const db = client.db(process.env.MONGODB_DB || 'messmass');
    // Seconds in the name, and an `optin` tag: a preflight snapshot taken in the same minute uses `<collection>_backup_<YYYYMMDDTHHMMZ>`.
    const stampUtc = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    for (const { collection, update } of REPAIRS) {
      const col = db.collection(collection);
      const stamped = await col.countDocuments(STAMP_FILTER);
      console.log(`${collection}: ${stamped} stamped of ${await col.estimatedDocumentCount()}`);
      if (!apply || stamped === 0) continue;

      // Backup first (fleet data-safety rule): local JSON with owner-only permissions, then a backup collection with a count check.
      const docs = await col.find(STAMP_FILTER).toArray();
      mkdirSync(backupDir, { recursive: true, mode: 0o700 });
      const file = path.join(backupDir, `${collection}_bulk_optin_stamp_${stampUtc}.json`);
      writeFileSync(file, JSON.stringify(docs), { mode: 0o600 });
      chmodSync(file, 0o600);
      const backup = db.collection(`${collection}_backup_optin_${stampUtc}`);
      await backup.insertMany(docs);
      if ((await backup.countDocuments()) !== docs.length) throw new Error(`backup of ${collection} is incomplete; nothing was changed`);

      const res = await col.updateMany(STAMP_FILTER, update);
      console.log(`  backed up ${docs.length} to ${file} and ${collection}_backup_optin_${stampUtc}; repaired ${res.modifiedCount}; still stamped ${await col.countDocuments(STAMP_FILTER)}`);
    }
    if (!apply) console.log('\nDRY RUN: nothing was written. Re-run with --apply --backup-dir <dir> to repair.');
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
