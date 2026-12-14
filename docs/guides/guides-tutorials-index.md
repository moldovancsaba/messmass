# messmass User Guide & Tutorials — Learning Path
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: operators, implementation partners, and technical admins · Prerequisites: an admin login (see [Authentication, roles & SSO](guides-tutorial-authentication-sso.md)) · Related: [Getting Started](guides-tutorial-getting-started.md)

## What this is

A task-oriented, use-case-driven user guide for **using** `{messmass}` (v12.11.0). Every tutorial walks through real day-to-day operator tasks with the exact admin routes, section names, and button labels.

If you are new to `{messmass}`, start with **[Getting Started](guides-tutorial-getting-started.md)** — it explains the workspace map and how Organisations, Competitions, Partners, Events, and Reports connect.

## Jump straight to a common task (Use Cases)

- **Create a new sports match or partner event** → [Events — Use Cases 1 & 2](guides-tutorial-events.md#use-case-1-create-a-sports-match)
- **Modify the date, venue, matchup, or sponsors of an event** → [Events — Use Case 3](guides-tutorial-events.md#use-case-3-modify-an-events-date-details-or-hierarchy)
- **Record matchday stats (Clicker, Manual, or Builder mode)** → [Collecting event data](guides-tutorial-collecting-data.md)
- **Upload a `.zip` photo package or Google Drive folder for Fanmass AI analysis** → [Fanmass & AI Analytics — Use Cases 1 & 2](guides-tutorial-fanmass.md#use-case-1-upload-a-zip-photo-package-for-fanmass)
- **Check live Fanmass worker & rescan progress** → [Fanmass & AI Analytics — Use Case 4](guides-tutorial-fanmass.md#use-case-4-monitor-live-fanmass-worker--rescan-status)
- **Review, confirm, or bulk-approve Fanmass brand & club proofs** → [Fanmass & AI Analytics — Use Case 5](guides-tutorial-fanmass.md#use-case-5-review-and-confirm-brand--club-proofs-at-high-speed)
- **See all brands, find missing or pixel logos, and manage Brand vs Club logos** → [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md)
- **Export PDF / CSV, share a report link, or enable the AI Report switcher** → [Building & Exporting Reports](guides-tutorial-reports.md) & [Sharing & Access Control](guides-tutorial-sharing-access.md)
- **Manage Competitions, Editions, Period Reports, and Sponsor Pass-Through** → [Organisations, Competitions & Sponsors](guides-tutorial-organisations.md)

## The mental model

```text
Organisation (Federation / Sponsor)
   └─ Competition & Season Edition (e.g. EHF Champions League · 2025/2026)
         └─ Event / Match (Home Partner × Away Partner)
               ├─ Classic Report (/report/[slug]) — Clicker/Manual KPIs, charts, PDF & CSV
               └─ AI Report (/interactive-report/event/[id]) — Fanmass photo proof, brands, PDF & CSV
```

Data is captured against an **event** (via the Matchday Stats Recorder `/edit/[slug]`, Camera app, Google Sheets, or Fanmass `.zip` / Drive uploads), then delivered through **Classic** and **AI Reports** with unified PDF/CSV exports and optional page passwords.

## Learning path

### Phase 1 — Core objects & daily operator workflows
1. [Getting Started with messmass](guides-tutorial-getting-started.md) — workspace map, roles, and logging in.
2. [Organisations, Competitions & Sponsors](guides-tutorial-organisations.md) — federations, commercial sponsors, competitions/editions, period reports, and sponsor pass-through.
3. [Partners](guides-tutorial-partners.md) — teams, clubs, venues, and hosts that own events.
4. [Events](guides-tutorial-events.md) — creating matches/events, **modifying event dates**, hierarchy, slugs, and report settings.
5. [Collecting event data](guides-tutorial-collecting-data.md) — the Matchday Stats Recorder (`/edit/[slug]`: Clicker, Manual, and Builder modes).
6. [Building & exporting reports](guides-tutorial-reports.md) — templates, blocks, Classic vs AI reports, optional AI switcher, and PDF/CSV export.
7. [Report themes & styles](guides-tutorial-report-themes.md) — colours, fonts, and how a theme is chosen.
8. [Report variants](guides-tutorial-report-variants.md) — time-scoped, publishable report versions.
9. [Sharing reports & access control](guides-tutorial-sharing-access.md) — share links, page passwords, sponsor pass-through, and who can see what.
10. [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md) — managing commercial Brand Logos separately from Club/Federation Logos, filtering SVG/Pixel/Missing, merging aliases, and reclassifying entities.

### Phase 2 — Building blocks (report designers & power users)
11. [Metrics & Fields (KYC Variables)](guides-tutorial-variables-kyc.md) — the single source of truth for every stat.
12. [Live Counter Layouts (Clicker sets)](guides-tutorial-clicker-sets.md) — how the data-entry counters are laid out.
13. [Charts & KPI formulas](guides-tutorial-charts-formulas.md) — chart types and the `[variable]` formula language.
14. [Content Library (images & text)](guides-tutorial-content-library.md) — reusable media/text assets for reports.
15. [Hashtags, categories & filters](guides-tutorial-hashtags-filters.md) — tagging and cross-event filter reports.

### Phase 3 — Integrations & AI Photo Intelligence
16. [Fanmass & AI Analytics](guides-tutorial-fanmass.md) — uploading `.zip` photo packages & Drive folders, monitoring the live worker, and reviewing brand/club proofs at high speed.
17. [Camera app integration](guides-tutorial-camera-app.md) — provisioning orgs/partners/events into the selfie-capture app.
18. [Reviewing photos at an event](guides-tutorial-approving-photos.md) — consent eligibility, one-at-a-time and card views, human approve/reject decisions, rejection reasons, email outcomes (English and Hungarian).
19. [E-mails to the users (camera app)](guides-tutorial-camera-emails.md) — the five e-mails, variables, legal footer, preview and test e-mail (English and Hungarian).
20. [Layouts, messages and the dark area (camera app)](guides-tutorial-camera-layouts-messages.md) — frames, printed event messages, and layout selection (English and Hungarian).
21. [The giant screen (camera app slideshow)](guides-tutorial-camera-giant-screen.md) — full screen, crossfade, offline recovery, venue checklist (English and Hungarian).
22. [The CTA page with a picture (camera app)](guides-tutorial-camera-cta-page.md) — full-image CTA pages (English and Hungarian).
23. [The event gallery (camera app)](guides-tutorial-camera-event-gallery.md) — gallery uploads, batch selection, framing (English and Hungarian).
24. [Frame slots, composing the frame of an event (camera app)](guides-tutorial-camera-frame-slots.md) — optional text/picture slots and previews (English and Hungarian).
25. [The acceptance on the "Who are you" page (camera app)](guides-tutorial-camera-journey-acceptance.md) — consent checkbox and records (English and Hungarian).
26. [The order of the pages, and Take photo + Submit (camera app)](guides-tutorial-camera-journey-order.md) — named journey versions and page order (English and Hungarian).
27. [Sample selfies and the photo window of the welcome page screen (camera app)](guides-tutorial-camera-sample-selfies.md) — welcome screen photo options (English and Hungarian).
28. [Stadium backgrounds and QR texts for the stage of the default slideshow (camera app)](guides-tutorial-camera-stadium-backgrounds-qr-texts.md) — default stage dressing and QR texts (English and Hungarian).
29. [Which camera the photo page uses (camera app)](guides-tutorial-camera-mode.md) — automatic, live, sensor, and screen capture modes (English and Hungarian).
30. [The Analytics view of an event (camera app)](guides-tutorial-camera-analytics.md) — operational summaries, consent outcomes, CSV export (English and Hungarian).
31. [Bitly integration](guides-tutorial-bitly.md) — short-link click analytics attributed to events/partners.
32. [Sport databases](guides-tutorial-sport-databases.md) — Football-Data.org, API-Football, and TheSportsDB enrichment.
33. [Google Sheets sync](guides-tutorial-google-sheets.md) — managing a partner's events from a spreadsheet.
34. [Authentication, roles & SSO](guides-tutorial-authentication-sso.md) — sign-in, roles, SSO, and API keys.

## Quick start by role

- **New operator** → Getting Started → Events (create & edit dates) → Collecting data → Building & exporting reports → Sharing.
- **AI / Fanmass analyst** → Fanmass & AI Analytics (`.zip`/Drive uploads, worker monitor, Proof Review) → Brand Logos & Club Logos.
- **Sponsor / Federation manager** → Organisations, Competitions & Sponsors → Report variants → Sharing & access control.
- **Report designer** → Metrics & Fields → Charts & KPI formulas → Content Library → Building reports → Themes.
- **Camera operator / venue crew** → Camera app integration → Reviewing photos at an event → Giant screen → Event gallery.

## Related

- [Admin end-user guide](../admin/admin-end-user-guide.md) — canonical operator reference.
- [Documentation index](../index.md) — full technical and operations documentation map.
