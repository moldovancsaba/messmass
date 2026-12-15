# Content Library (Reusable Images & Text)
Status: Active
Last Updated: 2026-12-15T10:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: report designers and admins · Prerequisites: Admin role · Related: [Charts & KPI Formulas](guides-tutorial-charts-formulas.md) · [Building & Exporting Reports](guides-tutorial-reports.md)

## What the Content Library is

**Reporting → Content Library** (`/admin/content-library`) stores reusable **images** and **text blocks** (such as sponsor boilerplate, legal disclaimers, campaign headers, and shared banners) that can be referenced across multiple report templates without re-uploading per event.


![Content Library console at /admin/content-library](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/20-content-library.webp)

---

## Use Case 1: Add a Reusable Text Block or Image Asset

1. Open **Reporting → Content Library** (`/admin/content-library`).
2. Click **Create Asset** and choose **Text** or **Image** (uploaded media is stored in Cloudflare R2).
3. Give it a memorable **Slug** (for example, `ehf-footer-note` or `mol-banner`).
4. Save the asset.

---

## Use Case 2: Insert a Content Library Asset into a Report

1. In **Charts & KPI Formulas** (`/admin/charts`), create a **Text** or **Image** chart referencing `[TEXT:<slug>]` or `[MEDIA:<slug>]`.
2. Add that chart to a block in **Report Builder** (`/admin/visualization`).
3. Updating the asset once in `/admin/content-library` automatically updates every report using it.

---

## Related

- [Charts & KPI Formulas](guides-tutorial-charts-formulas.md)
- [Building & Exporting Reports](guides-tutorial-reports.md)
- [Report Themes & Styles](guides-tutorial-report-themes.md)
