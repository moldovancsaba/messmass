// WHAT: Opens the same report paths on two local servers (before and after a change) and
//     prints the visible text lines that exist on only one of them.
// WHY: A layout change must not change what a report says; this shows any lost or new
//     label, number or title (register 665).
// Usage: npm run report-layout:compare -- <beforeBaseUrl> <afterBaseUrl> <path> [path...]
//     Example: ... http://localhost:3101 http://localhost:3100 /report/<slug>
//     Both servers must be local dev servers.
const puppeteer = require('puppeteer');

(async () => {
  const [beforeBase, afterBase, ...paths] = process.argv.slice(2);
  if (!beforeBase || !afterBase || !paths.length) {
    console.error('Usage: compare-text.cjs <beforeBaseUrl> <afterBaseUrl> <path> [path...]');
    process.exit(2);
  }
  if ([beforeBase, afterBase].some((u) => /messmass\.com/i.test(u))) {
    console.error('Refusing to run against the live site. Use local dev servers.');
    process.exit(2);
  }
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    for (const p of paths) {
      const lines = {};
      for (const base of [beforeBase, afterBase]) {
        const page = await browser.newPage();
        await page.setViewport({ width: 1280, height: 900 });
        await page.goto(base.replace(/\/$/, '') + p, { waitUntil: 'networkidle2', timeout: 180000 });
        await new Promise((r) => setTimeout(r, 6000));
        lines[base] = (await page.evaluate(() => document.body.innerText)).split('\n').map((s) => s.trim()).filter(Boolean);
        await page.close();
      }
      const before = new Set(lines[beforeBase]);
      const after = new Set(lines[afterBase]);
      console.log('=====', p, 'lines', lines[beforeBase].length, '->', lines[afterBase].length);
      console.log('-- only BEFORE:');
      for (const l of lines[beforeBase]) if (!after.has(l)) console.log('  ', l.slice(0, 160));
      console.log('-- only AFTER:');
      for (const l of lines[afterBase]) if (!before.has(l)) console.log('  ', l.slice(0, 160));
    }
  } finally {
    await browser.close();
  }
})();
