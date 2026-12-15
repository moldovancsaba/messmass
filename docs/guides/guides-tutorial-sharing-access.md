# Sharing Reports & Access Control
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: operators, account managers, and admins · Prerequisites: an existing Event, Partner, Organisation, Competition, or Global Report · Related: [Building & Exporting Reports](guides-tutorial-reports.md) · [Authentication, roles & SSO](guides-tutorial-authentication-sso.md)

## How Report Access Works

`{messmass}` uses two independent access layers:
1. **Admin Session (DoneIsBetter SSO)** — signed-in admins can open any report and edit surface directly.
2. **Per-Page Passwords (`SharePopup`)** — optional bcrypt-hashed passwords scoped to a specific report or editor page (`event-report`, `partner-report`, `organization-report`, `competition-report`, `filter`, `hashtag`, `global-report`, or `edit`).

> **Rule:** A report created without a password stays open by link unless an operator explicitly adds one. Existing passwords are never modified automatically.


![Event Workspace Reports & Sharing card showing Password & Share controls](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/13-event-workspace-share.webp)

---

## Use Case 1: Share a Report Link & Add / Rotate / Remove a Password

1. Open the entity's **Workspace** (e.g. `/admin/events/[id]`) and click **🔒 Password & Share**, or click **Share Report** / **Share Editor** from the list row.
2. In the share dialog:
   - Copy the direct URL for the report or editor.
   - Click **🔒 Add password protection** to generate a new password (shown **once** — copy it immediately and send it to the recipient).
   - Click **🔄 Generate new password** to rotate an existing password (immediately invalidates the previous one).
   - Click **🔓 Remove password protection** to make the page link-accessible again.

---

## Use Case 2: Share a Sponsor Report with Automatic Pass-Through

When a commercial sponsor (`orgType: 'sponsor'`, e.g. *MOL* or *Szerencsejáték Zrt.*) opens `/organization-report/[id]`:
- Every sponsored event is listed on the page.
- Clicking any event report link **from inside the sponsor report** opens it without prompting for that event's individual password.
- Direct links to password-protected event reports remain password-protected.

---

## Use Case 3: Share the Matchday Stats Recorder (`/edit/[slug]`) Safely

- Always share the event's **private `editSlug` link** (`/edit/<editSlug>`) via **Share Editor**, not the MongoDB `_id`.
- Opening an editor by `_id` without an admin session or valid `editSlug` grant is blocked (`403 EDIT_LINK_REQUIRED`).
- Non-admin saves are restricted to event organisers; external viewers cannot mutate stats.

---

## Related

- [Events](guides-tutorial-events.md)
- [Organisations, Competitions & Sponsors](guides-tutorial-organisations.md)
- [Authentication, roles & SSO](guides-tutorial-authentication-sso.md)
