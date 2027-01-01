// WHAT: Everything that closes on an outside tap listens to pointerdown, and the header panels have a close button.
// WHY: On an iPhone the notifications could not be closed: a tap on plain page background sends no mousedown, and a second
//      tap on the bell closed the panel and opened it again at once (the bell must count as inside the panel).
// ponytail: source check, because the repo has no DOM test environment; move to real taps if one is added.
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);

it('no outside-tap handler depends on mousedown', () => {
  const found = ['app', 'components', 'lib'].flatMap(sources)
    .filter((f) => /addEventListener\(\s*['"]mousedown['"]/.test(readFileSync(f, 'utf8')));
  expect(found).toEqual([]);
});

it.each([
  ['components/NotificationPanel.tsx', 'Close notifications'],
  ['components/tour/TourMenu.tsx', 'Close help'],
])('%s has a close button and treats its own icon as inside', (file, label) => {
  const text = readFileSync(file, 'utf8');
  expect(text).toContain(`aria-label="${label}"`);
  expect(text).toContain('panelRef.current?.parentElement');
});
