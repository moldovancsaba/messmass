# Logo storage (Cloudflare R2)

Status: Active
Last Updated: 2026-12-11
Canonical: Yes
Owner: Operations

Partner logos live in one public bucket on Cloudflare R2, `messmass-logos`, not on imgbb. imgbb is a free upload site: a link can answer
slowly, time out, or turn into its "image not found" picture, and then every guest page of camera shows a broken logo (the OTP Bank - PICK
Szeged logo did on 2026-10-07).

## What happens when a logo is saved

`PUT` and `POST /api/partners` (and the TheSportsDB badge upload, `/api/partners/upload-logo`) pass the logo link through
`lib/logoStorage.ts` (`rehostLogo`). If the four `MESSMASS_R2_*` settings exist and the link is not already in the bucket, the file is
downloaded, checked, stored as `logos/<sha256>.<ext>` and the stored link is saved instead. A logo from imgbb, Vercel Blob, TheSportsDB
or any public address ends up in the bucket whichever screen it was entered on. In `/admin/partners` (`app/admin/partners/page.tsx`), manual logo URL entries also check `isR2HostedUrl` so any external link (including `ibb.co`) is rehosted to R2. When anything fails the link stays as it was, so a save
never fails because of the logo.

- The download accepts a public `https` name only: no credentials, no IP address, no `localhost`, every address the name resolves to (and
  every redirect, at most three) must be public; at most 5 MB; it must be a PNG, JPEG, WebP, GIF or SVG.
- The key is the SHA-256 of the file: the same file is stored once, a link never changes content, and the object is served with
  `Cache-Control: public, max-age=31536000, immutable`.
- The write uses Cloudflare's R2 REST API (`api.cloudflare.com`, bearer token), not the S3-compatible API, the same way image.direct does.

## The daily job

The scheduled run of `/api/cron/analytics-aggregation` (03:30 UTC) first copies into the bucket every partner logo that is still outside it
(`storeOutsideLogos`): a link elsewhere (a copy that failed when it was saved is tried again) or the file itself written into the record as
`data:image/...;base64,...`. The partner, its club asset and its V3 entity get the stored link, and camera is told. This is how a logo can be
set by a script on a machine without the storage key: write the file into `partners.logoUrl` and the live app stores it. At most 25 a day.

## Settings

| Variable | Meaning |
|---|---|
| `MESSMASS_R2_ACCOUNT_ID` | Cloudflare account id (32 hex characters). |
| `CLOUDFLARE_R2_API_TOKEN` | R2 token; limit it to "Object Read & Write" on `messmass-logos`. |
| `MESSMASS_R2_LOGOS_BUCKET` | `messmass-logos`. |
| `MESSMASS_R2_LOGOS_PUBLIC_BASE_URL` | Public `r2.dev` address of the bucket, `https`, no trailing path. |

Set them in Vercel (Production and Preview) and in the local, git-ignored env file. Without them logos keep working as before (Vercel Blob
for uploads) and nothing is moved.

## Limits

- `r2.dev` is Cloudflare's managed public address: meant for light public traffic and open to rate limiting. The files are immutable and
  long-cached. A custom domain needs a DNS zone in the Cloudflare account (there is none); the stored links are keyed by hash, so they can
  be rewritten if the address ever changes.
- Camera accepts only this exact address for logos (`LOGO_STORAGE_HOST` in camera `lib/imgbb/url.ts`); change both together.
- Report images and fan selfies of events also live in the same `messmass-logos` bucket under `reports/<sha256>.<ext>`; see [r2-image-storage.md](r2-image-storage.md).

## The existing logos

On 2026-10-07 the 144 partner logos of messmass (and camera's copies) were moved to the bucket: 160 distinct links, 351 references, every one
verified through its public address. The dead imgbb link of OTP Bank - PICK Szeged was replaced by the partner's TheSportsDB badge
(`sportsDb.strBadge`). On 2026-11-06, all remaining legacy `sportsDb.badge` / `partner1.sportsDb.badge` references across `partners`, `projects`, and `v3_entities` were reconciled to their authoritative R2 `logos/<sha256>.png` URLs. Records and an undo script: `/Users/Shared/Projects/logo-migration-2026-10-07/` on the machine that ran it. Details
and the full R2 media migration: [r2-image-storage.md](r2-image-storage.md), camera `docs/LOGO_STORAGE.md`, camera#305 and camera#306.

See also camera `docs/LOGO_STORAGE.md`.

## Changing and merging brands

Every change to a brand first copies the record as it was to `brand_assets_backup` (`reason`: `pre-update`, `pre-delete`, `move-to-club`
or `merge`; `originalId` is its id). When the copy cannot be stored, nothing is changed.

A merge (`lib/brands/mergeBrands.ts`) is one transaction: the copies, the kept brand's new names and missing logo, the removal of the merged
brands and the photo analyses are stored together or not at all. The kept brand's own logos, category and colour stay. The published figures
are not rewritten: reports count a merged name under the kept brand through its aliases. What the merge changed is in `brand_merges`, and its
id in the answer (`mergeId`).

To undo a merge: `npx tsx scripts/undo-brand-merge.ts --merge-id <id>` shows what would come back and changes nothing; add `--apply` to do
it. Before `--apply` on the live database take the usual snapshot. Undo later merges of the same brand first.

## When there is no logo

A missing logo, or one that cannot be loaded, is shown as a solid shape with the first letter of the name: a circle for a partner, a shield for a club, a rounded square for a brand (`kind` on `<LogoImage />`). A club whose sport is known (`sport`) takes the sport's colour; otherwise the colour is picked from the name. The mark is generated in `lib/logoFallback.ts` (`fallbackLogoSvg`, `fallbackLogoSrc`, `logoOrFallback`) and drawn by `components/LogoImage.tsx`; use that component for any new place that shows a logo. The colours come from the design system's accent palette through `lib/gdsAccent.ts`, so the same accent and shade is the same colour in every sibling app. The mark is never written to a partner, club or brand record, so the record stays without a logo until a real one is collected. Pages that manage logos (Club Logos, Brand Assets) keep their "missing" notice on purpose.

## Sports

`lib/sportIdentity.ts` holds one identity per sport: icon, design-system accent and shade, and an emoji for plain-text places. The icon and colour choices follow ClassScout's table so a sport looks the same in every app. `components/SportIcon.tsx` draws it as a disc; `resolveSportIcon` (`lib/sportIcons.ts`) returns the emoji and reads the same table. The table is a copy of `GdsSportIdentity.ts` in the design system repo (issue #1089: same sports, accents, shades, glyphs and aliases). Keep the two identical; when messmass moves to the GDS release that ships it (7.x) the local files are replaced by the import.
