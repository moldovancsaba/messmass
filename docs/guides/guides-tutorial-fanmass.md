# Fanmass & AI Analytics — Photo Uploads, Worker Monitor & Proof Review
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: operators, AI analysts, and admins · Prerequisites: an existing Event in `{messmass}` · Related: [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md) · [Events](guides-tutorial-events.md) · [Building & Exporting Reports](guides-tutorial-reports.md)

## How Fanmass works with messmass

Fanmass analyzes event photos (from **Camera live streams**, **uploaded `.zip` packages**, or **linked Google Drive folders**) to extract identity-free audience demographics (gender, age, emotion) and visible **brand** and **club** sightings. Messmass stores every photo result per event, calculates aggregates mechanically, and lets operators review and train brand/club proofs without leaving the admin UI.

---

## Use Case 1: Upload a `.zip` Photo Package for Fanmass

Use this when you have a folder of event photos on your computer (photographer export, agency pack, or offline camera dump).

1. Compress the photos into a single **`.zip` archive** (maximum **2 GB** per archive; JPEG/PNG/WebP images inside).
2. Open **Operations → Events** (`/admin/events`), find the target event, and click **Edit** (`/admin/events/[id]/edit`).
3. Scroll past **Save Changes** to the **Photos for Fanmass analysis** section and locate the **Upload photos (.zip)** card.
4. Click the **Photo archive (.zip)** file picker and select your `.zip` file.
5. Under **These photos were**, select either **Approved** or **Declined** (reflecting moderation status).
6. Tick the required consent checkbox: **The people in these photos agreed to the analysis.**
7. Click **Upload**.
   - Messmass uploads the archive in 4 MB chunks (`Uploading, X of Y parts`) — you can click **Cancel** while uploading if needed.
   - Once uploaded, the status automatically progresses through:
     - `Waiting for Fanmass`
     - `Received N photos, analysing`
     - `Analysed X of Y` / `Logo scans X of Y`
     - Complete (polls automatically every 15 seconds).

> **Tip:** You do **not** need to click `Save Changes` at the top of `/admin/events/[id]/edit` — the ZIP uploader saves and queues immediately on its own.

![Photos for Fanmass analysis section on /admin/events/[id]/edit showing Drive Folders and Upload photos (.zip)](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/05-event-fanmass-upload.webp)

---

## Use Case 2: Connect a Google Drive Photo Folder for Fanmass

Use this when photos are shared in a Google Drive folder (for example, a recurring photographer or federation Drive link).

1. Open `/admin/events/[id]/edit` and scroll to **Photos for Fanmass analysis** → **📁 Drive Folders**.
2. Click **+ Add Folder**, paste the Google Drive folder URL, and click **Add**.
3. The folder card displays its live status (`Waiting to be read`, `Analysing`, `Images complete`, `No images found`, or `Failed`) and progress bar (`% · X of Y images`).
4. Per-folder actions:
   - **Check now** — requests an immediate scan for newly added photos (`Check requested…`).
   - **Pause** / **Resume** — temporarily stop or restart polling on that folder.
   - **✕** — disconnect the folder from this event.

---

## Use Case 3: Re-run Fanmass Analysis on an Event

If an event needs a fresh pass after new brand/club rules or a model upgrade:
1. Open `/admin/events/[id]/edit` and scroll to **Fanmass analysis**.
2. Review the per-source counts (`Uploaded photos`, `Folder photos`, `Camera photos` — `X of Y analysed`, `Z with the new people count`).
3. Click **Analyse again** to queue a full reanalysis (`event.reanalyse`).

---

## Use Case 4: Monitor Live Fanmass Worker & Rescan Status

To see what the Fanmass worker is doing right now across the whole platform:

1. Open **Intelligence → AI Analytics** (`/admin/analytics/ai`).
2. Check the **Live Fanmass Worker & Rescan Status** card at the top:
   - **Online badge**: `🟢 Online` (heartbeat within 15 min) or `🟡 Last heartbeat > 15m ago`.
   - **Active phase**: shows the current worker stage (`Phase 1/4: Camera reread`, `Phase 2/4: Mr Vegas Darts reread`, `Phase 3/4: Uploads reread`, `Phase 4/4: Folder library reread`, `Event full reanalysis`, `Live queue processing`, or `Idle`).
   - **Reader version & SHA**: e.g., `People Reader v2` and deployed commit hash.
   - **Queue counters**: `Camera reread left (1st)`, `Vegas reread left (2nd)`, `Uploads left (3rd)`, `Folder queue left (4th)`, `Completed this run`, `Live Camera / jobs waiting`, `Unreadable / skipped`, and `Last completed photo`.
3. Click **Refresh** at any time to pull the latest heartbeat without reloading the page.

![Live Fanmass Worker & Rescan Status card on /admin/analytics/ai](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/06-ai-analytics-worker.webp)

Below the status card, filter events by name/partner/organization (uncheck **Hide 0-photo reports** if you want to see events without photos yet) and click:
- **⚡ Interactive Report** — open the public/admin AI report (`/interactive-report/event/[id]`).
- **📋 Event Workspace** — open `/admin/events/[id]`.
- **📊 Photo Results** — inspect individual photo crops, detections, and flagged photos (`/admin/analytics/ai/[eventId]`).

---

## Use Case 5: Review and Confirm Brand & Club Proofs at High Speed

**Route:** **Intelligence → Fanmass Proof Review** (`/admin/fanmass-evidence`), or click **Review Brand & Club Proof →** from any event's Photo Results page.

The Proof Review console is designed for fast, zero-reload verification:

1. **Choose your queue (`Show` dropdown):**
   - **Needs review (weakest first)** *(default)* — items that genuinely need human verification, sorted weakest-first.
   - **Auto-verified (≥90% text, ≥80% overall)** — high-confidence `text_read` detections automatically skipped from `Needs review` so you don't waste time confirming obvious reads. You can still spot-check or reject them here.
   - **Unnamed (no brand or club yet)** — crops where Fanmass saw a logo/wordmark that is not named yet.
   - **Needs investigation** / **Confirmed** / **Corrected** / **Rejected** / **Added by a person** / **All**.
2. **Filter & set page size:**
   - Filter by **Kind** (`Brands and clubs`, `Brands`, `Clubs`), **Name** (`Starts with…`), and **Origin** (e.g. `szrt`).
   - **Per page** defaults to **`100`** (`25` / `50` / `100` available).
3. **Single-item actions (zero page reload):**
   - **Confirm** — confirms the detection in place and updates the card immediately without scrolling or reloading.
   - **Reject** — rejects a false positive in place.
   - **Correct…** / **Name it…** — pick an existing canonical brand/club from the predictive combobox (or click **+ Add new “…”**) and click **Save correction** / **Save name**.
   - **Investigate** — type a note in `Note (required to send back)` and click **Investigate** to flag the crop for deeper review.
4. **High-speed bulk actions:**
   - Click **Select all “\<Brand\>” (N)** directly on any card when 2+ visible cards share the same brand/club, or click **Select all visible (N)** in the sticky toolbar.
   - Click **Confirm selected (N)** or **Reject selected (N)** in the sticky bar to process the whole selection in one batch.
5. **Add a manual training sample:**
   - Click **+ Add Sample** in the header, upload a JPEG/PNG crop (≤1.4 MB), pick `Name`, `Kind`, `Origin`, `Sport`, and optional `Text visible` / `Note`, then click **Save Sample**.

![Fanmass Proof Review console at /admin/fanmass-evidence with filter bar, 100/page selector, and bulk actions](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/07-fanmass-proof-review.webp)

---

## Related

- [Brand Logos & Club Logos](guides-tutorial-brand-and-club-logos.md) — upload official SVG logos for newly discovered brands and clubs.
- [Building & Exporting Reports](guides-tutorial-reports.md) — enable the optional AI Report switcher and export PDF/CSV.
- [Analytics API Reference](../api/api-analytics.md) — technical payload and endpoint contracts.
