import { NextRequest, NextResponse } from 'next/server';
import { gateScope } from '@/lib/pageAccess';
import { eventReportAccessIds } from '@/lib/reportAccessIds';
import { findProjectByViewSlug } from '@/lib/slugUtils';
import { getAllHashtagRepresentations } from '@/lib/hashtagCategoryUtils';
import { getDb } from '@/lib/db';
import { readEventFigures } from '@/lib/figureRegister';
import { kpiReferencesFor } from '@/lib/reportComparisonServer';

// GET /api/projects/stats/[slug] - Fetch project by view slug (read-only access)
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;

    // WHAT: Enforce the event report's page password server-side across all aliases
    //     (viewSlug, _id, and URL slug) using the same gateScope as app/report/[slug]/layout.tsx.
    // WHY: F-001 + owner decision 820 — ensures both direct-link password gating and
    //     sponsor-page pass-through grants match identically on page and API.
    const { ids } = await eventReportAccessIds(await getDb(), decodeURIComponent(slug));
    const gate = await gateScope({ targets: [{ pageType: 'event-report', baseIds: ids }] });
    if (!gate.allowed) return gate.response;

    if (!slug) {
      return NextResponse.json(
        { success: false, error: 'Slug is required' },
        { status: 400 }
      );
    }

    console.log('🔍 Finding project by view slug:', slug.substring(0, 8) + '...');
    
    const project = await findProjectByViewSlug(slug);

    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      );
    }

    console.log('✅ Found project:', project.eventName);

    // Get all hashtag representations (traditional + category-prefixed)
    const allHashtags = getAllHashtagRepresentations({
      hashtags: project.hashtags,
      categorizedHashtags: project.categorizedHashtags
    });

    // Format project data for read-only access (no sensitive information)
    const readOnlyProject = {
      _id: project._id, // WHAT: Include _id for report resolution
      // WHY: useReportData needs _id to resolve report configuration via /api/reports/resolve
      eventName: project.eventName,
      eventDate: project.eventDate,
      hashtags: project.hashtags || [], // Keep original hashtags
      categorizedHashtags: project.categorizedHashtags || {}, // Include categorized structure
      allHashtagRepresentations: allHashtags, // Include all representations for search
      stats: readEventFigures(project.stats),
      partner1: project.partner1 || null, // Include partner 1 data (home team)
      partner2: project.partner2 || null, // Include partner 2 data (away team)
      styleIdEnhanced: (project as any).styleIdEnhanced ? (project as any).styleIdEnhanced.toString() : null, // Page style for report
      reportTemplateId: (project as any).reportTemplateId ? (project as any).reportTemplateId.toString() : null, // Report template
      shareAiReport: Boolean((project as any).shareAiReport),
      // Names only (no reasons): figures marked unverified are never compared (report layout audit phase 4)
      unverifiedStatKeys: Object.keys((project as any).unverifiedStats || {}),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt
    };

    // WHAT: KPI reference values (partner average over earlier public events, report layout audit phase 4).
    // WHY: Only one average per KPI leaves the server; a failure here never blocks the report.
    let kpiReferences = null;
    try {
      kpiReferences = await kpiReferencesFor(await getDb(), project);
    } catch (error) {
      console.error('report_kpi_references.failed', { message: error instanceof Error ? error.message : 'unknown' });
    }

    return NextResponse.json({
      success: true,
      project: readOnlyProject,
      kpiReferences
    });

  } catch (error) {
    console.error('❌ Failed to fetch project by view slug:', error);
    return NextResponse.json(
      { 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to fetch project' 
      },
      { status: 500 }
    );
  }
}
