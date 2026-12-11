import { NextRequest, NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import config from '@/lib/config';
import { resolveReportVariant } from '@/lib/reportVariants';
import { isEventDateInPeriod } from '@/lib/reportPeriods';
import { gateScope } from '@/lib/pageAccess';
import { escapeRegex } from '@/lib/regex';
import { info as logInfo, error as logError } from '@/lib/logger';
import { countedOnce } from '@/lib/eventTotals';

const NO_STORE = { 'Cache-Control': 'no-store' };

// Legacy hashtag lookup (no in-repo caller; external links may still use it). security-embargo issue 8:
// the hashtag is matched as a literal (it used to reach the database as a raw pattern, so `.*` listed every
// event of every client), the hashtag's page password applies as on /api/hashtag-report/[hashtag], and the
// answer no longer carries event ids, view slugs or a debug block.

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ hashtag: string }> }
) {
  try {
    const resolvedParams = await params;
    let hashtagOrSlug: string;
    try {
      hashtagOrSlug = decodeURIComponent(resolvedParams.hashtag).trim().replace(/^#/, '');
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid hashtag' }, { status: 400, headers: NO_STORE });
    }
    if (!hashtagOrSlug || hashtagOrSlug.length > 100) {
      return NextResponse.json({ success: false, error: 'Invalid hashtag' }, { status: 400, headers: NO_STORE });
    }
    const variantSlug = new URL(request.url).searchParams.get('variant');

    const client = await clientPromise;
const db = client.db(config.dbName);
    const projectsCollection = db.collection('projects');
    const hashtagSlugsCollection = db.collection('hashtag_slugs');
    
    let actualHashtag = hashtagOrSlug;
    
    // Check if this is a UUID slug - UUIDs are 36 characters with hyphens
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(hashtagOrSlug)) {
      const slugDoc = await hashtagSlugsCollection.findOne({ slug: hashtagOrSlug });
      if (!slugDoc) {
        return NextResponse.json({
          success: false,
          error: 'Hashtag not found for this slug'
        }, { status: 404 });
      }
      actualHashtag = String(slugDoc.hashtag);
    }

    // The hashtag's page password (stored as the workspace received it, so the lower-case form too),
    // and the variant's, before any event is read.
    const gate = await gateScope({
      targets: [{ pageType: 'hashtag', baseIds: [actualHashtag, actualHashtag.toLowerCase(), hashtagOrSlug] }],
      variant: variantSlug,
    });
    if (!gate.allowed) {
      logInfo('hashtag_legacy.access_denied', { context: 'hashtags-legacy', variant: Boolean(variantSlug) });
      return gate.response;
    }

    // Find all projects with this hashtag (case insensitive), matched as a literal.
    // Handle both array format and comma-separated string format
    const literal = escapeRegex(actualHashtag);
    const matchingProjects = await projectsCollection.find({
      $or: [
        // Array format
        { hashtags: { $regex: `^${literal}$`, $options: 'i' } },
        // Comma-separated string format
        { hashtags: { $regex: `(^|,)\\s*${literal}\\s*(,|$)`, $options: 'i' } }
      ]
    }).toArray();

    const resolvedVariant = await resolveReportVariant(db as any, 'hashtag', actualHashtag, variantSlug);
    const projects = matchingProjects.filter((project) =>
      isEventDateInPeriod(project.eventDate, resolvedVariant.period)
    );
    
    // Create project list for display
    const projectList = projects.map(project => ({
      eventName: project.eventName,
      eventDate: project.eventDate,
    })).sort((a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime());

    if (projects.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'No projects found with this hashtag'
      }, { status: 404, headers: NO_STORE });
    }

    // Calculate aggregated statistics
    const aggregatedStats: Record<string, number | string> = {
      remoteImages: 0,
      hostessImages: 0,
      selfies: 0,
      indoor: 0,
      outdoor: 0,
      stadium: 0,
      female: 0,
      male: 0,
      genAlpha: 0,
      genYZ: 0,
      genX: 0,
      boomer: 0,
      merched: 0,
      jersey: 0,
      scarf: 0,
      flags: 0,
      baseballCap: 0,
      other: 0,
      approvedImages: 0,
      rejectedImages: 0,
      visitQrCode: 0,
      visitShortUrl: 0,
      visitWeb: 0,
      visitFacebook: 0,
      visitInstagram: 0,
      visitYoutube: 0,
      visitTiktok: 0,
      visitX: 0,
      visitTrustpilot: 0,
      eventAttendees: 0,
      eventTicketPurchases: 0,
      eventResultHome: 0,
      eventResultVisitor: 0,
      eventValuePropositionVisited: 0,
      eventValuePropositionPurchases: 0
    };

    Object.entries((resolvedVariant.variant.statsOverrides || {}) as Record<string, unknown>).forEach(([key, value]) => {
      aggregatedStats[key] = value as number | string;
    });

    // Find date range - initialize with first project date
    let oldestDate = new Date(projects[0].eventDate);
    let newestDate = new Date(projects[0].eventDate);

    projects.forEach(project => {
      const projectDate = new Date(project.eventDate);
      if (projectDate < oldestDate) {
        oldestDate = projectDate;
      }
      if (projectDate > newestDate) {
        newestDate = projectDate;
      }
    });

    countedOnce(projects).forEach(project => {
      // Aggregate all stats: finite numbers only, so a text value is never concatenated (MB-041)
      Object.keys(aggregatedStats).forEach(key => {
        const n = Number(project.stats?.[key]);
        const current = aggregatedStats[key];
        if (project.stats?.[key] !== undefined && project.stats?.[key] !== null && project.stats?.[key] !== ''
          && Number.isFinite(n) && typeof current === 'number') {
          aggregatedStats[key] = current + n;
        }
      });
    });

    // Format the aggregated project data
    const aggregatedProject = {
      eventName: `#${actualHashtag}`,
      eventDate: oldestDate.toISOString(),
      dateRange: {
        oldest: oldestDate.toISOString(),
        newest: newestDate.toISOString(),
        formatted: oldestDate.getTime() !== newestDate.getTime() 
          ? `${oldestDate.toLocaleDateString()} - ${newestDate.toLocaleDateString()}`
          : oldestDate.toLocaleDateString()
      },
      hashtags: [actualHashtag],
      stats: aggregatedStats,
      projectCount: projects.length,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    logInfo('hashtag_legacy.served', { context: 'hashtags-legacy', projectCount: projects.length });
    return NextResponse.json({
      success: true,
      project: aggregatedProject,
      projects: projectList,
      report: resolvedVariant.runtimeReport.report,
      styleId: resolvedVariant.variant.styleId || null,
      reportVariant: {
        ...resolvedVariant.variant,
        period: resolvedVariant.period,
      },
    }, { headers: NO_STORE });

  } catch (error) {
    logError('Failed to fetch hashtag statistics', { context: 'hashtags-legacy' }, error instanceof Error ? error : new Error(String(error)));
    return NextResponse.json({
      success: false,
      error: 'Failed to fetch hashtag statistics'
    }, { status: 500, headers: NO_STORE });
  }
}
