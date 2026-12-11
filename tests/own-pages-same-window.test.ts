// WHAT: Messmass's own pages open in the same window (messmass#644); only other sites open a new tab.
// WHY: A separate window sits hidden behind the page in an embedded browser, for people and for automated checks.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));

const OWN_PAGE_IN_NEW_WINDOW = [
  /href=\{?["'`]\/[^"'`]*["'`]\}?[^<>]*?target="_blank"/, // <a href="/report/…" target="_blank">
  /=> `\/[^`]*`,\s*target: '_blank'/, // list row action
  /window\.open\(\s*["'`]\//, // window.open('/…')
  /external: true/, // workspace tab
];

it('no link, list action or button opens a Messmass page in a new window', () => {
  const offenders = ['app', 'components', 'lib'].flatMap((dir) => sources(dir)).filter((file) => {
    const code = readFileSync(file, 'utf8');
    return OWN_PAGE_IN_NEW_WINDOW.some((pattern) => pattern.test(code));
  });
  // These hold only links to Messmass pages, with the address in a variable.
  const ownOnly = ['components/SharePopup.tsx', 'components/reports/ReportsWorkspace.tsx', 'app/admin/analytics/sponsorship/activation/page.tsx'];
  expect(offenders.concat(ownOnly.filter((f) => /_blank|window\.open/.test(readFileSync(f, 'utf8'))))).toEqual([]);
});
