import { uploadPersonBoxes, uploadFaceBoxes } from './uploadPhotoFindings';
import { ObjectId } from 'mongodb';
import { getDb } from './fanmassIntegration';
import { withoutDriveDuplicates } from './hashtagReport/measured';

export interface AiPartnerSummary {
  id: string;
  name: string;
  emoji?: string;
  viewSlug?: string;
  eventCount?: number;
}

export interface AiOrganizationSummary {
  id: string;
  name: string;
  slug?: string;
}

export interface SzrtCampaignProgressSummary {
  status: string;
  processedCount: number;
  totalImages: number;
  peopleDetected: number;
  provenBrands: number;
  provenClubs: number;
  drivePhotosPlaced: number;
  eventsWithDrivePhotos: number;
  updatedAt: string | null;
}

export interface AiPhotoEventRow {
  eventId: string;
  eventName: string;
  eventDate: string | null;
  viewSlug: string | null;
  partners: AiPartnerSummary[];
  organization: AiOrganizationSummary | null;
  previewUrls: string[];
  sources?: string[];
  photoResultsReceived: number;
  drivePhotosPlaced?: number;
  peopleDetections: number;
  personBoxes: number;
  faceBoxes: number;
  brandAppearances: number;
  clubAppearances: number;
  merchandiseDetections: number;
  moderationPhotosReviewed: number;
  moderationFlaggedPhotos: number;
  lastAnalyzedAt: string | null;
  /** Photo-zip uploads of this event that Fanmass has not finished (owner 2026-12-03: list events still analysing). */
  analysisInProgress?: { photos: number; analysed: number; uploading: number };
}

export interface FanmassWorkerStatusSummary {
  status: string;
  currentPhase: string | null;
  readerVersion: number;
  deployedSha: string | null;
  cameraRereadLeft: number | null;
  vegasLeft: number | null;
  uploadsLeft: number;
  cameraQueueWaiting: number;
  folderLeft: number | null;
  notReadable: number;
  activeJobs: number;
  reanalysisEventsCount: number;
  completedSinceStart: number;
  lastPhoto: string | null;
  lastPhotoAt: string | null;
  updatedAt: string | null;
}

export interface AiPhotoAnalyticsTotals {
  eventsWithResults: number;
  photoResultsReceived: number;
  peopleDetections: number;
  personBoxes: number;
  faceBoxes: number;
  brandAppearances: number;
  clubAppearances: number;
  merchandiseDetections: number;
  moderationPhotosReviewed: number;
  moderationFlaggedPhotos: number;
}

/**
 * The Camera photo results that put an event on this page. The local-library results (source local_storage) are the
 * drive photos again and their eventId is the retired 2026-11-22 placement, which was not evidence (owner decision 689,
 * 2026-12-05): they never decide an event. Library photos reach events only as drive photos (fanmass_event_drive_photos),
 * placed by Fanmass from what it read in them. null = no Camera results at all (the local library view).
 */
export function aiPhotoEventMatch(source?: string): Record<string, unknown> | null {
  if (source === 'local_storage') return null;
  const match = withoutDriveDuplicates({ status: 'completed', tombstone: { $ne: true } });
  return source === 'camera' ? { ...match, source: { $in: ['camera', null] } } : match;
}

function finiteNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/**
 * Read only completed, non-tombstoned photo results. These are facts about
 * results Messmass received, not a claim that every eligible Camera photo has
 * been processed. Camera owns that denominator and event completion status.
 */
export async function getAiPhotoEvents(limit = 500, source?: string, onlyEvents?: ObjectId[]): Promise<{
  events: AiPhotoEventRow[];
  total: number;
  totals: AiPhotoAnalyticsTotals;
  sourceCounts: { all: number; camera: number; local_storage: number };
  partners: AiPartnerSummary[];
  organizations: AiOrganizationSummary[];
  szrtProgress: SzrtCampaignProgressSummary | null;
  workerStatus: FanmassWorkerStatusSummary | null;
}> {
  const db = await getDb();
  const toNumber = (input: unknown) => ({
    $convert: { input, to: 'double', onError: 0, onNull: 0 },
  });
  const safeArray = (input: string) => ({ $cond: [{ $isArray: input }, input, []] });
  const sumNamedCounts = (input: string) => ({
    $reduce: {
      input: safeArray(input),
      initialValue: 0,
      in: { $add: ['$$value', toNumber('$$this.count')] },
    },
  });
  const merchandiseObject = {
    $cond: [
      { $eq: [{ $type: '$summary.merchandiseCounts' }, 'object'] },
      '$summary.merchandiseCounts',
      {},
    ],
  };
  const sumItemCounts = (counts: typeof merchandiseObject) => ({
    $reduce: {
      input: { $objectToArray: counts },
      initialValue: 0,
      in: { $add: ['$$value', toNumber('$$this.v')] },
    },
  });
  const driveItemCounts = { $cond: [
    { $eq: [{ $type: '$analysis.merchandiseCounts' }, 'object'] }, '$analysis.merchandiseCounts', {},
  ] };
  const onlyIds = onlyEvents?.map(String);
  const ofEvents = onlyEvents && onlyIds ? { eventId: { $in: [...onlyIds, ...onlyEvents] } } : {};
  const matchFilter = aiPhotoEventMatch(source);

  const [grouped, sourceAggregation, driveByEventRows, szrtDoc, unfinishedUploads] = await Promise.all([
    db.collection('fanmass_camera_photo_analyses').aggregate<{
      _id: string;
      sources: string[];
      photoResultsReceived: number;
      peopleDetections: number;
      personBoxes: number;
      faceBoxes: number;
      brandAppearances: number;
      clubAppearances: number;
      merchandiseDetections: number;
      moderationPhotosReviewed: number;
      moderationFlaggedPhotos: number;
      lastAnalyzedAt: string | null;
    }>([
      { $match: matchFilter ? { ...matchFilter, ...ofEvents } : { _id: { $exists: false } } },   // null: no Camera results
      {
        $group: {
          _id: { $toString: '$eventId' },
          sources: { $addToSet: { $ifNull: ['$source', 'camera'] } },
          photoResultsReceived: { $sum: 1 },
          peopleDetections: { $sum: toNumber('$summary.peopleCounts.measured') },
          personBoxes: { $sum: { $size: safeArray('$boxes.people') } },
          faceBoxes: { $sum: { $size: safeArray('$boxes.faces') } },
          brandAppearances: { $sum: sumNamedCounts('$summary.brandMentions') },
          clubAppearances: { $sum: sumNamedCounts('$summary.clubMentions') },
          merchandiseDetections: { $sum: sumItemCounts(merchandiseObject) },
          moderationPhotosReviewed: { $sum: { $cond: [{ $eq: ['$summary.moderation.status', 'completed'] }, 1, 0] } },
          moderationFlaggedPhotos: { $sum: { $cond: [{ $and: [
            { $eq: ['$summary.moderation.status', 'completed'] },
            { $eq: ['$summary.moderation.flagged', true] },
          ] }, 1, 0] } },
          lastAnalyzedAt: { $max: '$analyzedAt' },
        },
      },
    ]).toArray(),
    db.collection('fanmass_camera_photo_analyses').aggregate<{
      _id: string | null;
      count: number;
    }>([
      { $match: { ...ofEvents, status: 'completed', tombstone: { $ne: true } } },
      { $group: { _id: '$source', count: { $sum: 1 } } },
    ]).toArray(),
    db.collection('fanmass_event_drive_photos')
      .aggregate<{
        _id: string;
        count: number;
        people: number;
        brandAppearances: number;
        clubAppearances: number;
        merchandiseDetections: number; personBoxes: number; faceBoxes: number; safetyChecked: number; safetyFlagged: number;
        updatedAt: string | null;
      }>([
        { $match: { eventId: { $type: 'string', $ne: '', ...(onlyIds && { $in: onlyIds }) } } },
        {
          $group: {
            _id: '$eventId',
            count: { $sum: 1 },
            people: { $sum: toNumber('$analysis.people') },
            brandAppearances: { $sum: { $size: safeArray('$analysis.brands') } },
            clubAppearances: { $sum: { $size: safeArray('$analysis.clubs') } },
            merchandiseDetections: { $sum: sumItemCounts(driveItemCounts) },
            personBoxes: { $sum: uploadPersonBoxes }, faceBoxes: { $sum: uploadFaceBoxes },
            safetyChecked: { $sum: toNumber('$analysis.safety.checked') },
            safetyFlagged: { $sum: toNumber('$analysis.safety.flagged') },
            updatedAt: { $max: '$receivedAt' },
          },
        },
      ])
      .toArray(),
    onlyEvents ? null : db.collection('szrt_vision_progress').findOne({ _id: 'szrt_progress' as any }),
    // Uploads still arriving, waiting for Fanmass or being analysed (lib/photoUploads.ts); cancelled and failed are done.
    db.collection('photo_uploads')
      .find(
        { status: { $in: ['uploading', 'ready', 'transferred'] }, 'fanmass.status': { $ne: 'done' } },
        { projection: { projectId: 1, status: 1, 'fanmass.photoCount': 1, 'fanmass.analysedCount': 1, updatedAt: 1 } },
      )
      .limit(2000)
      .toArray(),
  ]);

  const inProgressByEvent = new Map<string, { photos: number; analysed: number; uploading: number; updatedAt: string | null }>();
  for (const upload of unfinishedUploads as any[]) {
    const eid = String(upload.projectId || '');
    if (!ObjectId.isValid(eid) || (onlyIds && !onlyIds.includes(eid))) continue;
    const entry = inProgressByEvent.get(eid) ?? { photos: 0, analysed: 0, uploading: 0, updatedAt: null };
    entry.photos += finiteNumber(upload.fanmass?.photoCount);
    entry.analysed += finiteNumber(upload.fanmass?.analysedCount);
    if (upload.status === 'uploading' || upload.status === 'ready') entry.uploading += 1;
    const at = typeof upload.updatedAt === 'string' ? upload.updatedAt : null;
    if (at && (!entry.updatedAt || at > entry.updatedAt)) entry.updatedAt = at;
    inProgressByEvent.set(eid, entry);
  }

  let cameraCount = 0;
  let localStorageCount = 0;
  for (const row of sourceAggregation) {
    if (row._id === 'local_storage') {
      localStorageCount += finiteNumber(row.count);
    } else {
      cameraCount += finiteNumber(row.count);
    }
  }

  const driveCountByEvent = new Map<string, { count: number; people: number; brandAppearances: number; clubAppearances: number; merchandiseDetections: number; personBoxes: number; faceBoxes: number; safetyChecked: number; safetyFlagged: number; updatedAt: string | null }>();
  let totalDrivePlaced = 0;
  for (const row of driveByEventRows) {
    const c = finiteNumber(row.count);
    totalDrivePlaced += c;
    driveCountByEvent.set(String(row._id), {
      count: c,
      people: finiteNumber(row.people),
      brandAppearances: finiteNumber(row.brandAppearances),
      clubAppearances: finiteNumber(row.clubAppearances),
      merchandiseDetections: finiteNumber(row.merchandiseDetections),
      personBoxes: finiteNumber(row.personBoxes), faceBoxes: finiteNumber(row.faceBoxes),
      safetyChecked: finiteNumber(row.safetyChecked), safetyFlagged: finiteNumber(row.safetyFlagged),
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
    });
  }

  // Merge drive-only events into grouped when source !== 'camera'
  const groupedById = new Map(grouped.map((r) => [String(r._id), r]));
  if (source !== 'camera') {
    for (const [eid, dInfo] of driveCountByEvent.entries()) {
      if (!groupedById.has(eid)) {
        const synthRow = {
          _id: eid,
          sources: ['local_storage'],
          photoResultsReceived: 0,
          peopleDetections: dInfo.people,
          personBoxes: dInfo.personBoxes,
          faceBoxes: dInfo.faceBoxes,
          brandAppearances: dInfo.brandAppearances,
          clubAppearances: dInfo.clubAppearances,
          merchandiseDetections: dInfo.merchandiseDetections,
          moderationPhotosReviewed: dInfo.safetyChecked,
          moderationFlaggedPhotos: dInfo.safetyFlagged,
          lastAnalyzedAt: dInfo.updatedAt,
        };
        grouped.push(synthRow);
        groupedById.set(eid, synthRow);
      } else {
        const row = groupedById.get(eid)!;
        row.peopleDetections += dInfo.people;
        row.personBoxes += dInfo.personBoxes;
        row.faceBoxes += dInfo.faceBoxes;
        row.brandAppearances += dInfo.brandAppearances;
        row.clubAppearances += dInfo.clubAppearances;
        row.merchandiseDetections += dInfo.merchandiseDetections;
        row.moderationPhotosReviewed += dInfo.safetyChecked;
        row.moderationFlaggedPhotos += dInfo.safetyFlagged;
      }
    }
  }

  // Events whose upload is still being analysed are listed too, even before their first result arrives.
  if (source !== 'camera') {
    for (const [eid, progress] of inProgressByEvent.entries()) {
      if (groupedById.has(eid)) continue;
      const synthRow = {
        _id: eid,
        sources: ['upload'],
        photoResultsReceived: 0,
        peopleDetections: 0,
        personBoxes: 0,
        faceBoxes: 0,
        brandAppearances: 0,
        clubAppearances: 0,
        merchandiseDetections: 0,
        moderationPhotosReviewed: 0,
        moderationFlaggedPhotos: 0,
        lastAnalyzedAt: progress.updatedAt,
      };
      grouped.push(synthRow);
      groupedById.set(eid, synthRow);
    }
  }

  const sourceCounts = {
    all: cameraCount + localStorageCount,
    camera: cameraCount,
    local_storage: localStorageCount,
  };

  const eventIds = grouped.map((row) => String(row._id)).filter(ObjectId.isValid).map((id) => new ObjectId(id));
  const projectDocs = eventIds.length
    ? await db.collection('projects').find(
      { _id: { $in: eventIds } },
      { projection: { eventName: 1, eventDate: 1, viewSlug: 1, slug: 1, partner1Id: 1, partner2Id: 1, organizationId: 1 } },
    ).toArray()
    : [];
  const projects = new Map(projectDocs.map((doc) => [String(doc._id), doc]));

  const partnerIdSet = new Set<string>();
  const orgIdSet = new Set<string>();
  for (const doc of projectDocs) {
    for (const rawPid of [doc.partner1Id, doc.partner2Id]) {
      const pid = rawPid ? String(rawPid) : '';
      if (ObjectId.isValid(pid)) partnerIdSet.add(pid);
    }
    const oid = doc.organizationId ? String(doc.organizationId) : '';
    if (ObjectId.isValid(oid)) orgIdSet.add(oid);
  }

  const evidenceOrigins = grouped.map((row) => `camera-${String(row._id)}`);
  const [partnerDocs, orgDocs, evidenceSamples, workerStatusDoc] = await Promise.all([
    partnerIdSet.size > 0
      ? db.collection('partners')
          .find({ _id: { $in: [...partnerIdSet].map((id) => new ObjectId(id)) } }, { projection: { name: 1, emoji: 1, viewSlug: 1, organizationId: 1 } })
          .toArray()
      : Promise.resolve([]),
    orgIdSet.size > 0
      ? db.collection('organizations')
          .find({ _id: { $in: [...orgIdSet].map((id) => new ObjectId(id)) } }, { projection: { name: 1, slug: 1, viewSlug: 1 } })
          .toArray()
      : Promise.resolve([]),
    evidenceOrigins.length > 0
      ? db.collection('fanmass_evidence')
          .find({ origin: { $in: evidenceOrigins }, 'review.status': { $nin: ['rejected', 'needs_investigation'] } }, { projection: { origin: 1, cropUrl: 1, photoUrl: 1 } })
          .limit(600)
          .toArray()
      : Promise.resolve([]),
    onlyEvents ? null : db.collection('szrt_vision_progress').findOne({ _id: 'fanmass_worker_status' as unknown as never }).catch(() => null),
  ]);

  const workerStatus: FanmassWorkerStatusSummary | null = workerStatusDoc
    ? {
        status: String(workerStatusDoc.status || 'running'),
        currentPhase: typeof workerStatusDoc.currentPhase === 'string' ? workerStatusDoc.currentPhase : null,
        readerVersion: finiteNumber(workerStatusDoc.readerVersion),
        deployedSha: typeof workerStatusDoc.deployedSha === 'string' ? workerStatusDoc.deployedSha : null,
        cameraRereadLeft: typeof workerStatusDoc.cameraRereadLeft === 'number' ? finiteNumber(workerStatusDoc.cameraRereadLeft) : null,
        vegasLeft: typeof workerStatusDoc.vegasLeft === 'number' ? finiteNumber(workerStatusDoc.vegasLeft) : null,
        uploadsLeft: finiteNumber(workerStatusDoc.uploadsLeft),
        cameraQueueWaiting: finiteNumber(workerStatusDoc.cameraQueueWaiting),
        folderLeft: typeof workerStatusDoc.folderLeft === 'number' ? finiteNumber(workerStatusDoc.folderLeft) : null,
        notReadable: finiteNumber(workerStatusDoc.notReadable),
        activeJobs: finiteNumber(workerStatusDoc.activeJobs),
        reanalysisEventsCount: finiteNumber(workerStatusDoc.reanalysisEventsCount),
        completedSinceStart: finiteNumber(workerStatusDoc.completedSinceStart),
        lastPhoto: typeof workerStatusDoc.lastPhoto === 'string' ? workerStatusDoc.lastPhoto : null,
        lastPhotoAt: typeof workerStatusDoc.lastPhotoAt === 'string' ? workerStatusDoc.lastPhotoAt : null,
        updatedAt: typeof workerStatusDoc.updatedAt === 'string' ? workerStatusDoc.updatedAt : null,
      }
    : null;

  const szrtProgress: SzrtCampaignProgressSummary | null = szrtDoc
    ? {
        status: String(szrtDoc.status || 'running'),
        processedCount: finiteNumber(szrtDoc.processedCount),
        totalImages: finiteNumber(szrtDoc.totalImages),
        peopleDetected: finiteNumber(szrtDoc.aggregates?.totalPeople),
        provenBrands: Array.isArray(szrtDoc.aggregates?.topBrands) ? szrtDoc.aggregates.topBrands.length : 0,
        provenClubs: Array.isArray(szrtDoc.aggregates?.topClubs) ? szrtDoc.aggregates.topClubs.length : 0,
        drivePhotosPlaced: totalDrivePlaced,
        eventsWithDrivePhotos: driveByEventRows.length,
        updatedAt: typeof szrtDoc.updatedAt === 'string' ? szrtDoc.updatedAt : typeof szrtDoc.lastUpdated === 'string' ? szrtDoc.lastUpdated : null,
      }
    : null;

  const partnersMap = new Map<string, AiPartnerSummary>(
    partnerDocs.map((p: any) => [
      String(p._id),
      { id: String(p._id), name: String(p.name || ''), emoji: p.emoji ? String(p.emoji) : undefined, viewSlug: p.viewSlug ? String(p.viewSlug) : undefined },
    ]),
  );
  const orgsMap = new Map<string, AiOrganizationSummary>(
    orgDocs.map((o: any) => [
      String(o._id),
      { id: String(o._id), name: String(o.name || ''), slug: o.slug ? String(o.slug) : o.viewSlug ? String(o.viewSlug) : undefined },
    ]),
  );
  const previewsByEvent = new Map<string, string[]>();
  for (const ev of evidenceSamples as any[]) {
    const originStr = String(ev.origin || '');
    const eid = originStr.startsWith('camera-') ? originStr.slice(7) : '';
    const url = String(ev.cropUrl || ev.photoUrl || '').trim();
    if (!eid || !url) continue;
    const list = previewsByEvent.get(eid) ?? [];
    if (list.length < 3 && !list.includes(url)) {
      list.push(url);
      previewsByEvent.set(eid, list);
    }
  }

  const partnerDirectoryMap = new Map<string, AiPartnerSummary>();

  const events = grouped.map((row): AiPhotoEventRow => {
    const eventId = String(row._id);
    const project = projects.get(eventId) as any;
    const eventPartners: AiPartnerSummary[] = [];
    for (const rawPid of [project?.partner1Id, project?.partner2Id]) {
      const pid = rawPid ? String(rawPid) : '';
      const p = partnersMap.get(pid);
      if (p && !eventPartners.some((ep) => ep.id === p.id)) {
        eventPartners.push(p);
        const dirEntry = partnerDirectoryMap.get(p.id) ?? { ...p, eventCount: 0 };
        dirEntry.eventCount = (dirEntry.eventCount ?? 0) + 1;
        partnerDirectoryMap.set(p.id, dirEntry);
      }
    }
    const oid = project?.organizationId ? String(project.organizationId) : '';
    const org = orgsMap.get(oid) ?? null;

    const driveInfo = driveCountByEvent.get(eventId);
    const rawLast = typeof row.lastAnalyzedAt === 'string' ? row.lastAnalyzedAt : null;
    const latestAt =
      driveInfo?.updatedAt && (!rawLast || driveInfo.updatedAt > rawLast)
        ? driveInfo.updatedAt
        : rawLast;

    return {
      eventId,
      eventName: String(project?.eventName || 'Unlinked Messmass event'),
      eventDate: project?.eventDate ? String(project.eventDate) : null,
      viewSlug: project?.viewSlug ? String(project.viewSlug) : project?.slug ? String(project.slug) : null,
      partners: eventPartners,
      organization: org,
      previewUrls: previewsByEvent.get(eventId) ?? [],
      sources: Array.isArray(row.sources) ? row.sources : undefined,
      photoResultsReceived: finiteNumber(row.photoResultsReceived),
      ...(driveInfo ? { drivePhotosPlaced: driveInfo.count } : {}),
      peopleDetections: finiteNumber(row.peopleDetections),
      personBoxes: finiteNumber(row.personBoxes),
      faceBoxes: finiteNumber(row.faceBoxes),
      brandAppearances: finiteNumber(row.brandAppearances),
      clubAppearances: finiteNumber(row.clubAppearances),
      merchandiseDetections: finiteNumber(row.merchandiseDetections),
      moderationPhotosReviewed: finiteNumber(row.moderationPhotosReviewed),
      moderationFlaggedPhotos: finiteNumber(row.moderationFlaggedPhotos),
      lastAnalyzedAt: latestAt,
      ...(inProgressByEvent.has(eventId)
        ? { analysisInProgress: (({ photos, analysed, uploading }) => ({ photos, analysed, uploading }))(inProgressByEvent.get(eventId)!) }
        : {}),
    };
  }).sort((a, b) => (b.lastAnalyzedAt || '').localeCompare(a.lastAnalyzedAt || ''));

  const totals = events.reduce<AiPhotoAnalyticsTotals>((sum, event) => ({
    // An event listed only because its analysis is running has no results yet.
    eventsWithResults: sum.eventsWithResults + (event.photoResultsReceived > 0 || (event.drivePhotosPlaced ?? 0) > 0 || event.peopleDetections > 0 ? 1 : 0),
    photoResultsReceived: sum.photoResultsReceived + event.photoResultsReceived,
    peopleDetections: sum.peopleDetections + event.peopleDetections,
    personBoxes: sum.personBoxes + event.personBoxes,
    faceBoxes: sum.faceBoxes + event.faceBoxes,
    brandAppearances: sum.brandAppearances + event.brandAppearances,
    clubAppearances: sum.clubAppearances + event.clubAppearances,
    merchandiseDetections: sum.merchandiseDetections + event.merchandiseDetections,
    moderationPhotosReviewed: sum.moderationPhotosReviewed + event.moderationPhotosReviewed,
    moderationFlaggedPhotos: sum.moderationFlaggedPhotos + event.moderationFlaggedPhotos,
  }), {
    eventsWithResults: 0,
    photoResultsReceived: 0,
    peopleDetections: 0,
    personBoxes: 0,
    faceBoxes: 0,
    brandAppearances: 0,
    clubAppearances: 0,
    merchandiseDetections: 0,
    moderationPhotosReviewed: 0,
    moderationFlaggedPhotos: 0,
  });

  return {
    events: events.slice(0, Math.min(Math.max(limit, 1), 500)),
    total: events.length,
    totals,
    sourceCounts,
    partners: [...partnerDirectoryMap.values()].sort((a, b) => (b.eventCount ?? 0) - (a.eventCount ?? 0) || a.name.localeCompare(b.name)),
    organizations: [...orgsMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
    szrtProgress,
    workerStatus,
  };
}
