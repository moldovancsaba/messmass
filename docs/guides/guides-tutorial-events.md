# Events — Creating, Editing Dates, Hierarchy & Slugs
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: operators and admins · Prerequisites: at least one Partner or Organisation · Related: [Collecting event data](guides-tutorial-collecting-data.md) · [Fanmass & AI Analytics](guides-tutorial-fanmass.md) · [Sharing & Access Control](guides-tutorial-sharing-access.md)

## What an Event is

An **Event** (stored as a project in MongoDB) represents one concrete match, tournament day, race day, concert, fan zone, or brand activation. Every event has:
- An **Event Workspace** (`/admin/events/[id]`) with tabs: `Overview`, `Setup & Edit`, `Camera`, `Metrics Table`, `AI Photo Proof`, `Stats Recorder`, `Classic Report`, `AI Dashboard`.
- A **Matchday Stats Recorder** (`/edit/[editSlug]`) for entering clicker/manual/builder stats.
- A **Public Classic Report** (`/report/[viewSlug]`) and an **AI Photo Dashboard** (`/interactive-report/event/[viewSlug]`).

> **Important:** Multi-event summaries or monthly rollups are classified as **Period Reports** (`period_report`), not regular events, so they never double-count into federation or sponsor totals.

![Events console at /admin/events with search, quick actions, and report links](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/02-events-list.webp)

---

## Use Case 1: Create a Sports Match

**Best route:** `/admin/quick-add` → **🤝 Sports Match** tab (or `/admin/events` → **Create Event** button).

1. Open **Operations → Quick Add** (`/admin/quick-add`) and stay on the **🤝 Sports Match** tab.
2. Select **Partner 1 (Home Team)** and **Partner 2 (Away Team)**. The home team automatically supplies location hashtags and default Bitly links.
3. Set **Match Date**.
4. In the hierarchy picker:
   - Choose **Competition / League (Auto-fills Federation, Gender & Default Sponsors)** (for example, *EHF Champions League Men*).
   - Selecting a competition automatically populates **Primary Governing Federation / Body**, **Sport**, **Gender / Division**, **Season / Edition** (derived from the match date), and **Commercial Sponsors (Shown in Sponsor Reports)** (such as *MOL* or *Szerencsejáték Zrt.*).
   - If the match has a second governing body (for example, *FIBA* + *MKOSZ* on a FIBA 3×3 event in Hungary), tick the extra federation under **Co-Organising Federations (Optional)**.
5. Click **👀 Preview Match**, verify the auto-generated name (`Home x Away`), federation, sponsors, and hashtags, then click **✅ Create Match Event**.
6. You are redirected straight to the new **Event Workspace** (`/admin/events/[id]`).

![Quick Add Sports Match form at /admin/quick-add](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/03-quick-add-match.webp)

> **Tip:** To create a match from cached fixture schedules, use the **⚽ Suggested Fixtures** tab on `/admin/quick-add`, choose **Home Partner**, click **🔄 Load Fixtures**, and click **✅ Create Draft** on the fixture you want.

---

## Use Case 2: Create a Non-Match / Single-Partner Event (Concert, Festival, Fan Zone)

1. Open **Operations → Quick Add** (`/admin/quick-add`) and select the **🎯 Partner Event** tab.
2. Choose **Partner (Host / Club / Venue)**.
3. Enter **Event Name** and **Event Date**.
4. Optionally select a **Competition / League**, **Primary Governing Federation / Body**, and **Commercial Sponsors**.
5. Click **👀 Preview Event** → **✅ Create Event**.

*(Alternatively, on `/admin/events`, click **Create Event** to run the 2-step modal: **Step 1: Basics** → **Continue to Reporting** → **Step 2: Reporting Setup** where you can pick **Report Visual Style** and **Report Template** immediately → **Create Event**.)*

---

## Use Case 3: Modify an Event's Date, Details, or Hierarchy

Whenever a match is rescheduled, moved to a different venue, or needs sponsor/federation corrections:

1. Go to **Operations → Events** (`/admin/events`).
2. Search for the event by name, partner, or hashtag.
3. Click **Edit** on the event row (or open **Workspace** `/admin/events/[id]` and click the **Setup & Edit** tab / **Edit Event Settings** button). This opens the full-page editor at `/admin/events/[id]/edit`.
4. Under **Event Details**, update:
   - **Event Date** — pick the new date from the date input. *(If the date crosses into a different season, also check **Season / Edition** under **Matchup & Governing Hierarchy**.)*
   - **Event Name**, **Venue / Location**, or **Description** as needed.
5. Under **Matchup & Governing Hierarchy**, you can also update:
   - **Home Club / Organizer (Partner 1)** and **Away Club / Opponent (Partner 2)**
   - **Competition / League**, **Primary Governing Federation / Body**, **Competition Classification**, **Season / Edition**, **Sport**, **Format**, **Division**
   - **Commercial Sponsors (Shown in Sponsor Reports)** and **Co-Organising Federations / Bodies (Optional)**
6. Click **Save Changes** at the bottom of the form. Only modified fields are sent (`PUT /api/projects/[id]`), so existing stats, images, and passwords are never overwritten.

![Full-page Event Setup & Edit screen at /admin/events/[id]/edit showing Event Date and Hierarchy](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/04-event-edit-date.webp)

---

## Use Case 4: Change Report Theme, Template, or Optional AI Report Switcher

1. Open `/admin/events/[id]/edit`.
2. Scroll to **Branding & Report Defaults**:
   - **Report Visual Theme** — overrides the partner/default report style for this event.
   - **Report Template** — overrides the layout template for this event.
   - **Show Classic / AI Report switcher on public report (share AI results)** — **unchecked by default**. Check this box only when you want public visitors on `/report/[slug]` to see the `[Classic Report] [AI Report]` toggle and view Fanmass AI results.
3. Click **Save Changes**.

---

## Use Case 5: Edit Slugs, Bitly Links, or Page Passwords

- **Public Report Slug (`/report/[slug]`) & Matchday Recorder Slug (`/edit/[slug]`)**: editable under **Slugs & Security** on `/admin/events/[id]/edit` → **Save Changes**.
- **Page Password**: passwords are never stored in plain text on the edit form. Open `/admin/events/[id]` → **🔒 Password & Share** (or **Share Report** / **Share Editor** in `/admin/events`) and use:
  - **🔒 Add password protection**
  - **🔄 Generate new password** (shown once — copy it immediately)
  - **🔓 Remove password protection**
- **Bitly Links**: scroll past **Save Changes** on `/admin/events/[id]/edit` to the **Bitly Links** card — changes save immediately.

---

## Use Case 6: Upload Photos for Fanmass AI Analysis

On `/admin/events/[id]/edit`, scroll past **Save Changes** to **Photos for Fanmass analysis** to upload a `.zip` photo package or connect a Google Drive folder. See [Fanmass & AI Analytics](guides-tutorial-fanmass.md) for the full step-by-step walkthrough.

---

## Use Case 7: Delete or Restore an Event

1. On `/admin/events`, open **More** → **Delete** on the event and confirm. The event leaves every list and its report and editor stop opening.
2. To bring it back, open **Deleted events** at the bottom of the page and click **Restore**. The event returns with its figures, links, photo results and passwords.
3. If a message says the cleanup is not finished, click **Retry cleanup**.

Partners work the same way on `/admin/partners` under **Deleted partners**. A partner that events still use cannot be deleted.

---

## Related

- [Collecting event data (`/edit/[slug]`)](guides-tutorial-collecting-data.md)
- [Fanmass & AI Analytics](guides-tutorial-fanmass.md)
- [Organisations, Competitions & Sponsors](guides-tutorial-organisations.md)
- [Sharing reports & access control](guides-tutorial-sharing-access.md)
