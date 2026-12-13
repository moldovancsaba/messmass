// tests/camera-brand-review.test.ts
// WHAT: A person's decision on a Camera brand sample changes the figures, and an erased photo takes its samples with it.
// WHY: Owner answer 782: Camera photos go through the same approve-or-correct screen as uploaded photos.
import { applyCameraDecisions, readCameraProof, type CameraDecision, type ProofRow } from '@/lib/hashtagReport/cameraProof';
import { eraseCameraEvidence } from '@/lib/fanmassEvidence';

jest.mock('@/lib/mongodb', () => ({ __esModule: true, default: Promise.resolve({ db: () => ({}) }) }));

const box = { x: 0.2, y: 0.2, w: 0.3, h: 0.1 };
const row = (photo: string, name: string, at = box): ProofRow => ({
  photo: `id-${photo}`, eventId: 'e1', cameraPhotoId: photo, box: at, name, kind: 'brand', readText: name.toUpperCase(), ocrConfidence: 0.9, match: 'exact',
});
const decision = (over: Partial<CameraDecision>): CameraDecision => ({
  eventId: 'e1', cameraPhotoId: 'p1', box, status: 'rejected', name: 'Puma', kind: 'brand', readText: 'PUMA', ...over,
});
const counted = (rows: ProofRow[]) => readCameraProof(rows, () => 'Match').map((e) => `${e.name}:${e.photos}`);

describe('decisions on Camera samples', () => {
  const rows = [row('p1', 'Puma'), row('p2', 'Puma')];

  it('a rejected place stops counting; another photo and another place keep counting', () => {
    expect(counted(applyCameraDecisions(rows, [decision({})]))).toEqual(['Puma:1']);
    expect(counted(applyCameraDecisions(rows, [decision({ box: { x: 0.6, y: 0.6, w: 0.2, h: 0.1 } })]))).toEqual(['Puma:2']);
    expect(counted(applyCameraDecisions(rows, [decision({ status: 'needs_investigation' })]))).toEqual(['Puma:1']);
  });

  it('a corrected place counts only under the corrected name, a confirmed one once', () => {
    expect(counted(applyCameraDecisions(rows, [decision({ status: 'corrected', name: 'Adidas' })]))).toEqual(['Adidas:1', 'Puma:1']);
    expect(counted(applyCameraDecisions(rows, [decision({ status: 'confirmed' })]))).toEqual(['Puma:2']);
  });

  it('a word a person named counts for its photo, and the same photo is not counted twice', () => {
    const named = decision({ status: 'corrected', name: 'Puma', box: { x: 0.7, y: 0.7, w: 0.1, h: 0.1 } });
    expect(counted(applyCameraDecisions(rows, [named]))).toEqual(['Puma:2']);
    expect(counted(applyCameraDecisions([], [named]))).toEqual(['Puma:1']);
  });
});

describe('erasing a Camera photo', () => {
  function setup(shared: number) {
    const rows = [{ _id: 'camera-e1|Camera/p1#txt_1', cropUrl: 'https://media/fanmass-evidence-camera/a.jpg' }];
    const deleteOne = jest.fn(async () => ({}));
    const find = jest.fn(() => ({ toArray: async () => rows }));
    const db = { collection: () => ({ find, deleteOne, countDocuments: async () => shared }) };
    return { db: db as never, deleteOne, find };
  }

  it('removes the crop and the sample of that photo only', async () => {
    const { db, deleteOne, find } = setup(0);
    const remove = jest.fn(async () => true);
    expect(await eraseCameraEvidence(db, 'e1', 'p1', remove)).toBe(1);
    expect((find.mock.calls[0] as unknown[])[0]).toEqual({ origin: 'camera-e1', fileKey: 'Camera/p1' });
    expect(remove).toHaveBeenCalledWith('https://media/fanmass-evidence-camera/a.jpg');
    expect(deleteOne).toHaveBeenCalledTimes(1);
  });

  it('keeps a crop another sample still shows, and keeps the sample when its crop cannot be removed', async () => {
    const shared = setup(1);
    const remove = jest.fn(async () => false);
    await eraseCameraEvidence(shared.db, 'e1', 'p1', remove);
    expect(remove).not.toHaveBeenCalled();
    const failing = setup(0);
    await expect(eraseCameraEvidence(failing.db, 'e1', 'p1', remove)).rejects.toMatchObject({ status: 503, code: 'EVIDENCE_ERASE_FAILED' });
    expect(failing.deleteOne).not.toHaveBeenCalled();
  });
});
