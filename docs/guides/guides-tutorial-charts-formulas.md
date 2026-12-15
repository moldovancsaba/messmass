# Charts & KPI Formulas
Status: Active
Last Updated: 2026-12-15T10:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: report designers and admins · Prerequisites: Admin role and variables defined in [Metrics & Fields](guides-tutorial-variables-kyc.md) · Related: [Building & Exporting Reports](guides-tutorial-reports.md) · [Content Library](guides-tutorial-content-library.md)

## What Charts & KPI Formulas do

**Reporting → Charts & KPI Formulas** (`/admin/charts`) defines every visual chart and KPI card available in the **Report Builder** (`/admin/visualization`). Supported chart types:
- **KPI Card** — single headline metric with Material Icon and optional formatting (number, %, currency)
- **Pie / Donut Chart** — categorical breakdown with optional legend percentages
- **Bar Chart** — multi-series comparison
- **Table Chart** — structured multi-row table
- **Image & Text Charts** — aspect-ratio-aware media (`9:16`, `1:1`, `16:9`) and Markdown text presets


![Charts & KPI Formulas console at /admin/charts](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/19-charts-kpi-formulas.webp)

---

## Use Case 1: Create a KPI or Chart Using `[variable]` Formulas

1. Open **Reporting → Charts & KPI Formulas** (`/admin/charts`) and click **Create Chart**.
2. Choose the **Chart Type**, **Title**, and **Material Icon**.
3. Write formulas referencing variables from `/admin/kyc` in square brackets:
   - Sum: `[female] + [male]`
   - Rate / share: `([approvedImages] / [remoteImages]) * 100`
   - Content slot: `[TEXT:sponsor-intro]` or `[reportImage1]`
4. Save the chart, then place it into a data block in **Report Builder** (`/admin/visualization`).

> **Data Integrity Rule:** Charts with zero or missing data are automatically hidden on live reports, and multi-event totals aggregate **parts and counts** (never blindly averaging pre-computed percentages).

---

## Use Case 2: Preview Before Publishing

Open **Reporting → Report Preview** (`/admin/report-preview`) to test any template + theme combination with sample data before assigning it to a live event, partner, organisation, or competition.

---

## Related

- [Building & Exporting Reports](guides-tutorial-reports.md)
- [Metrics & Fields](guides-tutorial-variables-kyc.md)
- [Content Library](guides-tutorial-content-library.md)
