# Handover history, up to 2026-12-05

Moved unchanged from `HANDOVER.md` on 2026-12-20. Historical: where it differs from the current `HANDOVER.md`, the current one wins.


Last verified: 2026-12-05 evening (v12.9.7, `ad6adf17`). Older entries below keep their own dates.

**2026-12-05 evening: where everything stands and what is next (read this first; covers the work of 2026-11-29 to 2026-12-05).** Every open item below is a GitHub issue on its project board, written so it can be delivered from the issue alone (what is left, who, how to verify, done when). Register numbers are the owner's numbered items; the next free number is **700**. Boards: [{messmass}](https://github.com/users/moldovancsaba/projects/8), [{camera}](https://github.com/users/moldovancsaba/projects/24), [{fanmass}](https://github.com/users/moldovancsaba/projects/27), [{sso}](https://github.com/users/moldovancsaba/projects/13). Issues in `security-embargo` are private (exploitable until fixed) and sit on the board of the repo they fix.

*State now*
- messmass **v12.9.7** (`ad6adf17`) on `main`, GitHub CI and Vercel green. Fanmass `main` deployed by the deploy agent. Camera, sso and planetbrain have no changes since 2026-12-03.
- The two approved photo sources (owner 2026-12-05) work by themselves: (1) zip uploads on a Messmass event, (2) the local folder `/Users/Shared/Projects/szrt` (11,312 photos, all analysed). Uploads, folder photos and Camera results reach Messmass continuously; a photo is re-sent whenever its figures change. Nobody runs a re-send or fill by hand (owner rule: "we deliver the system, not the work of the system").
- Age groups are read per face by `qwen2.5vl:7b`. PZPN 493 of 493 done; Camera results carry `summary.ageGroups` (v12.9.6). The folder job fills 50 earlier photos per run: 5,851 of 11,312 still waiting on 2026-12-05 evening, about two days ([fanmass#207](https://github.com/moldovancsaba/fanmass/issues/207)).
- Folder photos reach an event **only on evidence** (owner answer 689): Fanmass links a photo to a match from the clubs and venues it reads, similar scenes and the match schedule, every 20 minutes; 20 events have Fanmass photos and the number grows by itself. The 2026-11-22 placement is retired (its file times are download times, and it spread photos evenly over every match of a club): AI Analytics no longer uses it (v12.9.7) and `scripts/reorganize-szrt-photos.ts` is deleted. Never re-run it, never build a time rule on the folder's file times. Unused restore code and the decision: [decisions/688-november-placement](https://github.com/moldovancsaba/planetbrain/tree/main/resources/decisions/688-november-placement) (do not apply).

*Open work, in the order to take it when we continue*
1. **691** Security alerts: dompurify and mongoose (2 high) → [messmass#634](https://github.com/moldovancsaba/messmass/issues/634).
2. **692** Phase 0 of the 2026-12-02 audit plan, 8 issues, mostly verification boxes from logs: [messmass#628](https://github.com/moldovancsaba/messmass/issues/628), [messmass#581](https://github.com/moldovancsaba/messmass/issues/581) (Sheets cron stays off), [camera#833](https://github.com/moldovancsaba/camera/issues/833), [camera#810](https://github.com/moldovancsaba/camera/issues/810), [fanmass#198](https://github.com/moldovancsaba/fanmass/issues/198), [fanmass#182](https://github.com/moldovancsaba/fanmass/issues/182), [fanmass#181](https://github.com/moldovancsaba/fanmass/issues/181), [sso#173](https://github.com/moldovancsaba/sso/issues/173). The private `security-embargo` repo holds 33 open items ([list](https://github.com/moldovancsaba/security-embargo/issues)); none is transferred to its public repo yet.
3. **693** Small report fixes: map links straight to the typed routes → [messmass#635](https://github.com/moldovancsaba/messmass/issues/635); pie chart form decided on the settled row height → [messmass#636](https://github.com/moldovancsaba/messmass/issues/636).
4. **694** Live checks of two Camera fixes: share links of waiting photos → [camera#840](https://github.com/moldovancsaba/camera/issues/840); the 15-minute Messmass sync retry (545) → [camera#841](https://github.com/moldovancsaba/camera/issues/841).
5. **695** Fanmass background work, checked and closed when done: [fanmass#204](https://github.com/moldovancsaba/fanmass/issues/204) (empty deepen loop), [fanmass#207](https://github.com/moldovancsaba/fanmass/issues/207) (age read of the folder).
6. **696** Plan phases 1 to 6 (register 672): 131 issues, none started, on the boards as Backlog (SOONER) and Roadmap (LATER) with the label `egm-2026-12` and milestones P1-P6. First: P1-01, admin role required for every write of the global setup routes → [security-embargo#40](https://github.com/moldovancsaba/security-embargo/issues/40). The plan is [PLAN.md](https://github.com/moldovancsaba/planetbrain/blob/main/resources/audit-2026-12-02/PLAN.md); each issue's full spec is in [audit-2026-12-02/issues](https://github.com/moldovancsaba/planetbrain/tree/main/resources/audit-2026-12-02/issues). Next.js 16 stays on the roadmap → [messmass#579](https://github.com/moldovancsaba/messmass/issues/579).

*Dated steps*
- **697** Camera photo-linking release 2 → [security-embargo#39](https://github.com/moldovancsaba/security-embargo/issues/39) (release 1 is [#38](https://github.com/moldovancsaba/security-embargo/issues/38)): allowed since 2026-12-04 15:11 Budapest time, only when capture-secret coverage is at least 99% and no event is live. Not shipped yet.
- **698** 2026-12-09: report page gate to `enforce` after counting `page_access.session_bypass_would_deny` log lines → [security-embargo#9](https://github.com/moldovancsaba/security-embargo/issues/9) (register 662); from 17:03 UTC the sso redirect allowlist to `enforce` after reading `sso_redirect_would_block` → [security-embargo#2](https://github.com/moldovancsaba/security-embargo/issues/2) (register 663); the same day the 7-day log check of [sso#173](https://github.com/moldovancsaba/sso/issues/173).

*Waiting on the owner (each issue says the step in plain words)*
- **576** Name the first event or partner for the SEYU report template and theme → [messmass#637](https://github.com/moldovancsaba/messmass/issues/637).
- **636** and **646** Point-in-time restore on the Atlas clusters, and one throw-away Atlas project for restore drills → [messmass#604](https://github.com/moldovancsaba/messmass/issues/604). **643** Uptime monitor with phone alerts → [messmass#602](https://github.com/moldovancsaba/messmass/issues/602). **644** A DNS name for the logos on Cloudflare R2 → [messmass#610](https://github.com/moldovancsaba/messmass/issues/610). **645** Off-machine backup place for the Fanmass Mac → [fanmass#195](https://github.com/moldovancsaba/fanmass/issues/195).
- **699** Camera phone checks or decisions: [camera#204](https://github.com/moldovancsaba/camera/issues/204) (diagnostics beacon), [camera#211](https://github.com/moldovancsaba/camera/issues/211) (deletion wording and retention), [camera#222](https://github.com/moldovancsaba/camera/issues/222) (installed app, large text), [camera#382](https://github.com/moldovancsaba/camera/issues/382) (e-mail width on a phone).

*Files these items point to* are in the private planetbrain repository: [resources](https://github.com/moldovancsaba/planetbrain/tree/main/resources) (audit, specs, the stopped 688 work with decision 689 in [decisions/688-november-placement](https://github.com/moldovancsaba/planetbrain/tree/main/resources/decisions/688-november-placement), and the [index of the local data backups](https://github.com/moldovancsaba/planetbrain/blob/main/resources/backups-index.md)).

*Rules that stay (from this period)*
- Never delete photos, files or records without the owner's explicit yes in chat (651). Ask before production data writes and user-visible changes on live events.
- Never press "Pull" on the AS Roma or SEYU Google Sheets: they have no UUID column, so a pull creates duplicate events ([messmass#581](https://github.com/moldovancsaba/messmass/issues/581)).
- Clicker reports and Fanmass reports stay apart (666): Drive or analysis counts are never written into an event's `stats`.
- Known and left as they are (no issue): the 7 Drive-app linked folders show "error" because Google Drive for Desktop is not running (not an approved source); 135 Arsenal/UEFA FanZone photos have no files left, so no age group; MTK's interactive report reads "2 of 2" because 95 photos were deleted on 2026-12-01.

**2026-12-03: photo upload (.zip) on an event for Fanmass (v12.9.0, owner answers 675 and 676).** The event box in `/admin/events` has "Upload photos (.zip)" below Drive Folders (`components/PhotoUploadsEditor.tsx`); the consent tick is required and stored. Parts of 4,000,000 bytes go to the private R2 bucket `messmass-photo-uploads` (`MESSMASS_R2_UPLOADS_BUCKET`); collection `photo_uploads` (`lib/photoUploads.ts`); Fanmass reads `/api/integrations/fanmass/photo-uploads*` with the integration key. Zips are never deleted automatically. Contract: [photo-upload-zip.md](https://github.com/moldovancsaba/planetbrain/blob/main/resources/specs/photo-upload-zip.md); routes in `docs/_audit/api-reference.md`.

**2026-12-02: production gate and branch protection (messmass#580).** `main` is protected (no force-push, no delete, enforced for admins) and the Vercel project promotes a production deployment only after the GitHub check `Verify` (`.github/workflows/ci.yml`) is green on that commit. Never rename the job; rollback of the gate: Vercel > Settings > Build and Deployment > Deployment Checks > remove `Verify` (`docs/operations/operations-release-steps.md`, section 5).

**2026-12-03: report layout last parts and typed report redirects (v12.8.4, registers 664 and 665, messmass#582).** Before any push that changes report rendering run the layout checker (`scripts/report-layout-check/README.md`: local dev server on :3100, `npm run report-layout:targets`, `npm run report-layout:check -- --baseline <earlier result>`); Brand Protection flags at 1024/1440 are known measuring artifacts. Category bars become columns in wide, short cells (`barFormFor`). Event reports carry KPI reference lines and a headline row from `kpiReferences` in `/api/projects/stats/[slug]` (partner average over the last 10 earlier public events, at least 3 with the figure, stored inputs only, no euro estimates; `lib/reportComparison*.ts`); the owner confirmed it for every KPI (answer 673) and wants only good news shown (674, v12.8.5): no line below the average, no headline row unless a KPI is above it; empty or zero charts and second values hide automatically. The catch-all `/interactive-report/<slug>` pages now only redirect to the typed routes (`lib/reportPaths.ts`); its feed API stays gated until `interactive_report.catchall_redirect` and API traffic are zero.

**2026-12-02: report access gate (v12.8.3, security-embargo issues 6-10, 14, 49; messmass#582).** One read gate, `gateScope` in `lib/pageAccess.ts`, for every report page and feed (ids per type in `lib/reportAccessIds.ts`, the interactive feed in `lib/interactiveReportAccess.ts`). `PAGE_ACCESS_SESSION_BYPASS` is `log` (unset) for 7 days: count `page_access.session_bypass_would_deny` in the Vercel logs by role and page type, then set it to `enforce`. The catch-all `/interactive-report/<slug>` pages are gated now and become redirects to the typed `/report/...` routes in the next release; their API stays (gated) until its traffic is zero.

**2026-12-02: scripts that wrote invented photo analyses removed (messmass#620, #627).** `scripts/allocatePhotosToEvents.ts` (fabricated analyses with full-document `replaceOne`, production by default) and `scripts/bridgeLocalStoragePhotosToEvents.ts` (the local SZRT photo import: moderation "completed", one box per counted person, projected = measured, events seeded with zero stats) are deleted; the guard also fails on a script that writes a literal moderation result or copies measured into projected. The bridge's earlier documents (`sourceType: 'local_storage'`, `_id` prefix `local_`, about 10,837) stay until the owner answers whether their invented fields become unknown; `tests/scripts-no-fanmass-analysis-writes.test.ts` fails CI when a script outside its reviewed allowlist writes `fanmass_camera_photo_analyses`, or when any script uses `replaceOne` on it. Documents an earlier run may have left (`sourceType: 'local_storage_pipeline'`) are only counted, never deleted, until the owner answers. Delete any local, uncommitted copy of the script.

**2026-12-01: state of messmass since 2026-11-21 (read this first).**
1. **How work lands now:** the owner is the only developer. No pull requests: run `publish-gate.sh --prepare` (full CI parity) before the commit, push straight to `main`, then `publish-gate.sh --verify-remote` until GitHub Actions and Vercel are green (workspace `AGENTS.md`). Every database write goes through the preflight skill (`--audit-clusters`, `--snapshot`, field-scoped `$set`, `--verify`). No AI attribution in commit messages: on 2026-12-01 every AI attribution line was removed from `main` in all five repos (history rewritten, file trees identical, messmass `main` ee55be6d became 177d8329; commit ids quoted in the docs were switched to the new ids) and a shared commit-msg hook (`/Users/Shared/Projects/.agents/hooks/commit-msg`) strips new ones. Worktrees and branches made before that sit on the old history: move them with `git rebase --onto origin/main <old base>` before reuse.
2. **One database cluster:** since 2026-11-23 (v12.3.52) production and local both use `messmass-cluster.r96vlxs` (database `messmass`); the dual-cluster wording in the 2026-11-20 and 2026-11-21 entries below and in older docs is out of date. The `messmass` database password and the Camera database password were rotated on 2026-11-29/30 after they leaked in public commits; a gitleaks secret scan with a MongoDB-URI rule runs in CI.
3. **Shipped 2026-11-24 to 2026-11-27 (v12.3.52 to v12.7.0):** club and brand logo registries, club clusters, partner directory deduplication (37 groups marked `merged`, nothing deleted), the 15-item sidebar, the event, partner and organization hubs and full-page editors (milestone 16, issues #565 to #574: built; on 2026-12-01 the boxes the code and tests prove were ticked, the rest wait for a signed-in look or have open gaps, see each issue), modal accessibility, proof-review page on GDS#81.
4. **Shipped 2026-11-29 to 2026-12-01 (unreleased section of the release notes):** review of the 125 unreviewed commits (register 541 to 559) and its fixes: open admin write routes closed, the bulk consent stamp of 2026-11-21 repaired on both sides, dangerous scripts deleted, Bitly connector removed (its numbers stay, nothing syncs). Reports: the layout audit (rows wrap by readable width, five widths checked on 61 templates), the SEYU Report Template and Theme with the admin preview page `/admin/report-preview`, the admin home search, "Total Photos Captured" = the larger of the typed tallies and the reviewed (approved + refused) count, every euro figure labelled "Estimate" with its method, drive and Camera photos no longer counted twice, unknown rates hidden instead of 0, registrations no longer used as opt-ins, 0:0 without a recorded result no longer a draw, hand-typed attendance and unsourced capacities flagged as "Unverified figures" in the event editor (field `unverifiedStats` on 120 events), bold/italic/links/line breaks in report text boxes, the Mr Vegas Fanzone report (Grand Slam of Darts 2026, from a contacts CSV, no personal data stored; `scripts/create-mr-vegas-fanzone-report.ts`).
5. **Before changing a report:** run the headless layout checker on every template in use at 375/600/768/1024/1440 px (recipe in the report layout audit notes) and look at a real phone for anything phone-only; reports read the database live, so a chart or block change in the database shows at once.
6. **Register closed 2026-12-01 evening:** 600 Camera zod/minimatch/cross-spawn fixed (camera 74df668f, 6db045be); 545 Camera retries failed pushes to messmass every 15 minutes (camera f686d87b); 546 was already on main (#502); 547 sso#159 merged and sso alerts fixed (sso#163); 549 planetbrain RFC committed (11ddbf91); 544/548/551: 176 stale worktrees and two old stashes archived as local refs `refs/archive/*` plus patches in `/Users/Shared/Projects/_backups/worktrees-20261201/` and removed; 591 Karate text fixed. **Still open:** 590 the Fanzone stand days (the contacts file has no sign-up times; Camera capture days could tell); 550: 516 a real-phone check of the reports (owner), 534 close the Pledge Camera event when its campaign ends (owner says when); 502 stays at the default (SZRT-only figures stay n/a in the global report). The release-notes version bump for the unreleased section has not been made.


**2026-11-21 (v12.3.51): Sports Venue Capacities, Match Outcomes & Weather Analytics Engine**
1. **Done (delivered, tested, verified across dual clusters):**
   - **Level 0 Contract Alignment:** Integrated `planetbrain/Architecture/schemas/messmass/matchday-analytics.json` and `venue-directory.json`. Created `data/venue-directory.json` with 30 canonical Hungarian sports stadiums and indoor arenas (capacities, geo-coordinates, indoor tags, aliases).
   - **Open-Meteo Integration & Venue Catalog:** Built `lib/weather/openMeteoClient.ts` for historical hourly weather retrieval with caching and indoor indicators (`Outside: X°C · Indoor 🏟️`). Built `lib/sports/venueCatalog.ts` with multi-sport disambiguation (DVTK, FTC, UTE, DEAC, Sopron, Győr).
   - **Matchday Ingestion & Cluster Parity:** Built `scripts/enrich-matchday-analytics.ts` and enriched 76 projects in `camaraclastar` (456,316 total seat capacity, 223,200 attendance) and 74 projects in `messmass-cluster` (619,817 capacity, 270,881 attendance).
   - **Formula Engine & Aggregation:** Added `stadiumCapacity`, `capacityUtilizationRate`, `visualCaptureRate`, `totalVenueCapacity`, `homeWinRate`, `visitorWinRate`, and `drawRate` to `lib/formulaEngine.ts` and `lib/interactiveReportAggregator.ts`.
   - **GDS#81 Frontend Components:**
     - `ExecutiveHeroKpis.tsx`: Added Stadium Capacity, Visual Capture Rate, Win Rate, and Matchday Climate cards.
     - `AudienceInvolvementFunnel.tsx`: Multi-tier audience funnel (Stadium Capacity Inventory -> Gate Attendance -> Photo Capture -> Marketing Opt-in Leads).
     - `MatchOutcomesChart.tsx`: Added Home vs Draw vs Visitor outcome distribution bar.
     - `StadiumCapacityChart.tsx`: Added venue capacity leaderboard with fill rate progress and kickoff weather badges.
     - `WeatherTurnoutCorrelationMatrix.tsx`: Weather vs turnout correlation matrix (ambient kickoff temperature and precipitation vs stadium capacity fill rates).
     - `DatabaseValueForSponsorsChart.tsx`: Sponsor database commercial valuation by industry with standard European CPL benchmarks.
     - `MatchesTable.tsx`: Added Venue & Capacity, Result / Score outcome badges, Gate Attendance & Fill Rate %, and Weather indicators.
     - `OverviewTab.tsx` and `SzrtHeader.tsx`: Integrated all new visual charts and match data tab.
   - **Verification:** Ran 160 test suites (1,409 passing tests) and `tsc --noEmit` clean.

**2026-11-20 (v12.3.51): Fleet Documentation, SSOT & Architecture Remediation**
1. **Done (merged, verified across fleet):**
   - **Fleet Version Lockstep (`v12.3.51`):** Synchronized `messmass`, `camera`, `fanmass`, and `savetheworld` to `12.3.51` in lockstep. Updated 26 internal documentation version headers, operations release notes, and [fleet-version-policy.md](../../_audit/fleet-version-policy.md). Passed `npm run version:verify`.
   - **Project Board 8 Governance:** Re-aligned GitHub Project 8 (`{messmass} - From IDEA to LIVE`) by archiving old sprint packs and establishing Milestone 16 (`Dedicated Admin Workspaces & Setup Architecture`) with issues `#565`–`#574`. Documented in [project-board-movement-log.md](../../operations/project-board-movement-log.md).
   - **Level 0 Ground Truth Contracts:** Added canonical JSON schemas in `planetbrain/Architecture/schemas/` (`fanmass/photo-analysis-v2.json`, `messmass/report-style.json`, `messmass/entity-hierarchy.json`). Certified 0 schema drift via `./scripts/diff-schema.sh`.
   - **Canonical Charts & Layout Suite:** Published comprehensive documentation in `docs/charts/`:
     - [charts-overview.md](../../charts/charts-overview.md): All 8 chart types (`kpi`, `pie`, `bar`, `text`, `image`, `table`, `value`, `valuechain`).
     - [charts-formula-engine-specification.md](../../charts/charts-formula-engine-specification.md): Two-stage evaluation, AST grammar, percentage auto-averaging, value formatting.
     - [charts-theme-and-styling-guide.md](../../charts/charts-theme-and-styling-guide.md): `useReportStyle`, CSS tokens, Material Icon badges, monochrome and multi-slice color ramps.
     - [charts-layout-v2-grid-system.md](../../charts/charts-layout-v2-grid-system.md): 6-unit grid, content-driven row heights, block coalescing, zero-data suppression.
   - **Architecture & KYC Modernization:** Updated [docs/architecture.md](../../architecture.md) detailing dual-cluster MongoDB (`camaraclastar` vs `messmass-cluster`), single-entity CRUD, and cache invalidation policies. Published [kyc-formula-architecture.md](../../architecture/kyc-formula-architecture.md), [algorithms-and-derived-metrics.md](../../architecture/algorithms-and-derived-metrics.md), and [privacy-zero-trace-erasure.md](../../architecture/privacy-zero-trace-erasure.md).
   - **Verification:** Ran 160 test suites (1,409 passing tests) and `tsc --noEmit` clean.

**2026-11-06:**
1. **Done (merged, deployed to `messmass.com`):**
   - **Editorial Report System Redesign (`eaaa5276`, `e491790d`):**
     - Upgraded LayoutV2 block calculation (`lib/layoutV2BlockCalculator.ts`) to a 6-unit desktop grid (`MAX_BLOCK_UNITS = 6`) with content-driven row heights (`124px` compact KPI rows, `340px` bar/pie rows, `380px` image rows) and multi-row block coalescing (`coalesceReportBlocks` in `app/report/[slug]/ReportContent.tsx`).
     - Eliminated mobile KPI vertical dead space (`min-height: 250px` bug) and activated a 2-column `.metricRow` mobile KPI grid (`app/report/[slug]/ReportContent.module.css`).
     - Redesigned KPI, horizontal bar, and donut card anatomy (`app/report/[slug]/ReportChart.tsx`, `app/report/[slug]/ReportChart.module.css`, `components/CellWrapper.module.css`).
     - Added `StyleGuardian` (`lib/theme/styleGuardian.ts`, `tests/theme/styleGuardian.test.ts`) enforcing a 3-tier neutral ink hierarchy, hairline borders, WCAG contrast checks, and a 5-step monochromatic brand tint ramp (`deriveBrandRamp`) for bar charts.
     - Upgraded `evaluateFormula()` (`lib/formulaEngine.ts`) and `lib/contentSlots.ts` with on-the-fly derived KYC metrics (`allImages`, `totalImages`, `remoteFans`, `stadium`, `totalFans`, `totalUnder40`, `totalOver40`, `socialVisit`), legacy `[TEXT_1]`/`[IMAGE_1]` slot resolution, and automatic zero-total Pie/Bar suppression (`lib/report-calculator.ts`).
     - Sanitized 38 `report_styles`, normalized chart unit widths across `data_blocks`, and updated `report_templates` and `reports` to `desktopUnits: 6` in MongoDB Atlas.
   - **Cloudflare R2 Complete Image Recovery (`0e0c0ffd`):**
     - Recovered all 224 cold-storage `i.ibb.co` URLs into Cloudflare R2 (`/reports/<sha256>.<ext>`), mapped all 7 legacy 404 partner badges to their authoritative R2 partner logos (`/logos/<sha256>.<ext>`), and updated all 511 affected fields across 172 MongoDB documents (`projects`: 171, `v3_activities`: 194, `v3_entities`: 90, `partners`: 48, `report_variants`: 7, `bitly_links`: 1).
     - Confirmed **0** remaining `ibb.co` / `imgbb.com` URLs and **0** remaining `/assets/placeholders/image-missing.svg` references across all 71 MongoDB collections.

**2026-10-11:** messmass, camera, fanmass, try-on and savetheworld are on 12.3.42 (version only everywhere except camera); camera carries the work of 2026-10-10 to 2026-10-11 (journey analytics, no IP addresses stored with photos, a shown/required setting for every checkbox, the public-gallery permission as a setting, the four-way camera mode, the try-on integration removed from the app), messmass the matching guides and clean-up.

**2026-10-13: what messmass did since the 2026-10-12 pass, what is next, what is open.** This supersedes item 2 of the 2026-10-12 pass below (the route for the camera counters is no longer open). The camera handover (`HANDOVER.md` in the camera repo, "Status 2026-10-12, end of day", item 16) is the one page for the whole fleet; this is messmass's part.
1. **Done (merged, deployed):**
   - PR 481: `POST /api/integrations/camera/events/[messmassEventId]/photo-stats` (`lib/cameraPhotoStats.ts`). Only names that match `^camera_[a-z0-9_]{1,80}$` are accepted (one other name refuses the whole request); each value is written as `stats.<name>` with one `$set`, with an audit copy in `cameraPhotoStats`; each name is registered once in `variables_metadata` (category Camera, not offered in the clicker, not editable in manual mode, never overwritten). The merge console and `applyMerges` skip and refuse the `camera_` namespace. Looked at on 2026-10-13, read only: `POST https://www.messmass.com/api/integrations/camera/events/<id>/photo-stats` without the secret answers 401 `invalid_camera_secret`, like `link-stats`. **Nothing has been sent to it: camera's push is off.** Since camera PR 635 (merged 2026-10-13 07:30 UTC) a global admin can switch it on with the button on the Messmass tab of an event's Analytics in camera (`PATCH /api/admin/settings/messmass-counters`); before that there was no switch (the first version of this block said so). The route was tested with fakes only, never against a database.
   - PRs 482 and 483: the approving-photos guide (English and Hungarian) and the camera analytics guide for the one-photo screen, the vetting words and the counters; `docs/features/features-camera-photo-counters.md` lists the counters and how they map to the older variables (`female`, `scarf`, `genAlpha` ...).
2. **Next:** nothing in messmass is needed for the match on 2026-10-16. When camera's push is switched on (the owner decides, after looking at the preview on a real event), watch the first push on one real event: the new names appear in the variable catalog (category Camera) and in that event's `stats`.
3. **Open:**
   - **2026-12-02: the nightly sheet cron is switched off (messmass#581, removed from `vercel.json`, v12.8.1); v12.8.2 makes the pull field-level (`stats.<key>` per mapped, non-empty column, `lib/googleSheets/sheetEventUpdate.ts`), partner-scoped (foreign UUID rows skipped and listed) and on `config.dbName`. Before the cron goes back: preflight, read-only duplicate-UUID count, the owner's yes on the partial unique index, one `dryRun: true` pull compared with the stored stats.** Until then the text below describes the old behaviour: The Google Sheets sync replaces the whole `stats` of a sheet-linked event: both the bulk pull and the single-event pull in `lib/googleSheets/pullEvents.ts` write `stats` as the object built from the sheet's columns (cron `30 4 * * *` in `vercel.json`), which removes `camera_*` there until camera's next push. The owner said to leave it for now.
   - The hashtag report route `app/api/hashtags/[hashtag]` adds a fixed list of keys, so it does not add `camera_*`. The owner said to leave it for now. How the partner, organisation and filter reports, the CSV export and the KYC source tag treat the new variables is in `docs/features/features-camera-photo-counters.md` ("Things to know when building reports"); it was not re-read in this pass.

**2026-10-12, end of day: what messmass did, what is next, what is open.** The camera handover (`HANDOVER.md` in the camera repo, "Status 2026-10-12, end of day") is the one page for the whole fleet; this is messmass's part.
1. **Done since the 2026-10-11 pass (merged, live):**
   - Partner template (PR 474, issue 430): the report template and style find an event's partner through `partner1Id` (`lib/projectPartnerRef.ts`; the legacy `partner1` stays as a fallback because `/admin/project-partners` still writes it). **Visible change:** an event whose partner has a template or style and that has none of its own now shows the partner's.
   - Rate limits and drift (PR 475, issue 470): reads 500 to 120 a minute per IP and path; report pages (`/report/`, `/partner-report/`, `/filter/`, `/hashtag/`) are the public class at 60 a minute; about 15 wrong statements in `docs/architecture.md`, the READMEs and comments fixed; the drift register is at 85 entries (stamp `9544f766`).
   - Dependencies (PRs 478, 479, 476, 477): unused test and lint packages and a dead Google Sheets client removed; ESLint 8 to 9 with `eslint.config.mjs`; the sprintf-js chain gone (alert 47 closed at the root); `lib/clipboard.ts` replaces `document.execCommand('copy')` in two admin dialogs; `npm test` runs `node --no-sparkplug` because of a V8 garbage-collector bug in Node 24.19.0 on macOS arm64 (SIGSEGV in a jest worker; documented in `AGENTS.md` and `docs/architecture.md`, retire the flag after a Node update); `jest.setup.js` mocks the Mongo client for every suite. Packages 885 to 835; `npm audit` 5 high (dev only, no patched release: `braces` through `eslint-config-next`), 0 in production.
   - The CI actions run on the Node 24 versions and the workflow ran green on `ubuntu-26.04`.
2. **Next:** nothing in messmass is needed for the match on 2026-10-16. The owner looks at one event whose partner has a report template (camera test plan T50) and at one report under the new limits (T48, T49). After the match: the messmass route and triggers for the journey counters camera computes (they stay off until the owner decides).
3. **Open, not delivered:**
   - Issue 430: acceptance box 1 waits for the owner's look; `/admin/project-partners` still writes and reads only `partner1`/`partner2` (an event assigned there gets its template but not its hero logos; writing `partner1Id`/`partner2Id` is a data-write decision, drift entry 83).
   - Issue 465: `middleware.ts` to `proxy.ts` for Next 16, and ESLint 10 (blocked by `eslint-plugin-react`, `-jsx-a11y` and `-import`, whose peer ranges stop at 9).
   - Issue 470: four small decisions (the unused `app/api/debug/notifications` route, an unused admin component, two login-page codes nothing emits, a stale line reference in the fleet map). Issue 469 (the Bitly status call on the strict connection) is closed for now.
   - GDS 6.3.0 against camera's 6.8.0: a trial swap of the four vendored tarballs passes type-check, lint, all 1,087 tests and the build; the real cost is an untested visual click-through of the admin on phone and desktop. It would also unblock `@sovereignsquad/gds-eslint-config`.
   - 40 unused source files listed by `knip` need a code review (not a dependency review); `dotenv` and `typescript` sit in `dependencies` but only scripts and the build use them; the sign-in limit of 5 per 15 minutes per IP can lock out an office where more than five people sign in; `node-domexception` (production, inert on Node 24) has no clean removal.
4. **Rules that apply here:** the AI attribution policy in `AGENTS.md` (no trailers, no "generated" lines); `main` needs a passing `Verify` and the branch up to date, so every merge makes the other open pull requests BEHIND (`gh pr update-branch`, about four minutes each; overlapping `package-lock.json` and `docs/architecture.md` changes need the recipe in the 2026-10-12 pull request notes: take the other side's lock, `npm install --package-lock-only`, restore the `libc` entries npm 10.9 drops, `npm run architecture:generate`); `npm run docs:audit` rewrites two timestamps in `docs/_meta`, commit them only in a docs pull request that expects it.

**2026-10-11, end of day (earlier pass): what messmass did, what is next, what is open.** The camera handover (`HANDOVER.md` in the camera repo, "Status 2026-10-11, end of day") is the one page for the whole fleet; this is messmass's part.
1. **Done (merged, live):** version 12.3.42; the obsolete and deprecated sweep (PR 463: the events list's Camera button opens camera's `/admin/vetting`, dead config removed, guides and fleet docs brought in line with camera); dependency audit (PR 464); the inventory scanner sync with stable output (PR 467); the drift register re-verified against the code (PR 468, 80 entries, the stamp is current again; the check fails once the stamp is more than 90 commits behind `main`, so re-stamp it before then); the CI actions on the Node 24 versions (PR 471); the guides for approving photos, camera mode, analytics (Journey tab), checkbox settings, gallery permission, sample selfies, the giant screen and the new one for the stadium backgrounds and QR texts (PR 472).
2. **Next:** nothing in messmass is needed for the match on 2026-10-16. After it: the messmass route and triggers for the journey counters camera computes (they stay off until the owner decides); the guides follow every camera change (the definition of done).
3. **Open, not delivered:** issue 430 (report-config reads the legacy `project.partner1` while projects store `partner1Id`); issue 465 (deprecated code: `document.execCommand('copy')` in `PasswordModal.tsx` and `SharePopup.tsx`, `middleware.ts` to `proxy.ts` for Next 16, the ESLint 8 toolchain); issue 469 (**check first**: `app/api/bitly/recalculate/route.ts:204` calls `distinct()` on the strict Stable API connection, which the release notes record as failing; only the GET status endpoint is at risk); issue 470 (the other drift findings: the rate-limit class keyed on the deleted `/stats/` route, five wrong or missing claims in `architecture.md`, small leftovers); messmass is still on GDS 6.3.0 while camera is on 6.8.0.
4. **Rules that apply here:** the AI attribution policy in `AGENTS.md` (no trailers, no "generated" lines); `main` needs a passing `Verify` and the branch up to date, so every merge makes the other open pull requests BEHIND (`gh pr update-branch`, about four minutes each); `npm run docs:audit` rewrites two timestamps in `docs/_meta`, commit them only in a docs pull request that expects it.

**2026-10-10:** messmass, camera, fanmass and try-on are on 12.3.41 (savetheworld since 2026-10-05); camera carries the work of the week (vetting with marking the people, the camera mode setting, sample selfies, the journey page order), messmass the matching guides in `docs/guides`.

**2026-10-02 status (verified against git, GitHub, Vercel and the local Mac)**
*(Since 2026-10-10 camera has no try-on integration and no image.direct callback any more, camera issue 557, so the try-on and image.direct statements in this block are history; see the 2026-10-11 pass in `docs/_audit/fleet-architecture.md`.)*
- **Versions and production.** messmass, camera, fanmass, try-on and savetheworld
  are on 12.3.40 (sso 5.41.0). messmass `f0225e24`, savetheworld `052ef84` and
  sso `5f2bc1fe` are what production serves; CI is green on every `main`. camera
  `main` is at `b842d32` (live) with five commits after 12.3.40 and no version bump
  (see "image.direct" below).
- **Editor fix is working in use.** 32 saves landed on the second event that had
  been all zeros after the 2026-09-30 deploy; it now holds 18 non-zero values.
  Tracked on the board as #421 (done).
- **Paused on purpose (owner):** the try-on and fanmass services on this Mac
  (stopped and disabled, ports closed) and try-on on every camera event. messmass's
  `fanmass_dashboard_snapshot` documents therefore stopped updating (newest push
  received 2026-09-29 10:21 UTC). Restart steps: the memory note "tryon-fanmass-paused" or the try-on and
  fanmass RUNBOOKs.
- **Protection.** `main` in messmass, camera and sso requires a PR and a passing
  check, applies to admins, and blocks force-pushes. Every change to those repos
  goes through a PR. camera also has a Vercel Firewall rule rate-limiting
  `POST /api/submissions` (100 a minute per IP).
- **Dependency alerts: 0 open in messmass, camera, sso and fanmass (2026-10-04).**
  They were messmass 5, sso 16 (two critical `next`), fanmass 5 and camera 11 on
  2026-09-28 to 10-02. Cleared by merging the Dependabot fixes and, where
  Dependabot could not, by hand: `sharp` (the `next` bump in sso only widened its
  allowed range, so the lockfile had stayed on the vulnerable 0.34.5) and
  `@tiptap/*` (a dead transitive dependency of the vendored design-system
  package, pinned through `overrides` in sso, camera and fanmass). sso moved to
  `nodemailer` 10, checked against its pooled SMTP usage with a local fake server
  before merging. `npm audit --omit=dev` is 0 in sso and camera. The `npm audit`
  highs that remain in sso are its jest and eslint dev toolchain, which ships
  nothing. New advisories appear daily, so re-check after merges.
- **image.direct (new, separate repo).** camera is being connected to a separate
  renderer app that is meant to replace the local try-on worker. Camera's callback
  handler is implemented and default-disabled; dispatch is not built; no event uses
  it. Contract: camera `docs/IMAGE_DIRECT_INTEGRATION.md`; fleet map edge E8;
  tracking in camera #162 to #166 and #170. An earlier idea of a camera-hosted
  gateway for third-party renderers (design draft on the local `try-on` and
  `camera` branches `feature/tryon-partner-gateway`) is not being built.
- **Closed 2026-10-05:** messmass #299 and fanmass #69 (the one-off "adopt existing
  camera partners and events" backfill, already run once in production and verified;
  never merged) and camera #118 (fleet audit P2+P3, delivered). The branch
  `feat/camera-adopt-reverse` is kept in both repos. camera's equivalent #88 was
  closed on 2026-09-30. fanmass #69 also holds a standalone idea worth reviving if
  fanmass returns: reuse a batch by `cameraEventId` in `_ensure_project_for_event`.
- **Board.** Project 8: #421 and #422 added as done; #343 (fanmass release gate)
  moved to Backlog while fanmass is paused; #356 (fleet epic) stays open as the
  tracker.

**2026-09-30 addendum (v12.3.39 and v12.3.40)**
- **Event editor incident and fix (v12.3.39, PR #417).** An event with no edit
  password opened its editor for the operator, but every `PUT /api/projects`
  answered 401 and the editor showed "Save Error" for 3 seconds, then "Ready"
  (PZPN x Bosnia and Herzegovina, 2026-09-27; the cause landed in 243b9088 on
  09-16). The loader now issues a signed grant when the editor is opened by its
  edit link and has no password, editors show a persistent "Not saved" status and
  keep unsaved values on the device, an editor that cannot save is read-only,
  saves are field-level, and partner editors need an admin session or a password.
  Details: release notes `[v12.3.39]`, `docs/features/features-authentication.md`
  "Page-access grants and editor saves".
- **Vercel deploys failed 2026-09-28** with "Resource provisioning failed" until a
  suspended Atlas Marketplace resource connected to the project was disconnected
  (see the memory note "vercel-resource-provisioning-failed" or the release notes).
- **Owner decisions 2026-09-30:** try-on and fanmass are paused (local services
  stopped on purpose; `tryOn.enabled` off on every camera event); messmass and
  camera keep separate logins (`client_credentials` not enabled for their SSO
  clients); the fan-selfie consent question is closed with no change; branch
  protection on `main` now applies to admins and blocks force-pushes in messmass,
  camera and sso (the old bypass list for the owner, the ChatGPT Codex connector
  and Cursor was removed from messmass).
- v12.3.40 is version-only here (camera removed its try-on sync cron).

**2026-09-28 addendum (what happened after the 2026-09-07 entry below)**
- **2026-09-08 remediation**: scripts prune and dead-code removal (#352),
  fleet inventory-drift CI gate (#355), all 71 GDS forbidden-color findings
  cleared and the compliance check made blocking (#387, v12.3.26), GDS
  installed from vendored tarballs (v12.3.29), fleet version re-aligned
  (12.3.28), savetheworld added to the fleet map (v12.3.31).
- **2026-09-09**: API keys decoupled from login passwords (5e0405d7, #397);
  the docs gate hard-fails on stale or unresolvable contract stamps (#346).
- **2026-09-16/17**: sponsorship platform Phase A (#226–#236, #244) and a
  security wave (#388–#397, #400/#406/#407) went to `main` as 80 commits
  without release notes; they are recorded under "Also shipped since
  v12.3.36" in the `[v12.3.37]` entry of
  [docs/operations/operations-release-notes.md](../../operations/operations-release-notes.md).
- **2026-09-28 alignment audit (v12.3.37)**: fanmass web crash-loop fixed
  (fanmass f3fa7cb), camera publish-selfies scoped to its event (camera
  8b99e60), API-key management role-gated (admin/superadmin only), version
  bumps no longer rewrite doc history (`npm run version:update` edits stamp
  lines only).
- **Open**: messmass#343 (needs a live SSO browser session; fanmass is paused
  by the owner); the stakeholder flow needs its `stakeholder-callback` redirect_uri
  registered on SSO before it is reachable (0a0e9f49), no route consumes the
  `stakeholder-session` yet, and its error redirect `/stakeholder-access` has
  no page; fanmass has no `apiKey` configured, so its key-gated routes
  (including the analytics-summary pull messmass makes) answer 401
  `api_key_not_configured` (see the fleet map's 2026-09-28 notes); two dead
  routes still call the retired SSO `/api/validate` (drift register §7);
  Dependabot alerts in sso and fanmass (camera has been at 0 since 2026-09-29).

**2026-09-07 (v12.3.22, live)** — password-protected event reports work
end-to-end for the first time: `/report/[slug]` now renders the password
prompt via its server layout (same gate as partner-report), and the
`useReportData` fallback to the never-built `GET /api/v3/activities/{id}`
was deleted — it had been turning every protected report's 401 into
"Failed to Load Report — The string did not match the expected pattern".
Details: release notes `[v12.3.22]`, `docs/audits/lld/findings.md` F-001
(2026-09-07 addendum), `docs/operations/operations-learnings.md`. CI's
`Verify` job was failing at `npm ci` with a GitHub Packages 403
(sovereignsquad org billing limit); resolved in v12.3.29 (174f80ed) by
installing GDS from vendored tarballs under `vendor/gds/`.

**Fanmass Unified Dashboard & Settings v1 shipped this session**
(messmass#336–#342, plus fanmass#79–#81 in the sibling repo). `/admin/fanmass`
went from a static five-card outbound-link grid to a native, tabbed
dashboard (Executive Dashboard, Analytics, Run Control, Entity Curation,
Settings) fed by a new asynchronous push/poll channel — Fanmass has no
public URL and is the caller on every channel except one: messmass's
`/sync` and `/callbacks` pull the analytics summary from `FANMASS_BASE_URL`
(blocking, 15s timeout; 405d673d). *(Superseded, note added 2026-11-15: since
8b264603, 2026-10-20, both routes answer 410 Gone and call nothing, so Fanmass
is now the caller on every channel; the dashboard snapshot and rescan channels
of this block answer 410 as well. The pull code (`syncFanmassAnalytics` in
`lib/fanmassIntegration.ts`, `FANMASS_BASE_URL`, `FANMASS_API_KEY`) was removed on 2026-11-15.)* The new channel mirrors the existing
`ai_rescan_requests` pattern rather than inventing a new mechanism. See `docs/operations/operations-release-notes.md`'s
`[v12.1.89]` entry for the full file list and known limitations.

**Two coordination gaps found and closed while implementing, not left as
open TODOs**: (1) `fanmass#340`'s stop-batch command needs a `runId`, which
the originally-scoped snapshot payload didn't carry — added `activeRun` to
fanmass's `build_dashboard_snapshot()`. (2) `fanmass#341`'s issue draft
assumed `entity.confirm_cluster`/`reject_cluster` meant reclassify/delete on
the entity catalog; the real dispatcher (fanmass#80) uses them for
face-cluster confirm/reject, a different concept, and has no delete
handler at all — the UI was built against what the dispatcher actually
does, and the delete button was deliberately left out rather than wired to
a command type that would sit "unrecognized, pending forever."

**Not done — messmass#343 (release-gate issue), the initiative's capstone**:
requires a live SSO-authenticated browser session (screenshots, real
click-throughs) and both processes running against each other, neither of
which this session had access to. Everything gate-able without a browser
session (full local `type-check`/`lint`/`test`/`style:check`/`build`,
grep-verified no Messmass→Fanmass call path in the new code, three-layer
settings-allowlist rejection proven via `tests/fanmass-settings-allowlist.test.ts`
+ fanmass's `scripts/smoke_settings_writeback.py`) is done; the rest needs a
human operator with real admin credentials.

---

## 0. Prior housekeeping session (2026-08-17, v12.1.88, committed/pushed/CI-green)

**Housekeeping done that session** (repo hygiene sweep, all verified):
- `coverage/` (456 tracked files) untracked and added to `.gitignore` —
  it's `npm run test:coverage` output, never should have been committed.
  This stops further growth of the 460MB `.git`; it does **not** shrink the
  existing history — that needs a `git filter-repo` pass, which rewrites
  every commit SHA and requires a coordinated force-push + all-clones
  re-clone. Deliberately not done unilaterally; get explicit sign-off
  first if you want to reclaim that space.
- `Archive.zi2.zip` (3.7MB, a macOS-zipped snapshot of old `app/` files
  including `__MACOSX/` cruft and `.DS_Store`) removed — violated
  `docs/root-structure.md`'s own canonical-root list and had no reachable
  purpose.
- `ADMIN_PASSWORD` removed from `.env.example` — confirmed dead: not read
  anywhere in live `app/`/`lib/` code except the unused `config.adminPassword`
  field binding and an entirely unreferenced demo module
  (`lib/shareables/auth/passwordAuth.ts`, which also hardcodes an
  `'admin123'` fallback — dead code, not a live vuln, but worth deleting in
  a future pass). Local admin login is 410 Gone; this var did nothing.
- Stale GDS version references fixed in `README.md` and
  `docs/coding-standards.md` — both said GDS packages resolve from the
  **published registry at 3.9.0**, which was backwards: the real, current
  mechanism is vendored GitHub Release tarballs under `vendor/gds/` at
  **6.2.0** (registry install was tried and abandoned — see the GDS section
  below). `docs/coding-standards.md`'s own `**Version:**` header was also
  stale at 12.1.16 (from June) — bumped to 12.1.88.
- `README.md`'s version badge and "Current release version" line were
  stale at v12.1.85 — bumped to v12.1.88. Note `npm run version:verify`
  does **not** catch README drift — it only gates `package-lock.json` (×2)
  and the release-notes entry. The `docs/architecture.md` /
  `docs/low-level-design.md` `Version:` headers are separately correct
  (already 12.1.88) but are a **manual** bump, not automated by
  `scripts/update-version.js` — that script only touches the lockfile and
  release notes. Don't assume "ran version:update" covers doc headers.
  (Superseded in v12.3.37: `version:update` now also bumps the `Version:`
  stamp line of every current doc, and nothing else.)

---

## 1. Standing rules for this repo (apply to everything below and everything after)

- **Every push to `origin/main` gets a version bump.** Not optional, not
  something to ask about — established as a hard rule after explicit user
  correction earlier in this engagement. Mechanics: set the new version in
  `package.json`, run `npm run version:update` (syncs the lockfile and every
  current doc's `Version:` stamp; never a find-and-replace of the old version
  string), add a release-notes entry, then run `npm run preflight`.
- **Every push gets watched to completion in CI**
  (`gh run watch <id> --exit-status`), never assumed green from a
  successful `git push`.
- **Never claim a UI/data fix works without checking the real thing** — a
  running app, a live database read, a browser screenshot. Type-check and
  lint passing is necessary, not sufficient. This exact lesson got relearned
  twice this session (see section 3 below).
- **AI-branding ban**: no `Co-Authored-By`, no assistant names, no session
  links anywhere — commits, PRs, code, docs, UI, logs, config.
- messmass's real quality gate is `.github/workflows/ci.yml`:
  `type-check`, `lint`, `test`, `style:check`, `version:verify`,
  `docs:audit`, `inventory:check`, `gds:sync`, `gds-compliance check`
  (blocking since v12.3.26), `comments:check`, `comments:versions`,
  `architecture:check`, dependency + layout-grammar guardrails, `build`.
  `npm run preflight` runs the same list locally with one exit code.

---

## 2. GDS adoption plan — now on 6.3.0, Phase 4b/5/6 still open

Separate, older effort, still genuinely mid-flight. The original plan file
no longer exists; this section is the record.

**Done and pushed** (verified, CI-green): Phase 0 (baseline), Phase 1 (fixed
3.9.0-vs-6.0.0 version drift, on GDS 6.3.0 via vendored GitHub Release
tarballs under `vendor/gds/` — registry install was tried and abandoned),
Phase 2 (`gds-adoption.json` governance manifest), Phase 3 (root
`GdsProvider` is the only provider in the tree — no raw `MantineProvider`,
no nested per-route workaround), Phase 4a (17 of ~80 `theme.css` color
values aliased to GDS/Mantine CSS variables — the ones verified
byte-identical; the rest have no exact GDS equivalent, Tailwind-derived vs.
Open Color-derived palettes), Phase 5 component 1 of 10
(`ConfirmDialog` retired for `GdsConfirmProvider`/`useGdsConfirm`).
camera was also on GDS 6.3.0 at 12.3.37; it has since moved to 6.8.0 (camera 12.3.41, its own vendored tarballs), messmass stays on 6.3.0.

**Open — Phase 4b**: token bridge, remainder. Most of `theme.css`'s
remaining ~63 color values have no exact GDS match — retiring them needs a
deliberate replacement-color choice + visual review, not a mechanical
alias. Genuinely unstarted.

**Open — Phase 5**, 9 of 10 components remaining, in this order (smallest
blast radius → largest, per the plan's own reasoning):
`components/modals/BaseModal.tsx` → `AdminModal`/`GdsModal`;
`components/modals/FormModal.tsx` → `AdminCrudForm`;
`components/admin/AdminActionRail.tsx` → `ActionBar` (update
`tests/admin-action-rail.test.tsx` +
`tests/mobile-admin-action-contract.test.ts` in the same PR);
`components/UnifiedCardView.tsx` → `AdminResourceGrid`;
`components/UnifiedListView.tsx` → `AdminDataTable`/`ResponsiveDataView`
(may collapse with the previous one — GDS names `ResponsiveDataView` as the
canonical target for exactly this list/card-toggle pattern);
`components/UnifiedAdminHeroWithSearch.tsx` → `PageHeader`;
`components/UnifiedAdminPage.tsx` → `AdminResourceManager` (orchestrator,
migrate after the three above since it composes them);
`components/AdminLayout.tsx` → `AppShell` (**do this last** — backs the
whole admin section, largest blast radius);
`components/TopHeader.tsx` → `WorkspaceHeader`.
Deferred/out of scope: `GdsAccessGate` for
`ServerPageGate.tsx`/`PagePasswordLogin.tsx`.

**Open — Phase 6, strict mode only**: the non-strict `npx gds-compliance
check` baseline is 0 and blocking in CI. All 71 `forbidden-color` findings
were cleared in v12.3.26 (b34f723a, #387): UI colours moved to `theme.css`
tokens and data colours to `lib/theme/*.ts`, the checker's exempt lane.
Strict mode (`compliance.strictMode: true`; **~486** findings across 12 rule
families on 2026-08-17 — `strict.raw-color` 110, `strict.raw-control` 105,
`strict.inline-style` 46, `strict.browser-dialog` 42,
`strict.import.mantine-core` 22, `strict.raw-table` 14, and more) stays
blocked on Phase 5 landing. Don't add `@sovereignsquad/gds-eslint-config`
yet either (needs ESLint 9/10, messmass is on 8.57.0 — separate migration).

---

## 3. AI Analytics status fixes — done, pushed, verified (v12.1.79, v12.1.84, v12.1.85)

The user flagged (with screenshots) that AI-analysis status was
misleading in multiple, compounding ways. All fixed and shipped:

**v12.1.79** — 153 camera-linked events with zero photos were stuck showing
"Analysing" forever. Root cause: `percent(0, 0) = 0` in
`lib/aiAnalytics.ts`'s `deriveEventStatus()` could never reach the 100%
needed for `'complete'`, so it fell into `'analyzing'` with nothing actually
running. Added a distinct `'no_images'` status. Also added "based on X of Y
images analysed (Z%)" captions to every place a brand/merch/demographic
number is shown, so partial results are never mistaken for final ones.

**v12.1.84** — the deeper bug: fanmass has always sent a `summary.status`
field (`'ready'|'partial'|'running'`) and a `summary.warnings` array,
**stored in MongoDB's `ai_analysis_summaries` collection the whole time,
never read by any messmass code**. The base-image-pass counter hitting 100%
does not mean fanmass's deep analysis (brands/merch/demographics) is done —
that's a separate, slower pass. Confirmed against live production: 4 of 5
flagged events had `fanmassStatus: 100` (messmass showed "Images complete")
while their stored summary said `status: "partial"` with an explicit
`"Fanmass analysis is not complete yet."` warning. `getAiEvents()` now
downgrades `'complete'` → `'analyzing'` whenever the base pass is 100% but
`deepStatus !== 'ready'`.

**v12.1.85** — follow-up: the v12.1.84 fix wired this into the events list
and the per-event report's top banner, but **missed the per-event report's
own section captions** (Brands, Clubs & federations, Merchandise, Fan
demographics) — they still computed their own "(100%)" claim independently
and kept contradicting the banner right above them. `imageProgressNote()`
in `AiEventReportView.tsx` now takes a `deepStatus` param; when it isn't
`'ready'`, all four captions say "Deep analysis still running" instead of a
percentage. Swept the whole app for every other place rendering these
numbers (`grep` for `brandMentions`/`merchandiseCounts`/
`demographicsAnalyzed`/`brandCount`/`merchandiseCount`) — confirmed only
these two files render them, both fixed.

**Still genuinely open, not decided**: does the "based on X/Y (Z%)" caveat
need to reach **client-facing** report/dashboard pages (the ones built from
`fanmass*` formula-engine variables, a completely different rendering path
from the admin AI Analytics workspace), or is admin-only sufficient? User
never answered this scoping question directly — don't assume either way,
ask before building it.

---

## 4. Hard-won lessons this session (don't relearn these)

- **A runtime string-array whitelist (`VALID_STATUSES: T[] = [...]`) is not
  type-exhaustive.** Adding a value to a union type does not force every
  array of that type to update — `type-check` won't catch a missed one.
  Happened with `app/api/analytics/ai/events/route.ts`'s `VALID_STATUSES`
  when adding the `no_images` status.
- **Destructuring a hook's return value can silently shadow a global.**
  `const { confirm } = useGdsConfirm()` shadows `window.confirm` for the
  rest of that component's scope — broke two pre-existing native
  `confirm()` calls in `clicker-manager/page.tsx` and `visualization/page.tsx`,
  caught by `type-check`, not by inspection.
- **A CSS variable alias is only a true no-op if verified byte-identical**,
  not "probably close enough" — checked programmatically
  (`getComputedStyle` in a live browser) before trusting it.
- **Don't run `npm run build` while a `next dev` process is live against
  the same `.next` directory** — corrupts the dev server's asset manifest
  (mass 404s on static chunks, page renders completely unstyled). Not a
  code bug; restarting the dev server fixes it with zero code changes. Hit
  this exact thing again this session despite it being in an earlier
  handover already.
- **Verify against the real system, not just green checks.** The AI
  Analytics status bug (section 3) type-checked and passed lint/tests for
  who knows how long before anyone actually looked at what the numbers
  meant against live data. When a user says "I want to know the actual
  status," that means read the real database/API response, don't infer
  from what the code appears to compute.
- **A plan file gets overwritten by the next planning session** —
  if there's a still-relevant old plan (like the GDS one), its content
  needs to be captured somewhere durable (like this handover) *before*
  starting a new planning session, or it's gone.
