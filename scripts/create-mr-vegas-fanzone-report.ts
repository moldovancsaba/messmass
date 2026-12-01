/**
 * Create the "Mr Vegas Fanzone" report: Grand Slam of Darts 2026 (owner, 2026-12-01).
 *
 * WHAT: The Mr Vegas stand ("Hit the bullseye from 3 darts") was a side activity at the Grand Slam of Darts 2026, not a
 * photo activity, so it gets its own event and template next to "Mr Vegas Grand Slam of Darts 2026" (the photo report).
 * Figures come only from the stand's contact export (CSV): counted here, stored as totals on the event. No name, email
 * or phone number leaves the CSV.
 *
 * Creates (insert only; stops if the event or template already exists):
 *   - chart_configurations mr-vegas-fanzone-* (players, opt-in, phones, countries, consent, database value estimate)
 *   - data_blocks and report_templates "Mr Vegas Fanzone - Grand Slam of Darts 2026" on the partner's "Mr Vegas" theme
 *   - the event (lib/createEvent insertEvent; no Camera event, since nobody took photos) linked to partner Mr Vegas
 *   - the stand pictures in media storage (reports/), stored as reportImage1..5
 *
 * Dry run:  npx tsx scripts/create-mr-vegas-fanzone-report.ts <contacts.csv> <stand.jpg> <photo2.jpg> ... <photo5.jpg>
 * Apply:    add --apply
 */

import fs from "fs";
import { MongoClient, ObjectId, type Db, type Document } from "mongodb";
import { requireMessmassUri } from "./lib/singleClusterConfig";
import { storeMedia } from "../lib/mediaStorage";
import { CHART_COLOR } from "../lib/theme/chartPalette";

const EVENT_NAME = "Mr Vegas Fanzone - Grand Slam of Darts 2026";
const TEMPLATE_NAME = "Mr Vegas Fanzone - Grand Slam of Darts 2026";
const EVENT_DATE = "2026-11-15"; // same date as the Grand Slam photo report event
const PARTNER_ID = "6af42203f67f34307424880f"; // Mr Vegas
const STYLE_ID = "6b04187b86f355dcfba6fad5"; // report style "Mr Vegas"
const GREEN = CHART_COLOR.green;
const GREY = CHART_COLOR.gray;
const TOP_COUNTRIES: [string, string][] = [
  ["GB", "United Kingdom"],
  ["US", "United States"],
  ["IE", "Ireland"],
  ["FR", "France"],
  ["DE", "Germany"],
];
/**
 * Published facts about the tournament (checked 2026-12-01): The Business Desk "Grand Slam of Darts delivers £3.7m boost
 * to Wolverhampton economy" (visitors, impact, every session sold out); Darting HQ PDC Grand Slam guide (12 sessions,
 * 48 players, prize fund, final, venue address, Sky Sports); Mastercaller 2026 tournament page (dates, sponsor, prize fund).
 */
export const EVENT_FACTS = {
  grandSlamVisitors: 20000,
  grandSlamSessions: 12,
  grandSlamPlayers: 48,
  grandSlamPrizeFundGbp: 1000000,
  grandSlamEconomicImpactGbp: 3700000,
};
const MARKETING = [
  "Consent: Mr Vegas Promo Opt-in",
  "Consent: Can Mr Vegas contact you with marketing and promotional offers?",
];

/** Minimal CSV reader for the export (quoted fields, commas and newlines inside quotes). */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.some((c) => c.trim()));
  const keys = head.map((h) => h.replace(/^﻿/, "").trim());
  return body.map((r) =>
    Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])),
  );
}

/** Totals per person (rows with the same email are one person). */
export function fanzoneTotals(rows: Record<string, string>[]) {
  const people = new Map<string, Record<string, string>[]>();
  rows.forEach((r, i) => {
    const key = r["Primary Email"]?.toLowerCase() || `row-${i}`;
    people.set(key, [...(people.get(key) ?? []), r]);
  });
  const groups = [...people.values()];
  const answered = (g: Record<string, string>[]) =>
    g.some((r) => MARKETING.some((c) => r[c] === "Yes" || r[c] === "No"));
  const yes = (g: Record<string, string>[]) =>
    g.some((r) => MARKETING.some((c) => r[c] === "Yes"));
  const countries = new Map<string, number>();
  for (const g of groups)
    countries.set(g[0].Country, (countries.get(g[0].Country) ?? 0) + 1);
  const stats: Record<string, number> = {
    fanzoneSignups: rows.length,
    uniqueUsers: groups.length,
    marketingOptin: groups.filter(yes).length,
    fanzoneConsentAnswered: groups.filter(answered).length,
    fanzonePhones: groups.filter((g) => g.some((r) => r.Phone)).length,
    fanzoneCountries: [...countries.keys()].filter(Boolean).length,
  };
  let top = 0;
  for (const [code] of TOP_COUNTRIES) {
    stats[`fanzoneCountry${code}`] = countries.get(code) ?? 0;
    top += stats[`fanzoneCountry${code}`];
  }
  stats.fanzoneCountryOther = groups.length - top;
  return stats;
}

const kpi = (
  chartId: string,
  title: string,
  icon: string,
  elements: Document[],
  extra: Document = {},
): Document => ({
  chartId,
  title,
  type: "kpi",
  icon,
  iconVariant: "outlined",
  isActive: true,
  order: 0,
  elements,
  ...extra,
});

export const FANZONE_CHARTS: Document[] = [
  kpi("mr-vegas-fanzone-players", "Players Registered", "how_to_reg", [
    {
      id: "players",
      label: "Players registered",
      formula: "[uniqueUsers]",
      color: GREEN,
      formatting: { rounded: true },
    },
  ]),
  kpi("mr-vegas-fanzone-optin", "Marketing Opt-in", "campaign", [
    {
      id: "optinPct",
      label: "Marketing opt-in %",
      formula: "([marketingOptin] / [fanzoneConsentAnswered]) * 100",
      color: GREEN,
      formatting: { rounded: true, suffix: "%" },
    },
    {
      id: "optinCount",
      label: "Marketing opt-ins",
      formula: "[marketingOptin]",
      color: GREEN,
      formatting: { rounded: true, suffix: " opt-ins" },
    },
  ]),
  kpi("mr-vegas-fanzone-phones", "Phone Numbers Collected", "call", [
    {
      id: "phones",
      label: "Phone numbers",
      formula: "[fanzonePhones]",
      color: GREEN,
      formatting: { rounded: true },
    },
    {
      id: "phonesPct",
      label: "Share of players",
      formula: "([fanzonePhones] / [uniqueUsers]) * 100",
      color: GREEN,
      formatting: { rounded: true, suffix: "% of players" },
    },
  ]),
  kpi("mr-vegas-fanzone-countries", "Countries Represented", "public", [
    {
      id: "countries",
      label: "Countries",
      formula: "[fanzoneCountries]",
      color: GREEN,
      formatting: { rounded: true },
    },
  ]),
  {
    chartId: "mr-vegas-fanzone-countries-bar",
    title: "Players by Country",
    type: "bar",
    icon: "flag",
    isActive: true,
    order: 0,
    elements: [
      ...TOP_COUNTRIES.map(([code, label]) => ({
        id: code,
        label,
        formula: `[fanzoneCountry${code}]`,
        color: GREEN,
        formatting: { rounded: true },
      })),
      {
        id: "other",
        label: "Other",
        formula: "[fanzoneCountryOther]",
        color: GREEN,
        formatting: { rounded: true },
      },
    ],
  },
  {
    chartId: "mr-vegas-fanzone-uk-share",
    title: "Home and Away Players",
    type: "pie",
    icon: "flight",
    isActive: true,
    order: 0,
    elements: [
      {
        id: "uk",
        label: "United Kingdom",
        formula: "[fanzoneCountryGB]",
        color: GREEN,
      },
      {
        id: "abroad",
        label: "From abroad",
        formula: "[uniqueUsers] - [fanzoneCountryGB]",
        color: GREY,
      },
    ],
  },
  {
    chartId: "mr-vegas-fanzone-consent",
    title: "Marketing Consent to Mr Vegas",
    type: "bar",
    icon: "mark_email_read",
    isActive: true,
    order: 0,
    elements: [
      {
        id: "yes",
        label: "Yes, contact me",
        formula: "[marketingOptin]",
        color: GREEN,
      },
      {
        id: "no",
        label: "No",
        formula: "[fanzoneConsentAnswered] - [marketingOptin]",
        color: GREY,
      },
    ],
  },
  kpi(
    "mr-vegas-fanzone-database-value",
    "Database Value to the Betting Industry",
    "savings",
    [
      {
        id: "value",
        label: "Marketing opt-ins × €45",
        formula: "[marketingOptin] * 45",
        color: GREEN,
        formatting: { rounded: true, prefix: "€" },
      },
    ],
    {
      subtitle: "Marketing opt-ins × €45 cost per lead",
      formatting: { rounded: true, prefix: "€" },
    },
  ),
  kpi(
    "mr-vegas-fanzone-event-visitors",
    "Visitors to Wolverhampton",
    "groups",
    [
      {
        id: "visitors",
        label: "Visitors",
        formula: "[grandSlamVisitors]",
        color: GREEN,
        formatting: { rounded: true },
      },
    ],
  ),
  kpi(
    "mr-vegas-fanzone-event-sessions",
    "Sessions, All Sold Out",
    "confirmation_number",
    [
      {
        id: "sessions",
        label: "Sessions",
        formula: "[grandSlamSessions]",
        color: GREEN,
        formatting: { rounded: true },
      },
      {
        id: "days",
        label: "Days",
        formula: "9",
        color: GREEN,
        formatting: { rounded: true, suffix: " days" },
      },
    ],
  ),
  kpi("mr-vegas-fanzone-event-prize-fund", "Prize Fund", "emoji_events", [
    {
      id: "prize",
      label: "Prize fund",
      formula: "[grandSlamPrizeFundGbp] / 1000000",
      color: GREEN,
      formatting: { rounded: true, prefix: "£", suffix: "m" },
    },
  ]),
  kpi(
    "mr-vegas-fanzone-event-economy",
    "Boost to the Local Economy",
    "trending_up",
    [
      {
        id: "economy",
        label: "Economic impact",
        formula: "[grandSlamEconomicImpactGbp] / 1000000",
        color: GREEN,
        formatting: { rounded: false, prefix: "£", suffix: "m" },
      },
    ],
  ),
  kpi("mr-vegas-fanzone-visitor-reach", "Visitors Who Played", "sports_score", [
    {
      id: "reachPct",
      label: "Players / visitors %",
      formula: "([uniqueUsers] / [grandSlamVisitors]) * 100",
      color: GREEN,
      formatting: { rounded: true, suffix: "%" },
    },
    {
      id: "reachCount",
      label: "Players",
      formula: "[uniqueUsers]",
      color: GREEN,
      formatting: { rounded: true, suffix: " players" },
    },
  ]),
  kpi("mr-vegas-fanzone-per-session", "Players per Session", "schedule", [
    {
      id: "perSession",
      label: "Players per session",
      formula: "[uniqueUsers] / [grandSlamSessions]",
      color: GREEN,
      formatting: { rounded: true },
    },
  ]),
];

export const BLOCKS: { name: string; charts: [string, number, string?][] }[] = [
  { name: "Mr Vegas Fanzone", charts: [["report-text-1", 4]] },
  {
    name: "At a Glance",
    charts: [
      ["mr-vegas-fanzone-players", 1],
      ["mr-vegas-fanzone-optin", 1],
      ["mr-vegas-fanzone-phones", 1],
      ["mr-vegas-fanzone-countries", 1],
    ],
  },
  {
    name: "The Event and the Venue",
    charts: [["report-text-3", 4]],
  },
  {
    name: "The Tournament in Numbers",
    charts: [
      ["mr-vegas-fanzone-event-visitors", 1],
      ["mr-vegas-fanzone-event-sessions", 1],
      ["mr-vegas-fanzone-event-prize-fund", 1],
      ["mr-vegas-fanzone-event-economy", 1],
    ],
  },
  {
    name: "What the Fanzone Reached",
    charts: [
      ["mr-vegas-fanzone-visitor-reach", 1],
      ["mr-vegas-fanzone-per-session", 1],
      ["report-text-4", 2],
    ],
  },
  {
    name: "The Fanzone",
    charts: [
      ["report-image-1", 1, "1:1"],
      ["report-image-2", 1, "1:1"],
      ["report-image-3", 1, "1:1"],
      ["report-image-4", 1, "1:1"],
    ],
  },
  {
    name: "Where the Players Came From",
    charts: [
      ["mr-vegas-fanzone-countries-bar", 2],
      ["mr-vegas-fanzone-uk-share", 2],
    ],
  },
  {
    name: "Notes for the Next Activation",
    charts: [
      ["report-text-2", 2],
      ["report-image-5", 2, "1:1"],
    ],
  },
];

export function texts(stats: Record<string, number>) {
  const pct = (a: number, b: number) => `${Math.round((a / b) * 100)}%`;
  return {
    reportText1:
      "Hit the bullseye from 3 darts: Mr Vegas ran a darts challenge in the fan zone of the Grand Slam of Darts 2026 in Wolverhampton. " +
      "Fans registered with a QR code to play and could win a signed dart board, a signed darts player shirt or drinks tokens. " +
      `${stats.uniqueUsers.toLocaleString("en-GB")} people registered to play, from ${stats.fanzoneCountries} countries. ` +
      "This report covers the registrations collected at the stand; it was not a photo activity.",
    reportText2: [
      `- ${(stats.fanzoneSignups - stats.uniqueUsers).toLocaleString("en-GB")} of ${stats.fanzoneSignups.toLocaleString("en-GB")} sign-ups repeated an email address that had already registered; this report counts each person once.`,
      `- ${pct(stats.fanzonePhones, stats.uniqueUsers)} of players left a phone number.`,
    ].join("\n"),
    reportText3:
      "The Mr Vegas Grand Slam of Darts 2026, with Mr Vegas as title sponsor, ran from 14 to 22 November 2026 at WV Active Aldersley " +
      "(formerly Aldersley Leisure Village), Aldersley Road, Wolverhampton WV6 9NW: nine days, 12 sessions, and for the first time 48 players. " +
      "Every session sold out and the event brought 20,000 visitors and a £3.7m boost to Wolverhampton. " +
      "Gerwyn Price won his fourth Grand Slam title, beating Gian van Veen 16-11 in the final on 22 November, for the £200,000 winner's share of a £1,000,000 prize fund. " +
      "UK viewers watched live on Sky Sports, and viewers abroad on PDCTV. " +
      "Sources: The Business Desk, Darting HQ, Mastercaller.",
    reportText4: [
      `- ${pct(stats.fanzoneCountryGB, stats.uniqueUsers)} of players came from the UK, where Mr Vegas is licensed by the UK Gambling Commission (account 39380, shown on the stand).`,
      `- About 1 in ${Math.round((stats.grandSlamVisitors ?? EVENT_FACTS.grandSlamVisitors) / stats.uniqueUsers)} visitors to the tournament registered at the stand.`,
    ].join("\n"),
  };
}

async function main() {
  const args = process.argv.slice(2).filter((a) => a !== "--apply");
  const apply = process.argv.includes("--apply");
  const [csvPath, ...imagePaths] = args;
  if (!csvPath || imagePaths.length !== 5)
    throw new Error(
      "usage: <contacts.csv> <stand.jpg> <photo2> <photo3> <photo4> <photo5> [--apply]",
    );

  const stats = fanzoneTotals(parseCsv(fs.readFileSync(csvPath, "utf8")));
  console.log("totals", stats);

  const uri = requireMessmassUri();
  process.env.MONGODB_URI = uri; // lib/mongodb connects when first loaded, so createEvent is loaded after this line
  const { insertEvent } = await import("../lib/createEvent");
  const client = await MongoClient.connect(uri);
  try {
    const db = client.db(process.env.MONGODB_DB || "messmass");
    if (await db.collection("projects").findOne({ eventName: EVENT_NAME }))
      throw new Error(`event "${EVENT_NAME}" exists; nothing done`);
    // A template left by an earlier run that stopped before the event was created is reused, not duplicated.
    const existingTemplate = await db
      .collection("report_templates")
      .findOne({ name: TEMPLATE_NAME });
    if (existingTemplate)
      console.log(
        `template "${TEMPLATE_NAME}" exists (${existingTemplate._id}), reused`,
      );
    if (
      !(await db
        .collection("report_styles")
        .findOne({ _id: new ObjectId(STYLE_ID) }))
    )
      throw new Error('style "Mr Vegas" not found');
    const newCharts = [];
    for (const chart of FANZONE_CHARTS) {
      if (
        await db
          .collection("chart_configurations")
          .findOne({ chartId: chart.chartId })
      )
        console.log(`chart ${chart.chartId}: exists, reused`);
      else newCharts.push(chart);
    }
    for (const b of BLOCKS)
      console.log(
        `block "${b.name}": ${b.charts.map(([id, w]) => `${id}(w${w})`).join(", ")}`,
      );
    if (!apply) {
      console.log("\nDRY RUN: nothing was written. Re-run with --apply.");
      return;
    }

    const pictures: Record<string, string> = {};
    for (const [i, file] of imagePaths.entries()) {
      const stored = await storeMedia(fs.readFileSync(file), {
        folder: "reports",
      });
      if (!stored) throw new Error(`could not store ${file}`);
      pictures[`reportImage${i + 1}`] = stored.url;
    }
    const now = new Date().toISOString();
    const templateId =
      existingTemplate?._id ?? (await createTemplate(db, newCharts, now));
    const { insertedId: eventId, project } = await insertEvent(db, {
      eventName: EVENT_NAME,
      eventDate: EVENT_DATE,
      hashtags: [],
      stats: {
        ...stats,
        ...EVENT_FACTS,
        ...pictures,
        ...texts({ ...stats, ...EVENT_FACTS }),
      },
      partner1Id: PARTNER_ID,
      reportTemplateId: templateId.toString(),
      styleId: STYLE_ID,
    } as Parameters<typeof import("../lib/createEvent").insertEvent>[1]);
    console.log(
      `created: template ${templateId}, event ${eventId}, report /report/${project.viewSlug}`,
    );
  } finally {
    await client.close();
  }
}

async function createTemplate(
  db: Db,
  newCharts: Document[],
  now: string,
): Promise<ObjectId> {
  if (newCharts.length)
    await db
      .collection("chart_configurations")
      .insertMany(
        newCharts.map((c) => ({ ...c, createdAt: now, updatedAt: now })),
      );
  const refs: { blockId: string; order: number }[] = [];
  for (const [order, b] of BLOCKS.entries()) {
    const charts = b.charts.map(([chartId, width, aspectRatio], i) => ({
      chartId,
      width,
      unitSize: width,
      order: i,
      ...(aspectRatio ? { aspectRatio } : {}),
    }));
    const { insertedId } = await db.collection("data_blocks").insertOne({
      name: b.name,
      charts,
      order,
      isActive: true,
      showTitle: true,
      createdAt: now,
      updatedAt: now,
    });
    refs.push({ blockId: insertedId.toString(), order });
  }
  const { insertedId: templateId } = await db
    .collection("report_templates")
    .insertOne({
      name: TEMPLATE_NAME,
      description:
        "Mr Vegas fan zone darts challenge at the Grand Slam of Darts 2026: registrations, consent and reach (not a photo activity).",
      type: "event",
      isDefault: false,
      styleId: new ObjectId(STYLE_ID),
      dataBlocks: refs,
      gridSettings: { desktopUnits: 4, tabletUnits: 2, mobileUnits: 1 },
      heroSettings: {
        showEmoji: true,
        showDateInfo: true,
        showExportOptions: true,
      },
      alignmentSettings: {
        alignTitles: true,
        alignDescriptions: true,
        alignCharts: true,
      },
      emoji: "🎯",
      icon: "sports_score",
      createdAt: now,
      updatedAt: now,
    });
  console.log(`created: ${newCharts.length} charts, ${refs.length} blocks`);
  return templateId;
}

// Exit explicitly: the shared app connection opened by lib/createEvent stays open.
if (require.main === module)
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
