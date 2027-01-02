// Undo one brand merge: put the merged brands back and give the kept brand and the photo analyses their earlier values.
//
// Dry run by default: it reports what it would do and changes nothing. With --apply it does it, all or nothing.
// The merge id is in the merge's answer and in `brand_merges`. See docs/operations/logo-storage.md.
//
//   npx tsx scripts/undo-brand-merge.ts --merge-id <id>            # report only
//   npx tsx scripts/undo-brand-merge.ts --merge-id <id> --apply    # undo it

import { MongoClient } from 'mongodb';
import { requireMessmassUri } from './lib/singleClusterConfig';
import { undoBrandMerge } from '../lib/brands/mergeBrands';

async function main() {
  const at = process.argv.indexOf('--merge-id');
  const mergeId = at >= 0 ? process.argv[at + 1] : undefined;
  if (!mergeId) throw new Error('Usage: npx tsx scripts/undo-brand-merge.ts --merge-id <id> [--apply]');
  const apply = process.argv.includes('--apply');

  const client = new MongoClient(requireMessmassUri());
  try {
    await client.connect();
    const result = await undoBrandMerge(client, client.db(process.env.MONGODB_DB || 'messmass'), mergeId, { apply });
    console.log(apply ? 'Undone:' : 'Dry run, nothing was changed. This is what --apply would do:');
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Undo failed');
  process.exit(1);
});
