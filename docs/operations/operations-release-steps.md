# Release Steps (Every Deliverable Change)
Status: Active
Last Updated: 2026-02-21T00:00:00.000Z
Canonical: Yes
Owner: Product

**MANDATORY:** After every deliverable code change, run these steps **in order**. Do not skip or defer. Do not wait for the user to ask.

## 1. Version update

- Bump **PATCH** in `package.json` for fixes; **MINOR** for features (semantic versioning).
- Update **README.md** (Version and Last Updated if needed).
- Update any docs that display product version: `docs/api/api-reference.md`, `docs/features/features-*.md` touched by the change, `docs/coding-standards.md` (Version line). See `docs/documentation-governance.md` (Product SSOT).

## 2. Documentation

- Update feature/API docs for the code you changed (e.g. landing main page, API reference).
- Add a short entry to `docs/operations/operations-release-notes.md` for shipped changes (module impact per `docs/coding-standards.md`).

## 3. Test local build

Run and ensure both pass:

```bash
npm run type-check
npm run build
```

If either fails, fix before committing.

## 4. Commit and push

- Stage the intended files explicitly, run `publish-gate.sh --prepare` (full CI parity), commit, then push straight to `main` (the owner is the only developer; no pull requests).
- `main` is protected (since 2026-12-02, messmass#580): no force-push, no branch deletion, the rules apply to admins too. Never force-push; on a rejected push, `git fetch && git rebase origin/main`, re-run the gate and push again.
- Run `publish-gate.sh --verify-remote` after the push.

## 5. Production gate (Vercel Deployment Checks)

- The Vercel project `messmass` promotes a production deployment only after the GitHub check named **`Verify`** (the job in `.github/workflows/ci.yml`) is green on that commit (messmass#580). A push therefore builds at once but goes live only when `Verify` passes; a red `Verify` leaves the previous deployment live.
- Do not rename the `Verify` job: the gate matches the check by name.
- **Rollback of the gate** (only if it blocks an emergency fix and the owner agrees): Vercel > project `messmass` > Settings > Build and Deployment > Deployment Checks > remove `Verify`. Add it back right after.

## Reference

- **Delivery loop (branch/CI):** `agentic/operating-rules/delivery-loop.md`
- **Coding standards (version + docs):** `docs/coding-standards.md`
- **Documentation governance:** `docs/documentation-governance.md`
