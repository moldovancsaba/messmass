# Partners — Clubs, Teams, Venues & Hosts
Status: Active
Last Updated: 2026-12-15T10:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: operators and admins · Prerequisites: Admin role · Related: [Events](guides-tutorial-events.md) · [Organisations, Competitions & Sponsors](guides-tutorial-organisations.md) · [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md)

## What a Partner is

A **Partner** (`/admin/partners`) is a club, national team, venue, festival, or event host (for example, *Industria Kielce*, *DVTK HUNTHERM*, *Sopron Basket*, or *Halott Pénz*). Partners own events as **Partner 1 (Home / Host)** or **Partner 2 (Away / Opponent)** and inherit default hashtags, Bitly links, Live Counter Layouts, themes, and report templates.


![Partners console at /admin/partners](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/12-partners-list.webp)

![Full-page Partner Setup & Edit screen at /admin/partners/[id]/edit](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/26-partner-edit-sheets.webp)

---

## Use Case 1: Create a New Partner

1. Open **Directory & Assets → Partners** (`/admin/partners`).
2. Click **Create Partner**.
3. Enter the partner's **Name**, **Emoji**, **Hashtags**, and optional **Official Logo** (stored as SVG in Cloudflare R2 and automatically synced with **Club Logos**).
4. Choose default **Report Visual Theme**, **Report Template**, and **Live Counter Layout** if this partner needs custom defaults.
5. Save the partner.

---

## Use Case 2: Edit Partner Details, Logo, Organization Membership & AI Switcher

1. On `/admin/partners`, find the partner and click **Edit** (or open `/admin/partners/[id]` → **Setup & Edit**) to open the full-page editor at `/admin/partners/[id]/edit`.
2. Update:
   - **Partner Name**, **Slug**, **Primary Federation / Organization**
   - **Official Vector Crest URL** (automatically synced to **Club Logos** at `/admin/club-logos` and Cloudflare R2)
   - **Report Visual Theme**, **Report Template**, and **Live Counter Layout**
   - **Show Classic / AI Report switcher on public report (share AI results)** (`shareAiReport` — unchecked by default)
3. Click **Save Changes**.

---

## Use Case 3: Open & Share a Partner Report (Classic, Variants & AI)

- **Classic Partner Report**: `/partner-report/[slug]` — shows aggregate KPIs across all events where this partner is Home or Host, plus time-scoped variants (`?variant=<slug>`), **📄 Export PDF**, and **📊 Export CSV**.
- **AI Partner Report**: `/interactive-report/partner/[slug]` — shows Fanmass photo proof, audience demographics, and brands seen across the partner's events, with **📄 Export PDF**, **📊 Export CSV**, and **🔗 Share Report**.
- **Passwords**: manage per-partner report passwords via **🔒 Password & Share** on `/admin/partners/[id]`.

---

## Related

- [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md)
- [Events](guides-tutorial-events.md)
- [Report variants](guides-tutorial-report-variants.md)
- [Google Sheets sync](guides-tutorial-google-sheets.md)
