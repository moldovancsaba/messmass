/**
 * Analytics Aggregates API
 * 
 * WHAT: Query pre-aggregated analytics data for the current analytics workspace
 * WHY: Avoid expensive real-time calculations by querying pre-computed metrics
 * 
 * PERFORMANCE TARGET: < 500ms response time for 1-year datasets
 * 
 * RELATED ROUTE:
 * - GET /api/analytics/aggregates/partners - Partner-level aggregate lookup
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser } from '@/lib/auth';
import clientPromise from '@/lib/mongodb';
import { Db, Collection } from 'mongodb';
import config from '@/lib/config';
import {
  TimeAggregatedMetrics,
  PartnerAnalytics,
  AggregateDataResponse,
  PartnerAnalyticsResponse,
  AggregateQueryFilters
} from '@/lib/analytics-aggregates.types';
import { aggregatesFilter, outsideScope, resolveAnalyticsScope } from '@/lib/auth/analyticsScope';

/**
 * GET /api/analytics/aggregates
 * 
 * Query time-aggregated metrics with filters
 * 
 * Query Parameters:
 * - bucket: 'daily' | 'weekly' | 'monthly' | 'yearly'
 * - startDate: ISO 8601 date (e.g., '2024-01-01')
 * - endDate: ISO 8601 date
 * - partnerId: Filter by partner
 * - partnerIds: Filter by multiple partners (comma-separated)
 * - hashtag: Filter by hashtag
 * - year: Filter by year
 * - month: Filter by month (1-12)
 * - limit: Number of records (default: 100, max: 1000)
 * - offset: Pagination offset
 * - sortBy: 'date' | 'attendance' | 'engagement' | 'merchandise'
 * - sortOrder: 'asc' | 'desc'
 */
export async function GET(request: NextRequest) {
  const startTime = Date.now();
  
  try {
    // Authentication check: admin session required
    const user = await getAdminUser();
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized - Admin access required' },
        { status: 401 }
      );
    }
    
    const { searchParams } = new URL(request.url);
    
    // Parse aggregate query parameters
    const filters: AggregateQueryFilters = {
      bucket: (searchParams.get('bucket') as any) || undefined,
      startDate: searchParams.get('startDate') || undefined,
      endDate: searchParams.get('endDate') || undefined,
      partnerId: searchParams.get('partnerId') || undefined,
      partnerIds: searchParams.get('partnerIds')?.split(',').filter(Boolean) || undefined,
      hashtag: searchParams.get('hashtag') || undefined,
      year: searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined,
      month: searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined,
      limit: Math.min(parseInt(searchParams.get('limit') || '100'), 1000),
      offset: parseInt(searchParams.get('offset') || '0'),
      sortBy: (searchParams.get('sortBy') as any) || 'date',
      sortOrder: (searchParams.get('sortOrder') as any) || 'desc'
    };
    
    const scope = await resolveAnalyticsScope(user);
    const outside = outsideScope(scope, { partners: [filters.partnerId, ...(filters.partnerIds ?? [])] });
    if (outside) return outside;

    // Connect to the pre-aggregated analytics collections
    const client = await clientPromise;
    const db: Db = client.db(config.dbName);
    const aggregatesCollection: Collection<TimeAggregatedMetrics> = db.collection('analytics_aggregates');
    
    // WHAT: Filter against the shape this collection actually stores.
    // WHY: These filters previously used `bucket`, `periodStart`, `periodEnd` and a
    //     top-level `partnerId` — the TimeAggregatedMetrics shape. Nothing writes
    //     that shape. The documents here are per-event aggregates written by
    //     scripts/aggregateAnalytics.ts via aggregateEventMetrics(), carrying
    //     `aggregationType`, `eventDate` and `partnerContext.partnerId`. The result
    //     was that every filtered request returned zero rows with a 200, silently:
    //     ?bucket=daily and any date range both matched nothing, while an
    //     unfiltered request returned documents whose fields the caller did not
    //     expect. Verified against production before and after this change.
    const query: any = { ...aggregatesFilter(scope) };

    if (filters.bucket) {
      query.aggregationType = filters.bucket;
    }

    if (filters.startDate || filters.endDate) {
      query.eventDate = {};
      if (filters.startDate) query.eventDate.$gte = filters.startDate;
      if (filters.endDate) query.eventDate.$lte = filters.endDate;
    }

    if (filters.partnerId) {
      query['partnerContext.partnerId'] = filters.partnerId;
    }

    if (filters.partnerIds && filters.partnerIds.length > 0) {
      query['partnerContext.partnerId'] = { $in: filters.partnerIds };
    }
    
    if (filters.hashtag) {
      query.hashtag = filters.hashtag;
    }
    
    // `year` and `month` do not exist on the stored documents; they are derived
    // from eventDate rather than left to match nothing.
    if (filters.year) {
      const y = String(filters.year);
      const from = filters.month ? `${y}-${String(filters.month).padStart(2, '0')}-01` : `${y}-01-01`;
      const to = filters.month ? `${y}-${String(filters.month).padStart(2, '0')}-31` : `${y}-12-31`;
      query.eventDate = { ...(query.eventDate || {}), $gte: from, $lte: to };
    }
    
    // Translate API sort semantics into collection field names
    const sortField = filters.sortBy === 'date' ? 'periodStart' :
                      filters.sortBy === 'attendance' ? 'totalAttendees' :
                      filters.sortBy === 'engagement' ? 'avgEngagementRate' :
                      filters.sortBy === 'merchandise' ? 'merchandiseRate' :
                      'periodStart';
    
    const sortOrder = filters.sortOrder === 'asc' ? 1 : -1;
    const sort: any = { [sortField]: sortOrder };
    
    // Execute the paginated aggregate query
    const [data, totalRecords] = await Promise.all([
      aggregatesCollection
        .find(query)
        .sort(sort)
        .skip(filters.offset || 0)
        .limit(filters.limit || 100)
        .toArray(),
      aggregatesCollection.countDocuments(query)
    ]);
    
    const queryTimeMs = Date.now() - startTime;
    const returnedRecords = data.length;
    const hasMore = (filters.offset || 0) + returnedRecords < totalRecords;
    const nextOffset = hasMore ? (filters.offset || 0) + returnedRecords : undefined;
    
    // Get latest aggregation timestamp
    const latest = await aggregatesCollection.findOne({}, { sort: { lastAggregatedAt: -1 } });
    const aggregatedAt = latest?.lastAggregatedAt || new Date().toISOString();
    
    const response: AggregateDataResponse = {
      data,
      metadata: {
        totalRecords,
        returnedRecords,
        hasMore,
        nextOffset,
        aggregatedAt,
        queryTimeMs
      }
    };
    
    return NextResponse.json(response);
    
  } catch (error) {
    console.error('Analytics aggregates API error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch analytics aggregates', details: error instanceof Error ? error.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
