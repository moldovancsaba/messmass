// scripts/step6-data-corrections.ts
// WHAT: Executes the owner-approved Step 6 data corrections (step6_corrections_review.md):
//     - List 1 & 2: Additive `eventKind` across all projects, multi-organiser `roles`
//       (FIBA + MKOSZ on FIBA 3x3; MLSZ on Debreceni VSC x Diósgyőri VTK), and initial
//       `sponsorships` records for Szerencsejáték Zrt. and MOL.
//     - List 3: Non-destructive merge (`status: 'merged'`, `mergedIntoProjectId`) on the
//       5 approved duplicate match pairs. Zero documents deleted.
//     - List 4: Register the 13 missing Mr Vegas Fanzone / Grand Slam variables in
//       `variables_metadata`.
// SAFETY: Surgical `$set` / idempotent `$setOnInsert` upserts ONLY. Never calls
//     deleteMany, drop, or replaceOne. Always pair with preflight-audit.js --snapshot & --verify.
// USAGE:
//   npx tsx scripts/step6-data-corrections.ts --dry-run
//   npx tsx scripts/step6-data-corrections.ts --apply

import { MongoClient, ObjectId } from 'mongodb';
import { requireMessmassUri } from './lib/singleClusterConfig';
import { inferEventKind } from '../lib/sportStructure';

const FIBA_ORG_ID = new ObjectId('6af1c0000000000000000010');
const MKOSZ_ORG_ID = new ObjectId('6afd4d1727132886f7e7b49d');
const MLSZ_ORG_ID = new ObjectId('6af1c0000000000000000001');
const SZRT_ORG_ID = new ObjectId('6af1c2000000000000000001');
const MOL_ORG_ID = new ObjectId('6af1c2000000000000000002');
const DVSC_DVTK_EVENT_ID = '6b0f0650e8f4c6a464a88ffc';

const DUPLICATE_PAIRS: Array<{ keepId: string; duplicateId: string; label: string }> = [
  { keepId: '690b2b9072bc3c4df11c5967', duplicateId: '6914a72448b8ed28570800eb', label: '2025-11-08 ZTE x DVTK' },
  { keepId: '695d62fe6a65f54784f47309', duplicateId: '695d67cdb4f5daf28195376a', label: '2026-01-03 ZTE KK x NKA Pécs' },
  { keepId: '6af1d928b09e9a526e9d50df', duplicateId: '6af1d97594cc9dee2ecea7a5', label: '2026-01-10 NKA Pécs x Falco' },
  { keepId: '69afdd9bff7cc6a524f671bd', duplicateId: '6a0480784c9eaeeda044c3f9', label: '2026-03-13 DVTK x Kazincbarcika' },
  { keepId: '69ca44852ec2fc2c7d7d9197', duplicateId: '6a059115a949c67fb71adb28', label: '2026-04-05 DVTK x Puskás Akadémia' },
];

const MR_VEGAS_VARIABLES: Array<{ name: string; label: string; type: 'count' | 'currency' }> = [
  { name: 'fanzoneConsentAnswered', label: 'Fanzone Consent Answered', type: 'count' },
  { name: 'fanzonePhones', label: 'Fanzone Phone Numbers Collected', type: 'count' },
  { name: 'fanzoneCountries', label: 'Fanzone Countries Represented', type: 'count' },
  { name: 'fanzoneCountryGB', label: 'Fanzone Players — United Kingdom', type: 'count' },
  { name: 'fanzoneCountryUS', label: 'Fanzone Players — United States', type: 'count' },
  { name: 'fanzoneCountryIE', label: 'Fanzone Players — Ireland', type: 'count' },
  { name: 'fanzoneCountryFR', label: 'Fanzone Players — France', type: 'count' },
  { name: 'fanzoneCountryDE', label: 'Fanzone Players — Germany', type: 'count' },
  { name: 'fanzoneCountryOther', label: 'Fanzone Players — Other Countries', type: 'count' },
  { name: 'grandSlamVisitors', label: 'Grand Slam Event Visitors', type: 'count' },
  { name: 'grandSlamSessions', label: 'Grand Slam Sessions', type: 'count' },
  { name: 'grandSlamPrizeFundGbp', label: 'Grand Slam Prize Fund (GBP)', type: 'currency' },
  { name: 'grandSlamEconomicImpactGbp', label: 'Grand Slam Local Economic Impact (GBP)', type: 'currency' },
];

async function main() {
  const apply = process.argv.includes('--apply');
  const uri = requireMessmassUri();
  const dbName = process.env.MONGODB_DB || 'messmass';
  const now = new Date().toISOString();

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);
    const projectsCol = db.collection('projects');
    const varsCol = db.collection('variables_metadata');
    const sponsorshipsCol = db.collection('sponsorships');

    console.log(`[step6] Mode: ${apply ? 'APPLY (LIVE WRITE)' : 'DRY-RUN (READ-ONLY)'} | db=${dbName}`);

    // 1. Backfill eventKind + multi-organiser roles (surgical $set only)
    const projects = await projectsCol
      .find({}, { projection: { _id: 1, eventName: 1, eventKind: 1, isSyntheticRollup: 1, competitionType: 1, roles: 1 } })
      .toArray();

    let kindUpdates = 0;
    let roleUpdates = 0;

    for (const p of projects) {
      const inferredKind = inferEventKind(p as any);
      const setDoc: Record<string, unknown> = {};

      if (p.eventKind !== inferredKind) {
        setDoc.eventKind = inferredKind;
        kindUpdates++;
      }

      const idStr = String(p._id);
      const name = String(p.eventName || '');
      if (!Array.isArray(p.roles) || p.roles.length === 0) {
        if (/fiba\s*3x3/i.test(name)) {
          setDoc.roles = [
            { organizationId: FIBA_ORG_ID, role: 'owner', source: 'step6-backfill' },
            { organizationId: MKOSZ_ORG_ID, role: 'co_organiser', officialLabel: 'Host', source: 'step6-backfill' },
          ];
          roleUpdates++;
        } else if (idStr === DVSC_DVTK_EVENT_ID) {
          setDoc.roles = [
            { organizationId: MLSZ_ORG_ID, role: 'organiser', source: 'step6-backfill' },
          ];
          roleUpdates++;
        }
      }

      if (apply && Object.keys(setDoc).length > 0) {
        await projectsCol.updateOne({ _id: p._id }, { $set: setDoc });
      }
    }
    console.log(`[step6] List 1 & 2: eventKind updates=${kindUpdates}, multi-organiser role updates=${roleUpdates}`);

    // 2. Seed initial additive sponsorships records (idempotent upsert)
    const initialSponsorships = [
      {
        key: 'szrt-tippmix-initial',
        sponsorOrganizationId: SZRT_ORG_ID,
        brandName: 'Tippmix',
        type: 'sponsorship',
        targetType: 'campaign',
        scope: 'Initial portfolio coverage from existing tags and organization assignments (unconfirmed by contract)',
        campaignTags: ['tippmixreport2026'],
        source: 'step6-initial-fill',
        confirmed: false,
      },
      {
        key: 'mol-sports-initial',
        sponsorOrganizationId: MOL_ORG_ID,
        brandName: 'MOL',
        type: 'sponsorship',
        targetType: 'campaign',
        scope: 'Initial portfolio coverage from existing tags and organization assignments (unconfirmed by contract)',
        campaignTags: ['mol'],
        source: 'step6-initial-fill',
        confirmed: false,
      },
    ];
    for (const sp of initialSponsorships) {
      if (apply) {
        await sponsorshipsCol.updateOne(
          { key: sp.key },
          { $setOnInsert: { ...sp, createdAt: now, updatedAt: now } },
          { upsert: true }
        );
      }
    }
    console.log(`[step6] List 2 sponsorships: ${initialSponsorships.length} initial records ${apply ? 'upserted' : 'planned'}`);

    // 3. Non-destructive merge of the 5 approved duplicate match pairs
    let mergedCount = 0;
    for (const pair of DUPLICATE_PAIRS) {
      const dupOid = new ObjectId(pair.duplicateId);
      const keepOid = new ObjectId(pair.keepId);
      const exists = await projectsCol.findOne({ _id: dupOid }, { projection: { _id: 1, status: 1 } });
      if (exists && exists.status !== 'merged') {
        mergedCount++;
        if (apply) {
          await projectsCol.updateOne(
            { _id: dupOid },
            {
              $set: {
                status: 'merged',
                mergedIntoProjectId: keepOid,
                mergedAt: now,
              },
            }
          );
        }
      }
    }
    console.log(`[step6] List 3 duplicates: ${mergedCount}/${DUPLICATE_PAIRS.length} marked status='merged'`);

    // 4. Register the 13 missing Mr Vegas Fanzone / Grand Slam variables
    let varsAdded = 0;
    for (const v of MR_VEGAS_VARIABLES) {
      const exists = await varsCol.findOne({ name: v.name }, { projection: { _id: 1 } });
      if (!exists) {
        varsAdded++;
        if (apply) {
          await varsCol.updateOne(
            { name: v.name },
            {
              $setOnInsert: {
                name: v.name,
                alias: v.name,
                label: v.label,
                type: v.type,
                category: 'Client Campaign',
                source: 'manual',
                isSystem: false,
                createdAt: now,
                updatedAt: now,
              },
            },
            { upsert: true }
          );
        }
      }
    }
    console.log(`[step6] List 4 variables_metadata: ${varsAdded}/${MR_VEGAS_VARIABLES.length} missing variables ${apply ? 'registered' : 'to register'}`);
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error('[step6] Failed:', err);
  process.exit(1);
});
