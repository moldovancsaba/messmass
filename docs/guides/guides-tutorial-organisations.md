# Organisations, Competitions & Sponsors
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: admins and account managers · Prerequisites: Admin role · Related: [Partners](guides-tutorial-partners.md) · [Events](guides-tutorial-events.md) · [Sharing & Access Control](guides-tutorial-sharing-access.md)

## How Organisations, Competitions, and Sponsors fit together

In `{messmass}`, **Organisations** (`/admin/organizations`) cover two distinct roles:
1. **Governing Federations / Bodies** (`orgType: 'federation'` / `'league'`, e.g. *EHF*, *FIBA*, *MLSZ*, *MKOSZ*, *Swiss Ice Hockey*) — own competitions and act as **Organiser** or **Co-Organiser** on events.
2. **Commercial Sponsors** (`orgType: 'sponsor'`, e.g. *Szerencsejáték Zrt. (Tippmix)*, *MOL Group Sports Sponsorships*) — sponsor events across multiple federations and clubs without being the match organiser.

**Competitions** (`/admin/competitions`, e.g. *EHF Champions League Men*, *EuroLeague Women*) sit under a governing federation and group matches by **Season / Edition** (e.g. `2025/2026`, `2026/2027`).

---

## Use Case 1: Create or Edit an Organisation / Sponsor

1. Go to **Directory & Assets → Organizations** (`/admin/organizations`).
2. Click **Create Organization** to add a new federation or sponsor, or click **Edit** on an existing row to open the full-page editor at `/admin/organizations/[id]/edit`.
3. Configure:
   - **Name**, **Slug**, **Logo URL** (automatically synced to Centralized Club Logos), **Default Sport**
   - **Report Visual Theme** and **Report Template**
   - **Show Classic / AI Report switcher on public report (share AI results)** (`shareAiReport` — unchecked by default)
4. Click **Save Changes**.

---

## Use Case 2: Manage Competitions & Season Editions

1. Open **Directory & Assets → Competitions** (`/admin/competitions`).
2. Each competition has a public **Competition Report** at `/competition-report/[id]` with an edition switcher (`All Editions` + `?edition=2025/2026`, `?edition=2026/2027`, etc.).
3. When you create or edit an event and pick that **Competition / League**, `{messmass}` automatically fills the governing federation, sport, gender/division, season, and default commercial sponsors.
4. Open **Setup & Edit** on a competition to maintain its **Editions**: official name, first and last day, and co-organisers. Seasons found on events are listed by themselves; **Add edition** creates one before it has events.
5. To move an event to another edition, open the competition's **Overview** and choose the edition in the event list.
6. Click **Reports** on a competition (`/admin/competitions/[id]/reports`) to manage its report template, theme, password (`🔒 Password & Share`), and optional AI switcher.

![Competitions directory at /admin/competitions showing leagues, governing federations, and season editions](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/10-competitions.webp)

---

## Use Case 3: Multi-Organiser Events (e.g. FIBA + MKOSZ) & Sponsor Inclusion

An event can belong to **multiple organisations** with clear roles:
- **Primary Governing Federation / Body** (`organiser`) — e.g. *MLSZ* on *Debreceni VSC x Diósgyőri VTK*, or *FIBA* on *FIBA 3×3 Hungary*.
- **Co-Organising Federations / Bodies** (`co_organiser`) — e.g. *MKOSZ* alongside *FIBA*.
- **Commercial Sponsors** — e.g. *Szerencsejáték Zrt. (Tippmix)* or *MOL*. Ticking a sponsor on `/admin/events/[id]/edit` ensures the match automatically appears on that sponsor's report page and totals, while keeping the federation as the official organiser.

---

## Use Case 4: Period Reports vs Events on Organisation & Sponsor Pages

- Multi-event statistical rollups (such as monthly or multi-year summaries) have `eventKind: 'period_report'`.
- They are **excluded** from aggregate event counts and KPI sums so numbers are never double-counted, and are shown in their own **Period Reports** section below the **Events** list on `/organization-report/[id]`.

---

## Use Case 5: Sponsor Pass-Through for Password-Protected Event Reports

When a commercial sponsor (`orgType: 'sponsor'`) opens their sponsor report page (`/organization-report/[id]`):
- Every sponsored event is listed with a working link to `/report/[slug]`.
- If an individual event report has its own page password, visitors who click through **from the sponsor report page** open that event report without a second password prompt (via an automatic `event-report` access grant).
- Direct links to that event report keep their password protection unchanged.

---

## Related

- [Events](guides-tutorial-events.md)
- [Building & Exporting Reports](guides-tutorial-reports.md)
- [Sharing & Access Control](guides-tutorial-sharing-access.md)
