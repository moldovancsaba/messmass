# Metric dictionary: what every report figure means

Status: Active
Last Updated: 2026-12-13
Canonical: Yes
Owner: Product

One meaning per figure. A report screen, an export and an e-mail say the same thing by the same name, or they do not show the figure. This page is the agreement; `tests/report-known-numbers.test.ts` holds the numbers it promises.

Reading the table: **Today** says where the rule is in code now. "Not yet" means the audit of 2026-12-11 still finds more than one meaning in the code; the target is the rule written here.

## Rules for every figure

1. **Unit.** A photo, a sighting, an attendee and a user are different things. A figure says which it counts.
2. **Source.** Typed (an operator or a sheet), measured (Fanmass, the local AI) or modelled (a count times a rate). The two report kinds, typed and measured, are never mixed in one report. A modelled figure is always marked as an estimate, with its rate card.
3. **Unknown is not zero.** A figure nobody measured is empty (n/a). A share needs a whole that exists and a part that fits in it (`lib/consistentRate.ts`). It is never capped at 100 %, and the counts stay visible beside a missing share.
4. **A rate is calculated only over events that have both parts.** Breakdowns add up to their stated total with an explicit unknown part.
5. **Totals over several events add counts only**, never rates, and a period row and its sub-period rows are not both added (`lib/eventTotals.ts`).

## Figures

| Figure | Meaning | Today |
|---|---|---|
| Photo | One image. **Submitted** photos of an event = the largest of: all images, approved + rejected, remote + hostess + selfie. | One function, `submittedPhotos` (`lib/eventTotals.ts`), used by the interactive report. The classic reports still read stored sums (not yet). |
| Photos placed at a place | Library photos with no event whose place is a partner or organization. They count in that partner's or organization's report, in the overview and in the figures tab alike. A variant (a chosen set of events) counts its events only. | `placeScopeFor` (`lib/hashtagReport/measured.ts`), `tests/place-scope.test.ts`. |
| Sighting | One person in one photo. Never called "fans". The same person in ten photos counts ten times. | AI reports. |
| Fans (typed figures) | Female + male people counted. Stadium and remote only say where they were. | `fansCounted` in `lib/totalFans.ts`: the formula engine's `[totalFans]`, `lib/analyticsCalculator.ts`, admin lists and sort, partner cards, the sheet export, benchmarking. A stored remote + stadium `stats.totalFans` is ignored (the validator flags it). Tests: `tests/fans-and-photos-one-meaning.test.ts`. |
| Attendee | The gate count typed on the event. | Event stats. |
| Per 100 attendees | Sightings (AI report) or fans (typed) per 100 attendees, over events that have both numbers. A count per 100, so it can pass 100. | `per100Attendees` (`lib/attendanceRate.ts`). Replaced "participation %". |
| Occupancy | Attendance of the matches that have both a gate and seats, divided by those seats. | `computeMatchdayAnalytics`. |
| Approval | Approved photos out of photos decided in vetting (approved + rejected). | Hashtag report (`calculate`) and interactive report. |
| Photo opt-in | Photos with a recorded opt-in out of every photo of the report (drive photos and Camera results). | `photoOptIn` (`lib/hashtagReport/calculated.ts`). |
| Marketing opt-in | Counted only where a marketing opt-in is recorded, never taken from the photo opt-in. | Hashtag report. The admin marketing dashboard still caps at 100 (not yet). |
| Clicks | Clicks inside the event's date window only. | Not yet: lifetime link totals are still stored and summed. |
| Euro values | A modelled estimate. Each sighting priced once; merchandise not sold is never media value. Rates in `lib/rateCard.ts`. | Event, partner, organisation and competition reports, admin analytics and sponsor recaps: men × €6 + women × €5. AI report: people in photos × €3 + opt-ins × €5 (kept apart, owner answer 872). Price-per-contact tiles are stored charts. |

## Adding or changing a figure

1. Write its row here first: unit, source, parts, events it covers.
2. Build a share with `consistentRate` (or `share` in `lib/hashtagReport/calculated.ts`), a per-100 count with `per100Attendees`.
3. Add a case to `tests/report-known-numbers.test.ts` with small inputs and the answer worked out by hand, and run `impossibleRates` (`tests/helpers/impossibleRates.ts`) over the builder's output.
4. If the figure changes on a report a client has seen, list the before and after in the release notes.

Background: `docs/features/features-reporting-builder.md`, the 2026-12-11 audit (waves 3 to 6).
