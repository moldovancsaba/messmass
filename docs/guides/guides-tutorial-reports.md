# Building, Exporting & Delivering Reports (Classic & AI)
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: operators, report designers, and admins · Prerequisites: at least one Event, Partner, Organisation, or Competition · Related: [Report themes & styles](guides-tutorial-report-themes.md) · [Report variants](guides-tutorial-report-variants.md) · [Sharing & Access Control](guides-tutorial-sharing-access.md)

## Classic Reports vs AI Reports

Every entity in `{messmass}` supports two unified reporting surfaces:

| Entity | Classic Report (Clicker/Manual KPIs & Charts) | AI / Interactive Report (Fanmass Photo Proof & Brands) |
|---|---|---|
| **Event** | `/report/[slug]` | `/interactive-report/event/[id]` |
| **Partner / Club** | `/partner-report/[slug]` | `/interactive-report/partner/[slug]` |
| **Organisation / Sponsor** | `/organization-report/[id]` | `/interactive-report/organization/[slug]` |
| **Competition / League** | `/competition-report/[id]` (`?edition=2025/2026`) | `/interactive-report/competition/[slug]` |
| **Filter / Hashtag** | `/filter/[slug]` | `/interactive-report/filter/[slug]` · `/interactive-report/hashtag/[hashtag]` |
| **Global Portfolio** | `/report/global` | `/interactive-report/global` (managed at `/admin/global/reports`) |

---

## Use Case 1: Export a Report as PDF or CSV (Classic & AI)

Both **Classic Reports** and **AI / Interactive Reports** use the **same unified export pipeline**:
1. Open any Classic or AI report page.
2. In the report header:
   - Click **📄 Export PDF** — generates a clean server-rendered PDF via `/api/export/pdf` (no browser print dialog, no cut cards, no static link lists).
   - Click **📊 Export CSV** — downloads a structured CSV of the report's metrics, breakdowns, and brand/club figures.
   - Click **🔗 Share Report** — copies the public report URL safely to your clipboard.

---

## Use Case 2: Turn On (or Hide) the `[Classic Report] [AI Report]` Switcher

By default, public reports show **only the Classic Report** without a `[Classic Report] [AI Report]` toggle. To let external viewers switch to the AI Report on a specific entity:
1. Open the entity's edit page:
   - Event: `/admin/events/[id]/edit`
   - Partner: `/admin/partners/[id]/edit`
   - Organisation: `/admin/organizations/[id]/edit`
   - Competition: `/admin/competitions/[id]/reports`
2. Tick **Show Classic / AI Report switcher on public report (share AI results)** (`shareAiReport`).
3. Click **Save Changes**.

*(Signed-in admins always see the print-hidden top return bar with quick links back to the workspace and edit screen.)*

---

## Use Case 3: Customize a Report's Layout, Blocks, and Theme

1. Open **Reporting → Reporting Workspace** (`/admin/reports`) to see all report authoring tools in one place:
   - **Report Builder** (`/admin/visualization`) — arrange data blocks and charts into reusable report templates.
   - **Report Themes** (`/admin/styles`) — configure colors, typography, and hero styling.
   - **Report Preview** (`/admin/report-preview`) — preview any template + theme combination with sample values before publishing.
   - **Charts & KPI Formulas** (`/admin/charts`) — configure KPI cards, bar/pie/table/image/text charts and `[variable]` formulas.
   - **Content Library** (`/admin/content-library`) — store reusable images and text snippets.
2. Assign the template and theme at the Organisation, Competition, Partner, or Event level (more specific levels override broader defaults).

![Reporting Workspace hub at /admin/reports](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/11-reporting-workspace.webp)

---

## Use Case 4: Use the Global Report

1. Open **Reporting → Global Report** (`/admin/global/reports`).
2. Manage variants, set or rotate the Global Report password, and open `/interactive-report/global` (or `/interactive-report/global?report=classic` for the classic global view).

---

## Related

- [Report themes & styles](guides-tutorial-report-themes.md)
- [Report variants](guides-tutorial-report-variants.md)
- [Sharing & Access Control](guides-tutorial-sharing-access.md)
- [Fanmass & AI Analytics](guides-tutorial-fanmass.md)
