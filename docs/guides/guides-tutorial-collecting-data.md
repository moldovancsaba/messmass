# Collecting Event Data — Matchday Stats Recorder (`/edit/[slug]`)
Status: Active
Last Updated: 2026-12-15T10:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: live event operators and admins · Prerequisites: an existing Event and its private `editSlug` link (or an Admin session) · Related: [Events](guides-tutorial-events.md) · [Live Counter Layouts](guides-tutorial-clicker-sets.md) · [Metrics & Fields](guides-tutorial-variables-kyc.md)

## How the Matchday Stats Recorder works

Every event has a dedicated data-entry page at `/edit/[editSlug]`. Open it from `/admin/events` (**Open Editor**) or `/admin/events/[id]` (**Open Stats Recorder**).

> **Security:** Always share the event's private `editSlug` link via **Share Editor** (`SharePopup`). Opening `/edit/[id]` by raw MongoDB ID without an admin session or valid edit-link grant is blocked (`403 EDIT_LINK_REQUIRED`).


![Matchday Stats Recorder at /edit/[slug] showing Clicker, Manual, and Builder modes](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/14-matchday-recorder.webp)

---

## Use Case 1: Count Live During an Event (**Clicker** Mode)

1. Open `/edit/[editSlug]` and select **Clicker** in the 3-way mode switcher (`Clicker` | `Manual` | `Builder`).
2. Tap `+` / `-` cards to record live figures (for example, `female`, `male`, `merched`, `ventQr`, `approvedImages`).
3. Clicker increments are queued and saved atomically — no manual `Save` click is needed.
4. Which counter cards appear is controlled by the partner's **Live Counter Layout** (`/admin/clicker-manager`).

---

## Use Case 2: Enter Exact Figures, Text & Images (**Manual** Mode)

1. Switch to **Manual** mode.
2. Enter exact numeric counts, single-line text, hyperlinks (`texthyper`), multi-line notes, or upload media (`ImageUploader`).
3. Click **Save** in the header to persist all changes.

---

## Use Case 3: Edit Report Content Visually (**Builder** Mode & `📦 Report Content`)

1. Switch to **Builder** mode to edit variables directly inside the report's visual template layout.
2. Open **📦 Report Content** to upload event images (`reportImage1..500`) or edit text blocks (`reportText1..500`) shown on the public report.
3. Click **Save**.

---

## Use Case 4: Sync with Google Sheets

When the event's partner is connected to a Google Sheet, use the header buttons on `/edit/[editSlug]`:
- **⬇️ Pull from Sheet** — import latest figures from the connected spreadsheet row.
- **⬆️ Push to Sheet** — write current `{messmass}` figures back to the sheet.

---

## Related

- [Events — Creating, Editing Dates & Hierarchy](guides-tutorial-events.md)
- [Live Counter Layouts](guides-tutorial-clicker-sets.md)
- [Metrics & Fields](guides-tutorial-variables-kyc.md)
- [Google Sheets sync](guides-tutorial-google-sheets.md)
