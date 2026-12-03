// WHAT: Screenshots one report chart card (the first card whose text contains <match>) at one
//     width and prints the card, title, donut and legend boxes.
// WHY: Confirms by eye whether a flag from check.cjs is a real layout problem or a measuring
//     artifact before it is fixed or written off (register 665).
// Usage: npm run report-layout:shot -- <reportUrl> <width> "<card text>" <out.png>
//     The URL must point at a LOCAL dev server (for example http://localhost:3100/report/<slug>).
const puppeteer = require('puppeteer');

(async () => {
  const [url, width, match, out] = process.argv.slice(2);
  if (!url || !width || !match || !out) {
    console.error('Usage: shot.cjs <reportUrl> <width> "<card text>" <out.png>');
    process.exit(2);
  }
  if (/messmass\.com/i.test(url)) {
    console.error('Refusing to run against the live site. Use a local dev server.');
    process.exit(2);
  }
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: Number(width), height: 900, isMobile: Number(width) < 769 });
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 120000 });
    await new Promise((r) => setTimeout(r, 6000));
    const info = await page.evaluate((m) => {
      const card = [...document.querySelectorAll('.report-chart')].find((e) => e.textContent.includes(m));
      if (!card) return null;
      card.scrollIntoView({ block: 'center' });
      const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.width)].join(','); };
      return { card: R(card), title: R(card.querySelector('[class*=itle]')), canvas: R(card.querySelector('canvas')), legend: R(card.querySelector('[class*=pieLegend]')), split: !!card.querySelector('[class*=pieSplit]') };
    }, match);
    if (!info) {
      console.error(`No chart card contains "${match}".`);
      process.exitCode = 1;
      return;
    }
    await new Promise((r) => setTimeout(r, 800));
    const el = await page.evaluateHandle((m) => [...document.querySelectorAll('.report-chart')].find((e) => e.textContent.includes(m)), match);
    await el.asElement().screenshot({ path: out });
    console.log(JSON.stringify(info));
  } finally {
    await browser.close();
  }
})();
