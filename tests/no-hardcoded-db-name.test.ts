// tests/no-hardcoded-db-name.test.ts
// WHAT: No file under app/ or lib/ opens a database by a literal name (messmass issue 621).
// WHY: The brand-asset routes wrote and deleted a second time in client.db('messmass'), which from a
//     local or preview run (local .env.local uses the production cluster) changed production data
//     whatever MONGODB_DB said. Every route uses getDb() (lib/db.ts, config.dbName).

import fs from 'fs';
import path from 'path';

const LITERAL_DB = /\bclient\.db\(\s*['"`][^'"`]+['"`]\s*\)/;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe('no literal database name in app/ and lib/', () => {
  it('the pattern catches a literal name and leaves the configured one alone', () => {
    expect(LITERAL_DB.test("client.db('messmass')")).toBe(true);
    expect(LITERAL_DB.test('client.db(`messmass`)')).toBe(true);
    expect(LITERAL_DB.test('client.db(config.dbName)')).toBe(false);
  });

  it('no file uses client.db with a literal name', () => {
    const offenders = ['app', 'lib']
      .flatMap((d) => files(path.join(process.cwd(), d)))
      .filter((f) => LITERAL_DB.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(process.cwd(), f));
    expect(offenders).toEqual([]);
  });
});
