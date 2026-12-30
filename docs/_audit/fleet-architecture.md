# SEYU Fleet Architecture — canonical map

Fleet audit P1. Written 2026-08-19 from code read on BOTH sides of every edge;
re-verified in full on 2026-09-08 against current code, both sides. Each edge
is stamped with the SHAs it was verified against. This is the doc a new
developer reads first. Canonical copy lives here in messmass;
camera/fanmass/try-on/savetheworld carry pointers to it
(savetheworld: `docs/_audit/savetheworld-in-the-fleet.md`). Header-less by
design (docs:audit version gate).

Verified messmass `62b7e3cb` (2026-12-30, messmass side only, see the pass below) · camera
`8b99e60` · fanmass `f3fa7cb` · try-on `1ccd284` · savetheworld `d87c776`
(2026-09-28).

**2026-12-30 pass (messmass `62b7e3cb`, v12.11.21; sso `7d490606` and fanmass `2a232cd` for the
new edge E9 only).** Every messmass file this map cites was compared with `08781d73`; those that
changed were read again (E2 to E6, crons, security notes). Corrected: the new
`worker-status` route (E2), camera's link counters and the answer for a deleted event (E4), the
two legacy SSO routes (E5, deleted), the page-access setting (security notes). Added: E9. The other
repositories' half of E1 to E8 was not read. The camera crons were read from its `vercel.json`.

**2026-12-10 pass (messmass `08781d73`, v12.9.8, plus the flagged-photos change committed with
this note; no other repository was read).** Re-read: the messmass
side of E2 to E6, the messmass crons and deploy gate, and the messmass security
notes. Not verified: E1, E7, E8 and the other repositories' half of every edge;
production data and counts (the figures in the 2026-10-20 paragraph included);
Vercel variables and settings; the live page-access bypass mode and R2 token; the
five anonymous-write closures and the API-key role gate. No tests or gates were
run apart from `docs:audit` and `inventory:check`. Line numbers were refreshed only where re-read.

**2026-10-20 integration architecture update.** Camera owns event/submission
records, consent, identity, retention, and vetting; Camera does not enqueue or
call Fanmass. Fanmass independently discovers eligible Camera Atlas records,
claims one photo under a single global lease, analyzes it locally, stores the
per-photo result and boxes, and sends that result through a durable authenticated
outbox to Messmass. Messmass checks exact partner/event/photo routing IDs, stores
the individual result, and mechanically rebuilds reports from current photo rows.
Production currently contains 90 photo results across 7 events (71 for MTK); the
current Messmass changes add stricter ID verification and retire remaining
event-level analytics surfaces. The production archive cleanup has not yet been
applied. Event matching was verified at 438/438 linked events with no duplicate
or unmatched Camera event IDs.

**2026-10-11 pass (camera 12.3.41, `0f0dd1d1`; the other repos were not re-read).**
camera removed the try-on integration (camera issue 557; record: camera
`docs/TRYON_REMOVED.md`, git tag `tryon-integration-final`). Gone from camera:
every `/admin/tryon/*` page, `/api/admin/tryon-*`, `/api/internal/tryon/*`,
`/api/internal/image-direct/*`, the try-on e-mails, the share-page try-on
switches and the try-on cron. Still in camera on purpose until phase R3, which is
held until after the match of 2026-10-16: the garment selector of the capture
page, the try-on fields of `POST /api/submissions` and `GET /api/tryon/suits`
(no event has try-on enabled, so no user meets them). What that means for this
map: **E1 (camera ↔ try-on) and E8 (camera ↔ image.direct) are removed edges**,
kept below as a historical record with a banner; camera and the try-on service
no longer talk to each other, and try-on and image.direct stay in the fleet as
separate repositories and services. camera's try-on collections stay in its
database, unreferenced. The cross-event vetting page moved from
`/admin/tryon/vetting` to `/admin/vetting` (the old address redirects to it, and
the link on messmass's events list now points to it directly). E3 (the media
feed), E4 (new calls both ways, below), the camera lines of E6 and the crons in
the runtime topology were re-read. On the messmass side, E2's files have no
commit since `7aa072cf` (checked with `git log`) and E4's line references were
re-checked and still hold; the camera, fanmass, try-on and savetheworld sides of E2
and E5, and E7, were not re-read (E7 only for the try-on lines), and the messmass
line references of E5 and of the security notes (`lib/auth/ssoOAuth.ts`,
`lib/pageAccess.ts`, `lib/apiGuards.ts`) may have moved since `7aa072cf`. Their
earlier stamps stand.

**2026-09-28 pass.** Re-read on the messmass side: E2's analytics-summary pull
(`lib/fanmassIntegration.ts:258`, `:343`), the E5 stakeholder login added by
0a0e9f49, and the 2026-09-16/17 security wave (below). Re-read on both sides:
E7 (savetheworld `src/lib/pledges/camera.ts`, `src/lib/camera/adminList.ts`,
`src/lib/sportEvents/actions.ts`; camera `app/api/internal/savetheworld/**`,
`lib/savetheworld/provision.ts`). Everything else carries the 2026-09-16
coverage described next.

**What the 2026-09-16 pass covered.** It re-read the messmass side of
every edge in full, and re-checked the counterpart surface of E2 and E4 on the
camera and fanmass sides: the eight `integrations/fanmass/*` channels fanmass
calls against the eight routes messmass serves and their guards, and camera's
`app/api/internal/messmass/{events,organizations,partners,sso-session}`,
`assertInternalMessmassSecret`, its partner push to
`/api/integrations/camera/partners`, and `app/api/internal/email/send`. E1, E3,
E6 and E7 carry their earlier both-sides verification; their SHAs above are
current-HEAD markers, not fresh reads of those edges.

## 2026-09-28 operational notes
- **fanmass web crash-loop, 2026-09-15 → 09-28.** `/api/health` counted `jobs`
  with a full collection scan (~13s, twice per probe) against a 15s probe
  budget, so the supervisor restarted the web process ~7,000 times. Fixed in
  fanmass f3fa7cb (metadata counts; the supervisor also catches `OSError`).
  `GET /api/health` answered 200 on 2026-09-28 (14.5s).
- **fanmass `apiKey` is unset.** `settings.json` has `apiKey: null` and neither
  `.env` nor the supervisor plist sets `FANMASS_API_KEY`, so `require_api_key`
  fails closed: a read-only probe of
  `GET /api/integrations/messmass/batches/{id}/analytics-summary` returned
  401 `api_key_not_configured` (2026-09-28). Every key-gated fanmass route
  therefore rejects `x-api-key` callers, including messmass's E2
  analytics-summary pull. Not verified: whether production messmass reaches
  this loopback-bound service at all (its Vercel `FANMASS_BASE_URL` was not
  inspected), so it is unconfirmed whether that pull is failing today or was
  already unreachable.

## 2026-10-02 operational notes
*(State as of 2026-10-02. Since then, on 2026-10-10, the try-on integration and the
image.direct callback were removed from camera, and camera runs three crons again;
see the 2026-10-11 pass above. The try-on and fanmass services were checked on this Mac on 2026-12-10, below.)*

- **try-on is paused; fanmass runs again.** Checked 2026-12-10:
  `com.fanmass.supervisor` is running and ports 8787, 27017 and 11434 are open; no
  try-on job is loaded and port 7860 is closed. The rest of this bullet describes
  the pause of 2026-09-29/30 (owner), when the
  launchd jobs are stopped and disabled and ports 7860, 8787, 27017 and 11434
  are closed. Effects: E1's queue is unprocessed (no job has been created since
  2026-09-11 and camera now has `tryOn.enabled` off on every event); E3's media
  pull and E2's six push channels have stopped, so messmass's
  `fanmass_dashboard_snapshot` documents (233) stopped updating (newest `receivedAt`
  2026-09-29T10:21Z);
  E2's analytics-summary pull was already failing (401, see 2026-09-28).
- **camera no longer runs a cron.** The `*/5` try-on sync backstop was removed
  from `vercel.json` in 12.3.40 (it got a 403 on every run because
  `CRON_SECRET` was never set). E1's completion now relies on the worker's own
  webhook only; the route is unchanged and the steps to restore the cron are in
  camera `RUNBOOK.md`.
- **Protection changed (2026-09-30).** `main` in messmass, camera and sso now
  applies to admins and blocks force-pushes (messmass also lost a force-push
  bypass list that named the owner and two third-party apps). camera has a
  Vercel Firewall rule rate-limiting `POST /api/submissions` to 100 requests a
  minute per IP, because its in-app limiter counts per serverless instance
  (Upstash is not configured). savetheworld reaches camera through
  `camera.doneisbetter.com` (E7); that domain must stay attached.
- **Dependency alerts, 2026-10-04:** 0 open in messmass, camera, sso and fanmass
  (on 2026-10-02: camera 0, messmass 5, sso 16 with two critical `next`, fanmass
  5). The sso login service now runs `next` 15.5.26, `sharp` 0.35.5 and
  `nodemailer` 10.0.9; its production dependency tree audits clean.
- **New edge E8 (camera ↔ image.direct), planned and gated off.** See E8 below.
  camera `main` carries five commits after 12.3.40 (the image.direct callback,
  setup-owned prompts, docs) with no version bump; whether they count as a
  lockstep release is an open owner decision.

## The seven systems

| System | Repo | Runs on | Role |
|---|---|---|---|
| **messmass** | moldovancsaba/messmass | Vercel | Master of partners/events/organizations; event reports; analytics UI over fanmass results |
| **camera** | moldovancsaba/camera | Vercel | Fan photo capture, photo vetting, event screens and short links; the fleet's only email sender. (Until issue 557 also the try-on job producer and moderation.) |
| **fanmass** | moldovancsaba/fanmass | local Mac (launchd supervisor, loopback-bound) | Local vision analysis; read-only Camera Atlas discovery; writes queue/results to its own Atlas database; sends aggregates to Messmass |
| **try-on** | moldovancsaba/try-on | local Mac (launchd: app-server + worker, loopback-bound) | Virtual try-on renders; Atlas queue worker + local render server. No live edge to camera since issue 557 (E1 removed); to be rebuilt later as a separate add-on |
| **SSO** | moldovancsaba/sso | sso.doneisbetter.com | Shared OAuth2/OIDC identity + per-app permission store (audited consumer-side only) |
| **savetheworld** | moldovancsaba/savetheworld | Vercel (savetheplanet.vercel.app) | "Choose better" marketplace of companies and offers; wallet passes; pledge wall pulled from camera |
| **image.direct** | moldovancsaba/image.direct (private) | Vercel (imagedirect.vercel.app) + local Mac worker + R2 | Renderer app that was meant to replace the try-on worker. Own Atlas database and credentials. Its camera integration was never live and camera's side was removed (E8, issue 557). Not one of the five lockstep apps |

Mongo worlds: messmass, fanmass and camera each own a database. **Until issue 557
camera and try-on shared camera's Atlas database** (the try-on job queue, E1);
camera no longer reads or writes those collections, which stay in the database
unreferenced. Fanmass has a read-only Camera Atlas source role and a separate
read/write Fanmass pipeline database; it reaches Messmass through authenticated
HTTP analytics APIs. Camera and Messmass continue their existing HTTP contracts.
savetheworld owns its own database and reaches camera only over HTTP (E7).
image.direct owns a further database with separate credentials and has no live
edge to camera (E8 removed).

## The map

```mermaid
flowchart LR
  subgraph vercel["Vercel"]
    MM["messmass<br/>master data · reports"]
    CAM["camera<br/>capture · vetting · screens<br/>only email sender"]
    STW["savetheworld<br/>marketplace · wallet passes"]
  end

  subgraph localmac["local Mac · launchd · loopback-bound"]
    FAN["fanmass<br/>vision analysis"]
    TRY["try-on<br/>render worker<br/>no live edge to camera"]
  end

  IMD["image.direct<br/>renderer · own Atlas · R2<br/>Mac worker · no live edge"]
  SSO["SSO<br/>sso.doneisbetter.com"]

  FAN -->|"E3 · one-photo result or tombstone<br/>requireFanmassIntegrationAuth"| MM
  CAM -.->|"E3 · read-only Atlas source"| FAN
  FAN -->|"E3 · Fanmass-owned queue, lease, results, delivery outbox<br/>one source photo per analysis"| FANDB["fanmass_camera_pipeline<br/>queue · results · outbox · cursors"]
  MM <-->|"E4 · master data · cross-app session · email<br/>look changes · link stats · frame context<br/>shared internal secret"| CAM
  STW -->|"E7 · pledge wall"| CAM

  MM -.->|"E5 · confidential client"| SSO
  CAM -.->|"E5 · public PKCE"| SSO
  FAN -.->|"E5 · public PKCE"| SSO

  EXT["E6 · external tail<br/>ImgBB · R2 · Resend · Google Drive<br/>(try-on only: Segmind · FASHN)"]
  CAM --> EXT
  TRY --> EXT
  FAN --> EXT
```

Solid arrows carry data; dotted arrows are identity. E1 (camera ↔ try-on, a
shared Atlas queue) and E8 (camera ↔ image.direct) no longer exist on camera's
side and are not drawn. Direction is the direction
of the **call**, not of the data: try-on has no public inbound address, and
Fanmass reads Camera Atlas and sends one photo result or tombstone at a time to
Messmass. E2's event-summary integration is retired: the `analysis-summary` route
answers 410 and messmass does not call fanmass.

## Edge contracts

### E1 · camera ↔ try-on (shared Atlas + completion webhook) — REMOVED
> **Removed from camera on 2026-10-10 (issue 557).** Camera no longer has the queue,
> the completion route `/api/internal/tryon/complete`, the sync route
> `/api/internal/tryon/sync`, the in-repo worker, the garment and setup admin, the
> try-on moderation or the 5-minute cron; its collections named below stay in its
> database, unreferenced, and a stored `tryon_result` photo is never public. What
> follows is the contract as it was at the stamps below (camera tag
> `tryon-integration-final`, camera `docs/TRYON_REMOVED.md`), kept as the record from
> which a separate add-on will be rebuilt. The try-on repository keeps its own
> contract document (`docs/TRYON_ATLAS_CONTRACT.md` there).

Verified messmass n/a · camera `42dba6d` · try-on `c8ba623`.
- **Transport**: shared Atlas DB only — **camera never calls try-on over HTTP**
  (no try-on host/port anywhere in camera lib/app/scripts) and nothing in the
  fleet reaches the try-on app-server (loopback `127.0.0.1:7860`, origin guard,
  `x-tryon-local-secret` on its two control routes). Collections, camera-side
  owner (camera lib/db/schemas.ts:40-45): `tryon_jobs` (queue), `leather_suits`
  (garment catalog), `tryon_setups` (pipeline presets),
  `camera_setup_preferences`, `tryon_worker_heartbeats`,
  `tryon_moderation_events`. try-on binds the first five
  (scripts/tryon_queue_worker.py:644-648); `tryon_moderation_events` is
  camera-only.
- **Claiming**: try-on worker does an atomic find_one_and_update, FIFO by
  createdAt, lease = TRYON_LEASE_DURATION_SECONDS (600s default), heartbeat at
  40% of lease extends the lease (tryon_queue_worker.py:1267-1300, :2647).
  Five recovery sweeps reclaim stale/aborted jobs before each claim
  (:2990-2994).
- **Completion (try-on → camera)**: POST `CAMERA_TRYON_COMPLETE_URL` (try-on
  env, required at startup :281-288) → camera `POST /api/internal/tryon/complete`
  (camera app/api/internal/tryon/complete/route.ts:34-73). Auth: shared secret
  `CAMERA_TRYON_INTERNAL_SECRET`, header `x-camera-tryon-secret` or Bearer
  (camera lib/tryon/completion.ts:72-85; try-on sends x-camera-tryon-secret at
  :2596). Both sides fail-closed when the secret is unset. camera keys the
  completion on `jobId` + `publicResultUrl` (+ optional deleteUrl, workerId,
  processorMeta.pipelineVersion); try-on still probes up to 16 payload variants
  over `submissionId`/`sourceSubmissionId`/`source.eventMongoId`/`eventId`
  (:1423-1438) — camera ignores those fields, so the variants are harmless
  but dead weight (try-on#40 §4 — collapse to one shape).
- **Result storage**: Vercel Blob is the required primary
  (`BLOB_READ_WRITE_TOKEN`, :283-290); ImgBB is an optional best-effort mirror
  (:1533-1541).
- **Reconciliation cron (camera)**: vercel.json every 5 min hits
  `GET /api/internal/tryon/sync?status=done&limit=50` to materialize any
  results the webhook missed — because camera ALSO ships an in-repo worker
  (`tryon:worker` script, lib/tryon/worker.ts) that writes Mongo directly and
  skips the webhook. GET now requires `x-camera-tryon-secret` OR
  `Authorization: Bearer <CRON_SECRET>` and fails closed when CRON_SECRET is
  unset (sync/route.ts:40-55; camera#119 closed) — the spoofable
  `x-vercel-cron` branch is gone.
- **Provider routing (try-on)**: garment-typed jersey/top/bottom jobs on a
  `segmind_idm_vton` setup reroute to FASHN v1.6/fal
  (tryon_queue_worker.py:463-481, applied :2690-2698); motorsport suits and
  local/google setups do not. Provider inputs are base64 (fal data-URI, Segmind
  raw); transparent garments are composited onto white for fal. Documented in
  docs/TRYON_ATLAS_CONTRACT.md:66-73 (the two former omissions — Segmind
  base64, white compositing — are now in it).

### E2 · fanmass → messmass — per-photo analytics contract

For Camera-photo analytics, the only Fanmass result write is one photo at a time:
`POST /api/integrations/fanmass/events/{messmassEventId}/photos/{cameraPhotoId}`;
Camera deletion/ineligibility uses the matching photo tombstone. Authentication
uses `FANMASS_INTEGRATION_TOKEN`. Messmass checks the exact Camera event ID and
partner ID against the linked Messmass event before it stores the result.

Re-verified at messmass `62b7e3cb` (2026-12-30, messmass side only; earlier
2026-12-10). Fanmass creates no partners,
report variables or event summaries and sends no projected reach, completion or
coverage values. Messmass owns the event aggregate and report variables, derived
from received photo rows only. Since 2026-11-14 Fanmass also calls, all with the
same token (`requireFanmassIntegrationAuth`):
- drive photos (the SZRT library, and photos of a consented zip upload: basis
  `messmass_upload_consent`, with `uploadDetails` holding the result and JPEG
  evidence) one record per photo, into their event or the library: `POST /api/integrations/fanmass/events/{id}/drive-photos`,
  `POST /api/integrations/fanmass/drive-photos` (`lib/fanmassDrivePhotos.ts`),
  each with its photo hashtags;
- the zip uploads themselves: `GET /api/integrations/fanmass/photo-uploads`,
  `GET .../photo-uploads/{uploadId}/parts/{index}` and
  `POST .../photo-uploads/{uploadId}/status`;
- evidence catalogue reads:
  `GET /api/integrations/fanmass/evidence-training?catalogue=artwork|sports|brands`;
- the event of a sports match it holds photos of, made exactly as Quick Add's
  match builder makes it, Camera mirror included, never twice:
  `POST /api/integrations/fanmass/match-events` (`lib/fanmassMatchEvents.ts`);
- campaign hashtags onto existing events, additive only:
  `POST /api/integrations/fanmass/event-hashtags` (`lib/fanmassEventHashtags.ts`);
- the worker's own state for the status card, counts only:
  `POST /api/integrations/fanmass/worker-status` (read back by admins);
- read-only event id/name/date directory for campaign game matching:
  `GET /api/integrations/fanmass/event-list` (`lib/fanmassEventHashtags.ts`);
- recomputing photo-derived Fanmass hashtags on events after publish runs:
  `POST /api/integrations/fanmass/fanmass-hashtags` (`lib/fanmassEventHashtags.ts`). Event-summary, event-stat, callback, dashboard-snapshot,
event-batch link, event-wide rescan, and manual batch-sync flows are retired;
their remaining compatibility routes return `410 Gone`. The old `/admin/fanmass`
event dashboard redirects to the canonical photo-level AI Analytics page.

Fanmass's separate operational command queue remains an operations channel; it
is not an analytics result channel (it carries, for example, `event.reanalyse`).
Camera photo delivery has its own durable
single-photo outbox and does not depend on that command queue.

### E3 · Camera Atlas source → Fanmass queue → Messmass photo results
**Replaces the former Camera HTTP media pull. The production photo lane has
returned results; the current source change adds exact-link enforcement and
retires event-level surfaces.** Camera owns the source event and submission documents. Fanmass independently reads a narrow projection from
Camera Atlas using a read-only source role, and writes queue, lease, cursor,
result, delivery-outbox, and cleanup records only in its own
`fanmass_camera_pipeline` database. There is no Camera queue producer or Camera
image-feed route. Fanmass delivers individual analysis results to Messmass over
the authenticated per-photo API; it does not call Camera back.
(2026-12-10: only the Messmass receiving side was read. The production and
release-gate statements in this section were not checked.)

- **Discovery and recovery:** Fanmass uses Atlas change streams for low latency
  and bounded resumable source/queue/result scans for recovery after missed
  events, expired tokens, restarts, or unavailable change streams. Discovery is
  idempotent and creates one queue identity per Camera submission Mongo `_id`,
  regardless of timestamp display IDs or event associations.
- **Eligibility:** Fanmass rechecks the minimum consent, retention,
  publication, deletion, visibility, image-health, and event-policy flags
  required before download and before publishing results. It does not read or
  infer a person's name, email, social-login ID, or other user identity. Camera
  alone enforces the no-login 24-hour erasure lifecycle; those submissions
  never become Fanmass work.
- **Serial processing:** Fanmass acquires one Atlas global lease, claims one
  photo, downloads only from approved storage hosts, runs its full local
  analysis, and persists the result and image-relative people/face boxes before
  another source photo can be claimed. Lease tokens and generations fence stale
  workers. Retries are at-least-once; the source-photo key makes result writes
  idempotent. This is one active queue analysis, not a promise that a crash can
  never cause recomputation.
- **Result and reporting:** per-photo detail and boxes are stored in Fanmass,
  then sent individually to
  `POST /api/integrations/fanmass/events/{eventId}/photos/{photoId}`. The
  `fanmass.messmass.photo-analysis.v2` payload (any other contract gets 409) includes Camera partner/event/
  photo IDs, source revision, analysis generation, normalized report values,
  boxes, and allowlisted per-photo analysis. A durable outbox retries failed
  sends. Messmass stores a row in `fanmass_camera_photo_analyses`, acknowledges
  stale generations without overwriting current data, and derives its event
  aggregate in `ai_analysis_summaries` and `projects.stats` from those rows. A
  matching `DELETE` creates a tombstone and removes the photo from report
  aggregation. Fanmass sends no event report for this path. No guest contact fields or raw
  Camera documents cross the source projection. Messmass does not know Camera's
  eligible-photo denominator, so it makes no event-completion or coverage claim.
- **Privacy cleanup:** Fanmass reconciles deletions and newly ineligible source
  records, cancels jobs, removes results, and queues retryable deletion of local
  staged images and image-specific derived memory. Camera never requests that
  cleanup over HTTP or writes Fanmass state.
- **Deployment gate:** keep the configured Atlas user and connection. Deploy
  the Messmass per-photo receiver and Fanmass outbox together, then enable the
  Fanmass delivery worker. Confirm an upsert and deletion tombstone with IDs,
  boxes, report projection, retry behavior, and stale-generation fencing before
  treating the tightened ID checks and archived cleanup as deployed. Existing
  production photo results are present; this branch's stricter validation and
  data cleanup still require coordinated release.

**Historical contract (retired 2026-10-20):** Older builds used the
`camera.fanmass.media-jobs.v1` HTTP feed: Camera exposed event listing,
per-event claim, private media retrieval and acknowledgement routes; Fanmass
called those routes using `CAMERA_FANMASS_INTERNAL_SECRET` and polled at a
configured interval. That implementation and its route table are removed from
the staged Camera/Fanmass source branches. The shared-secret email route is
unrelated and remains.

### E4 · messmass ↔ camera (master data + session + email)
Verified messmass `62b7e3cb` (2026-12-30; earlier 2026-12-10; the 2026-11-25 pass over `lib/cameraProvision.ts`, `lib/cameraClient.ts`,
`lib/cameraPartnerSync.ts`, `lib/cameraThemeNotify.ts`, `app/api/integrations/camera/*` and `app/api/auth/sso/*` compared them with `832dfcee`) · camera `50ac93b` (both sides re-read 2026-09-16;
messmass side re-checked 2026-09-28; re-read 2026-10-11 at messmass `e52eda13`:
the line references below held then, the only changes are the additions listed
under "Added since"; camera side re-read 2026-10-11 at `0f0dd1d1` for
`lib/messmassClient.ts` and `app/api/internal/messmass/*`). **Bidirectional.**
- **messmass → camera (master, outbound)**: messmass is master; provisions
  organizations/partners/events into camera via
  `/api/internal/messmass/{organizations,partners,events}`, writing back
  cameraOrganizationId/cameraPartnerId/externalRefs.camera (messmass
  lib/cameraProvision.ts:13-56, lib/cameraClient.ts:110-118). Auth
  `x-messmass-secret` (or Bearer) = CAMERA_MESSMASS_INTERNAL_SECRET, camera
  verifies via assertInternalMessmassSecret (lib/messmass/internal.ts:14-25,
  fail-closed).
- **camera → messmass (reverse, outbound from camera)**: camera pushes
  partners it creates natively → messmass `POST /api/integrations/camera/partners`
  (INSERTS new partners, messmass lib/cameraPartnerSync.ts:77; callers camera
  app/api/partners/route.ts + [partnerId]/route.ts via lib/messmassClient.ts
  `pushPartnerToMessmass` (:113-132),
  header `x-camera-secret` + Bearer = the SAME CAMERA_MESSMASS_INTERNAL_SECRET;
  messmass verifies via assertCameraSecret, lib/cameraClient.ts:18). The former
  "reverse direction does not exist" doc error is fixed: messmass
  docs/guides/guides-tutorial-camera-app.md:24 now says bidirectional.
- **Cross-app session (both directions)**: each app's SSO callback forwards the
  tokens it just received to the other app, which independently re-verifies
  them against SSO (getUserInfo + getAppPermission — never trusting the
  caller's identity claim) and mints its own cookie. camera →
  messmass `POST /api/integrations/camera/sso-session` (camera
  app/api/auth/callback/route.ts:45 → lib/messmassClient.ts `pushSsoSessionToMessmass`
  :59-78; messmass route :35, :60, :70, :81). messmass → camera `POST /api/internal/messmass/sso-session`
  (messmass app/api/auth/sso/callback → lib/cameraClient.ts:76-80; camera route
  :36, :47, :67). Shared cookie domain via SESSION_COOKIE_DOMAIN on camera.
- **Added since the 2026-09-16 read (re-read at messmass `e52eda13` and camera
  `0f0dd1d1`, 2026-10-11)**, all with the same shared secret:
  - *camera → messmass*: `GET /api/integrations/camera/events/{id}/frame-context`
    (the event's resolved look for camera's default frame: teams with logos,
    partner, report template and style, font; messmass
    lib/cameraFrameContext.ts, camera lib/messmassClient.ts `fetchFrameContext`)
    and `POST .../events/{id}/link-stats` (the scans and clicks camera counts on an
    event's tracked links; messmass adds only what is new since the previous report;
    lib/cameraLinkStats.ts, camera `pushLinkStatsToMessmass`).
  - *messmass → camera*: `POST /api/internal/messmass/theme-updated` (a report
    style or a partner's logo, name or style changed; best effort, messmass
    lib/cameraThemeNotify.ts). camera also serves
    `POST /api/internal/messmass/frame-backfill` for an operator holding the
    secret; nothing in messmass calls it.
  - *prepared, switched off*: camera can push photo, people and journey counters to
    `POST /api/integrations/camera/events/{id}/photo-stats`
    (`pushPhotoStatsToMessmass`). messmass has the receiving route since 2026-10-12
    (lib/cameraPhotoStats.ts): every counter is written to `projects.stats` under a
    name that starts with `camera_` as camera's whole running total (a repeated push
    changes nothing; Camera retries a failed push every 15 minutes) and registered in
    `variables_metadata` (category Camera, created once, never overwritten); no stat
    without the prefix is ever written. The pipeline in camera is still off and has
    no trigger (camera `docs/ANALYTICS.md`), so nothing arrives until the owner
    decides. A report for a deleted event gets 410. The names and their mapping to the existing variables:
    `docs/features/features-camera-photo-counters.md`.
  - The messmass events list links an event that has a camera id to
    `https://camera.messmass.com/admin/vetting?eventId=<camera event uuid>`; camera
    redirects the old `/admin/tryon/vetting` address to it, and `/admin/vetting`
    sends an `eventId` to that event's own Vetting tab (global admins only; any other
    user lands on `/admin`).
- **Also on the messmass side** (read 2026-12-10; camera's side of these was not):
  - `GET /api/integrations/camera/partners/{id}/style-context` (camera → messmass,
    same shared secret);
  - four operator routes under `/api/integrations/camera/` (`link-partners`,
    `provision-missing`, `link-existing`, `sync-linked`), which take the Fanmass
    integration token, not the camera secret;
  - links into camera: the event page's vetting link
    (`app/admin/events/[id]/page.tsx:193`), the AI summary's
    `/admin/events/{id}/analysis` (`lib/aiAnalysisSummary.ts:180`) and, from the
    flagged-photos change, its review link
    `/admin/events/{cameraMongoId}/analysis/fanmass/review?photo=`
    (`lib/flaggedPhotos.ts:69`).
- **Email**: camera is the only sender. messmass calls camera
  `POST /api/internal/email/send` with `x-messmass-secret` + Bearer
  (lib/emailNotifications.ts:45-50; skipped when CAMERA_BASE_URL /
  CAMERA_MESSMASS_INTERNAL_SECRET are unset). camera's route accepts either the
  messmass or fanmass secret and forces the from-domain to CAMERA_EMAIL_FROM's
  domain (camera email/send/route.ts:11-26). **fanmass has no email caller
  today** (no `email/send` reference in fanmass code) — the fanmass-secret
  branch on camera is unused. messmass has NO Resend dependency (package.json).

### E5 · all apps → SSO (sso.doneisbetter.com)
Verified consumer-side only (SSO repo not in scope).
- **messmass**: CONFIDENTIAL client — client secret, PKCE skipped when
  SSO_CLIENT_SECRET is set (lib/auth/ssoOAuth.ts:9-12, :86-90, :136-195). Local
  login retired: POST /api/admin/{login,register} → 410 Gone. No route
  calls the retired `{SSO_BASE_URL}/api/validate` any more: two collection routes and
  lib/ssoClient.ts were deleted under messmass#386, the last two routes by 2026-12-30.
- **messmass stakeholder login** (messmass#231, 0a0e9f49): a second flow on the
  SAME confidential client — `/api/auth/sso/stakeholder-login` →
  `/api/auth/sso/stakeholder-callback` (`getStakeholderOAuthCallbackRedirectUri`
  in lib/auth/ssoOAuth.ts). It does not consult the SSO per-app permission
  store; access is gated by messmass's local `stakeholder_grants` collection
  (invites via `POST /api/stakeholder/invite`) and yields a separate
  `stakeholder-session` cookie. Its redirect_uri must be registered on the SSO
  client before the flow is reachable (not verifiable from this side).
- **camera**: PUBLIC PKCE client by default (confidential only when
  SSO_CONFIDENTIAL_OAUTH=1 + secret set, lib/auth/sso.ts:8-9, :103-110);
  redirect_uri derived per-request from forwarded host (sso.ts:37-44). Session
  cookie is HMAC-signed, unsigned/tampered cookies rejected
  (lib/auth/session.ts:8-10, session-signing.ts; camera#122).
- **fanmass**: PUBLIC PKCE client, no secret (fanmass services/sso_oauth.py:9-12).
  Live-box SSO configuration state unverified here. Its own data API is gated
  by require_api_key (api_key or operator-session cookie, fails closed on an
  empty key; app.py:322-341, 106 uses) and image bytes by require_image_access
  (key, session cookie, or same-origin browser image load; app.py:346-368,
  7 uses).
- **Common**: all three decode but do NOT cryptographically verify the ID token
  (messmass ssoOAuth.ts:202, camera sso.ts:299, fanmass sso_oauth.py:122-127;
  trusting TLS from the token endpoint) — a shared, deliberate design choice
  worth a single fleet note. Access requires the central per-app permission
  store to return approved. The cross-app session paths in E4 use userinfo,
  not the ID token.
- **SSO → messmass (privacy erasure)**: messmass serves
  `DELETE /api/integrations/privacy/erase-camera-photo` for SSO, behind
  `MESSMASS_PRIVACY_ERASURE_SECRET`; it tombstones one Camera photo's analysis and
  rebuilds the event totals. The caller is the coordinator described in E9.

### E6 · external tail
- **Providers (try-on)**: Segmind IDM-VTON (api.segmind.com), fal/FASHN v1.6
  (fal.run, queue.fal.run), google-edge (local), local CatVTON. fal is the only
  provider with automatic fallback ladders. Circuit breaker under all calls.
- **Vercel Blob / ImgBB**: try-on publishes results to Vercel Blob (required)
  with ImgBB as optional mirror; camera photo upload (lib/imgbb/upload.ts);
  messmass uploads go from the browser to its own `/api/media/upload`, which
  stores them in R2 and mirrors them to ImgBB from the server (route.ts:94).
- **Cloudflare R2**: messmass writes two buckets with `CLOUDFLARE_R2_API_TOKEN`:
  the public `messmass-logos` (partner logos, and also brand logos, report images
  and evidence crops; `lib/logoStorage.ts`, `lib/mediaStorage.ts`, Cloudflare REST
  API at `api.cloudflare.com`; `docs/operations/logo-storage.md`) and the private
  `messmass-photo-uploads` (upload zips; `lib/photoUploadStorage.ts`). camera
  accepts only the public bucket's exact address for logos (`LOGO_STORAGE_HOST`, camera `lib/imgbb/url.ts`).
- **messmass enrichment**: Google Sheets+Drive, football-data.org, api-sports.io,
  thesportsdb.com, Open-Meteo, and map tiles (OpenStreetMap, CARTO, MapLibre)
  (docs/_audit/outbound-hosts.json). Bitly is no longer called.
- **fanmass**: Ollama/qwen2.5vl (default) or local Gemma/LiteRT fallback; local
  YOLO; Google Drive (local mount preferred over REST); Wikipedia + TheSportsDB
  egress from the entity-logo researcher (now documented in
  docs/current-implementation.md and docs/entity-resolution.md).

### E7 · savetheworld ↔ camera (pledge wall, provisioning, selfie publishing)
Verified camera `8b99e60` · savetheworld `d87c776` (both sides re-read 2026-09-28).
Mostly savetheworld-calls, plus one browser redirect camera → savetheworld.
- **Caller**: savetheworld `src/lib/pledges/camera.ts` — `GET
  {CAMERA_BASE_URL}/api/internal/savetheworld/pledges?eventId=<CAMERA_PLEDGE_EVENT_ID>&limit=<n>`
  with header `x-savetheworld-secret: CAMERA_SAVETHEWORLD_INTERNAL_SECRET`; any
  missing variable or non-2xx answer yields an empty wall, silently (`:22`, `:33`).
- **Callee**: camera `app/api/internal/savetheworld/pledges/route.ts` —
  `assertInternalSavetheworldSecret` (lib/savetheworld/internal.ts) then
  submissions matched on `eventId` or `eventIds[]`; only share-visible
  submissions are returned, never e-mail addresses.
- **Provisioning (savetheworld → camera, writes)**: savetheworld's admin
  sport-event flow (`src/lib/sportEvents/actions.ts:63`, `:70`) POSTs to camera
  `/api/internal/savetheworld/partners` and `/api/internal/savetheworld/events`
  to create the camera partner and event; `src/lib/camera/adminList.ts:34`,
  `:60` GET the same two routes to list them. Both are live callers, not
  deprecation candidates. Same `x-savetheworld-secret` header.
- **Selfie publishing (savetheworld → camera, writes)**:
  `publishEventSelfies()` (`src/lib/sportEvents/actions.ts:106-118`) POSTs
  `/api/internal/savetheworld/events/{eventId}/publish-selfies`, which sets
  `isShareVisible` on that event's submissions. Scoped to the event since
  camera 12.3.37 (8b99e60); before that a second `$or` key overwrote the event
  filter, so a call would have published not-yet-visible selfies across all
  events. Production forensics showed it had never been triggered.
- **Post-selfie redirect (camera → savetheworld, browser)**: when
  `SAVETHEWORLD_APP_URL` is set, camera's provisioned event gets a CTA custom
  page that sends the fan to `SAVETHEWORLD_APP_URL/take-action/for/<eventId>`
  after their selfie (camera `lib/savetheworld/provision.ts:58`). No
  server-to-server call; with the variable unset, `customPages` stays empty.
- **Capture side**: the pledge CTA links to camera's public capture page for
  the event (`NEXT_PUBLIC_CAMERA_PLEDGE_URL`); the submission is created in
  camera, so the wall is only as full as camera's moderation queue lets it be.
  State on 2026-09-08: camera event `6a8dd2092eda4880debc333b`
  ("savetheworld — Take the Pledge") exists with 0 submissions.
- savetheworld shares SSO (E5) as a PKCE + client-secret OAuth client
  (redirect `https://savetheplanet.vercel.app/api/oauth/callback`) and ImgBB
  for admin uploads. Its only writes into another app are the camera
  provisioning and selfie-publishing calls above.

### E8 · camera ↔ image.direct (renderer; planned, default-disabled) — REMOVED
> **Removed from camera on 2026-10-10 (issue 557); it was never live.** Camera no
> longer has the callback route `/api/internal/image-direct/complete`, the
> `CAMERA_IMAGE_DIRECT_*` gates or the dispatch plans; camera `docs/IMAGE_DIRECT_INTEGRATION.md`
> is kept there as a record only. The image.direct repository and service are
> untouched and meet no other fleet app. The text below is the plan and state as of
> 2026-10-02.

Camera side read at `b842d32` (contract `docs/IMAGE_DIRECT_INTEGRATION.md`, callback
route, env gate, release notes). The image.direct side is taken from that contract
and its commit log at `d19ec26`; its code was not read in this pass.
- **Purpose.** Replace the local try-on worker and the shared-Atlas queue (E1) with
  a separate renderer app. Camera keeps the product lifecycle (`tryon_jobs`,
  moderation, publication). image.direct keeps a subordinate execution record, a
  Mac worker lease and the inference, and publishes the result to immutable R2
  storage. The two use separate database credentials and write no collections of
  each other.
- **Planned flow.** Camera dispatches an immutable job snapshot to image.direct
  (`POST /api/integrations/camera/v1/jobs`, bearer `IMAGE_DIRECT_INTEGRATION_TOKEN`,
  idempotent on the camera job id). image.direct validates it; its Mac worker claims
  a fenced lease (`POST /api/worker/integrations/camera/jobs/claim`), fetches the
  approved inputs, renders locally (no hosted-provider fallback), stores the result
  in R2, and calls camera's `POST /api/internal/image-direct/complete` with
  `X-Camera-Image-Direct-Callback-Token`. Camera then creates the result under its
  existing moderation policy (hidden and pending by default).
- **State on 2026-10-02.** camera's callback handler exists and is default-denied
  (`CAMERA_IMAGE_DIRECT_CALLBACK_ENABLED=false`, result hosts restricted by
  `IMAGE_DIRECT_RESULT_ALLOWED_HOSTS`). Camera's dispatch is not built (camera#162),
  and result acceptance, rollout controls, readiness checks and the canary are open
  (camera#163 to #166). No event dispatches to image.direct, and try-on is off on
  every event. The legacy path (E1) is not retired.
- **Prompts.** Camera setups own positive and negative prompt text; each new job
  stores a versioned, hashed snapshot that reruns can override with an audited
  reason (camera release notes, 2026-10-01). Nothing consumes the snapshots in
  inference yet.
- **Consent.** Source and garment CDN URLs are public, so every job carries
  per-job public-delivery consent; withdrawal blocks new work.

### E9 · SSO → camera and messmass, fanmass → SSO (photo deletion on request)
Verified messmass `01ab0986` · sso `a1322896` · fanmass `2a232cd` · camera `7ceb3328` (2026-12-30, with one made-up photo in production).
- SSO keeps the case and runs one step a minute (`lib/privacy/erasureCoordinator.mjs`): it asks
  camera which photos belong to the person, has camera delete each one, then calls messmass
  `DELETE /api/integrations/privacy/erase-camera-photo` (E5; it answers `not_found` when the
  Camera event has no Messmass event and no record of the photo exists).
- **fanmass pulls**, because it has no public address: `GET /api/internal/privacy/fanmass-intents`
  and `POST /api/internal/privacy/fanmass-intents/{id}/receipt` on SSO, once a minute, with its own
  client (scope `sso:privacy.write`). It gets a camera event id and photo id, never a name or e-mail.
- The case finishes only when every app has confirmed. Contract: sso
  `docs/PRIVACY_ERASURE_CASE_LEDGER.md`, fanmass `docs/CAMERA_ATLAS_QUEUE_CONTRACT.md`.
- **Switched on 2026-12-30** (sso#201). Camera reads the approved case with its own client (scope `sso:privacy.resolve`).
  A finished deletion waits 30 days at `awaiting_backup_receipt` (the Atlas backups expire). Then SSO asks camera
  `POST /api/internal/privacy/backup-inventory` whether a hand-made `*backup*` collection still holds the photo and closes the case,
  or pauses it with `backup_copy_found` (sso `835e029b`, camera `859b4a37`, 2026-12-31; the first real case is due 2027-01-29).

## Runtime topology
- **Vercel**: messmass (www.messmass.com), camera (camera.messmass.com; its
  short links on go.messmass.com), savetheworld (savetheplanet.vercel.app), sso
  (sso.doneisbetter.com).
  Production auto-deploys from git on every push to `main` and does not wait
  for GitHub Actions CI (verified 2026-09-28 via the Vercel API: the production
  SHA equalled `origin/main` for all four). messmass has since added a gate: a
  Vercel deployment check requires the CI job `Verify` before promotion
  (messmass#580, `.github/workflows/ci.yml:15-19`; the Vercel setting itself was
  not checked). Crons via vercel.json (messmass: analytics-aggregation only; camera, read
  2026-12-30: activity export, picture check, purge of captures without consent, purge of
  originals, two privacy erasure steps, photo moderation pre-check and follow-up e-mails;
  its `CRON_SECRET` setting was not checked).
- **Local Mac (launchd)**: fanmass under a single `com.fanmass.supervisor`
  agent (scripts/install_supervisor_agent.sh → scripts/fanmass_supervisor.py)
  that forks web+worker — the old `com.fanmass.web`/`com.fanmass.worker` plists
  are retired (RUNBOOK.md:7-9); binds `127.0.0.1:8787`, CORS loopback-only
  (.config/settings.example.json:3-7; app.py:71-72, :2776). try-on under two
  agents (`com.tryon.app-server` on `127.0.0.1:7860`, `com.tryon.camera-worker`).
  All local services `KeepAlive=true`; secrets from `.env.*` files, never the
  plists.
  **try-on is stopped and disabled since 2026-09-29/30 (owner decision);
  fanmass was stopped then and runs again (checked 2026-12-10).**
- **image.direct** (renderer, no live edge to camera since E8 was removed): Vercel
  app `imagedirect.vercel.app`, a local Mac worker, R2 for results, its own Atlas
  database.
- **Restart lessons**: the try-on worker can respawn-loop on a held lock; a
  stale worker can run week-old code after a push — try-on RUNBOOK.md §Restart
  (try-on#40; exact wording unverified in this pass).

## Security posture — cross-cutting (each tracked as its own issue)
State as of 2026-09-28; every item below is closed.
- **fanmass**: fanmass#83 (0.0.0.0 bind + CORS `*` + 44 unauthenticated routes
  incl. raw fan photos and a mutating status GET) — CLOSED via fanmass#84
  (82020ea, v12.2.0): bound to 127.0.0.1 with loopback-only CORS,
  require_api_key fails closed on an empty key, the orphan reconcile moved from
  `GET /api/run-control/status` to a credentialed POST; then v12.2.1 (fa5aba5)
  put require_api_key on the 23 data GETs and require_image_access on the 6
  image-byte routes. Rotating the short api_key remains an operator step.
  fanmass#87 (dead pre-SPA templates/scripts cleanup) — CLOSED 2026-09-08.
- **try-on**: try-on#41 (zero auth on 31 routes incl. arbitrary-path file write
  and launchd control) — CLOSED via try-on#42: origin-guard middleware (403 on
  cross-origin) + output path contained to the project root (0ddb882), then
  `x-tryon-local-secret` on `POST /api/tryon/run` and
  `POST /api/worker/service-action` (28a76c2); the other routes stay
  loopback+origin-guard by design.
- **camera**: camera#119 — CLOSED (21320c5): sync GET requires the try-on
  secret or Bearer CRON_SECRET (the route itself was removed with the try-on
  integration, issue 557); `PATCH /api/submissions/[submissionId]` allows
  the public first write only, admin appRole thereafter. camera#122 — CLOSED
  (b99bfc8, v12.2.23): session cookie HMAC-signed, unsigned cookies rejected.
- **messmass**: messmass#347 — CLOSED (fd28c94b): `development_secret` cron
  fallback removed (analytics-aggregation fails closed), the 8 google-sheet
  routes + `POST /api/admin/hashtag-style` require a session. messmass#348 —
  CLOSED (97870f16, v12.3.17): the two remaining fail-open cron variants
  (`/api/bitly/sync`, `/api/cron/bitly-refresh`) were made to fail closed (both
  routes and the Bitly cron were removed later, cf8718e0). messmass#386 — CLOSED (8271614b, v12.3.18): every debt read
  route guarded per verified caller, the two stale-SSO admin collection routes
  + lib/ssoClient.ts deleted. Page-password-protected pages now issue a signed
  HttpOnly grant cookie and their data routes call requirePageAccess or gateScope
  (lib/pageAccess.ts:488, :399). The gate also admits the owner organization's
  sessions and, while `PAGE_ACCESS_SESSION_BYPASS` is not `enforce` (code default `log`,
  :366-367), any signed-in session, which it logs (2462e976, 2026-12-02). Production is set to
  `enforce` (checked 2026-12-30).
- **messmass security wave 2026-09-16/17** (#388–#397, all CLOSED):
  admin-session cookie HS256-verified in middleware and permissions narrowed by
  role (#392/#391, 502b72f6); the server decides page protection (#393/#389,
  243b9088); 202 orphaned `page_passwords` removed (#390, dee3bd03); three dead
  modules deleted (#388/#394/#396, 3e10c1c4); v3 organization scoping enforced
  (#395, 39b6ab9f); login passwords no longer work as API keys (#397,
  e7b82f5c). Alongside: five anonymous-write routes closed (a76aa66e) and
  admin-only comments enforced (#400/#406/#407, c193e331). 12.3.37 then
  role-gated API-key management (`/api/admin/local-users/[id]/api-access`,
  7aa072cf). The anonymous-write closures and this role gate were not re-checked
  on 2026-12-10.

## How to keep this true (P6)
Any change to a shared collection, cross-app endpoint, or integration token
must update this map and the affected contract doc in the same commit
(contract-first, docs/_audit/contract-first-rule.md). Regenerate the per-repo
inventories under docs/_audit/ with messmass `scripts/fleet-audit-inventory.py`
and re-stamp the SHAs above.
