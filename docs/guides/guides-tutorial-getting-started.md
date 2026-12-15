# Getting Started with messmass
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: all new operators and admins · Prerequisites: a DoneIsBetter SSO account · Next: [Organisations, Competitions & Sponsors](guides-tutorial-organisations.md) or [Events](guides-tutorial-events.md)

## What messmass does

`{messmass}` is the central analytics, event operations, and reporting platform for sports federations, clubs, venues, and commercial sponsors. It combines:

1. **Event & Match Operations** — create matches and events, manage dates, venues, governing federations, competitions/editions, and commercial sponsors.
2. **Data Capture** — record live matchday numbers via the Matchday Stats Recorder (`/edit/[slug]`), sync from Google Sheets or Camera, and upload `.zip` / Google Drive photo packages for Fanmass AI analysis.
3. **Classic & AI Reporting** — deliver branded, shareable reports for Events, Partners, Organisations, Sponsors, Competitions, Hashtags, and Global views with unified **Export PDF** and **Export CSV**.
4. **Asset & Logo Governance** — maintain separate vector SVG registries for **Club Logos** (clubs, national teams, federations) and **Brand Logos** (commercial sponsors and apparel brands).

## Signing in

Admin access uses **DoneIsBetter SSO**:
1. Open `/admin` (or `/admin/login`) and click **Sign in with DoneIsBetter SSO**.
2. After signing in, your account role determines what you can access:
   - **Guest** — read-only access to `/admin/help` and `/admin/help/guides` until upgraded.
   - **User / Operator** — event data entry and assigned reporting workflows.
   - **Admin** — full operational management of events, partners, organisations, competitions, logos, reports, and AI analytics.
   - **Superadmin** — user role management, cache controls, and system configuration.

See [Authentication, roles & SSO](guides-tutorial-authentication-sso.md) for details.

## The Admin Sidebar (Where to find everything)

The left sidebar on `/admin` is organized into **6 workspaces**:

![Admin Workspace and 6-section sidebar on /admin](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/01-admin-workspace.webp)

| Workspace | Pages & Routes | What you do here |
|---|---|---|
| **Operations** | **Events** (`/admin/events`), **Quick Add** (`/admin/quick-add`), **Partner Activation** (`/admin/analytics/sponsorship/activation`), **Messages** (`/admin/messages`) | Create & edit events, quick-add matches, track sponsor activations |
| **Directory & Assets** | **Partners** (`/admin/partners`), **Matchup Assignments** (`/admin/project-partners`), **Club Clusters** (`/admin/club-clusters`), **Organizations** (`/admin/organizations`), **Competitions** (`/admin/competitions`), **Club Logos** (`/admin/club-logos`), **Brand Logos** (`/admin/brand-assets`) | Manage clubs, federations, sponsors, leagues/editions, and official SVG logos |
| **Reporting** | **Reporting Workspace** (`/admin/reports`), **Report Builder** (`/admin/visualization`), **Report Themes** (`/admin/styles`), **Report Preview** (`/admin/report-preview`), **Charts & KPI Formulas** (`/admin/charts`), **Content Library** (`/admin/content-library`), **Global Report** (`/admin/global/reports`) | Design report layouts, visual themes, chart formulas, and global reports |
| **Data & Tagging** | **Metrics & Fields** (`/admin/kyc`), **Live Counter Layouts** (`/admin/clicker-manager`), **Filters** (`/admin/filter`), **Hashtags** (`/admin/hashtags`), **Categories** (`/admin/categories`), **Bitly Links** (`/admin/bitly`) | Define tracked metrics, clicker layouts, cross-event filters, and link attribution |
| **Intelligence** | **Analytics Hub** (`/admin/analytics` + Sponsorship, Executive, Marketing, Operations, **Automated Insights** `/admin/analytics/combined-insights`), **AI Analytics** (`/admin/analytics/ai`), **Fanmass Proof Review** (`/admin/fanmass-evidence`) | Review portfolio KPIs, monitor the live Fanmass worker, and confirm/correct AI brand & club detections |
| **System** | **Users** (`/admin/users`), **Main Page** (`/admin/mainpage`), **Cache** (`/admin/cache`), **Help** (`/admin/help`) | Manage users, public landing page, cache invalidation, and user guides |

## First 5 minutes — typical operator checklist

1. **Find an existing event** — go to `/admin/events`, use the search box, and click **Workspace** (`/admin/events/[id]`) or **Edit** (`/admin/events/[id]/edit`).
2. **Create a new match** — go to `/admin/quick-add` → **🤝 Sports Match**, pick Home & Away partners, date, and Competition (which auto-fills federation, gender, season, and default sponsors), then click **👀 Preview Match** → **✅ Create Match Event**.
3. **Upload photos for Fanmass AI analysis** — open the event's **Setup & Edit** page (`/admin/events/[id]/edit`), scroll to **Photos for Fanmass analysis**, and either upload a `.zip` archive or link a Google Drive folder.
4. **Share the finished report** — on `/admin/events/[id]` click **🔒 Password & Share** (or **Share Report** in the events list) to copy the link and optionally set a page password.

## Next steps

- [Events — Create, Edit Date, Hierarchy & Slugs](guides-tutorial-events.md)
- [Fanmass & AI Analytics — Uploads, Worker Monitor & Proof Review](guides-tutorial-fanmass.md)
- [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md)
- [Building & Exporting Reports](guides-tutorial-reports.md)
