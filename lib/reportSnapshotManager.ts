import clientPromise from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import config from "@/lib/config";
import { InteractiveReportData } from "@/components/theme/interactive-report/types";
import { revalidateTag } from "next/cache";

export interface ReportSnapshotQuery {
  scopeType: "hashtag" | "partner" | "event" | "global" | "filter" | "organization";
  scopeIdentifier: string;
  sportFilter?: string;
  organizationId?: string;
}

export interface SnapshotResult {
  data: InteractiveReportData;
  cached: boolean;
  timestamp: string;
}

/**
 * Snapshots written before this version hold report values that must never be served again,
 * so reads only accept this version. Bump it in the same change whenever the report output
 * of the aggregator changes, otherwise the previous output stays live until the snapshot expires.
 *  - 2: values that had been filled in from hardcoded fallbacks (photos, registrations,
 *       brand-safety rates, demographics, vision data of another scope) were removed.
 *  - 3: opt-in and approval rates are shown only when the stored counts agree.
 *  - 4: the all-data (global) report headlines the photos of every event, not the SZRT campaign cycles alone.
 *  - 5: the all-data (global) report adds the registrations and opt-ins every other event stored (or Camera counted) to the campaign's.
 *  - 6: the all-data (global) report shows no SZRT campaign figure (registrations, opt-ins, cycles), counts only the
 *       marketing opt-ins events stored, and draws its timeline month by month from every event (owner answers 501, 502, 512).
 *  - 7: matchday turnstiles are strictly isolated from periodic rollup aggregate projects; stadium capacity boundaries
 *       and campaign utilization math enforced with zero double-counting.
 *  - 8: universal vision & opt-in aggregation across all partner, event, and organization scopes; canonical string
 *       eventId normalization across all 53 events; zero SZRT fallback leakage.
 *  - 9: full brand/club/demographic rollup enrichment for partner/event/organization scopes alongside FanmassDashboardPage
 *       strict measured-event isolation (zero manual clicker stat mixing).
 *  - 10: explicit separation of PP, GTC & image usage rights (100% consent) vs. optional marketing communication opt-ins
 *        and Camera in-flow CTA popup clicks.
 *  - 11: full Messmass report_styles colors & partner.logoUrl propagated into InteractiveReportData.
 *  - 12: photo-vetting rate from uploaded approved / declined zips where an event has them, and the image total counts
 *        every uploaded photo (owner answers 680, 681, 2026-12-03).
 *  - 13: an event with uploaded zips shows the uploaded photos as its submitted / approved / declined photos and headline
 *        photo total (owner answer 682).
 *  - 14: people breakdowns show an unknown part, so each adds up to the people (messmass#638).
 *  - 15: content safety counts include folder and upload photos (fanmass#216).
 */
export const SNAPSHOT_SCHEMA_VERSION = 15;

// In-flight request stampede deduplication lock (INV-003)
const inFlightSnapshots = new Map<string, Promise<SnapshotResult>>();

function buildSnapshotKey(query: ReportSnapshotQuery): string {
  const org = query.organizationId || "global";
  const type = query.scopeType;
  const id = query.scopeIdentifier.toLowerCase().trim();
  const sport = (query.sportFilter || "all").toLowerCase().trim();
  return `${org}:${type}:${id}:${sport}`;
}

/**
 * Retrieves a pre-computed materialized snapshot from the report_snapshots collection.
 * Enforces multi-tenant isolation (INV-001) and TTL validity.
 */
export async function getCachedReportSnapshot(
  query: ReportSnapshotQuery
): Promise<InteractiveReportData | null> {
  const client = await clientPromise;
  const db = client.db(config.dbName);

  const cleanId = query.scopeIdentifier.toLowerCase().trim();
  const sport = query.sportFilter || "all";

  const snapshotQuery: any = {
    scopeType: query.scopeType,
    $or: [{ scopeIdentifier: cleanId }, { identifier: cleanId }],
    sportFilter: sport,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    expiresAt: { $gt: new Date() },
  };

  // A lookup without an organization may only ever read the 'global' partition, never another tenant's snapshot.
  if (!query.organizationId) {
    snapshotQuery.organizationId = "global";
  }

  if (query.organizationId) {
    if (ObjectId.isValid(query.organizationId)) {
      snapshotQuery.$and = [
        {
          $or: [
            { organizationId: new ObjectId(query.organizationId) },
            { organizationId: query.organizationId },
          ],
        },
      ];
    } else {
      snapshotQuery.organizationId = query.organizationId;
    }
  }

  const cached = await db.collection("report_snapshots").findOne(snapshotQuery);
  if (!cached) return null;
  return (cached.metrics || cached.data) as InteractiveReportData;
}

/**
 * Stores computed interactive report aggregates into report_snapshots with TTL.
 * Uses atomic replaceOne with upsert (INV-003) to guarantee deterministic state idempotency.
 */
export async function saveReportSnapshot(
  query: ReportSnapshotQuery,
  data: InteractiveReportData,
  ttlSeconds: number = 86400 // Default 24 hours
): Promise<void> {
  const client = await clientPromise;
  const db = client.db(config.dbName);

  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const cleanId = query.scopeIdentifier.toLowerCase().trim();
  const sport = query.sportFilter || "all";

  const filter: any = {
    scopeType: query.scopeType,
    scopeIdentifier: cleanId,
    sportFilter: sport,
  };

  filter.organizationId = query.organizationId || "global";

  const snapDoc: any = {
    organizationId: query.organizationId || "global",
    scopeType: query.scopeType,
    scopeIdentifier: cleanId,
    identifier: cleanId,
    sportFilter: sport,
    snapshotVersion: 1,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    version: 1,
    metrics: data,
    data: data,
    calculatedAt: now,
    createdAt: now.toISOString(),
    expiresAt: expiresAt,
  };

  await db.collection("report_snapshots").replaceOne(filter, snapDoc, { upsert: true });
}

/**
 * Cache-aside resolution with stampede protection lock.
 * Decouples heavy multi-event aggregation from HTTP requests.
 */
export async function getOrGenerateSnapshot(
  query: ReportSnapshotQuery,
  generator: () => Promise<InteractiveReportData | null>,
  forceRefresh: boolean = false
): Promise<SnapshotResult | null> {
  const key = buildSnapshotKey(query);

  // 1. Check persistent DB cache first if not forced refresh
  if (!forceRefresh) {
    const cached = await getCachedReportSnapshot(query);
    if (cached) {
      return {
        data: cached,
        cached: true,
        timestamp: new Date().toISOString(),
      };
    }
  }

  // 2. Prevent cache stampede: check if another worker is already computing this snapshot
  const pending = inFlightSnapshots.get(key);
  if (pending) {
    return pending;
  }

  // 3. Acquire lock and execute generation
  const computePromise = (async () => {
    try {
      const freshData = await generator();
      if (!freshData) return null;

      await saveReportSnapshot(query, freshData);
      return {
        data: freshData,
        cached: false,
        timestamp: new Date().toISOString(),
      };
    } finally {
      inFlightSnapshots.delete(key);
    }
  })();

  inFlightSnapshots.set(key, computePromise as Promise<SnapshotResult>);
  return computePromise;
}

/**
 * Invalidates cached snapshots and fires Next.js On-Demand Cache Revalidation.
 */
export async function invalidateReportSnapshot(
  query: Pick<ReportSnapshotQuery, "scopeType" | "scopeIdentifier" | "organizationId">
): Promise<void> {
  const client = await clientPromise;
  const db = client.db(config.dbName);

  const cleanId = query.scopeIdentifier.toLowerCase().trim();
  const deleteFilter: any = {
    scopeType: query.scopeType,
    $or: [{ scopeIdentifier: cleanId }, { identifier: cleanId }],
  };

  if (query.organizationId) {
    deleteFilter.organizationId = query.organizationId;
  }

  await db.collection("report_snapshots").deleteMany(deleteFilter);

  // Invalidate in-flight map
  const prefix = `${query.organizationId || "global"}:${query.scopeType}:${cleanId}:`;
  for (const k of inFlightSnapshots.keys()) {
    if (k.startsWith(prefix)) {
      inFlightSnapshots.delete(k);
    }
  }

  try {
    revalidateTag(`report-${cleanId}`);
  } catch {
    // revalidateTag is only valid in server request lifecycle
  }
}
