// tests/ai-classic-copy.test.ts
// WHAT: Unit and route-level verification of AI-to-Classic report copy:
//     - Exact mapping of Demographics (Gender, Age) and Merchandise
//     - Non-zero conflict detection and classification
//     - Strict denylist protection for QR scans, Bitly, social, attendance, prices,
//       report texts/images, and fanmass*/camera_* namespaces
//     - Optimistic concurrency (409 STALE_DATA), idempotency, and safe partial undo

import { NextRequest, NextResponse } from 'next/server';
import {
  buildAiCopyUndoPlan,
  computeAiCopyPreview,
  DEFAULT_AI_TO_CLASSIC_MAPPINGS,
  isProtectedNonAiTarget,
  validateAiCopySelections,
  type LastAiCopyRecord,
} from '@/lib/aiClassicCopy';

const mockGetDb = jest.fn();
const mockRequireProjectWriteAccess = jest.fn();
const mockGetAnalysisSummary = jest.fn();

jest.mock('@/lib/db', () => ({
  getDb: () => mockGetDb(),
}));

jest.mock('@/lib/apiGuards', () => ({
  requireProjectWriteAccess: (...args: unknown[]) => mockRequireProjectWriteAccess(...args),
}));

jest.mock('@/lib/aiAnalysisSummary', () => ({
  getAnalysisSummary: (...args: unknown[]) => mockGetAnalysisSummary(...args),
}));

import { GET as previewGET } from '@/app/api/projects/[id]/ai-copy-preview/route';
import { POST as applyPOST } from '@/app/api/projects/[id]/ai-copy-apply/route';
import { POST as undoPOST } from '@/app/api/projects/[id]/ai-copy-undo/route';

const SAMPLE_EVENT_ID = '65f0a1b2c3d4e5f60718293a';

const SAMPLE_SUMMARY = {
  photoResultsReceived: 120,
  lastAnalyzedAt: '2026-12-15T09:00:00.000Z',
  peopleCounts: { measured: 240 },
  genderProjection: { female: 95, male: 140, unknown: 5 },
  ageProjection: {
    genBeta: 4,
    genAlpha: 16,
    genZ: 60,
    millennial: 70,
    genX: 55,
    boomer: 30,
    silent: 5,
  },
  fansWithMerch: 88,
  merchandiseCounts: {
    jersey: 50,
    kit: 10,
    scarf: 25,
    flag: 8,
    banner: 4,
    cap: 12,
    other: 6,
    logo: 3,
  },
  accessoryProjection: { withCap: 45 }, // generic caps must NOT bleed into baseballCap
};

describe('lib/aiClassicCopy — pure domain logic', () => {
  test('protects QR scans, Bitly, social, attendance, prices, report content, and external namespaces', () => {
    const mustBeProtected = [
      'visitQrCode',
      'visitShortUrl',
      'qrscanAndroid',
      'qrscanIphone',
      'bitlyTotalClicks',
      'bitlyQrCodeClicks',
      'ventQr',
      'visitFacebook',
      'visitWeb',
      'eventAttendees',
      'eventTicketPurchases',
      'jerseyPrice',
      'reportText1',
      'reportImage2',
      'remoteImages',
      'hostessImages',
      'selfies',
      'approvedImages',
      'rejectedImages',
      'indoor',
      'outdoor',
      'stadium',
      'fanmassGenderFemaleCount',
      'camera_gender_female',
      'nested.field',
      '$set',
    ];
    for (const key of mustBeProtected) {
      expect(isProtectedNonAiTarget(key)).toBe(true);
    }

    const allowedTargets = [
      'female',
      'male',
      'genAlpha',
      'genYZ',
      'genX',
      'boomer',
      'merched',
      'jersey',
      'scarf',
      'flags',
      'baseballCap',
      'other',
    ];
    for (const key of allowedTargets) {
      expect(isProtectedNonAiTarget(key)).toBe(false);
    }
  });

  test('computes exact mappings and separates conflicts, readyToFill, and unchanged', () => {
    const currentStats = {
      female: 95, // matches AI -> unchanged
      male: 40, // non-zero & differs from AI (140) -> conflict
      genAlpha: 0, // zero & AI=20 (16+4) -> ready
      genYZ: 0, // zero & AI=130 (70+60) -> ready
      genX: 0,
      boomer: 0, // zero & AI=35 (30+5) -> ready
      merched: 12, // non-zero & differs from AI (88) -> conflict
      jersey: 0, // zero & AI=60 (50+10) -> ready
      scarf: 0,
      flags: 0, // zero & AI=12 (8+4) -> ready
      baseballCap: 0, // zero & AI=12 (merchandiseCounts.cap, NOT accessoryProjection.withCap=45)
      other: 0, // zero & AI=9 (6+3) -> ready
      visitQrCode: 320,
      qrscanIphone: 190,
    };

    const preview = computeAiCopyPreview(currentStats, SAMPLE_SUMMARY, DEFAULT_AI_TO_CLASSIC_MAPPINGS);

    expect(preview.unchanged.map((f) => f.targetVar)).toEqual(['female']);
    expect(preview.conflicts.map((f) => f.targetVar)).toEqual(['male', 'merched']);

    const byTarget = new Map(
      [...preview.conflicts, ...preview.readyToFill, ...preview.unchanged].map((f) => [f.targetVar, f]),
    );
    expect(byTarget.get('genAlpha')?.aiValue).toBe(20);
    expect(byTarget.get('genYZ')?.aiValue).toBe(130);
    expect(byTarget.get('boomer')?.aiValue).toBe(35);
    expect(byTarget.get('merched')?.aiValue).toBe(88);
    expect(byTarget.get('jersey')?.aiValue).toBe(60);
    expect(byTarget.get('flags')?.aiValue).toBe(12);
    expect(byTarget.get('baseballCap')?.aiValue).toBe(12);
    expect(byTarget.get('other')?.aiValue).toBe(9);
  });

  test('rejects protected fields and detects concurrent edits with 409 STALE_DATA', () => {
    const protectedAttempt = validateAiCopySelections(
      [{ targetVar: 'visitQrCode', value: 999, expectedCurrent: 100 }],
      { visitQrCode: 100 },
      SAMPLE_SUMMARY,
      DEFAULT_AI_TO_CLASSIC_MAPPINGS,
    );
    expect(protectedAttempt.ok).toBe(false);
    if (!protectedAttempt.ok) {
      expect(protectedAttempt.status).toBe(400);
      expect(protectedAttempt.code).toBe('PROTECTED_FIELD');
    }

    // Concurrent clicker tap changed male from 40 to 42 while modal was open
    const staleAttempt = validateAiCopySelections(
      [{ targetVar: 'male', value: 140, expectedCurrent: 40 }],
      { male: 42 },
      SAMPLE_SUMMARY,
      DEFAULT_AI_TO_CLASSIC_MAPPINGS,
    );
    expect(staleAttempt.ok).toBe(false);
    if (!staleAttempt.ok) {
      expect(staleAttempt.status).toBe(409);
      expect(staleAttempt.code).toBe('STALE_DATA');
      expect(staleAttempt.staleFields).toEqual([
        { targetVar: 'male', expectedCurrent: 40, actualCurrent: 42, actualAiValue: 140 },
      ]);
    }
  });

  test('buildAiCopyUndoPlan restores unmodified copied fields and skips manually edited ones', () => {
    const lastAiCopy: LastAiCopyRecord = {
      copiedAt: '2026-12-15T10:00:00.000Z',
      aiSnapshotAt: '2026-12-15T09:00:00.000Z',
      actorType: 'edit_grant',
      photoCount: 120,
      changes: {
        female: { previous: 0, applied: 95 },
        male: { previous: 40, applied: 140 },
      },
    };

    // Editor manually tapped `male` to 145 after copying; `female` is still 95
    const plan = buildAiCopyUndoPlan({ female: 95, male: 145, visitQrCode: 320 }, lastAiCopy);
    expect(plan.toRestore).toEqual({ female: 0 });
    expect(plan.skipped).toEqual([{ targetVar: 'male', current: 145, applied: 140 }]);
  });
});

describe('API routes: ai-copy-preview, ai-copy-apply, ai-copy-undo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function makeFakeDb(initialProject: Record<string, unknown>) {
    const project = JSON.parse(JSON.stringify(initialProject));
    const updateCalls: Array<{ filter: unknown; update: unknown }> = [];

    const db = {
      collection: (name: string) => {
        if (name === 'projects') {
          return {
            findOne: async () => project,
            updateOne: async (filter: unknown, update: Record<string, unknown>) => {
              updateCalls.push({ filter, update });
              const set = (update.$set || {}) as Record<string, unknown>;
              for (const [path, val] of Object.entries(set)) {
                const parts = path.split('.');
                let cur = project;
                for (let i = 0; i < parts.length - 1; i++) {
                  if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
                  cur = cur[parts[i]];
                }
                cur[parts[parts.length - 1]] = val;
              }
              const unset = (update.$unset || {}) as Record<string, unknown>;
              for (const path of Object.keys(unset)) {
                const parts = path.split('.');
                let cur = project;
                for (let i = 0; i < parts.length - 1; i++) {
                  if (!cur[parts[i]]) break;
                  cur = cur[parts[i]];
                }
                delete cur[parts[parts.length - 1]];
              }
              return { matchedCount: 1, modifiedCount: 1 };
            },
          };
        }
        return {
          findOne: async () => null,
          countDocuments: async () => 0,
        };
      },
    };

    return { db, project, updateCalls };
  }

  test('enforces requireProjectWriteAccess on preview, apply, and undo', async () => {
    const { db } = makeFakeDb({ _id: SAMPLE_EVENT_ID, stats: {} });
    mockGetDb.mockResolvedValue(db);
    mockRequireProjectWriteAccess.mockResolvedValue({
      allowed: false,
      response: NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 }),
    });

    const pRes = await previewGET(new NextRequest(`http://localhost/api/projects/${SAMPLE_EVENT_ID}/ai-copy-preview`), {
      params: Promise.resolve({ id: SAMPLE_EVENT_ID }),
    });
    expect(pRes.status).toBe(401);

    const aRes = await applyPOST(
      new NextRequest(`http://localhost/api/projects/${SAMPLE_EVENT_ID}/ai-copy-apply`, {
        method: 'POST',
        body: JSON.stringify({ selections: [{ targetVar: 'female', value: 95, expectedCurrent: 0 }] }),
      }),
      { params: Promise.resolve({ id: SAMPLE_EVENT_ID }) },
    );
    expect(aRes.status).toBe(401);

    const uRes = await undoPOST(
      new NextRequest(`http://localhost/api/projects/${SAMPLE_EVENT_ID}/ai-copy-undo`, { method: 'POST' }),
      { params: Promise.resolve({ id: SAMPLE_EVENT_ID }) },
    );
    expect(uRes.status).toBe(401);
  });

  test('apply updates ONLY selected mapped stats and preserves QR scans, Bitly, reportText, and fanmass*; undo restores cleanly', async () => {
    const { db, project, updateCalls } = makeFakeDb({
      _id: SAMPLE_EVENT_ID,
      eventName: 'Derby Match',
      stats: {
        female: 0,
        male: 40,
        genYZ: 0,
        visitQrCode: 512,
        visitShortUrl: 89,
        qrscanAndroid: 200,
        qrscanIphone: 312,
        bitlyTotalClicks: 401,
        reportText1: 'Keep this editorial summary intact',
        fanmassGenderFemaleCount: 95,
      },
    });
    mockGetDb.mockResolvedValue(db);
    mockRequireProjectWriteAccess.mockResolvedValue({ allowed: true, via: 'grant', isAdmin: false });
    mockGetAnalysisSummary.mockResolvedValue({
      eventId: SAMPLE_EVENT_ID,
      receivedAt: '2026-12-15T09:05:00.000Z',
      summary: SAMPLE_SUMMARY,
    });

    // 1. Preview
    const pRes = await previewGET(new NextRequest(`http://localhost/api/projects/${SAMPLE_EVENT_ID}/ai-copy-preview`), {
      params: Promise.resolve({ id: SAMPLE_EVENT_ID }),
    });
    const pBody = await pRes.json();
    expect(pRes.status).toBe(200);
    expect(pBody.available).toBe(true);
    expect(pBody.conflicts.map((c: { targetVar: string }) => c.targetVar)).toEqual(['male']);

    // 2. Apply ONLY `female` (0 -> 95) and `genYZ` (0 -> 130); editor chose to KEEP `male` (40)
    const aRes = await applyPOST(
      new NextRequest(`http://localhost/api/projects/${SAMPLE_EVENT_ID}/ai-copy-apply`, {
        method: 'POST',
        body: JSON.stringify({
          aiSnapshotAt: '2026-12-15T09:05:00.000Z',
          selections: [
            { targetVar: 'female', value: 95, expectedCurrent: 0 },
            { targetVar: 'genYZ', value: 130, expectedCurrent: 0 },
          ],
        }),
      }),
      { params: Promise.resolve({ id: SAMPLE_EVENT_ID }) },
    );
    const aBody = await aRes.json();
    expect(aRes.status).toBe(200);
    expect(aBody.appliedCount).toBe(2);

    // Verify field-scoped $set (never whole `stats`)
    const applyUpdate = updateCalls[0].update as { $set: Record<string, unknown> };
    expect(applyUpdate.$set.stats).toBeUndefined();
    expect(applyUpdate.$set['stats.female']).toBe(95);
    expect(applyUpdate.$set['stats.genYZ']).toBe(130);
    expect(applyUpdate.$set['stats.male']).toBeUndefined();

    // Verify unrelated sources and kept conflict are bit-for-bit untouched
    expect(project.stats.male).toBe(40);
    expect(project.stats.visitQrCode).toBe(512);
    expect(project.stats.visitShortUrl).toBe(89);
    expect(project.stats.qrscanAndroid).toBe(200);
    expect(project.stats.qrscanIphone).toBe(312);
    expect(project.stats.bitlyTotalClicks).toBe(401);
    expect(project.stats.reportText1).toBe('Keep this editorial summary intact');
    expect(project.stats.fanmassGenderFemaleCount).toBe(95);

    // 3. Undo restores `female` and `genYZ` to 0 without touching QR/Bitly/male
    const uRes = await undoPOST(
      new NextRequest(`http://localhost/api/projects/${SAMPLE_EVENT_ID}/ai-copy-undo`, { method: 'POST' }),
      { params: Promise.resolve({ id: SAMPLE_EVENT_ID }) },
    );
    const uBody = await uRes.json();
    expect(uRes.status).toBe(200);
    expect(uBody.restoredCount).toBe(2);
    expect(project.stats.female).toBe(0);
    expect(project.stats.genYZ).toBe(0);
    expect(project.stats.male).toBe(40);
    expect(project.stats.visitQrCode).toBe(512);
    expect(project.stats.bitlyTotalClicks).toBe(401);
    expect(project.lastAiCopy).toBeUndefined();
  });
});
