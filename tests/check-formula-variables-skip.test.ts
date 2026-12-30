// tests/check-formula-variables-skip.test.ts
// WHAT: Without database settings the release check says it skipped, and passes.
// WHY: Register 861: a fresh clone or worktree must not fail, and must not look as if it had checked.

import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

it('says it skipped when there are no database settings', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'formula-check-'));
  const env = { ...process.env };
  delete env.MONGODB_URI;
  const root = path.resolve(__dirname, '..');
  const run = spawnSync(path.join(root, 'node_modules/.bin/tsx'), [path.join(root, 'scripts/check-formula-variables.ts'), '--strict'], { cwd, env, encoding: 'utf8' });
  fs.rmdirSync(cwd);
  expect(run.stdout).toContain('SKIPPED');
  expect(run.status).toBe(0);
}, 30000);
