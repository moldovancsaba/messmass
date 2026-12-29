// WHAT: Report layout checker. Opens every target report (targets.json from targets.ts) at
//     every width in a headless browser and measures every chart card for overlap, overflow,
//     clipped text, squashed donuts, cropped pictures and sideways scroll.
// WHY: Owner 2026-12-01: layout bugs must be found before delivery, on every template and
//     width, not one screenshot at a time (register 665). Local tool only; CI never runs it
//     because it needs a running dev server.
// Usage: npm run report-layout:check -- [baseUrl] [--out file] [--concurrency n]
//          [--widths 375,600] [--only text] [--baseline earlier-result.json]
//     baseUrl defaults to http://localhost:3100. Run it against a LOCAL dev server only, never
//     against www.messmass.com (client reports are not load-tested by automated visits).
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const OUT_DIR = path.resolve(process.cwd(), '.report-layout-check');
const DEFAULT_WIDTHS = [375, 600, 768, 1024, 1440];

function parseArgs(argv) {
  const opts = { base: 'http://localhost:3100', out: null, concurrency: 3, widths: DEFAULT_WIDTHS, only: null, baseline: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--out') opts.out = next();
    else if (a === '--concurrency') opts.concurrency = Number(next());
    else if (a === '--widths') opts.widths = next().split(',').map(Number).filter(Boolean);
    else if (a === '--only') opts.only = next().toLowerCase();
    else if (a === '--baseline') opts.baseline = next();
    else if (!a.startsWith('--')) opts.base = a.replace(/\/$/, '');
  }
  if (!opts.out) opts.out = path.join(OUT_DIR, `result-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  return opts;
}

// Runs inside the page. Returns { cards, overflowX, issues[] }.
function inPage() {
  const R = (el) => el.getBoundingClientRect();
  const vis = (el) => { const s = getComputedStyle(el); const r = R(el); return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0 && r.width > 1 && r.height > 1; };
  const hit = (a, b, pad = 1) => !(a.right <= b.left + pad || b.right <= a.left + pad || a.bottom <= b.top + pad || b.bottom <= a.top + pad);
  const txt = (e) => (e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28);
  const type = (el) => (String(el.className).match(/ReportChart_(kpi|pie|bar|image|text|table|value|valuechain)__/) || [])[1] || 'other';
  const title = (el) => txt(el.querySelector('[class*=itle]') || el) || '(no title)';
  const issues = [];
  const add = (kind, card, detail) => issues.push({ kind, type: type(card), title: title(card), detail });
  const cards = [...document.querySelectorAll('.report-chart, [data-report-revision] article')].filter(vis);
  for (const card of cards) {
    const cr = R(card);
    const prose = ['text', 'valuechain'].includes(type(card)); // paragraphs: wrapping lines and inline runs are normal
    const leaves = [...card.querySelectorAll('*')].filter((e) => vis(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
    const icons = [...card.querySelectorAll('[class*=IconBadge],[class*=iconBadge]')].filter(vis);
    const graphics = [...card.querySelectorAll('canvas, img, [class*=barTrack], [class*=columnTrack]')].filter(vis);
    // ignore icon glyphs (material ligatures render as words until the font loads) and buttons drawn over pictures on purpose
    const isIcon = (t) => /material|icon/i.test(String(t.className) + ' ' + String(t.parentElement?.className || '')) || t.closest('button, [class*=zoom], [class*=Zoom]');
    for (const t of leaves) {
      if (isIcon(t)) continue;
      const r = R(t), s = getComputedStyle(t);
      if (r.right > cr.right + 2 || r.left < cr.left - 2 || r.bottom > cr.bottom + 2 || r.top < cr.top - 2) add('spills-out', card, `"${txt(t)}"`);
      const iconHit = icons.find((i) => !i.contains(t) && !t.contains(i) && hit(r, R(i)));
      if (iconHit) add('text-under-icon', card, `"${txt(t)}"`);
      const inDonut = t.closest('[class*=pieChartContainer]');
      if (!inDonut && graphics.some((g) => !g.contains(t) && hit(r, R(g), 2))) add('text-over-graphic', card, `"${txt(t)}"`);
      const lh = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.2;
      const lines = Math.round(r.height / lh);
      if (!prose && lines >= 4 && t.textContent.trim().length < 80) add('label-wraps-4+', card, `"${txt(t)}" ${lines} lines`);
      if ((t.scrollWidth > t.clientWidth + 1 || t.scrollHeight > t.clientHeight + 2) && /hidden|clip/.test(s.overflow + s.overflowX + s.overflowY)) add('text-cut', card, `"${txt(t)}"`);
      if (parseFloat(s.fontSize) < 11) add('tiny-text', card, `${s.fontSize} "${txt(t)}"`);
    }
    if (!prose) for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
      const a = leaves[i], b = leaves[j];
      if (a.contains(b) || b.contains(a)) continue;
      if (hit(R(a), R(b), 2)) add('text-over-text', card, `"${txt(a)}" / "${txt(b)}"`);
    }
    const canvas = card.querySelector('canvas');
    if (canvas && vis(canvas)) { const g = R(canvas); if (Math.min(g.width, g.height) < 100) add('small-donut', card, `${Math.round(g.width)}x${Math.round(g.height)}`); }
    for (const img of card.querySelectorAll('img')) {
      if (!vis(img) || !img.naturalWidth) continue;
      const box = R(img); const fit = getComputedStyle(img).objectFit;
      if (fit === 'cover') { const k = (box.width / box.height) / (img.naturalWidth / img.naturalHeight); if (k > 2 || k < 0.5) add('picture-cropped', card, `box ${Math.round(box.width)}x${Math.round(box.height)}, photo ${img.naturalWidth}x${img.naturalHeight}`); }
    }
    const kv = card.querySelector('[class*=kpiValueRow]');
    if (kv && kv.scrollWidth > kv.clientWidth + 2) add('number-too-wide', card, txt(kv));
  }
  const overflowX = document.documentElement.scrollWidth - innerWidth;
  return { cards: cards.length, overflowX: overflowX > 1 ? overflowX : 0, issues };
}

async function checkOne(browser, base, target, width) {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width, height: 900, isMobile: width < 769, hasTouch: width < 769 });
    await page.goto(base + target.url, { waitUntil: 'networkidle2', timeout: 120000 });
    await page.waitForSelector('.report-chart, [data-report-revision] article', { timeout: 30000 }).catch(() => null);
    await new Promise((r) => setTimeout(r, 2500));
    const gated = await page.evaluate(() => !document.querySelector('.report-chart') && /password|jelsz/i.test(document.body.innerText));
    if (gated) return { gated: true };
    // scroll through so lazy content renders, then back to top
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
    await new Promise((r) => setTimeout(r, 1500));
    // measure twice, 1.5 s apart, and keep only problems present both times (charts resize after the rows settle)
    const first = await page.evaluate(inPage);
    await new Promise((r) => setTimeout(r, 1500));
    const second = await page.evaluate(inPage);
    const key = (i) => i.kind + '|' + i.title + '|' + i.detail;
    const stable = new Set(first.issues.map(key));
    return { ...second, issues: second.issues.filter((i) => stable.has(key(i))) };
  } catch (e) {
    return { error: String(e.message || e).slice(0, 160) };
  } finally {
    await page.close();
  }
}

const issueKey = (r, i) => `${r.url}|${r.width}|${i.kind}|${i.title}|${i.detail}`;

function summarize(results) {
  const byKind = {};
  const byWidth = {};
  for (const r of results) for (const i of r.issues || []) {
    byKind[i.kind] = (byKind[i.kind] || 0) + 1;
    byWidth[r.width] = (byWidth[r.width] || 0) + 1;
  }
  const measured = results.filter((r) => r.issues);
  return {
    pages: results.length,
    measured: measured.length,
    clean: measured.filter((r) => !r.issues.length && !r.overflowX).length,
    sidewaysScroll: measured.filter((r) => r.overflowX).length,
    gated: results.filter((r) => r.gated).length,
    errors: results.filter((r) => r.error).length,
    issues: measured.reduce((n, r) => n + r.issues.length, 0),
    byKind,
    byWidth,
  };
}

(async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (/messmass\.com/i.test(opts.base)) {
    console.error('Refusing to run against the live site. Start a local dev server and pass its URL.');
    process.exit(2);
  }
  const targetsFile = path.join(OUT_DIR, 'targets.json');
  if (!fs.existsSync(targetsFile)) {
    console.error(`No ${path.relative(process.cwd(), targetsFile)}. Run npm run report-layout:targets first.`);
    process.exit(2);
  }
  let targets = JSON.parse(fs.readFileSync(targetsFile, 'utf8'));
  if (opts.only) targets = targets.filter((t) => `${t.template} ${t.name} ${t.url}`.toLowerCase().includes(opts.only));

  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const jobs = targets.flatMap((t) => opts.widths.map((w) => ({ t, w })));
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: opts.concurrency }, async () => {
    while (next < jobs.length) {
      const { t, w } = jobs[next++];
      const r = await checkOne(browser, opts.base, t, w);
      results.push({ template: t.template, kind: t.kind, uses: t.uses, url: t.url, width: w, ...r });
      process.stdout.write(r.error ? 'E' : r.gated ? 'G' : (r.issues?.length || r.overflowX ? 'x' : '.'));
    }
  }));
  await browser.close();

  fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
  fs.writeFileSync(opts.out, JSON.stringify(results, null, 1));
  const s = summarize(results);
  console.log(`\npages ${s.pages}: measured ${s.measured}, clean ${s.clean}, sideways scroll ${s.sidewaysScroll}, gated ${s.gated}, errors ${s.errors}, issues ${s.issues}`);
  console.log('issues by kind', s.byKind);
  console.log('issues by width', s.byWidth);
  for (const r of results.filter((x) => x.error)) console.log(`error ${r.template} @${r.width}: ${r.error}`);

  if (opts.baseline) {
    const before = JSON.parse(fs.readFileSync(opts.baseline, 'utf8'));
    const beforeKeys = new Set(before.flatMap((r) => (r.issues || []).map((i) => issueKey(r, i))));
    const afterKeys = new Set(results.flatMap((r) => (r.issues || []).map((i) => issueKey(r, i))));
    const added = [...afterKeys].filter((k) => !beforeKeys.has(k));
    const fixed = [...beforeKeys].filter((k) => !afterKeys.has(k));
    console.log(`\nagainst baseline: ${fixed.length} gone, ${added.length} new`);
    for (const k of added.slice(0, 40)) console.log('  NEW', k);
  }
  console.log(`\nresult: ${path.relative(process.cwd(), path.resolve(opts.out))}`);
})();
