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
