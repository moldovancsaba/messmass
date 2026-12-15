# Metrics & Fields (KYC Variables)
Status: Active
Last Updated: 2026-12-15T10:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: admins and report designers · Prerequisites: Admin role · Related: [Live Counter Layouts](guides-tutorial-clicker-sets.md) · [Charts & KPI Formulas](guides-tutorial-charts-formulas.md)

## What Metrics & Fields are

**Data & Tagging → Metrics & Fields** (`/admin/kyc`) is the single master dictionary (`variables_metadata`) of every metric `{messmass}` tracks — attendance, gender counts, merch, QR scans, camera photos, Fanmass counts, and custom partner KPIs.

Define a variable once here and it becomes available in:
- The **Matchday Stats Recorder** (`/edit/[slug]`)
- **Live Counter Layouts** (`/admin/clicker-manager`)
- **Charts & KPI Formulas** (`/admin/charts`)


![Metrics & Fields (KYC Variables) console at /admin/kyc](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/17-metrics-fields-kyc.webp)

---

## Use Case 1: Add a New Tracked Metric

1. Open **Data & Tagging → Metrics & Fields** (`/admin/kyc`).
2. Click **Create Variable**.
3. Set:
   - **Key / Variable Name** (camelCase, e.g. `vipGuests` — referenced in chart formulas as `[vipGuests]`)
   - **Display Label** and **Category / Group**
   - **Data Type**: `number`, `text`, `textarea`, `texthyper`, or `textmedia`
   - **Visibility flags**: whether it appears in Clicker mode (`visibleInClicker`) and/or Manual mode
4. Save the variable. It is immediately available in formulas and layouts.

---

## Use Case 2: Edit Labels, Visibility, or Aliases Safely

1. Search for the metric on `/admin/kyc` and click **Edit**.
2. Update the display label, description, category, or visibility toggles.
3. **Never delete or destructively merge** live variables that are referenced by existing charts or historical events — the legacy destructive variable-merge tool is permanently disabled (`410 TOOL_DISABLED`). Use read-time aliases in `lib/figureRegister.ts` instead.

---

## Related

- [Live Counter Layouts](guides-tutorial-clicker-sets.md)
- [Charts & KPI Formulas](guides-tutorial-charts-formulas.md)
- [Collecting Event Data](guides-tutorial-collecting-data.md)
