/**
 * Give Fanmass photo analyses without an opt-in the record their source supports (rules: lib/privacy/photoOptInRestore.ts).
 *
 * Needs MONGODB_URI (messmass) and CAMERA_MONGODB_URI (Camera, read only).
 * Dry run (default, writes nothing):   npx tsx scripts/restore-photo-optins.ts
 * Apply (backs up first):              npx tsx scripts/restore-photo-optins.ts --apply --backup-dir <dir>
 * Only analyses that still have no `optIn` are touched, with a field-scoped $set; counts only are printed.
 */

import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MongoClient, ObjectId, type Document } from 'mongodb';
import { optionalCameraUri, requireMessmassUri } from './lib/singleClusterConfig';
import { cameraOptInRecord, isLocalStorage, localDriveOptInRecord, type PhotoOptIn } from '../lib/privacy/photoOptInRestore';

async function main() {
  const argv = process.argv.slice(2);
  const apply = argv.includes('--apply');
  const backupDir = argv[argv.indexOf('--backup-dir') + 1];
  if (apply && (!argv.includes('--backup-dir') || !backupDir)) throw new Error('--apply needs --backup-dir <dir>');
  const cameraUri = optionalCameraUri();
  if (!cameraUri) throw new Error('CAMERA_MONGODB_URI is required (Camera is read only)');

  const messmass = await MongoClient.connect(requireMessmassUri());
  const camera = await MongoClient.connect(cameraUri);
  try {
    const analyses = messmass.db(process.env.MONGODB_DB || 'messmass').collection('fanmass_camera_photo_analyses');
    const submissions = camera.db('camera').collection('submissions');
    const missing = await analyses.find({ optIn: { $exists: false } }).toArray();

    const plan: { doc: Document; optIn: PhotoOptIn }[] = [];
    const counts = { localDrive: 0, cameraConsent: 0, cameraNoValidConsent: 0, cameraNotFound: 0, other: 0 };
    for (const doc of missing) {
      if (isLocalStorage(doc)) {
        plan.push({ doc, optIn: localDriveOptInRecord(doc.receivedAt) });
        counts.localDrive++;
        continue;
      }
      const id = String(doc.cameraPhotoId ?? '');
      if (!ObjectId.isValid(id) || id.length !== 24) { counts.other++; continue; }
      const submission = await submissions.findOne({ _id: new ObjectId(id) }, { projection: { consentStatus: 1, consents: 1 } });
      if (!submission) { counts.cameraNotFound++; continue; }
      const optIn = cameraOptInRecord(submission);
      if (!optIn) { counts.cameraNoValidConsent++; continue; }
      plan.push({ doc, optIn });
      counts.cameraConsent++;
    }
    console.log(`analyses without an opt-in: ${missing.length}`);
    console.log(`  local storage -> drive policy: ${counts.localDrive}`);
    console.log(`  Camera photo, valid consent audit -> camera_consent_audit: ${counts.cameraConsent}`);
    console.log(`  Camera photo, no valid consent (left without opt-in): ${counts.cameraNoValidConsent}`);
    console.log(`  Camera photo not found (left without opt-in): ${counts.cameraNotFound}`);
    console.log(`  other source (left as is): ${counts.other}`);
    if (!apply) { console.log('\nDRY RUN: nothing was written. Re-run with --apply --backup-dir <dir>.'); return; }

    const stampUtc = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const docs = plan.map((p) => p.doc);
    mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    const file = path.join(backupDir, `fanmass_camera_photo_analyses_optin_restore_${stampUtc}.json`);
    writeFileSync(file, JSON.stringify(docs), { mode: 0o600 });
    chmodSync(file, 0o600);
    const backup = messmass.db(process.env.MONGODB_DB || 'messmass').collection(`fanmass_camera_photo_analyses_backup_optinrestore_${stampUtc}`);
    if (docs.length) await backup.insertMany(docs);
    if ((await backup.countDocuments()) !== docs.length) throw new Error('backup is incomplete; nothing was changed');

    let written = 0;
    for (const { doc, optIn } of plan) {
      // Conditional on the opt-in still being missing: an analysis Fanmass redelivered in the meantime keeps its own.
      written += (await analyses.updateOne({ _id: doc._id, optIn: { $exists: false } }, { $set: { optIn } })).modifiedCount;
    }
    console.log(`backed up ${docs.length} to ${file}; wrote ${written} opt-ins; without opt-in now: ${await analyses.countDocuments({ optIn: { $exists: false } })}`);
  } finally {
    await Promise.all([messmass.close(), camera.close()]);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
