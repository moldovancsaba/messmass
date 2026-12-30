# Private report rehearsal
Status: Active
Last Updated: 2026-12-25T13:30:00.000Z
Canonical: Yes
Owner: Reporting

The approved design is one event, one English revision, named read-only internal reviewers and a supervised window of up to 60 minutes. Earlier approval or access expiry wins. The full template retains only event identity, dated upload entries and the approval split. The offline exercise has no public route or permission to launch. Existing reports retain their current configuration.

## Local decision comparison

Use two independently prepared CSVs containing final decisions for the same cutoff. Keep private inputs outside the checkout. Use stable pseudonyms, never photos, credentials, names, email addresses or URLs. Both files need this exact header.

```csv
event_id,submission_id,upload_entry_id,decision_id,decision,decided_at,cutoff
```

Each row must have a unique submission, entry and decision ID. Use approved or refused and ISO timestamps with seconds and explicit offsets. Review retries, pending items, corrections, retractions and excluded records separately. Derive expected counts from the reviewed record, not from either file being tested. Run from the repository root with Python 3.9 or later.

```sh
python3 -B scripts/test_reconcile_report_decisions.py
python3 -B scripts/reconcile_report_decisions.py "$INTAKE" "$MODERATION" \
  --event "$SCOPE" --approved "$APPROVED" --refused "$REFUSED"
```

Exit 2 means invalid input or disagreement. Exit 0 means the supplied rows agree. A copy of one export cannot prove independent coverage. The tool has no database, upload, publish or permission operation. Never remove evidence to obtain a pass.

## Release gates

|Gate|Evidence required|
|---|---|
|Scope|Confirm event and organization ownership, audience, operator and stop owner.|
|Source|Match individual decisions and cutoff. Verify contract and exact labels. Calculate both shares over the same positive decided base.|
|Output|Omit unsupported sections at source, including hidden payloads. Compare HTML, CSV and every PDF page. Repeat the header and footer.|
|Access|Verify real identity, scoped grants, direct links, cache eviction and unchanged legacy routes. Keep outbound delivery disabled.|
|Recovery|Test independent custody, interrupted writes, stale restoration and stop during lock contention. Maintain withdrawal without an eligible predecessor.|
|Acceptance|Record human approval over final file hashes. Require separate authorization to connect and to open access.|

Stop on any discrepancy or at the deadline. Verify denial in existing and new sessions. Record closure privately. Already downloaded files cannot be recalled.

[Validator delivery](https://github.com/moldovancsaba/messmass/issues/655) · [Pilot readiness](https://github.com/moldovancsaba/messmass/issues/656) · [Separate live template decision](https://github.com/moldovancsaba/messmass/issues/637)


## Darts event report revision

The Grand Slam of Darts uses an event-scoped version on the existing classic report route. The page checks the normal access gate before selecting the renderer. The selection is limited to the exact event and its existing Vegas template. The other report modes, source fields and template records retain their existing resolution.

The version reads approved and refused decisions as a pair and uses their sum for the pie. It also shows recorded display time, venue QR scans and countries reached. Missing or flagged inputs are omitted and unsupported sections are omitted. Use **Print report** for a paginated PDF with the dated heading, footer and page count. The revision packages the approved Seyu mark and Anton display face. It uses the application’s existing Montserrat font.

**Rollback.** For an immediate production rollback, promote the last verified deployment in Vercel. For a Darts-only rollback while retaining later software releases, set `DARTS_REPORT_REVISION=legacy` in the deployment and redeploy. The existing Vegas renderer will use its original event assignment. The default revision is `approved-v1` and an unrecognized value selects legacy. Do not unassign the existing Vegas template. Verify the event link, an unrelated report and access behavior before closing the rollback. Finland remains at the end of the pilot queue.


## Seyu historical report batch 01

The first historical batch reuses the approved Darts renderer on 12 individually selected event routes. Selection followed the review queue. Each selected event had a complete recorded decision pair supported by the archived evidence and the live report. Disputed or incomplete moderation, deferred reports and the open Swiss cases were skipped. The chart uses the recorded decision denominator. Unavailable or flagged metrics and their empty sections are omitted. Venue scans, display time and country reach use the same fields as Darts. The report uses the existing access gate and PDF endpoint. Only the approved metrics are presented on this edition.

The renderer is scoped to the listed event IDs and their captured explicit assignment state. An event with inherited configuration can still be explicitly reassigned. The change does not replace any stored templates or defaults.

**Rollback.** Set `SEYU_REPORT_BATCH_01_REVISION=legacy` and redeploy to restore all twelve legacy routes while retaining the Darts release. Only an unset value or `approved-v1` selects the batch. The prior verified production deployment is also a rollback target. Check the original renderers on the same URLs and the independent Darts revision after switching. Keep Switzerland–Finland at the end of the historical queue.


## Seyu historical report batch 02

The second batch applies the same approved layout to twelve more event routes. A complete recorded approval and refusal pair had to match the archived evidence and the existing live report. The chart uses the recorded decision total. Missing and flagged inputs are omitted, along with empty sections. Katowice on 7 December and SC Bern–HC Davos were deferred because the decision evidence was incomplete. Switzerland–Finland stays last.

**Rollback.** Set `SEYU_REPORT_BATCH_02_REVISION=legacy` and redeploy to restore the twelve original routes. Only an unset value or `approved-v1` selects this batch. Darts and batch 01 have independent settings. Check the original renderer and any existing chart blocks at the same URLs. Keep the existing event template assignments in place. The previous verified production deployment is also a rollback target.
