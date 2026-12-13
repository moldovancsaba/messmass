// lib/hashtagReport/cameraProofRead.ts
// WHAT: The Camera proof rows of a report, with the decisions people made on the review screen applied.
// WHY: Owner answer 782: Camera brand readings are approved or corrected in the same library as uploaded photos
//     (origin `camera-<eventId>`, file key `Camera/<photoId>`); the figures follow the person, not only the reader.
import { FANMASS_EVIDENCE_COLLECTION, type BrandEvidenceDoc } from '@/lib/fanmassEvidence';
import { applyCameraDecisions, cameraProofPipeline, type CameraDecision, type ProofRow } from './cameraProof';

type Rows = { toArray: () => Promise<unknown[]> };
/** What this read needs of a database: the real one and the report builders' narrow one both fit. */
type ProofDb = {
  collection: (name: string) => {
    aggregate: (pipeline: Array<Record<string, unknown>>) => Rows;
    find: (filter: Record<string, unknown>) => Rows;
  };
};

export async function readCameraProofRows(db: ProofDb, match: Record<string, unknown>, eventIds: string[]): Promise<ProofRow[]> {
  const [rows, reviewed] = await Promise.all([
    db.collection('fanmass_camera_photo_analyses').aggregate(cameraProofPipeline(match)).toArray(),
    db.collection(FANMASS_EVIDENCE_COLLECTION)
      .find({ origin: { $in: eventIds.map((id) => `camera-${id}`) }, $or: [{ review: { $exists: true } }, { source: 'human' }] })
      .toArray(),
  ]);
  const decisions: CameraDecision[] = (reviewed as unknown as BrandEvidenceDoc[])
    .filter((doc) => typeof doc.origin === 'string' && doc.origin.startsWith('camera-') && typeof doc.fileKey === 'string')
    .map((doc) => ({
    eventId: doc.origin.slice('camera-'.length),
    cameraPhotoId: doc.fileKey.slice(doc.fileKey.indexOf('/') + 1),
    box: doc.source === 'human' ? undefined : doc.box,
    status: doc.review?.status ?? 'confirmed',
    name: doc.name,
    kind: doc.entityKind,
    readText: doc.readText,
    }));
  return applyCameraDecisions(rows as ProofRow[], decisions);
}
