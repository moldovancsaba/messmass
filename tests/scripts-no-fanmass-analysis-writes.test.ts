// tests/scripts-no-fanmass-analysis-writes.test.ts
// WHAT: No script may write fanmass_camera_photo_analyses, the canonical per-photo
//     analysis collection the reports read, except the reviewed ones listed below;
//     none may replace a document whole (messmass issue 620).
//     Since messmass issue 627 also: no script decides a moderation outcome or
//     copies the measured people count into the projected one.
// WHY: scripts/allocatePhotosToEvents.ts and scripts/bridgeLocalStoragePhotosToEvents.ts wrote fabricated analyses there (one
//     person when none was counted, every face smiling, moderation "completed")
//     with full-document replaceOne upserts, by default against production. The
//     only canonical writer is the Fanmass delivery route (lib/fanmassPhotoAnalyses.ts).
// HOW: Source scan, so it runs in CI with no database. A comment naming the
//     collection also trips it; list such a file with a reason.

import fs from 'fs';
import path from 'path';

const ROOT = path.join(process.cwd(), 'scripts');
const COLLECTION = 'fanmass_camera_photo_analyses';
// A script never writes a moderation result nobody produced.
const LITERAL_MODERATION = /moderation\s*:\s*\{[^}]*status\s*:\s*['"]completed['"]/;
// A projection is never the measured value copied.
const PROJECTED_EQUALS_MEASURED = /measured\s*:\s*([\w.]+)\s*,\s*projected\s*:\s*\1\b/;
const WRITE_CALL = /\b(insertOne|insertMany|updateOne|updateMany|replaceOne|bulkWrite|deleteOne|deleteMany|findOneAndUpdate|findOneAndReplace)\b/;

// Reviewed writers, each with its reason. A new entry needs the same review.
const ALLOWED_WRITERS: Record<string, string> = {
  'scripts/restore-photo-optins.ts': 'field-scoped $set of optIn only, with a backup first (owner decision 603)',
  'scripts/reorganize-szrt-photos.ts': 'SZRT tooling: removes duplicate SZRT ids; retired with the SZRT special handling',
  'scripts/enrich-matchday-analytics.ts': 'reads the collection; writes projects only',
};

function scriptFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...scriptFiles(full));
    else if (/\.(ts|js|mjs|cjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const writers = scriptFiles(ROOT)
  .map((full) => ({ file: path.relative(process.cwd(), full).split(path.sep).join('/'), src: fs.readFileSync(full, 'utf8') }))
  .filter(({ src }) => src.includes(COLLECTION));

describe('scripts never write the canonical photo analysis collection', () => {
  it('the fabricated-analysis allocation script is gone', () => {
    expect(fs.existsSync(path.join(ROOT, 'allocatePhotosToEvents.ts'))).toBe(false);
  });

  it('no script that names the collection uses replaceOne', () => {
    const offenders = writers.filter(({ src }) => /\breplaceOne\b/.test(src)).map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it('only reviewed scripts that name the collection call a write method', () => {
    const offenders = writers
      .filter(({ file, src }) => !ALLOWED_WRITERS[file] && WRITE_CALL.test(src))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it('the local photo bridge script is gone and not allowlisted', () => {
    expect(fs.existsSync(path.join(ROOT, 'bridgeLocalStoragePhotosToEvents.ts'))).toBe(false);
    expect(ALLOWED_WRITERS['scripts/bridgeLocalStoragePhotosToEvents.ts']).toBeUndefined();
  });

  it('no script that names the collection writes a literal moderation result or projected = measured', () => {
    const offenders = writers
      .filter(({ src }) => LITERAL_MODERATION.test(src) || PROJECTED_EQUALS_MEASURED.test(src))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it('the two synthetic-value patterns catch what they are meant to catch', () => {
    expect(LITERAL_MODERATION.test(`moderation: { status: 'completed', flagged: false }`)).toBe(true);
    expect(LITERAL_MODERATION.test(`moderation: { status: input.status }`)).toBe(false);
    expect(PROJECTED_EQUALS_MEASURED.test('peopleCounts: { measured: peopleCount, projected: peopleCount }')).toBe(true);
    expect(PROJECTED_EQUALS_MEASURED.test('peopleCounts: { measured: a, projected: b }')).toBe(false);
  });

  it('every allowlisted file still exists (no stale entries)', () => {
    for (const file of Object.keys(ALLOWED_WRITERS)) {
      expect(fs.existsSync(path.join(process.cwd(), file))).toBe(true);
    }
  });
});
