// lib/hashtagReport/cameraProof.ts
// WHAT: The brand and club names Fanmass proved in Camera photos, read from the stored per-photo results
//     (fanmass_camera_photo_analyses, analysis.detection.brandRegions), with the text that proves each one.
// WHY: Owner answer 501 (2026-11-15): Camera proof belongs in the global report next to the SZRT proof. A name counts only
//     when Fanmass read it from the picture (evidence tier `text_read` with its reading confidence, the same rule as the
//     SZRT evidence library and Fanmass's own `still_proven`); a name a model only suggested is never counted. Messmass
//     stores no crop of a Camera photo, so the proof shown is the text that was read, its confidence and the event.
//     Client-safe: no database or Node import, the pages pass the result to the dashboard.

/** One proof of a name in one Camera photo: the text read from the picture. */
export interface CameraProofSample {
  readText: string;
  /** How sure the text reading was (0..1), as Fanmass recorded it. */
  ocrConfidence: number;
  /** How the text matched the name (`exact`, `contains`, ...), as Fanmass recorded it. */
  match: string | null;
  /** The Messmass event the photo belongs to. */
  event: string;
}

/** A brand or club proven in Camera photos: in how many photos, multi-brand weighting metadata, and the strongest proofs. */
export interface CameraProofEntry {
  kind: 'brand' | 'club';
  name: string;
  photos: number;
  appearances?: number;
  weightedCount?: number;
  soloPhotos?: number;
  coOccurrencePhotos?: number;
  avgSharePct?: number;
  samples: CameraProofSample[];
}

export const CAMERA_PROOF_SAMPLE_LIMIT = 6;
/** Proof rows read at most per report; a Camera photo carries a handful of proven regions at most. */
export const CAMERA_PROOF_ROW_LIMIT = 5000;

/** The key two spellings of one name share (case, accents, spaces and punctuation do not count). */
export function proofNameKey(name: string): string {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** The proven regions of the Camera photo results matching `match`, one row per region. A person's correction of a
 * result replaces the machine's regions; a region without a text reading and its confidence is not proof. */
export function cameraProofPipeline(match: Record<string, unknown>): Array<Record<string, unknown>> {
  return [
    { $match: match },
    { $project: { eventId: 1, cameraPhotoId: 1, regions: { $ifNull: ['$humanReview.correction.analysis.detection.brandRegions', '$analysis.detection.brandRegions'] } } },
    { $unwind: '$regions' },
    { $match: {
      'regions.evidence.tier': 'text_read',
      'regions.evidence.ocrConfidence': { $type: 'number' },
      'regions.shortName': { $type: 'string', $ne: '' },
    } },
    { $project: {
      photo: '$_id',
      eventId: 1,
      cameraPhotoId: 1,
      box: '$regions.bbox',
      name: '$regions.shortName',
      kind: '$regions.evidence.entityKind',
      readText: { $ifNull: ['$regions.evidence.ocrText', '$regions.visibleText'] },
      ocrConfidence: '$regions.evidence.ocrConfidence',
      match: '$regions.evidence.match',
    } },
    { $limit: CAMERA_PROOF_ROW_LIMIT },
  ];
}

export type ProofRow = {
  photo?: unknown; eventId?: unknown; cameraPhotoId?: unknown; box?: unknown;
  name?: unknown; kind?: unknown; readText?: unknown; ocrConfidence?: unknown; match?: unknown;
};

/** What a person decided on one Camera sample of the evidence library (owner 782). */
export interface CameraDecision {
  eventId: string;
  cameraPhotoId: string;
  /** Where on the picture; a sample a person added has none. */
  box?: unknown;
  status: 'confirmed' | 'rejected' | 'corrected' | 'needs_investigation';
  name: string;
  kind: 'brand' | 'club';
  readText: string;
}

/** The same place on a picture: every side within 1 % of the picture (the library keeps the box the reader found). */
function samePlace(a: unknown, b: unknown): boolean {
  const left = a as Record<string, unknown> | null | undefined;
  const right = b as Record<string, unknown> | null | undefined;
  return !!left && !!right && ['x', 'y', 'w', 'h'].every((side) => Math.abs(Number(left[side]) - Number(right[side])) <= 0.01);
}

/** The proof rows with every person's decision on top: a decided place counts only as the person said (confirmed or
 * corrected under that name, rejected or "look again" not at all), and a name a person gave or added counts too. */
export function applyCameraDecisions(rows: ProofRow[], decisions: CameraDecision[]): ProofRow[] {
  if (decisions.length === 0) return rows;
  const byPhoto = new Map<string, CameraDecision[]>();
  for (const d of decisions) {
    const key = `${d.eventId}|${d.cameraPhotoId}`;
    byPhoto.set(key, [...(byPhoto.get(key) ?? []), d]);
  }
  const photoRow = new Map<string, unknown>();
  const kept = rows.filter((row) => {
    const key = `${String(row.eventId)}|${String(row.cameraPhotoId)}`;
    photoRow.set(key, row.photo);
    return !(byPhoto.get(key) ?? []).some((d) => samePlace(d.box, row.box));
  });
  for (const [key, list] of byPhoto) {
    for (const d of list) {
      if (d.status !== 'confirmed' && d.status !== 'corrected') continue;
      // A person is the proof here, so the reading counts as certain
      kept.push({ photo: photoRow.get(key) ?? key, eventId: d.eventId, name: d.name, kind: d.kind, readText: d.readText || d.name, ocrConfidence: 1, match: 'person' });
    }
  }
  return kept;
}

/** The proof rows as one entry per name: photos counted once each, multi-brand weighting computed per photo, strongest reading kept. */
export function readCameraProof(rows: ProofRow[], eventName: (eventId: string) => string): CameraProofEntry[] {
  const byName = new Map<string, {
    kind: 'brand' | 'club';
    names: Map<string, number>;
    photos: Map<string, CameraProofSample>;
    photoSightings: Map<string, number>;
    appearances: number;
  }>();
  const totalSightingsPerPhotoByKind = new Map<string, number>();
  const distinctEntitiesPerPhotoByKind = new Map<string, Set<string>>();

  for (const row of rows) {
    const name = typeof row.name === 'string' ? row.name.trim() : '';
    const key = proofNameKey(name);
    const confidence = typeof row.ocrConfidence === 'number' && Number.isFinite(row.ocrConfidence) ? row.ocrConfidence : null;
    if (!key || confidence === null) continue;
    // The clubs, leagues and federations of the Fanmass dictionary are clubs here; every other name is a brand
    const kind: 'brand' | 'club' = ['club', 'federation', 'league', 'nationalTeam'].includes(String(row.kind)) ? 'club' : 'brand';
    const id = `${kind}|${key}`;
    const entry = byName.get(id) ?? { kind, names: new Map(), photos: new Map(), photoSightings: new Map(), appearances: 0 };
    entry.names.set(name, (entry.names.get(name) ?? 0) + 1);
    entry.appearances += 1;
    const photo = String(row.photo ?? '');
    entry.photoSightings.set(photo, (entry.photoSightings.get(photo) ?? 0) + 1);

    const photoKindKey = `${kind}|${photo}`;
    totalSightingsPerPhotoByKind.set(photoKindKey, (totalSightingsPerPhotoByKind.get(photoKindKey) ?? 0) + 1);
    const entitySet = distinctEntitiesPerPhotoByKind.get(photoKindKey) ?? new Set<string>();
    entitySet.add(id);
    distinctEntitiesPerPhotoByKind.set(photoKindKey, entitySet);

    const sample: CameraProofSample = {
      readText: typeof row.readText === 'string' && row.readText.trim() ? row.readText.trim().slice(0, 120) : name,
      ocrConfidence: confidence,
      match: typeof row.match === 'string' ? row.match : null,
      event: eventName(String(row.eventId ?? '')) || 'Unnamed event',
    };
    const kept = entry.photos.get(photo);
    if (!kept || kept.ocrConfidence < sample.ocrConfidence) entry.photos.set(photo, sample);
    byName.set(id, entry);
  }
  return [...byName.values()]
    .map((entry) => {
      let weightedSum = 0;
      let soloPhotos = 0;
      let coOccurrencePhotos = 0;
      for (const [photo, sightingsInPhoto] of entry.photoSightings.entries()) {
        const photoKindKey = `${entry.kind}|${photo}`;
        const totalInPhoto = totalSightingsPerPhotoByKind.get(photoKindKey) || sightingsInPhoto;
        weightedSum += sightingsInPhoto / totalInPhoto;
        const distinctCount = distinctEntitiesPerPhotoByKind.get(photoKindKey)?.size ?? 1;
        if (distinctCount <= 1) soloPhotos += 1;
        else coOccurrencePhotos += 1;
      }
      const photoCount = entry.photos.size;
      const weightedCount = Math.round(weightedSum * 100) / 100;
      const avgSharePct = photoCount > 0 ? Math.round((weightedSum / photoCount) * 1000) / 10 : 0;
      return {
        kind: entry.kind,
        // The spelling Fanmass used most often
        name: [...entry.names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
        photos: photoCount,
        appearances: entry.appearances,
        weightedCount,
        soloPhotos,
        coOccurrencePhotos,
        avgSharePct,
        samples: [...entry.photos.values()]
          .sort((a, b) => b.ocrConfidence - a.ocrConfidence || a.readText.localeCompare(b.readText))
          .slice(0, CAMERA_PROOF_SAMPLE_LIMIT),
      };
    })
    .sort((a, b) => b.photos - a.photos || a.name.localeCompare(b.name));
}

/** The proof of one name, matched in any spelling, or nothing. */
export function findCameraProof(proof: CameraProofEntry[] | undefined, kind: 'brand' | 'club', name: string): CameraProofEntry | null {
  const key = proofNameKey(name);
  return (proof ?? []).find((entry) => entry.kind === kind && proofNameKey(entry.name) === key) ?? null;
}
