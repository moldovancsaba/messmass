# Report layout checker

A headless browser check of the client reports. It opens one real report per report
template in use, at 375, 600, 768, 1024 and 1440 px, and measures every chart card.
Run it before pushing any change to report rendering (`app/report/[slug]/*`,
`lib/report*`, report CSS), and fix what it finds before delivery.

It is a local tool. CI does not run it: it needs a running dev server that reads the
production database read-only.

## How to run

1. Start a local dev server from your checkout on port 3100 (`.env.local` must point at
   the Messmass database; the server only reads):

   ```bash
   npx next dev -p 3100
   ```

2. Pick the targets (one report per template in use, plus the six most used partner
   templates). Read-only: `find` and `aggregate` only.

   ```bash
   npm run report-layout:targets
   ```

3. Run the check (all targets x 5 widths, about 20 minutes with 3 pages in parallel):

   ```bash
   npm run report-layout:check
   # options: [baseUrl] --concurrency 3 --widths 375,1440 --only "chl" \
   #          --out .report-layout-check/after.json --baseline .report-layout-check/before.json
   ```

   It prints `.` for a clean page, `x` for a page with flags, `G` for a page behind a
   password and `E` for a page that did not load, then the totals by kind and by width.
   With `--baseline` it also lists the flags that are new against an earlier run.

4. Look at a flagged card before fixing or writing it off:

   ```bash
   npm run report-layout:shot -- http://localhost:3100/report/<slug> 375 "Card title" card.png
   ```

5. Optional: confirm a change did not alter any visible text (two local servers, before
   and after):

   ```bash
   npm run report-layout:compare -- http://localhost:3101 http://localhost:3100 /report/<slug>
   ```

Everything is written to `.report-layout-check/` (git-ignored: it holds real report
links). The scripts refuse to run against `messmass.com`: never point automated visits
at live client reports.

## What it measures

Per visible `.report-chart` card, measured twice 1.5 s apart (only flags present both
times count, because charts resize after the rows settle):

| Flag | Meaning |
| --- | --- |
| `spills-out` | a text sits partly outside its card |
| `text-over-text` | two texts overlap (not checked inside text and value-chain prose) |
| `text-over-graphic` | a text overlaps a bar track, column, picture or canvas (donut centre labels excepted) |
| `text-under-icon` | a text overlaps the KPI icon badge |
| `label-wraps-4+` | a short label (under 80 characters) wraps to 4 or more lines |
| `text-cut` | a text is clipped by `overflow: hidden` |
| `tiny-text` | font size below 11 px |
| `small-donut` | the donut canvas is smaller than 100 px on one side |
| `picture-cropped` | a `cover` picture box differs from the photo's aspect ratio by more than 2x |
| `number-too-wide` | a KPI value is wider than its row |
| sideways scroll | the page is wider than the window (`overflowX` in the result) |

## Known false positives

- **Brand Protection** cards (SZRT and Fanmass brand tables): the logo strip and the
  value rows are measured as overlapping texts although they render correctly. Confirm
  with `shot` and leave them.
- **Material icon ligatures** before the icon font loads are skipped on purpose; if the
  font is slow, a few `spills-out` flags with icon names may still appear in one of the
  two measurements and are dropped by the stability filter.
- **Gated pages** (`G`): reports with a page password show the password form and are
  not measured. Check those templates through another report of the same template or
  the admin preview.

## History

Built during the report layout audit (2026-11-30 to 2026-12-01). Baseline then: about
4,250 flags, mostly noise; after phases 1 to 3: 295 of 315 pages clean, 0 real issues,
the rest Brand Protection artifacts and gated pages.
