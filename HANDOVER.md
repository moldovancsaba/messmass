# Session Handover — messmass

Updated 2026-12-30 (state, open items, next number). Earlier fleet verification 2026-12-20. This is the entry point for the whole fleet (messmass, camera, fanmass, sso, planetbrain).

Older history, unchanged: [handover history up to 2026-12-05](docs/archive/handover/handover-history-until-2026-12-05.md). Every shipped version: [release notes](docs/operations/operations-release-notes.md).

## 1. Start here

Read in this order:

1. `/Users/Shared/Projects/AGENTS.md`: data safety, publishing and analytics rules for every repo.
2. This file.
3. [`AGENTS.md`](AGENTS.md) of this repo: local app, validation commands, naming and attribution policy.
4. The top three entries of the [release notes](docs/operations/operations-release-notes.md).
5. The issue you are about to work on. An item is only real when it is an issue on its board.

Then look at the real state before acting: `git status`, `git log --oneline -15`, and the issue's comments.

A new assistant session opened in `/Users/Shared/Projects` also loads the owner's decisions from its memory folder. Treat memory as background: check a fact in the code or on GitHub before relying on it.

## 2. State on 2026-12-20

| App | Head on `main` | Where it runs | Notes |
|---|---|---|---|
| messmass | v12.11.34 (organization editor asks for a sign-in and saves value by value, fixed e-mails through Camera; v12.11.33, who may change and who may see what; v12.11.32, what was left of the phone and desktop review; v12.11.31, notifications, help and dropdowns close on a phone; v12.11.30, the other 34 phone and desktop findings; v12.11.29, the 14 serious phone and desktop findings fixed; v12.11.28, the admin fits a phone screen; v12.11.27, package security updates; v12.11.23, photo deletion: an event without a Messmass link no longer blocks a request; v12.11.21: deleted events, partners and organisations can be restored) | Vercel, [www.messmass.com](https://www.messmass.com); CI green, deployment Ready | Next.js 15.5, React 19, MongoDB, Node 24. Local port 3001. |
| fanmass | `5ca79bfd` (2027-01-02: small report PDF (899), every project reachable) | The owner's Mac, from the `fanmass-deploy` checkout under `com.fanmass.supervisor`; a push to `main` deploys by itself after CI and restarts it | 2026-12-20: 3 jobs waiting, 1 running; the re-read of older uploads and folder photos has nothing left. 2026-12-22: a failed analysis job now fails its run; the 43 old "queued" runs were repaired (backup kept). 2026-12-30: it fetches photo deletion requests from sso by itself. 2027-01-01: phone and desktop review, 48 findings worked on (registers 893 and 894); its CI on GitHub had been switched off by hand on 2026-12-31 and is on again. Fanmass only updates after that CI passes |
| camera | `d79db068` (2027-01-02), v12.3.51 | Vercel | The public gets only the event fields the capture page reads; the names on a photo come from its event; messmass e-mails are fixed templates. The Hungarian admin is complete; the daily picture check always ends in time and goes on the next day. Phone and desktop review: all 75 findings fixed (registers 890 and 891). Older photos move from ImgBB to our own store by themselves, every 5 minutes (`/api/internal/serving-move`). Deleted events and partners can be restored. It tells sso whether a hand-made backup copy still holds a deleted photo |
| sso | `1a68fbd9` (2027-01-02), v5.56.0 | Vercel | A new account confirms its e-mail address before its first session; a sign-in link is used only when the button on its page is pressed; apps without a secret must use PKCE; refresh tokens are replaced at every use. 5.55.0: A session ends 30 days after the sign-in, the admin pages ask again after 12 hours; the cookie belongs to the sso host only. Going back to 5.54.0 signs people out. The minute job deletes sign-in logs after 90 days (898) and expired sessions (901). Phone and desktop review, 37 findings worked on (registers 893 to 895): one-time password link, a sign-in code stays required until it is entered, connected apps can be removed. Strict redirect rule live since 2026-12-11. A photo deletion request can finish in every app (879), and the service is on since 2026-12-30 (880, 881); each case closes by itself 30 days after the deletion, when no backup copy is left (882 to 884). Check on 2027-01-29 that the test request closed, then close [sso#203](https://github.com/moldovancsaba/sso/issues/203) |
| planetbrain | private | Documents and specs only | [`resources/`](https://github.com/moldovancsaba/planetbrain/tree/main/resources) holds the plans, audits and lists the issues point to |

**Database:** messmass uses one cluster. `messmass/.env.local` **is production**: a script run from this checkout reads and writes live data.

## 3. How work lands (the owner's rules)

**Delivery**
- The owner is the only developer. No pull requests: stage files by name, run `publish-gate.sh --prepare`, commit, push to `main`, then `publish-gate.sh --verify-remote`. Nothing is "done" before the last one passes. Gate and recipe: `/Users/Shared/Projects/.agents/skills/publish-delivery/SKILL.md`.
- Every push gets a version: set `package.json`, run `npm run version:update`, add a release-note entry. The README badge is changed by hand.
- A "yes" covers the whole chain: build, publish, verify. For the data refactor, a change that moves a number on a report is shown first as a before/after list.
- Definition of done: code comments, one test for new logic, the documents the change touches, user guides in English and Hungarian when a screen changes, the issue ticked and commented, live checked.

**Data**
- Before any database write follow `/Users/Shared/Projects/.agents/skills/preflight-data-safety/SKILL.md` (audit, snapshot, dry run, verify). Field-scoped `$set` only.
- Never delete photos, files or records without the owner's explicit yes. Ask before user-visible changes on live events.
- Never write test data to production, and do not visit reports of messmass-linked events as a test.
- Never open or view fan photos. Never change a report password (a report without one is open on purpose). Never print secrets or database addresses.
- Never invent a figure. An estimate read from a photo is data and stays marked as an estimate.
- Fanmass: no hand-run fills or re-sends. Build the step into a scheduled lane so it covers old and new photos by itself. Do not propose manual accuracy checks of the AI.

**Talking with the owner**
- Every task and question gets the next number from one running register; the owner answers by number. **Next free number: 908.**
- State each question in plain words with a recommended answer.
- Say "user", never "guest". Report true status and where to use results.
- No AI tool names or attribution lines in commits, code or documents.

## 4. Open work

Board: [messmass 8](https://github.com/users/moldovancsaba/projects/8), camera 24, fanmass 27, sso 13, planetbrain 79.

**Security tasks (902).** In the private [security-embargo](https://github.com/moldovancsaba/security-embargo/issues); never describe them in a public repository. Live since 2027-01-02, except the photo-linking part in Camera ([38](https://github.com/moldovancsaba/security-embargo/issues/38), [39](https://github.com/moldovancsaba/security-embargo/issues/39), [46](https://github.com/moldovancsaba/security-embargo/issues/46)), which is built and waits for the owner's answers 903 and 904. The other open ones wait for a last check in real use; each says which (905: the owner signs in once on sso and messmass).

**Private report pilot.** [867 · offline tool](https://github.com/moldovancsaba/messmass/issues/655) and [868 · remaining release evidence](https://github.com/moldovancsaba/messmass/issues/656). Scope approved for preparation only. Keep the pilot disabled. Follow the [six gates](docs/operations/private-report-pilot.md). Live template assignment remains separate.

### 4.1 Waiting for the owner

| No. | What is needed | Issue |
|---|---|---|
| 859 | Six matches exist twice: which record stays? | [messmass#650](https://github.com/moldovancsaba/messmass/issues/650) |
| 772 | Remove typed figures from the Fanmass view? Explain with an example first | [messmass#654](https://github.com/moldovancsaba/messmass/issues/654) |
| 776 | Call the earliest-fixture placement "placed by rule"? Explain first | [fanmass#187](https://github.com/moldovancsaba/fanmass/issues/187) |
| 758 | Name or reject one entry under "Unnamed" in Proof Review | [fanmass#217](https://github.com/moldovancsaba/fanmass/issues/217) |
| 766 | Look once at the live sso admin screens (optional) | [security-embargo#2](https://github.com/moldovancsaba/security-embargo/issues/2) |
| 576 | Name the first event or partner for the SEYU report template | [messmass#637](https://github.com/moldovancsaba/messmass/issues/637) |
| 870 | Darts report is drawn by code tied to one event id: name the moment to move the approved design into the template flow (recommended: together with 576) | [messmass#657](https://github.com/moldovancsaba/messmass/issues/657) |
| 636, 646 | Atlas point-in-time restore and a project for restore drills | [messmass#604](https://github.com/moldovancsaba/messmass/issues/604) |
| 643 | Uptime monitor | [messmass#602](https://github.com/moldovancsaba/messmass/issues/602) |
| 644 | Own domain for logo delivery | [messmass#610](https://github.com/moldovancsaba/messmass/issues/610) |
| 645 | Off-machine backup of Fanmass | [fanmass#195](https://github.com/moldovancsaba/fanmass/issues/195) |
| 699 | Camera phone checks and decisions | [camera#204](https://github.com/moldovancsaba/camera/issues/204), [camera#211](https://github.com/moldovancsaba/camera/issues/211), [camera#222](https://github.com/moldovancsaba/camera/issues/222), [camera#382](https://github.com/moldovancsaba/camera/issues/382) |

### 4.2 Ready to build

Data refactor: every step that was ready to build is delivered. What is left waits for an owner answer (4.1).

Reporting audit of 2026-12-11 (181 findings; [status on 2026-12-13](https://github.com/moldovancsaba/planetbrain/blob/main/resources/messmass-reporting-2026-12/STATUS-2026-12-13.md)). Waves 1, 2 and the first steps of wave 3 are live:
- One server calculation and metric rules: [messmass#590](https://github.com/moldovancsaba/messmass/issues/590), [#584](https://github.com/moldovancsaba/messmass/issues/584), [#585](https://github.com/moldovancsaba/messmass/issues/585), [#586](https://github.com/moldovancsaba/messmass/issues/586), [#587](https://github.com/moldovancsaba/messmass/issues/587), [#589](https://github.com/moldovancsaba/messmass/issues/589), [#594](https://github.com/moldovancsaba/messmass/issues/594), [#597](https://github.com/moldovancsaba/messmass/issues/597).
- Report and admin redesign: issues [#611](https://github.com/moldovancsaba/messmass/issues/611) to [#618](https://github.com/moldovancsaba/messmass/issues/618).

Fanmass:
- The re-read is finished and its totals match; one box is open, the earlier people list is not kept on uploaded and Camera photos: [fanmass#215](https://github.com/moldovancsaba/fanmass/issues/215).
- Analysis programme [fanmass#211](https://github.com/moldovancsaba/fanmass/issues/211): [#214](https://github.com/moldovancsaba/fanmass/issues/214) counting, [#216](https://github.com/moldovancsaba/fanmass/issues/216) safety, [#218](https://github.com/moldovancsaba/fanmass/issues/218) one item list.

Older items still open (verify and close, or finish):
- Checks from logs: [messmass#581](https://github.com/moldovancsaba/messmass/issues/581), [camera#833](https://github.com/moldovancsaba/camera/issues/833), [camera#810](https://github.com/moldovancsaba/camera/issues/810), [fanmass#181](https://github.com/moldovancsaba/fanmass/issues/181), [sso#173](https://github.com/moldovancsaba/sso/issues/173).
- Small fixes and live checks: [messmass#643](https://github.com/moldovancsaba/messmass/issues/643), [camera#840](https://github.com/moldovancsaba/camera/issues/840).

### 4.3 Larger programmes not started

- The 2026-12-02 audit plan, phases 1 to 6: issues labelled `egm-2026-12` (open on 2026-12-20: messmass 46, camera 30, fanmass 20, sso 10). [Plan](https://github.com/moldovancsaba/planetbrain/blob/main/resources/audit-2026-12-02/PLAN.md). Security items are in the private security-embargo repository, first [security-embargo#40](https://github.com/moldovancsaba/security-embargo/issues/40); photo-linking release 2 is [security-embargo#39](https://github.com/moldovancsaba/security-embargo/issues/39).
- Design system upgrade to GDS 7.1.0: [messmass#648](https://github.com/moldovancsaba/messmass/issues/648), [camera#842](https://github.com/moldovancsaba/camera/issues/842), [fanmass#223](https://github.com/moldovancsaba/fanmass/issues/223), [sso#191](https://github.com/moldovancsaba/sso/issues/191).
- Parked by the owner: faster analysis, [fanmass#235](https://github.com/moldovancsaba/fanmass/issues/235).

## 5. What the last sessions delivered

- **Data refactor (2026-12-13 to 20).** Competition and sponsor structure (v12.10.0); reports read figures one way, one opt-in rate, new events start empty, a shared link counts once (v12.11.1 to v12.11.6); 98 hand-typed scores and five events' campaign figures marked unverified; unused buttons and the "Unique Users" bar removed. [Plan and every before/after list](https://github.com/moldovancsaba/planetbrain/tree/main/resources/data-refactor-2026-12).
- **Fanmass (2026-12-18 to 19).** Short upload jobs run between a long run's images; a worker memory leak fixed, with a restart guard; duplicate analysis runs stopped; the status shown in messmass is correct.
- **2026-12-22 to 29.** Offline comparison of private moderation exports and six release gates for a private report pilot (v12.11.8, [messmass#655](https://github.com/moldovancsaba/messmass/issues/655) done, [#656](https://github.com/moldovancsaba/messmass/issues/656) in Review); the approved Darts report design (v12.11.9, see 870); Fanmass runs whose job failed now end as failed and the 43 old queued runs were repaired ([fanmass#233](https://github.com/moldovancsaba/fanmass/issues/233), closed 2026-12-29).
- **2026-12-30.** Camera and sso package security updates; sso answers 401 instead of 500 for an expired token at `/api/oauth/userinfo` (v5.47.1). No open Dependabot alert in the three apps.
- **2026-12-30.** Package security updates, direct map links and the pie form fix (v12.11.17; [messmass#634](https://github.com/moldovancsaba/messmass/issues/634), [#635](https://github.com/moldovancsaba/messmass/issues/635), [#636](https://github.com/moldovancsaba/messmass/issues/636)).
- **2026-12-30.** Competition editions are editable records in `competitions.editions`; the season on the event is the link (v12.11.16, 862, [messmass#652](https://github.com/moldovancsaba/messmass/issues/652)). No data was written; seasons without a record are listed from the events.
- **2026-12-30.** The next twelve eligible events use the approved Seyu layout (v12.11.15). See the [second batch and rollback](docs/operations/private-report-pilot.md#seyu-historical-report-batch-02).
- **2026-12-30.** Twelve eligible historical events use the approved Seyu layout (v12.11.12). See the [rollback instructions](docs/operations/private-report-pilot.md#seyu-historical-report-batch-01).
- **2026-12-30.** Admin analytics and sponsor recaps use the event report's media value rule (v12.11.14, 860 and 873, [messmass#588](https://github.com/moldovancsaba/messmass/issues/588)). The nightly job no longer skips events whose change date is stored as a date (871, [messmass#660](https://github.com/moldovancsaba/messmass/issues/660)). Prices on client reports stay as they are (872).
- **2026-12-30.** Retired figures are no longer collected by any import or recalculation; stored values and reports are unchanged (v12.11.11, 866, [messmass#653](https://github.com/moldovancsaba/messmass/issues/653)). A release stops if an active chart names an unknown figure (v12.11.13, 861, [messmass#651](https://github.com/moldovancsaba/messmass/issues/651)); the check runs in the preflight and in the shared publish gate, not in CI.
- **Earlier in December.** Reporting audit waves 1 and 2, one list of people per photo, safety check, brand review, sso strict redirect rule, database driver update.

## 6. Traps

- A missing figure is read as 0 by formulas. A two-part pie with one side never recorded is hidden; a bar chart is not.
- An event's stored link clicks are the all-time totals of its links, not clicks during the event.
- To measure a report change, copy the data to a private local `mongod` (binary in `fanmass-deploy/.runtime/mongodb-bin`, port 27099) and compare before and after ([capture script](https://github.com/moldovancsaba/planetbrain/blob/main/resources/data-refactor-2026-12/snapshot-reports-846.ts)). Renaming `page_passwords` in the copy opens protected reports, but partner averages skip protected events, so restore it before measuring comparisons.
- Do not press "Pull" on the AS Roma or SEYU Google Sheets while [messmass#581](https://github.com/moldovancsaba/messmass/issues/581) is open: they have no id column, so a pull creates duplicate events.
- Reports are built live; there is no report cache to bump.
- `npm run docs:audit` rewrites timestamps under `docs/_meta/`: do not commit them alone.
- Database `*_backup_*` collections and the local snapshot folders are kept until the owner says otherwise.
- The local Fanmass database is slow on unindexed queries and grows when scanned.

## 7. Where things are

- Repositories: `/Users/Shared/Projects/<app>`. Worktrees in `/Users/Shared/Projects/_worktrees` may hold unmerged work: look before removing one.
- Shared gates: `/Users/Shared/Projects/.agents/skills/`.
- Data backups: `/Users/Shared/Projects/_backups` and the `preflight-*` folders under `/Users/Shared/Projects/_audit`, on the owner's Mac only ([index](https://github.com/moldovancsaba/planetbrain/blob/main/resources/backups-index.md)).
- Documentation entry: [docs/index.md](docs/index.md). Figure dictionary: [docs/conventions/conventions-variable-dictionary.md](docs/conventions/conventions-variable-dictionary.md).

## 8. Keeping this file

At the end of a session update sections 2, 4 and 5 in place; move what is closed out of section 4. Do not add dated essays on top. Never put secrets, customer data or security details here: this repository is public.
