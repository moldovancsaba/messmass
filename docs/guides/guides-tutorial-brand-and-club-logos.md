# Brand Logos & Club Logos — Asset Registries, SVG Hygiene & Reclassification
Status: Active
Last Updated: 2026-12-14T22:15:00.000Z
Canonical: Yes
Owner: Documentation

> Audience: admins and brand/asset managers · Prerequisites: Admin role · Related: [Fanmass & AI Analytics](guides-tutorial-fanmass.md) · [Partners](guides-tutorial-partners.md)

## Brands are NOT Clubs — two separate registries

`{messmass}` keeps commercial brands strictly separate from sports clubs, national teams, and federations. Both live as independent top-level items under **Directory & Assets**:

- **Brand Logos** (`/admin/brand-assets`) — commercial brands, sponsors, apparel makers, broadcasters, and consumer products (e.g., *MOL*, *Tippmix*, *Nike*, *Tissot*, *Denner*, *Swiss Life*).
- **Club Logos** (`/admin/club-logos`) — sports clubs, national teams, and governing federations/leagues (e.g., *EHF*, *FIBA*, *EuroLeague Women*, *Industria Kielce*, *Swiss Ice Hockey*). Saving a Club Logo automatically syncs it across Partners, Organizations, Events, Reports, and Camera.

---

## Use Case 1: See ALL Brands & Find Missing or Pixel (Raster) Logos

1. Open **Directory & Assets → Brand Logos** (`/admin/brand-assets`).
2. The page automatically pulls every registered brand **plus** every brand discovered in Fanmass photo proofs (`fanmass_evidence`), AI event summaries (`ai_analysis_summaries`), and vision aggregates.
3. Use the **format filter strip** at the top to jump straight to what needs attention:
   - **All Brands (N)** — complete registry + newly discovered brands.
   - **Vector SVG (N)** — brands already backed by crisp vector SVGs.
   - **Pixel / Raster (N)** — brands currently using PNG, JPG, or WebP that should be upgraded to SVG.
   - **Missing Logo (N)** — both registered brands without a logo file **and** discovered brands (`Pending Logo`) waiting for an official logo.
4. Use the search box (`Search brands or aliases...`) to find any brand or alias immediately.

![Brand Logos registry at /admin/brand-assets with All, Vector SVG, Pixel, and Missing Logo filters](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/08-brand-logos.webp)

---

## Use Case 2: Upload or Replace an Official Brand Logo

1. On `/admin/brand-assets`, click **➕ Register New Brand** (for a brand not listed yet) or click **✏️ Edit Logo** / **⬆️ Upload Logo** on an existing or discovered brand card.
2. Fill in:
   - **Brand Name**
   - **Upload Official Logo File (PNG, SVG, WEBP)** — prefer official **SVG** files whenever available. If only PNG/JPG exists, convert it to SVG first (e.g. via `pixel2svg`) and upload the `.svg`.
   - **Or Paste Official Logo CDN URL**
   - **Aliases (comma-separated, for automatic vision matching)** — e.g. `mvm, mvm dome, mvm group`.
3. Click **Save Official Asset**. Reports reflect the updated logo immediately.

---

## Use Case 3: Merge Duplicate Brands (and Train Aliases)

If Fanmass detected two spellings of the same brand (for example, `Kappa Sport` and `Kappa`):
1. Tick the checkboxes on the duplicate brand cards (or click **🔗 Merge** on a single card).
2. Click **🔗 Merge Selected (N) into...** in the bottom toolbar.
3. Choose the **Primary Target Brand to Keep** and click **Confirm Merge into "..."**.
4. The duplicate becomes a trained alias on the canonical brand so future reports unify automatically.

---

## Use Case 4: Move a Misclassified Entity Between Brands and Clubs

- **Brand that is actually a sports club**: on `/admin/brand-assets`, click **🏟️ Move to Club** on the card, enter the **Official Sports Club Name**, and click **Move to Sports Clubs ➔**.
- **Club entry that is actually a commercial sponsor**: on `/admin/club-logos`, click **🏷️ Move to Brand** on the card, enter the **Target Brand Name**, and click **Move to Brand Logos**.

---

## Use Case 5: Audit & Update Club, National Team & Federation Logos

1. Open **Directory & Assets → Club Logos** (`/admin/club-logos`).
2. Filter with the three dropdowns:
   - **Entity Type**: `🏟️ Sports Clubs`, `🏳️ National Teams`, `🏆 Federations & Leagues`.
   - **Logo Format**: `Vector SVG Only`, `Raster (PNG/WebP/JPG)`, `Missing Logo Only`.
   - **Sport**: filter by Football, Handball, Basketball, Ice Hockey, Volleyball, Water Polo, Motorsport, etc.
3. Click **✏️ Edit** (or **➕ Register Club / Nation**) to upload an official SVG/PNG crest (stored in Cloudflare R2) and click **Save & Sync Everywhere**.
4. To consolidate duplicate club names detected across AI reports, click **🔗 Club Clusters** (`/admin/club-clusters`) and merge clusters into their canonical club.

![Club Logos & Sports Crest Registry at /admin/club-logos with Entity Type, Format, and Sport filters](https://pub-b52ac4e9cc2b4199acd3a3b997ffdb0f.r2.dev/guides/09-club-logos.webp)

---

## Related

- [Fanmass & AI Analytics](guides-tutorial-fanmass.md)
- [Partners](guides-tutorial-partners.md)
- [Logo Storage (Cloudflare R2)](../operations/logo-storage.md)
