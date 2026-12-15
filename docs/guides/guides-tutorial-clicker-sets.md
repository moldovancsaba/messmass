# Live Counter Layouts (Clicker Sets)
Status: Active
Last Updated: 2026-12-15T10:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: admins and event operations leads · Prerequisites: Admin role · Related: [Metrics & Fields](guides-tutorial-variables-kyc.md) · [Collecting Event Data](guides-tutorial-collecting-data.md)

## What a Live Counter Layout is

A **Live Counter Layout** (`/admin/clicker-manager`) groups tracked metrics into clean, tap-friendly sections for the **Clicker** tab of the Matchday Stats Recorder (`/edit/[slug]`). Assign a layout to a Partner once, and every event for that partner inherits the exact same live data-entry screen.


![Live Counter Layouts (Clicker Manager) at /admin/clicker-manager](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/18-live-counter-layouts.webp)

---

## Use Case 1: Create or Customize a Live Counter Layout

1. Open **Data & Tagging → Live Counter Layouts** (`/admin/clicker-manager`).
2. Click **Create Layout** (or edit an existing layout).
3. Organize your counters into logical groups (for example, *Demographics*, *Merch & QR*, *Activation*).
4. Pick only the metrics with `visibleInClicker` enabled (configured under **Metrics & Fields** `/admin/kyc`).
5. Save the layout.

---

## Use Case 2: Assign a Layout to a Partner

1. Open `/admin/partners/[id]/edit`.
2. Select the desired **Live Counter Layout** and click **Save Changes**.
3. Open any of that partner's events at `/edit/[editSlug]` → **Clicker** tab to verify the updated counter cards. *(If no partner layout is assigned, `{messmass}` falls back to the system default layout.)*

---

## Related

- [Metrics & Fields](guides-tutorial-variables-kyc.md)
- [Collecting Event Data](guides-tutorial-collecting-data.md)
- [Partners](guides-tutorial-partners.md)
