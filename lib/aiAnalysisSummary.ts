import { ObjectId } from 'mongodb';
import { getDb } from './fanmassIntegration';
import { generationsFromAges, rebuildFanmassPhotoEventSummary } from './fanmassPhotoAnalyses';
import { driveSummaryPipeline, readDriveSummary } from './hashtagReport/measured';
import config from './config';
import { uploadPhotoFindings } from './uploadPhotoFindings';
import { accessoriesWithUnknown, withUnknown } from './peopleBreakdown';

/** A Messmass-derived event roll-up over durable single-photo result rows. */
export interface AiAnalysisSummaryDoc {
  eventId: string;
  batchId: 'camera-photo-results';
  sourceType: 'camera_photo_pipeline';
  contractVersion: 'messmass.camera-photo-results.v1';
  receivedAt: string;
  summary: Record<string, unknown>;
  cameraEvent?: {
    eventId: string | null;
    mongoId: string | null;
    analysisUrl: string | null;
  };
}

export async function getAnalysisSummary(rawEventId: string): Promise<AiAnalysisSummaryDoc | null> {
  const eventId = String(rawEventId || '').trim();
  if (!ObjectId.isValid(eventId)) {
    throw Object.assign(new Error('Invalid event id.'), { status: 422, code: 'INVALID_EVENT_ID' });
  }
  const db = await getDb();
  let doc = await db.collection('ai_analysis_summaries').findOne(
    {
      eventId,
      sourceType: 'camera_photo_pipeline',
      contractVersion: 'messmass.camera-photo-results.v1',
    },
    { projection: { _id: 0 } },
  );

  // If no summary doc exists yet (or it says 0 photos) while completed photo rows exist, rebuild on demand
  const currentReceived = Number((doc?.summary as Record<string, unknown> | undefined)?.photoResultsReceived ?? 0);
  const photoColl = db.collection('fanmass_camera_photo_analyses');
  if ((!doc || currentReceived === 0) && typeof photoColl.countDocuments === 'function') {
    const rawCount = await photoColl.countDocuments({
      eventId,
      tombstone: { $ne: true },
      status: 'completed',
    });
    if (rawCount > 0) {
      try {
        await rebuildFanmassPhotoEventSummary(eventId, { allowMissingProject: true });
      } catch (error) {
        // Another rebuild is running: read what it leaves, never fail the page (audit CS-024)
        if ((error as { code?: string })?.code !== 'SUMMARY_REBUILD_BUSY') throw error;
      }
      doc = await db.collection('ai_analysis_summaries').findOne(
        {
          eventId,
          sourceType: 'camera_photo_pipeline',
          contractVersion: 'messmass.camera-photo-results.v1',
        },
        { projection: { _id: 0 } },
      );
    }
  }

  // Also check if this event has placed Drive photos in fanmass_event_drive_photos
  const driveColl = db.collection('fanmass_event_drive_photos');
  const [driveFacet] = typeof driveColl.aggregate === 'function'
    ? await driveColl.aggregate(driveSummaryPipeline({ eventId })).toArray()
    : [];
  const { drive } = readDriveSummary(driveFacet);

  if (!doc && drive.photos === 0) return null;

  // Merge drive photo analytics into the summary when drive photos exist for this event
  let combinedSummary: Record<string, unknown> = doc?.summary
    ? { ...(doc.summary as Record<string, unknown>) }
    : {
        contractVersion: 'messmass.camera-photo-results.v1',
        messmassEventId: eventId,
        lastAnalyzedAt: null,
        photoResultsReceived: 0,
        optInPhotos: 0,
        personBoxes: 0,
        faceBoxes: 0,
        peopleCounts: { measured: 0 },
        genderProjection: {},
        ageProjection: {},
        emotionProjection: {},
        accessoryProjection: {},
        merchandiseCounts: {},
        fansWithMerch: 0,
        brandMentions: [],
        clubMentions: [],
        brandAppearanceTypes: {},
        moderationPhotosReviewed: 0,
        moderationFlaggedPhotos: 0,
        moderationSeverityCounts: {},
        prohibitedContentCounts: {},
      };

  // Photos = safe + flagged + not checked: the Camera results and every drive photo of the event
  const cameraReceived = Number((combinedSummary.photoResultsReceived as number | undefined) ?? 0);

  if (drive.photos > 0) {
    const addCounts = (a: unknown, b: Record<string, number>): Record<string, number> => {
      const out: Record<string, number> = { ...((a && typeof a === 'object' ? (a as Record<string, number>) : {})) };
      for (const [k, v] of Object.entries(b || {})) {
        if (typeof v === 'number' && v > 0) out[k] = (out[k] || 0) + v;
      }
      return out;
    };
    const mergeMentions = (
      a: unknown,
      b: Array<{ name: string; count: number }>,
    ): Array<{ name: string; count: number }> => {
      const map = new Map<string, { name: string; count: number }>();
      for (const item of Array.isArray(a) ? a : []) {
        if (item && typeof item.name === 'string' && typeof item.count === 'number' && item.count > 0) {
          map.set(item.name.toLowerCase(), { name: item.name, count: item.count });
        }
      }
      for (const item of b || []) {
        if (item.name && item.count > 0) {
          const key = item.name.toLowerCase();
          const prev = map.get(key);
          if (prev) prev.count += item.count;
          else map.set(key, { name: item.name, count: item.count });
        }
      }
      return [...map.values()].sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
    };

    const prevPeople = Number(((combinedSummary.peopleCounts as Record<string, unknown> | undefined)?.measured) ?? 0);
    const details = await uploadPhotoFindings(db, eventId);
    const driveAgeHistogram = drive.ages && Object.keys(drive.ages).length > 0 ? drive.ages : {};
    const hasExactDriveAges = Object.keys(driveAgeHistogram).length > 0;
    const driveAgeProjection = hasExactDriveAges
      ? addCounts(generationsFromAges(driveAgeHistogram), drive.legacyAgeGroups ?? {})
      : drive.ageGroups;

    combinedSummary = {
      ...combinedSummary,
      photoResultsReceived: Number(combinedSummary.photoResultsReceived ?? 0) + drive.analysed,
      optInPhotos: Number(combinedSummary.optInPhotos ?? 0) + drive.withOptIn,
      peopleCounts: { measured: prevPeople + drive.people },
      genderProjection: addCounts(combinedSummary.genderProjection, drive.genders),
      ageProjection: addCounts(combinedSummary.ageProjection, driveAgeProjection),
      ...(hasExactDriveAges ? { ageHistogram: addCounts(combinedSummary.ageHistogram, driveAgeHistogram) } : {}),
      personBoxes: Number(combinedSummary.personBoxes ?? 0) + details.personBoxes,
      faceBoxes: Number(combinedSummary.faceBoxes ?? 0) + details.faceBoxes,
      accessoryProjection: addCounts(addCounts(combinedSummary.accessoryProjection, details.accessories), drive.accessories ?? {}),
      smileProjection: addCounts(combinedSummary.smileProjection, drive.smiling ?? {}),
      moderationPhotosReviewed: Number(combinedSummary.moderationPhotosReviewed ?? 0) + details.reviewed + (drive.safety?.checked ?? 0),
      moderationFlaggedPhotos: Number(combinedSummary.moderationFlaggedPhotos ?? 0) + details.flagged + (drive.safety?.flagged ?? 0),
      moderationSeverityCounts: addCounts(combinedSummary.moderationSeverityCounts, details.severity),
      prohibitedContentCounts: addCounts(addCounts(combinedSummary.prohibitedContentCounts, details.flags), { nudity: drive.safety?.nudity ?? 0 }),
      uploadGroupSizes: details.groupSizes,
      uploadFashionCandidates: details.candidates,
      uploadSportsCandidates: details.sportsCandidates,
      uploadReferenceMarks: details.referenceMarks,
      uploadCountryMarks: details.countryMarks,
      merchandiseCounts: addCounts(combinedSummary.merchandiseCounts, drive.merchandiseCounts ?? {}),
      fansWithMerch: Number(combinedSummary.fansWithMerch ?? 0) + Number(drive.fansWithMerch ?? 0),
      brandAppearanceTypes: addCounts(combinedSummary.brandAppearanceTypes, drive.brandAppearanceTypes ?? {}),
      emotionProjection: addCounts(combinedSummary.emotionProjection, drive.emotions),
      brandMentions: mergeMentions(combinedSummary.brandMentions, drive.brands),
      clubMentions: mergeMentions(combinedSummary.clubMentions, drive.clubs),
    };
  }

  // Every people breakdown of the event, both sources together, adds up to its people (lib/peopleBreakdown.ts)
  const people = Number((combinedSummary.peopleCounts as Record<string, unknown> | undefined)?.measured ?? 0);
  const counts = (key: string) => (combinedSummary[key] ?? {}) as Record<string, number>;
  const existingCohorts =
    combinedSummary.cohorts && typeof combinedSummary.cohorts === 'object' && !Array.isArray(combinedSummary.cohorts)
      ? (combinedSummary.cohorts as Record<string, Record<string, unknown>>)
      : null;

  const normalizedApproved: Record<string, unknown> = {
    ...combinedSummary,
    moderationPhotosUnchecked: Math.max(0, cameraReceived + drive.photos - Number(combinedSummary.moderationPhotosReviewed ?? 0)),
    genderProjection: withUnknown(counts('genderProjection'), people),
    ageProjection: withUnknown(counts('ageProjection'), people),
    emotionProjection: withUnknown(counts('emotionProjection'), people),
    smileProjection: withUnknown(counts('smileProjection'), people),
    accessoryProjection: accessoriesWithUnknown(counts('accessoryProjection'), people),
  };
  delete normalizedApproved.cohorts;
  delete normalizedApproved.brandSafety;

  const rejectedCohort: Record<string, unknown> = existingCohorts?.rejected
    ? { ...existingCohorts.rejected }
    : {
        photoResultsReceived: 0,
        peopleCounts: { measured: 0 },
        genderProjection: {},
        ageProjection: {},
        emotionProjection: {},
        smileProjection: {},
        accessoryProjection: {},
        merchandiseCounts: {},
        fansWithMerch: 0,
        brandMentions: [],
        clubMentions: [],
        moderationPhotosReviewed: 0,
        moderationFlaggedPhotos: 0,
        prohibitedContentCounts: {},
      };

  const rejPeople = Number(((rejectedCohort.peopleCounts as Record<string, unknown> | undefined)?.measured) ?? 0);
  const rejCounts = (key: string) => (rejectedCohort[key] ?? {}) as Record<string, number>;
  const normalizedRejected: Record<string, unknown> = {
    ...rejectedCohort,
    genderProjection: withUnknown(rejCounts('genderProjection'), rejPeople),
    ageProjection: withUnknown(rejCounts('ageProjection'), rejPeople),
    emotionProjection: withUnknown(rejCounts('emotionProjection'), rejPeople),
    smileProjection: withUnknown(rejCounts('smileProjection'), rejPeople),
    accessoryProjection: accessoriesWithUnknown(rejCounts('accessoryProjection'), rejPeople),
  };

  // Build `all` cohort as Approved (incl. Drive) + Rejected
  const sumMaps = (a: unknown, b: unknown): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const src of [a, b]) {
      if (!src || typeof src !== 'object' || Array.isArray(src)) continue;
      for (const [k, v] of Object.entries(src as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = (out[k] || 0) + v;
      }
    }
    return out;
  };
  const sumNamed = (a: unknown, b: unknown): Array<{ name: string; count: number }> => {
    const map = new Map<string, { name: string; count: number }>();
    for (const list of [a, b]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const row = item as Record<string, unknown>;
        const name = typeof row.name === 'string' ? row.name : '';
        const count = typeof row.count === 'number' ? row.count : 0;
        if (!name || count <= 0) continue;
        const key = name.toLowerCase();
        const prev = map.get(key);
        if (prev) prev.count += count;
        else map.set(key, { name, count });
      }
    }
    return [...map.values()].sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
  };

  const allPeople = people + rejPeople;
  const normalizedAll: Record<string, unknown> = {
    ...normalizedApproved,
    photoResultsReceived: Number(normalizedApproved.photoResultsReceived ?? 0) + Number(normalizedRejected.photoResultsReceived ?? 0),
    peopleCounts: { measured: allPeople },
    genderProjection: withUnknown(sumMaps(normalizedApproved.genderProjection, normalizedRejected.genderProjection), allPeople),
    ageProjection: withUnknown(sumMaps(normalizedApproved.ageProjection, normalizedRejected.ageProjection), allPeople),
    ageHistogram: sumMaps(normalizedApproved.ageHistogram, normalizedRejected.ageHistogram),
    sceneContext: sumMaps(normalizedApproved.sceneContext, normalizedRejected.sceneContext),
    emotionProjection: withUnknown(sumMaps(normalizedApproved.emotionProjection, normalizedRejected.emotionProjection), allPeople),
    smileProjection: withUnknown(sumMaps(normalizedApproved.smileProjection, normalizedRejected.smileProjection), allPeople),
    accessoryProjection: accessoriesWithUnknown(sumMaps(normalizedApproved.accessoryProjection, normalizedRejected.accessoryProjection), allPeople),
    merchandiseCounts: sumMaps(normalizedApproved.merchandiseCounts, normalizedRejected.merchandiseCounts),
    fansWithMerch: Number(normalizedApproved.fansWithMerch ?? 0) + Number(normalizedRejected.fansWithMerch ?? 0),
    brandMentions: sumNamed(normalizedApproved.brandMentions, normalizedRejected.brandMentions),
    clubMentions: sumNamed(normalizedApproved.clubMentions, normalizedRejected.clubMentions),
    moderationPhotosReviewed: Number(normalizedApproved.moderationPhotosReviewed ?? 0) + Number(normalizedRejected.moderationPhotosReviewed ?? 0),
    moderationFlaggedPhotos: Number(normalizedApproved.moderationFlaggedPhotos ?? 0) + Number(normalizedRejected.moderationFlaggedPhotos ?? 0),
    prohibitedContentCounts: sumMaps(normalizedApproved.prohibitedContentCounts, normalizedRejected.prohibitedContentCounts),
  };

  const defaultBrandSafety = {
    totalAnalysed: Number(normalizedAll.photoResultsReceived ?? 0),
    approvedPhotos: Number(normalizedApproved.photoResultsReceived ?? 0),
    rejectedPhotos: Number(normalizedRejected.photoResultsReceived ?? 0),
    publishedSafePhotos: Math.max(0, Number(normalizedApproved.photoResultsReceived ?? 0) - Number(normalizedApproved.moderationFlaggedPhotos ?? 0)),
    publishedFlaggedPhotos: Number(normalizedApproved.moderationFlaggedPhotos ?? 0),
    publishedSafetyPct:
      Number(normalizedApproved.photoResultsReceived ?? 0) > 0
        ? Math.round((Math.max(0, Number(normalizedApproved.photoResultsReceived ?? 0) - Number(normalizedApproved.moderationFlaggedPhotos ?? 0)) / Number(normalizedApproved.photoResultsReceived ?? 0)) * 1000) / 10
        : 100,
    reputationThreatsIntercepted: 0,
    reputationThreatsTotal: Number(normalizedApproved.moderationFlaggedPhotos ?? 0),
    threatInterceptionPct: null,
    riskTiers: { critical: 0, commercial: 0, quality: 0 },
    reasonCounts: {},
    brandProtection: [],
    clubProtection: [],
    competitorIntercepts: { photos: 0, brands: [] },
  };

  combinedSummary = {
    ...normalizedApproved,
    cohorts: {
      approved: normalizedApproved,
      rejected: normalizedRejected,
      all: normalizedAll,
    },
    brandSafety: combinedSummary.brandSafety ?? defaultBrandSafety,
  };

  const project = await db.collection('projects').findOne(
    { _id: new ObjectId(eventId) },
    { projection: { externalRefs: 1 } },
  );
  const externalRefs = (project?.externalRefs as Record<string, unknown> | undefined) || {};
  const camera = (externalRefs.camera as Record<string, unknown> | undefined) || {};
  const cameraEventId = typeof camera.eventId === 'string' ? camera.eventId : null;
  const cameraMongoId = typeof camera.mongoId === 'string' ? camera.mongoId : null;
  const target = cameraMongoId || cameraEventId;
  const baseUrl = (config.cameraBaseUrl || 'https://camera.messmass.com').replace(/\/$/, '');
  const analysisUrl = target ? `${baseUrl}/admin/events/${target}/analysis` : null;

  return {
    eventId,
    batchId: 'camera-photo-results',
    sourceType: 'camera_photo_pipeline',
    contractVersion: 'messmass.camera-photo-results.v1',
    receivedAt: typeof doc?.receivedAt === 'string' ? doc.receivedAt : new Date().toISOString(),
    summary: combinedSummary,
    cameraEvent: {
      eventId: cameraEventId,
      mongoId: cameraMongoId,
      analysisUrl,
    },
  };
}
